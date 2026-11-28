/* ===========================================================
   BOOST LEAGUE — match engine, camera, renderer, HUD glue
   =========================================================== */
(function (global) {
  'use strict';

  var BL = global.BL = global.BL || {};
  var STEP = 1 / 120;
  var MATCH_LENGTH = 180;      // seconds

  /* ---------------------------------------------------------
     QUALITY LEVELS
     ratio  = device pixels per CSS pixel for the render buffer
     shadow = shadow map edge in texels
     The render buffer is the dominant cost: a phone reports a
     pixel ratio of 3 and then asks its GPU to shade far more
     pixels than a laptop at a fraction of the throughput. So the
     buffer follows the frames actually being delivered.
     --------------------------------------------------------- */
  var QUALITY = [
    { ratio: 0.90, shadow: 512 },
    { ratio: 1.35, shadow: 1024 },
    { ratio: 2.00, shadow: 2048 }
  ];

  // scratch vectors, so the per-frame camera maths allocates nothing
  var _camFwd = new THREE.Vector3();
  var _camDesired = new THREE.Vector3();
  var _camLookAt = new THREE.Vector3();
  var _camToBall = new THREE.Vector3();

  var Game = {
    renderer: null,
    scene: null,
    camera: null,
    arena: null,
    world: null,
    ball: null,
    cars: [],
    player: null,

    state: 'menu',
    prevState: null,
    stateTimer: 0,
    clock: MATCH_LENGTH,
    score: { blue: 0, orange: 0 },
    overtime: false,
    clockExpired: false,
    pendingEnd: false,

    ballCam: true,
    elapsed: 0,
    acc: 0,
    config: null,
    paused: false,
    hitstop: 0,

    keys: Object.create(null),
    particles: [],
    dom: {},
    screenShake: 0,

    /* =====================================================
       SETUP
       ===================================================== */
    init: function (canvas) {
      var renderer = new THREE.WebGLRenderer({
        canvas: canvas,
        antialias: true,
        powerPreference: 'high-performance',
        stencil: false
      });
      // The pixel ratio is owned by applyQuality() below, which starts
      // low and climbs only while the frames keep up.
      renderer.setSize(canvas.clientWidth || global.innerWidth, canvas.clientHeight || global.innerHeight, false);
      renderer.shadowMap.enabled = true;
      // PCF instead of PCFSoft: a third of the shadow taps per fragment
      renderer.shadowMap.type = THREE.PCFShadowMap;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.0;
      this.renderer = renderer;

      var scene = new THREE.Scene();
      scene.background = new THREE.Color(0x05080e);
      scene.fog = new THREE.Fog(0x05080e, 95, 260);
      this.scene = scene;

      var camera = new THREE.PerspectiveCamera(64, 1, 0.1, 700);
      camera.position.set(0, 40, 100);
      this.camera = camera;

      // ---------- lights ----------
      scene.add(new THREE.HemisphereLight(0x9fd8ff, 0x121a24, 1.0));

      var key = new THREE.DirectionalLight(0xffffff, 2.6);
      key.position.set(34, 78, 26);
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
      key.shadow.camera.left = -72;
      key.shadow.camera.right = 72;
      key.shadow.camera.top = 96;
      key.shadow.camera.bottom = -96;
      key.shadow.camera.near = 1;
      key.shadow.camera.far = 240;
      key.shadow.bias = -0.0012;
      key.shadow.normalBias = 0.03;
      key.shadow.camera.updateProjectionMatrix();
      scene.add(key);
      scene.add(key.target);
      this.keyLight = key;

      // Every light here is evaluated per fragment on every lit surface,
      // so the count stays at the key light plus the two team fills. The
      // under-light that used to be a fourth directional is folded into
      // the hemisphere above.
      var fillBlue = new THREE.DirectionalLight(0x2ea8ff, 0.85);
      fillBlue.position.set(-60, 26, 80);
      scene.add(fillBlue);

      var fillOrange = new THREE.DirectionalLight(0xff8a2e, 0.85);
      fillOrange.position.set(60, 26, -80);
      scene.add(fillOrange);

      // ---------- world ----------
      this.arena = BL.buildArena(scene);

      this.ball = BL.Physics.createBall(scene);
      this.ball.mesh.visible = false;
      this.ball.blob.visible = false;

      this.cacheDom();
      this.bindInput();

      global.addEventListener('resize', this.resize.bind(this));
      this.resize();

      var self = this;
      this._menuAngle = 0;
      this._last = performance.now();
      this._lastRaw = this._last;
      this._disp = 1;                // fastest rAF interval seen, seconds
      this._parity = 0;
      this._skip = 1;
      this._perfAcc = 0;
      this._perfFrames = 0;
      this._qMax = QUALITY.length - 1;
      this.applyQuality(1, true);
      this._frame = function (now) {
        global.requestAnimationFrame(self._frame);

        // Track how fast the panel itself calls back, then step every
        // second callback on a high-refresh display: a 120 Hz screen
        // would otherwise run the whole simulation twice for no visible
        // gain, which is exactly what shows up as lag. Deciding this
        // from the measured interval rather than a fixed time threshold
        // keeps a 90 Hz panel at 90 fps instead of stranding it at 45.
        var raw = (now - self._lastRaw) / 1000;
        self._lastRaw = now;
        // Ignore the first callback and any one-off stall, so the panel
        // interval is not mistaken for something absurd.
        if (raw > 0.003 && raw < 0.25 && raw < self._disp) self._disp = raw;

        self._skip = self._disp < 0.0105 ? 2 : 1;      // faster than ~95 Hz
        if (self._skip === 2) {
          self._parity ^= 1;
          if (!self._parity) return;
        }

        // _last only moves on a real tick, so dt is the true elapsed time
        var dt = (now - self._last) / 1000;
        self._last = now;
        if (dt > 0.1) dt = 0.1;
        if (dt < 0) dt = 0;
        self.tick(dt, now / 1000);
      };
      global.requestAnimationFrame(this._frame);
    },

    resize: function () {
      var w = global.innerWidth;
      var h = global.innerHeight;
      this.camera.aspect = w / Math.max(1, h);
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h, false);
    },

    /* ---------------------------------------------------------
       ADAPTIVE QUALITY
       An iPhone reports devicePixelRatio 3, so the buffer starts at
       1.35 and only climbs to 2 if the ticks keep landing inside the
       panel's own interval. A demotion is permanent for the session;
       a promotion needs every frame in the window to be on time,
       which is the only cheap evidence of real headroom.
       --------------------------------------------------------- */
    applyQuality: function (level, force) {
      level = Math.max(0, Math.min(QUALITY.length - 1, level));
      if (level === this._qLevel && !force) return;
      this._qLevel = level;
      var q = QUALITY[level];
      this.renderer.setPixelRatio(Math.min(global.devicePixelRatio || 1, q.ratio));
      this.resize();
      this.applyShadowSize(q.shadow);
    },

    applyShadowSize: function (size) {
      var key = this.keyLight;
      if (!key || !key.shadow) return;
      if (key.shadow.mapSize.width === size) return;
      if (key.shadow.map) {
        key.shadow.map.dispose();
        key.shadow.map = null;         // three rebuilds it at the new size
      }
      key.shadow.mapSize.set(size, size);
    },

    updateQuality: function (dt) {
      this._perfAcc += dt;
      this._perfFrames++;
      if (this._perfAcc < 1.5) return;

      var avg = this._perfAcc / this._perfFrames;
      this._perfAcc = 0;
      this._perfFrames = 0;

      // What one tick should cost: the panel's own interval, doubled
      // when the frame skip above is halving a high-refresh display.
      // Measuring against _disp rather than against the fastest tick is
      // what lets a struggling 120 Hz screen still demote itself.
      var expected = this._disp * (this._skip || 1);

      // slower than the display can deliver -> step down, and never
      // come back to a level that has already failed once
      if (avg > Math.max(expected * 1.30, 0.021) && this._qLevel > 0) {
        this.applyQuality(this._qLevel - 1);
        this._qMax = this._qLevel;
      } else if (avg < expected * 1.06 && this._qLevel < this._qMax) {
        this.applyQuality(this._qLevel + 1);
      }
    },

    cacheDom: function () {
      var id = function (x) { return document.getElementById(x); };
      this.dom = {
        scoreBlue: id('score-blue'),
        scoreOrange: id('score-orange'),
        clock: id('clock'),
        clockTag: id('clock-tag'),
        speed: id('speed'),
        boost: id('boost'),
        boostFill: id('boost-fill'),
        countdown: id('countdown'),
        goalBanner: id('goal-banner'),
        goalText: document.querySelector('#goal-banner .goal-text'),
        goalSub: id('goal-sub'),
        camTag: id('cam-tag'),
        hud: id('hud')
      };
    },

    /* =====================================================
       INPUT
       ===================================================== */
    bindInput: function () {
      var self = this;
      var map = {
        KeyW: 'up', ArrowUp: 'up',
        KeyS: 'down', ArrowDown: 'down',
        KeyA: 'left', ArrowLeft: 'left',
        KeyD: 'right', ArrowRight: 'right',
        Space: 'jump',
        ShiftLeft: 'boost', ShiftRight: 'boost',
        KeyX: 'slide', ControlLeft: 'slide',
        KeyC: 'cam'
      };

      global.addEventListener('keydown', function (e) {
        var k = map[e.code];
        if (!k) {
          if (e.code === 'Escape') { BL.UI.togglePause(); e.preventDefault(); }
          return;
        }
        if (e.code === 'Space') e.preventDefault();
        if (k === 'cam') {
          if (!self.keys.cam) BL.UI.toggleCam();
          self.keys.cam = true;
          return;
        }
        if (k === 'jump' && !self.keys.jump) self.jumpEdge = true;
        self.keys[k] = true;
      });

      global.addEventListener('keyup', function (e) {
        var k = map[e.code];
        if (!k) return;
        self.keys[k] = false;
      });

      global.addEventListener('blur', function () {
        self.keys = Object.create(null);
      });
    },

    readPlayerInput: function () {
      var k = this.keys;
      var input = this.player ? this.player.input : null;
      if (!input) return;
      // steer: +1 turns the car left (yaw increases), -1 right
      var steer = 0;
      if (k.left) steer += 1;
      if (k.right) steer -= 1;
      var throttle = 0;
      if (k.up) throttle += 1;
      if (k.down) throttle -= 1;
      input.steer = steer;
      input.throttle = throttle;
      input.boost = !!k.boost;
      input.slide = !!k.slide;
      input.jump = !!k.jump;
    },

    /* =====================================================
       MATCH LIFECYCLE
       ===================================================== */
    clearWorld: function () {
      if (!this.world) return;
      var scene = this.scene;
      var i;
      for (i = 0; i < this.cars.length; i++) {
        scene.remove(this.cars[i].mesh);
        if (this.cars[i].blob) scene.remove(this.cars[i].blob);
      }
      if (this.ball) {
        this.ball.mesh.visible = false;
        this.ball.blob.visible = false;
      }
      for (i = 0; i < this.particles.length; i++) scene.remove(this.particles[i].sprite);
      this.particles.length = 0;

      this.cars = [];
      this.player = null;
      this.world = null;
    },

    startMatch: function (cfg) {
      this.config = cfg;
      this.clearWorld();

      var scene = this.scene;
      var mode = cfg.mode || 1;
      var diff = BL.AI.getDifficulty(cfg.difficulty);
      var usedNames = Object.create(null);

      this.score = { blue: 0, orange: 0 };
      this.clock = MATCH_LENGTH;
      this.overtime = false;
      this.clockExpired = false;
      this.pendingEnd = false;
      this.ballCam = cfg.ballCam !== false;

      var slots = BL.kickoffPositions(mode);
      var cars = [];

      // ---- blue team ----
      for (var i = 0; i < mode; i++) {
        var def = i === 0 ? BL.getCar(cfg.carId) : BL.getCar(BL.CARS[(Math.random() * BL.CARS.length) | 0]);
        var car = BL.Physics.createCar(scene, def, 'blue', {
          player: i === 0,
          name: i === 0 ? 'You' : BL.AI.pickName(usedNames)
        });
        car.spawnSlot = { x: slots[i].x, z: slots[i].z };
        if (i === 0) {
          this.player = car;
        } else {
          car.isBot = true;
          car.bot = BL.AI.createBot(car, diff, 1, usedNames);
          car.name = car.bot.name;
        }
        cars.push(car);
      }

      // ---- orange team ----
      for (var j = 0; j < mode; j++) {
        var odef = BL.getCar(BL.CARS[(Math.random() * BL.CARS.length) | 0]);
        var ocar = BL.Physics.createCar(scene, odef, 'orange', {
          name: BL.AI.pickName(usedNames)
        });
        ocar.isBot = true;
        ocar.bot = BL.AI.createBot(ocar, diff, -1, usedNames);
        ocar.name = ocar.bot.name;
        ocar.spawnSlot = { x: -slots[j].x, z: -slots[j].z };
        cars.push(ocar);
      }

      this.cars = cars;

      var ball = this.ball;
      ball.mesh.visible = true;
      ball.blob.visible = true;

      this.world = {
        cars: cars,
        ball: ball,
        walls: this.arena.walls,
        pads: this.arena.pads,
        phase: 'kickoff',
        goalLock: false
      };

      // reset pads
      for (var p = 0; p < this.arena.pads.length; p++) {
        var pad = this.arena.pads[p];
        pad.active = true;
        pad.timer = 0;
        pad.node.visible = true;
        pad.core.visible = true;
      }

      this.setupKickoff();
      this.state = 'kickoff';
      this.stateTimer = 3.0;
      this.acc = 0;

      BL.UI.enterMatch(this);
    },

    setupKickoff: function () {
      var w = this.world;
      w.phase = 'kickoff';
      w.goalLock = false;
      this.ball.frozen = false;
      BL.Physics.resetBall(this.ball);

      for (var i = 0; i < this.cars.length; i++) {
        var car = this.cars[i];
        var s = car.spawnSlot;
        var yaw = car.team === 'blue' ? Math.PI : 0;
        BL.Physics.resetCar(car, s.x, s.z, yaw, yaw);
        car.frozen = true;
        car._jumpHeld = false;
        if (car.bot) {
          car.bot.timer = 0;
          car.bot.target.set(0, 0, -Math.sign(s.z) * 10);
        }
      }
      this._lastCount = 4;
      this.showCountdown(3);
    },

    beginPlay: function () {
      this.state = 'playing';
      this.world.phase = 'playing';
      for (var i = 0; i < this.cars.length; i++) this.cars[i].frozen = false;
    },

    endMatch: function () {
      this.state = 'ended';
      this.world.phase = 'ended';
      for (var i = 0; i < this.cars.length; i++) this.cars[i].frozen = true;
      BL.UI.showResults(this.score, this.overtime);
    },

    quitToMenu: function () {
      this.state = 'menu';
      this.clearWorld();
      this.ball.mesh.visible = false;
      this.ball.blob.visible = false;
      BL.UI.gotoScreen('menu');
    },

    rematch: function () {
      if (!this.config) { this.quitToMenu(); return; }
      this.startMatch(this.config);
    },

    /* =====================================================
       TICK
       ===================================================== */
    tick: function (dt, now) {
      this.elapsed += dt;
      this.updateQuality(dt);

      if (this.state === 'kickoff') {
        this.stateTimer -= dt;
        var n = Math.ceil(this.stateTimer);
        if (n !== this._lastCount && n > 0) {
          this._lastCount = n;
          this.showCountdown(n);
        }
        if (this.stateTimer <= 0) {
          this.beginPlay();
          this.showCountdown(0);   // "GO!"
        }
      } else if (this.state === 'playing') {
        if (!this.overtime && !this.clockExpired) {
          this.clock -= dt;
          if (this.clock <= 0) {
            this.clock = 0;
            this.clockExpired = true;
            if (this.score.blue === this.score.orange) {
              this.overtime = true;
              this.clockExpired = false;
              this.clock = 300;
              BL.UI.onOvertime();
            } else {
              this.stateTimer = 1.1;
            }
          }
        } else if (this.overtime) {
          this.clock -= dt;
          if (this.clock < 0) this.clock = 0;
        }

        if (this.clockExpired && this.stateTimer > 0) {
          this.stateTimer -= dt;
          if (this.stateTimer <= 0) this.endMatch();
        }
      } else if (this.state === 'goal') {
        this.stateTimer -= dt;
        if (this.stateTimer <= 0) {
          if (this.pendingEnd) {
            this.endMatch();
          } else if (this.clockExpired) {
            this.endMatch();
          } else {
            this.setupKickoff();
            this.state = 'kickoff';
            this.stateTimer = 3.0;
          }
        }
      } else if (this.state === 'paused') {
        // frozen
      }

      // ---------- simulation ----------
      var simulate = (this.state === 'kickoff' || this.state === 'playing' || this.state === 'goal') && this.world;
      if (simulate) {
        this.readPlayerInput();
        this.updateAI(dt);
        this.acc += dt;
        var guard = 0;
        while (this.acc >= STEP && guard < 12) {
          var ev = BL.Physics.stepWorld(this.world, STEP);
          if (ev.length) this.handleEvents(ev);
          this.acc -= STEP;
          guard++;
        }
        if (guard >= 12) this.acc = 0;
      }

      // ---------- visuals ----------
      if (this.world) {
        for (var i = 0; i < this.cars.length; i++) {
          BL.Physics.syncCar(this.cars[i], dt, this.elapsed);
        }
        this.updatePads(dt);
      }
      this.updateParticles(dt);
      this.updateCamera(dt);
      this.updateHud(dt);

      this.renderer.render(this.scene, this.camera);
    },

    updateAI: function (dt) {
      for (var i = 0; i < this.cars.length; i++) {
        var car = this.cars[i];
        if (car.bot) BL.AI.updateBrain(car.bot, this.world, dt);
      }
    },

    handleEvents: function (events) {
      for (var i = 0; i < events.length; i++) {
        var e = events[i];
        if (e.type === 'goal') {
          this.onGoal(e.team);
        } else if (e.type === 'pad') {
          this.onPad(e.car, e.value);
        }
      }
    },

    onGoal: function (team) {
      if (this.state === 'goal' || this.state === 'ended') return;
      this.score[team]++;
      this.ball.frozen = true;
      this.ball.mesh.visible = true;

      this.burst(this.ball.pos, team === 'blue' ? 0x2ea8ff : 0xff8a2e);
      this.screenShake = 0.55;

      this.state = 'goal';
      this.stateTimer = 3.0;
      this.world.goalLock = true;
      this.ball.frozen = true;

      for (var i = 0; i < this.cars.length; i++) this.cars[i].frozen = true;

      if (this.overtime) this.pendingEnd = true;
      if (this.clockExpired) this.pendingEnd = false;

      BL.UI.showGoal(team);
      this.updateHudScore();
    },

    onPad: function (car, value) {
      if (car === this.player) BL.UI.pulseBoost();
    },

    /* =====================================================
       EFFECTS
       ===================================================== */
    burst: function (pos, color) {
      if (!pos) return;
      var count = 30;
      for (var i = 0; i < count; i++) {
        var mat = new THREE.SpriteMaterial({
          map: BL.Textures.glowWhite,
          color: color,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          transparent: true,
          opacity: 1
        });
        var sp = new THREE.Sprite(mat);
        sp.position.copy(pos);
        var dirX = (Math.random() - 0.5) * 2;
        var dirY = Math.random();
        var dirZ = (Math.random() - 0.5) * 2;
        var l = Math.sqrt(dirX * dirX + dirY * dirY + dirZ * dirZ) || 1;
        var sp2 = 14 + Math.random() * 26;
        sp.scale.setScalar(1.2 + Math.random() * 2.4);
        this.scene.add(sp);
        this.particles.push({
          sprite: sp,
          vx: (dirX / l) * sp2,
          vy: (dirY / l) * sp2 + 6,
          vz: (dirZ / l) * sp2,
          life: 1.1 + Math.random() * 0.7,
          maxLife: 1.8
        });
      }
    },

    updateParticles: function (dt) {
      for (var i = this.particles.length - 1; i >= 0; i--) {
        var p = this.particles[i];
        p.life -= dt;
        if (p.life <= 0) {
          this.scene.remove(p.sprite);
          p.sprite.material.dispose();
          this.particles.splice(i, 1);
          continue;
        }
        p.vy -= 26 * dt;
        p.sprite.position.x += p.vx * dt;
        p.sprite.position.y += p.vy * dt;
        p.sprite.position.z += p.vz * dt;
        var k = Math.max(0, p.life / p.maxLife);
        p.sprite.material.opacity = k;
        p.sprite.scale.multiplyScalar(1 - 0.9 * dt);
      }
    },

    updatePads: function (dt) {
      var pads = this.arena.pads;
      for (var i = 0; i < pads.length; i++) {
        var pad = pads[i];
        if (!pad.active) continue;
        pad.disc.rotation.z += dt * (pad.big ? 1.1 : 1.8);
        pad.halo.rotation.z -= dt * 0.6;
        var pulse = 1 + Math.sin(this.elapsed * 3.2 + pad.phase) * 0.10;
        pad.halo.scale.setScalar((pad.big ? 1.7 : 1.35) * pulse);
        pad.core.position.y = (pad.big ? 1.0 : 0.55) + Math.sin(this.elapsed * 2.4 + pad.phase) * 0.16;
      }
    },

    /* =====================================================
       CAMERA
       ===================================================== */
    menuCamera: function (dt) {
      this._menuAngle += dt * 0.10;
      var a = this._menuAngle;
      var r = 96;
      this.camera.position.set(Math.sin(a) * r, 44 + Math.sin(a * 0.7) * 8, Math.cos(a) * r);
      this.camera.lookAt(0, 6, 0);
    },

    _camLook: null,

    updateCamera: function (dt) {
      if (!this.player || this.state === 'menu') {
        this.menuCamera(dt);
        return;
      }

      var car = this.player;
      var ball = this.ball;
      var camera = this.camera;

      if (!this._camLook) this._camLook = new THREE.Vector3(0, 0, 0);

      var yaw = car.yaw;
      var fwd = _camFwd.set(Math.sin(yaw), 0, Math.cos(yaw));
      var desired = _camDesired;
      var look = _camLookAt;
      var boundX = 36, boundZ = 56, boundTop = 23;

      if (this.state === 'goal') {
        // lazy orbit around the ball during the celebration
        this._menuAngle += dt * 0.35;
        var a = this._menuAngle;
        desired.set(ball.pos.x + Math.sin(a) * 15, 9 + Math.sin(a * 0.6) * 3, ball.pos.z + Math.cos(a) * 15);
        look.copy(ball.pos);
        boundZ = 74;
        boundTop = 30;
      } else if (this.ballCam) {
        var toBall = _camToBall.subVectors(ball.pos, car.pos);
        var d = toBall.length();
        if (d < 0.001) toBall.set(0, 0, 1);
        toBall.normalize();
        var back = Math.min(13, 9 + d * 0.10);
        desired.copy(car.pos).addScaledVector(toBall, -back);
        desired.y = car.pos.y + 5.2;
        look.copy(car.pos).lerp(ball.pos, 0.62);
        look.y += 1.2;
      } else {
        desired.copy(car.pos).addScaledVector(fwd, -11.5);
        desired.y = car.pos.y + 5.0;
        look.copy(car.pos).addScaledVector(fwd, 8);
        look.y += 1.4;
      }

      // keep the camera inside the arena
      desired.x = Math.max(-boundX, Math.min(boundX, desired.x));
      desired.z = Math.max(-boundZ, Math.min(boundZ, desired.z));
      desired.y = Math.max(2.2, Math.min(boundTop, desired.y));

      var k = 1 - Math.exp(-8.5 * dt);
      camera.position.lerp(desired, k);
      this._camLook.lerp(look, 1 - Math.exp(-11 * dt));

      if (this.screenShake > 0) {
        this.screenShake = Math.max(0, this.screenShake - dt * 1.6);
        var s = this.screenShake * this.screenShake * 1.6;
        camera.position.x += (Math.random() - 0.5) * s;
        camera.position.y += (Math.random() - 0.5) * s;
        camera.position.z += (Math.random() - 0.5) * s;
      }

      camera.lookAt(this._camLook);
    },

    /* =====================================================
       HUD
       ===================================================== */
    updateHudScore: function () {
      var d = this.dom;
      if (!d.scoreBlue) return;
      d.scoreBlue.textContent = this.score.blue;
      d.scoreOrange.textContent = this.score.orange;
    },

    formatClock: function () {
      var t = Math.max(0, Math.ceil(this.clock));
      var m = Math.floor(t / 60);
      var s = t % 60;
      return m + ':' + (s < 10 ? '0' : '') + s;
    },

    updateHud: function (dt) {
      var d = this.dom;
      if (!d.clock) return;

      // Only touch the DOM when a value really changes. Rewriting the
      // same text every frame forces a style recalculation of the whole
      // overlay tree sixty times a second for nothing, and that lands
      // squarely on the same thread as the simulation.
      var clock = this.formatClock();
      if (clock !== this._hudClock) {
        this._hudClock = clock;
        d.clock.textContent = clock;
      }

      var tag = this.overtime ? 'OVERTIME' : '';
      if (tag !== this._hudTag) {
        this._hudTag = tag;
        d.clockTag.textContent = tag;
      }

      if (this.player) {
        var kmh = Math.round(this.player.vel.length() * 3.6);
        if (kmh !== this._hudKmh) {
          this._hudKmh = kmh;
          d.speed.textContent = kmh;
        }
        var b = Math.round(this.player.boost);
        if (b !== this._hudBoost) {
          this._hudBoost = b;
          d.boost.textContent = b;
          d.boostFill.style.width = b + '%';
        }
        var cam = this.ballCam ? 'BALL CAM' : 'CAR CAM';
        if (cam !== this._hudCam) {
          this._hudCam = cam;
          d.camTag.textContent = cam;
        }
      }
    },

    showCountdown: function (n) {
      var el = this.dom.countdown;
      if (!el) return;
      if (n === 0) {
        el.textContent = 'GO!';
      } else if (n > 3) {
        el.classList.add('hidden');
        return;
      } else {
        el.textContent = String(n);
      }
      el.classList.remove('hidden');
      el.style.animation = 'none';
      // force reflow so the animation restarts
      void el.offsetWidth;
      el.style.animation = '';
      var self = this;
      global.clearTimeout(this._cdTimer);
      this._cdTimer = global.setTimeout(function () { el.classList.add('hidden'); }, 780);
    },

    toggleBallCam: function () {
      this.ballCam = !this.ballCam;
    },

    pause: function () {
      if (this.state === 'menu' || this.state === 'ended' || this.state === 'paused') return false;
      this.prevState = this.state;
      this.state = 'paused';
      return true;
    },

    resume: function () {
      if (this.state !== 'paused') return;
      this.state = this.prevState || 'playing';
      this.prevState = null;
    }
  };

  // remove the stray duplicate ball
  BL.Game = Game;

})(window);
