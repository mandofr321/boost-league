/* ===========================================================
   BOOST LEAGUE — physics
   Fixed-step sphere / oriented-box simulation for the ball,
   the cars, the walls and the boost pads.
   =========================================================== */
(function (global) {
  'use strict';

  var BL = global.BL = global.BL || {};
  var A = BL.ARENA;

  var P = {
    GRAVITY: -26,
    BALL_RADIUS: 1.15,
    BALL_MAX: 60,
    BALL_MASS: 1.0,
    CAR_MASS: 7.0,
    WALL_REST: 0.62,
    GROUND_REST: 0.55,
    AIR_DRAG: 0.16,
    BOOST_BURN: 33,
    BOOST_MAX: 100
  };

  var _cp = { x: 0, z: 0 };
  var _n = new THREE.Vector3();
  var _r = new THREE.Vector3();
  var _tmp = new THREE.Vector3();

  function closestOnSeg(px, pz, ax, az, bx, bz, out) {
    var dx = bx - ax, dz = bz - az;
    var len2 = dx * dx + dz * dz;
    var t = len2 > 0.000001 ? ((px - ax) * dx + (pz - az) * dz) / len2 : 0;
    if (t < 0) t = 0; else if (t > 1) t = 1;
    out.x = ax + dx * t;
    out.z = az + dz * t;
    return out;
  }

  /* =========================================================
     BALL
     ========================================================= */
  function createBall(scene) {
    var geo = new THREE.SphereGeometry(P.BALL_RADIUS, 36, 26);
    var mat = new THREE.MeshStandardMaterial({
      map: BL.Textures.ball,
      metalness: 0.30,
      roughness: 0.45,
      emissive: 0x16344c,
      emissiveIntensity: 0.55
    });
    var mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);

    var glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: BL.Textures.glowBlue,
      color: 0x8fe6ff,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      opacity: 0.42
    }));
    glow.scale.setScalar(6);
    mesh.add(glow);

    var blob = new THREE.Mesh(
      new THREE.PlaneGeometry(P.BALL_RADIUS * 3.4, P.BALL_RADIUS * 3.4),
      new THREE.MeshBasicMaterial({
        map: BL.Textures.shadow,
        transparent: true,
        depthWrite: false,
        opacity: 0.5
      })
    );
    blob.rotation.order = 'YXZ';
    blob.rotation.set(-Math.PI / 2, 0, 0);
    blob.position.y = 0.015;
    scene.add(blob);

    return {
      pos: new THREE.Vector3(0, P.BALL_RADIUS, 0),
      vel: new THREE.Vector3(),
      radius: P.BALL_RADIUS,
      mesh: mesh,
      glow: glow,
      blob: blob,
      frozen: false
    };
  }

  function resetBall(ball) {
    ball.pos.set(0, P.BALL_RADIUS + 0.02, 0);
    ball.vel.set(0, 0, 0);
    ball.mesh.position.copy(ball.pos);
    ball.mesh.quaternion.identity();
  }

  var _axis = new THREE.Vector3();
  var _up = new THREE.Vector3(0, 1, 0);

  function updateBall(ball, dt, walls) {
    if (ball.frozen) {
      ball.vel.set(0, 0, 0);
      return;
    }

    ball.vel.y += P.GRAVITY * dt;

    var sp = ball.vel.length();
    if (sp > 0.01) {
      var d = Math.exp(-P.AIR_DRAG * dt);
      ball.vel.multiplyScalar(d);
    }

    ball.pos.addScaledVector(ball.vel, dt);

    // ---- floor ----
    if (ball.pos.y < ball.radius) {
      ball.pos.y = ball.radius;
      if (ball.vel.y < 0) {
        ball.vel.y = -ball.vel.y * P.GROUND_REST;
        if (ball.vel.y < 1.4) ball.vel.y = 0;
      }
      var rf = Math.exp(-0.45 * dt);
      ball.vel.x *= rf;
      ball.vel.z *= rf;
    }

    // ---- ceiling ----
    var ceil = A.ceilH - ball.radius;
    if (ball.pos.y > ceil) {
      ball.pos.y = ceil;
      if (ball.vel.y > 0) ball.vel.y = -ball.vel.y * P.WALL_REST;
    }

    // ---- walls ----
    collideBallWalls(ball, walls);

    // ---- speed clamp ----
    var s2 = ball.vel.length();
    if (s2 > P.BALL_MAX) ball.vel.multiplyScalar(P.BALL_MAX / s2);

    // ---- rolling spin ----
    if (s2 > 0.4) {
      _axis.crossVectors(_up, ball.vel);
      if (_axis.lengthSq() > 0.000001) {
        _axis.normalize();
        ball.mesh.rotateOnWorldAxis(_axis, (s2 * dt) / ball.radius);
      }
    }
    ball.mesh.position.copy(ball.pos);

    // ---- blob shadow ----
    var h = ball.pos.y - ball.radius;
    ball.blob.position.set(ball.pos.x, 0.015, ball.pos.z);
    var k = 1 + h * 0.035;
    ball.blob.scale.setScalar(k);
    ball.blob.material.opacity = 0.5 / (1 + h * 0.16);
  }

  function collideBallWalls(ball, walls) {
    var r = ball.radius;
    var lo = ball.pos.y - r;
    var hi = ball.pos.y + r;

    for (var i = 0; i < walls.length; i++) {
      var s = walls[i];
      if (hi <= s.y0 || lo >= s.y1) continue;

      closestOnSeg(ball.pos.x, ball.pos.z, s.ax, s.az, s.bx, s.bz, _cp);
      var dx = ball.pos.x - _cp.x;
      var dz = ball.pos.z - _cp.z;
      var d2 = dx * dx + dz * dz;
      if (d2 > r * r) continue;

      var d = Math.sqrt(d2);
      var nx, nz;
      if (d > 0.0001) {
        nx = dx / d; nz = dz / d;
      } else {
        var sx = s.bx - s.ax, sz = s.bz - s.az;
        var l = Math.sqrt(sx * sx + sz * sz) || 1;
        nx = sz / l; nz = -sx / l;
        var mx = (s.ax + s.bx) * 0.5, mz = (s.az + s.bz) * 0.5;
        if (nx * -mx + nz * -mz < 0) { nx = -nx; nz = -nz; }
        d = 0;
      }

      var pen = r - d;
      ball.pos.x += nx * pen;
      ball.pos.z += nz * pen;

      var vn = ball.vel.x * nx + ball.vel.z * nz;
      if (vn < 0) {
        ball.vel.x -= (1 + P.WALL_REST) * vn * nx;
        ball.vel.z -= (1 + P.WALL_REST) * vn * nz;
        // tangential scrub
        ball.vel.x *= 0.985;
        ball.vel.z *= 0.985;
      }
    }
  }

  /* =========================================================
     CARS
     ========================================================= */
  function createCar(scene, def, teamKey, opts) {
    opts = opts || {};
    var mesh = BL.buildCarMesh(def, teamKey);
    var ud = mesh.userData;

    if (ud.blob) {
      mesh.remove(ud.blob);
      scene.add(ud.blob);
    }
    if (!opts.player && ud.light) mesh.remove(ud.light);
    if (ud.blob) ud.blob.rotation.order = 'YXZ';

    mesh.rotation.order = 'YXZ';
    scene.add(mesh);

    var hb = def.hitbox;

    var car = {
      def: def,
      team: teamKey,
      mesh: mesh,
      blob: ud.blob,
      wheels: ud.wheels,
      flames: ud.flames,
      light: opts.player ? ud.light : null,
      hitbox: { hx: hb.w / 2, hy: hb.h / 2, hz: hb.l / 2 },
      pos: new THREE.Vector3(0, hb.h / 2, 0),
      vel: new THREE.Vector3(),
      yaw: 0,
      pitch: 0,
      onGround: true,
      boost: 33,
      boosting: false,
      jumps: 0,
      flipTimer: 0,
      flipSign: 1,
      flipKind: 'x',
      roll: 0,
      airTime: 0,
      steerVis: 0,
      wheelR: Math.min(def.shape.wheelR, def.hitbox.h * 0.40),
      name: opts.name || 'Player',
      difficulty: opts.difficulty || null,
      isPlayer: !!opts.player,
      frozen: false,
      input: { throttle: 0, steer: 0, jump: false, boost: false, slide: false },
      lastTouch: 0
    };

    car.wheels.forEach(function (w) { w.node.rotation.order = 'YXZ'; });

    return car;
  }

  function resetCar(car, x, z, yaw, facing) {
    car.pos.set(x, car.hitbox.hy + 0.02, z);
    car.vel.set(0, 0, 0);
    car.yaw = yaw;
    car.pitch = 0;
    car.onGround = true;
    car.jumps = 0;
    car.flipTimer = 0;
    car.airTime = 0;
    car.boosting = false;
    car.boost = 33;
    car.frozen = false;
    if (facing != null) car.yaw = facing;
    syncCar(car, 0);
  }

  function tryJump(car, input) {
    if (car.onGround) {
      car.vel.y = 10.6;
      car.onGround = false;
      car.jumps = 1;
      car.airTime = 0;
      car.pitch = 0;
      return true;
    }
    if (car.jumps === 1) {
      var sx = input.steer || 0;
      var sz = input.throttle || 0;
      if (Math.abs(sx) > 0.25 || Math.abs(sz) > 0.25) {
        var len = Math.sqrt(sx * sx + sz * sz) || 1;
        var lx = sx / len, lz = sz / len;
        var c = Math.cos(car.yaw), s = Math.sin(car.yaw);
        var wx = lx * c + lz * s;
        var wz = -lx * s + lz * c;
        car.vel.x += wx * 13.5;
        car.vel.z += wz * 13.5;
        car.vel.y = Math.max(car.vel.y, 1.6);
        car.flipTimer = 0.45;
        car.flipKind = Math.abs(lx) > Math.abs(lz) ? 'z' : 'x';
        car.flipSign = (Math.abs(lx) > Math.abs(lz) ? lx : lz) > 0 ? 1 : -1;
      } else {
        car.vel.y = 8.6;
      }
      car.jumps = 2;
      return true;
    }
    return false;
  }

  function updateCar(car, input, dt, walls) {
    var def = car.def, st = def.stats;
    var hy = car.hitbox.hy;

    var throttle = input.throttle || 0;
    var steer = input.steer || 0;
    var slide = !!input.slide;
    var wantBoost = !!input.boost && car.boost > 0.5;

    car.boosting = false;
    car.steerVis += (steer - car.steerVis) * Math.min(1, dt * 12);

    var sinY = Math.sin(car.yaw), cosY = Math.cos(car.yaw);
    var fwdX = sinY, fwdZ = cosY;
    var rightX = cosY, rightZ = -sinY;

    var vF = car.vel.x * fwdX + car.vel.z * fwdZ;
    var vR = car.vel.x * rightX + car.vel.z * rightZ;

    var maxFwd = 26 * st.speed;
    var boostMax = 41 * st.speed;

    if (car.onGround) {
      // ---------- steering ----------
      var spd = Math.abs(vF);
      var turn = 3.2 * st.handling;
      var scale = Math.min(1, spd / 5.0) * (1 - 0.55 * Math.min(1, spd / maxFwd));
      var dirSign = vF < -0.5 ? -1 : 1;
      car.yaw += steer * turn * scale * dirSign * dt * (slide ? 1.5 : 1);

      sinY = Math.sin(car.yaw); cosY = Math.cos(car.yaw);
      fwdX = sinY; fwdZ = cosY; rightX = cosY; rightZ = -sinY;

      // ---------- engine ----------
      if (throttle > 0) {
        if (vF < maxFwd) {
          var falloff = 1 - 0.55 * Math.max(0, vF / maxFwd);
          vF += 33 * st.accel * throttle * dt * falloff;
        }
      } else if (throttle < 0) {
        if (vF > -maxFwd * 0.58) vF += 31 * st.accel * throttle * dt;
      } else {
        vF -= Math.sign(vF) * Math.min(Math.abs(vF), 15 * dt);
      }

      if (wantBoost) {
        car.boost = Math.max(0, car.boost - P.BOOST_BURN * dt);
        if (vF < boostMax) vF += 46 * st.boost * dt;
        car.boosting = true;
      }

      vF *= Math.exp(-(slide ? 0.30 : 0.50) * dt);

      var grip = slide ? 2.4 : 17;
      vR *= Math.exp(-grip * dt);

      car.vel.x = fwdX * vF + rightX * vR;
      car.vel.z = fwdZ * vF + rightZ * vR;
      car.vel.y = 0;

      car.pos.y = hy;
      car.pitch = 0;
      car.airTime = 0;
      car.jumps = 0;
      car.flipTimer = Math.max(0, car.flipTimer - dt);
    } else {
      // ---------- airborne ----------
      car.airTime += dt;
      car.vel.y += P.GRAVITY * dt;

      car.yaw += steer * 2.0 * dt;

      // pitch control: W dives, S noses up
      var pitchInput = -throttle;
      if (Math.abs(pitchInput) > 0.05) {
        car.pitch += pitchInput * 2.3 * dt;
        if (car.pitch > 1.15) car.pitch = 1.15;
        if (car.pitch < -1.15) car.pitch = -1.15;
      }

      sinY = Math.sin(car.yaw); cosY = Math.cos(car.yaw);
      fwdX = sinY; fwdZ = cosY;

      if (wantBoost) {
        car.boost = Math.max(0, car.boost - P.BOOST_BURN * dt);
        var cp = Math.cos(car.pitch), sp2 = Math.sin(car.pitch);
        car.vel.x += fwdX * cp * 34 * dt;
        car.vel.z += fwdZ * cp * 34 * dt;
        car.vel.y += sp2 * 34 * dt;
        car.boosting = true;
      }

      // light air drag
      car.vel.x *= Math.exp(-0.10 * dt);
      car.vel.z *= Math.exp(-0.10 * dt);

      car.flipTimer = Math.max(0, car.flipTimer - dt);
    }

    // ---------- integrate ----------
    car.pos.addScaledVector(car.vel, dt);

    // ---------- floor / landing ----------
    if (car.pos.y < hy) {
      car.pos.y = hy;
      if (car.vel.y < 0) car.vel.y = 0;
      if (!car.onGround) {
        car.onGround = true;
        car.pitch = 0;
        car.jumps = 0;
      }
    } else if (car.pos.y > hy + 0.02) {
      car.onGround = false;
    }

    // ---------- ceiling ----------
    var ceil = A.ceilH - hy;
    if (car.pos.y > ceil) {
      car.pos.y = ceil;
      if (car.vel.y > 0) car.vel.y = 0;
    }
  }

  function collideCarWalls(car) {
    var hx = car.hitbox.hx, hy = car.hitbox.hy, hz = car.hitbox.hz;
    var rad = hx * 0.94;
    var sinY = Math.sin(car.yaw), cosY = Math.cos(car.yaw);
    var offs = [hz * 0.50, -hz * 0.50];
    var lo = car.pos.y - hy * 0.85;
    var hi = car.pos.y + hy * 0.85;
    var walls = car._walls;

    for (var w = 0; w < walls.length; w++) {
      var s = walls[w];
      if (hi <= s.y0 || lo >= s.y1) continue;

      for (var o = 0; o < 2; o++) {
        var cx = car.pos.x + sinY * offs[o];
        var cz = car.pos.z + cosY * offs[o];
        closestOnSeg(cx, cz, s.ax, s.az, s.bx, s.bz, _cp);
        var dx = cx - _cp.x, dz = cz - _cp.z;
        var d2 = dx * dx + dz * dz;
        if (d2 > rad * rad) continue;
        var d = Math.sqrt(d2);
        var nx, nz;
        if (d > 0.0001) { nx = dx / d; nz = dz / d; }
        else {
          var sx = s.bx - s.ax, sz = s.bz - s.az;
          var l = Math.sqrt(sx * sx + sz * sz) || 1;
          nx = sz / l; nz = -sx / l;
          var mx = (s.ax + s.bx) * 0.5, mz = (s.az + s.bz) * 0.5;
          if (nx * -mx + nz * -mz < 0) { nx = -nx; nz = -nz; }
          d = 0;
        }
        var pen = rad - d;
        car.pos.x += nx * pen;
        car.pos.z += nz * pen;

        var vn = car.vel.x * nx + car.vel.z * nz;
        if (vn < 0) {
          car.vel.x -= 1.22 * vn * nx;
          car.vel.z -= 1.22 * vn * nz;
        }
      }
    }
  }

  /* ---------- car vs ball (oriented box) ---------- */
  function collideCarBall(car, ball) {
    var hx = car.hitbox.hx, hy = car.hitbox.hy, hz = car.hitbox.hz;
    var c = Math.cos(car.yaw), s = Math.sin(car.yaw);

    var dx = ball.pos.x - car.pos.x;
    var dy = ball.pos.y - car.pos.y;
    var dz = ball.pos.z - car.pos.z;

    var lx = dx * c - dz * s;
    var lz = dx * s + dz * c;

    var qx = Math.max(-hx, Math.min(hx, lx));
    var qy = Math.max(-hy, Math.min(hy, dy));
    var qz = Math.max(-hz, Math.min(hz, lz));

    var nx = lx - qx, ny = dy - qy, nz = lz - qz;
    var dist2 = nx * nx + ny * ny + nz * nz;
    var r = ball.radius;

    if (dist2 > r * r) return false;

    var dist = Math.sqrt(dist2);
    var pen;

    if (dist < 0.0001) {
      // ball centre inside the box — push out on the shallowest axis
      var px = hx - Math.abs(lx);
      var py = hy - Math.abs(dy);
      var pz = hz - Math.abs(lz);
      if (px <= py && px <= pz) {
        nx = lx >= 0 ? 1 : -1; ny = 0; nz = 0; pen = px + r;
      } else if (py <= pz) {
        nx = 0; ny = dy >= 0 ? 1 : -1; nz = 0; pen = py + r;
      } else {
        nx = 0; ny = 0; nz = lz >= 0 ? 1 : -1; pen = pz + r;
      }
      dist = 0;
    } else {
      nx /= dist; ny /= dist; nz /= dist;
      pen = r - dist;
      if (pen <= 0) return false;
    }

    // local -> world
    var wnx = nx * c + nz * s;
    var wny = ny;
    var wnz = -nx * s + nz * c;

    // separate
    ball.pos.x += wnx * pen;
    ball.pos.y += wny * pen;
    ball.pos.z += wnz * pen;

    // impulse
    var rvx = ball.vel.x - car.vel.x;
    var rvy = ball.vel.y - car.vel.y;
    var rvz = ball.vel.z - car.vel.z;
    var vn = rvx * wnx + rvy * wny + rvz * wnz;

    var e = 0.92;
    var invM = 1 / P.BALL_MASS + 1 / P.CAR_MASS;

    if (vn < 0) {
      var j = (-(1 + e) * vn) / invM;
      ball.vel.x += (j / P.BALL_MASS) * wnx;
      ball.vel.y += (j / P.BALL_MASS) * wny;
      ball.vel.z += (j / P.BALL_MASS) * wnz;

      car.vel.x -= (j / P.CAR_MASS) * wnx * 0.35;
      car.vel.z -= (j / P.CAR_MASS) * wnz * 0.35;

      // extra punch for boost hits and flips
      var bonus = 0;
      if (car.boosting) bonus += 4.5;
      if (car.flipTimer > 0) bonus += 7.0;
      if (bonus > 0) {
        ball.vel.x += wnx * bonus;
        ball.vel.y += wny * bonus;
        ball.vel.z += wnz * bonus;
      }
    }

    // a hit always wakes the ball a little upward so it doesn't stick
    if (ball.pos.y < ball.radius + 0.02 && car.pos.y < ball.radius * 1.6) {
      ball.vel.y = Math.max(ball.vel.y, 1.2);
    }

    var sp = ball.vel.length();
    if (sp > P.BALL_MAX) ball.vel.multiplyScalar(P.BALL_MAX / sp);

    if (vn < 0) car.lastTouch = 0.4;
    return true;
  }

  /* ---------- car vs car ---------- */
  function collideCarCar(a, b) {
    var ra = Math.max(a.hitbox.hx, a.hitbox.hz) * 0.78;
    var rb = Math.max(b.hitbox.hx, b.hitbox.hz) * 0.78;
    var RR = ra + rb;

    var dx = b.pos.x - a.pos.x;
    var dy = b.pos.y - a.pos.y;
    var dz = b.pos.z - a.pos.z;
    if (Math.abs(dy) > (a.hitbox.hy + b.hitbox.hy) * 0.9) return;

    var d2 = dx * dx + dz * dz;
    if (d2 > RR * RR || d2 < 0.000001) return;

    var d = Math.sqrt(d2);
    var nx = dx / d, nz = dz / d;
    var pen = RR - d;

    a.pos.x -= nx * pen * 0.5;
    a.pos.z -= nz * pen * 0.5;
    b.pos.x += nx * pen * 0.5;
    b.pos.z += nz * pen * 0.5;

    var rvx = b.vel.x - a.vel.x;
    var rvz = b.vel.z - a.vel.z;
    var vn = rvx * nx + rvz * nz;
    if (vn >= 0) return;

    var j = (-(1 + 0.35) * vn) / (2 / P.CAR_MASS);
    a.vel.x -= (j / P.CAR_MASS) * nx;
    a.vel.z -= (j / P.CAR_MASS) * nz;
    b.vel.x += (j / P.CAR_MASS) * nx;
    b.vel.z += (j / P.CAR_MASS) * nz;
  }

  /* =========================================================
     WORLD STEP
     ========================================================= */
  function stepWorld(world, dt) {
    var events = [];
    var cars = world.cars;
    var ball = world.ball;
    var walls = world.walls;
    var pads = world.pads;
    var i, j, car;

    for (i = 0; i < cars.length; i++) {
      car = cars[i];
      car._walls = walls;
      if (car.input.jump && !car._jumpHeld && !car.frozen) tryJump(car, car.input);
      car._jumpHeld = !!car.input.jump;
      if (car.frozen) {
        car.vel.set(0, 0, 0);
      } else {
        updateCar(car, car.input, dt, walls);
        collideCarWalls(car);
      }
      if (car.lastTouch > 0) car.lastTouch -= dt;
    }

    updateBall(ball, dt, walls);

    if (!ball.frozen) {
      for (i = 0; i < cars.length; i++) {
        if (cars[i].frozen) continue;
        collideCarBall(cars[i], ball);
      }
      for (i = 0; i < cars.length; i++) {
        for (j = i + 1; j < cars.length; j++) {
          collideCarCar(cars[i], cars[j]);
        }
      }
      collideBallWalls(ball, walls);
    }

    // ---- boost pads ----
    for (i = 0; i < pads.length; i++) {
      var pad = pads[i];
      if (!pad.active) {
        pad.timer -= dt;
        if (pad.timer <= 0) {
          pad.active = true;
          pad.node.visible = true;
          pad.core.visible = true;
        }
        continue;
      }
      for (j = 0; j < cars.length; j++) {
        car = cars[j];
        if (car.frozen) continue;
        var ddx = car.pos.x - pad.x;
        var ddz = car.pos.z - pad.z;
        var range = pad.radius + 1.15;
        if (ddx * ddx + ddz * ddz > range * range) continue;
        if (car.pos.y - car.hitbox.hy > 3.4) continue;
        if (car.boost >= P.BOOST_MAX - 0.5) continue;

        car.boost = Math.min(P.BOOST_MAX, car.boost + pad.value);
        pad.active = false;
        pad.timer = pad.respawn;
        pad.node.visible = false;
        pad.core.visible = false;
        events.push({ type: 'pad', car: car, value: pad.value });
        break;
      }
    }

    // ---- goal ----
    if (!ball.frozen && !world.goalLock) {
      var halfW = A.goalW / 2 - 0.2;
      if (ball.pos.z > A.halfZ + ball.radius * 0.45 &&
          Math.abs(ball.pos.x) < halfW &&
          ball.pos.y < A.goalH) {
        events.push({ type: 'goal', team: 'orange' });
        world.goalLock = true;
      } else if (ball.pos.z < -A.halfZ - ball.radius * 0.45 &&
                 Math.abs(ball.pos.x) < halfW &&
                 ball.pos.y < A.goalH) {
        events.push({ type: 'goal', team: 'blue' });
        world.goalLock = true;
      }
    }

    return events;
  }

  /* =========================================================
     VISUAL SYNC
     ========================================================= */
  function syncCar(car, dt, time) {
    var m = car.mesh;
    m.position.copy(car.pos);

    var pitchVis = car.onGround ? 0 : car.pitch;
    m.rotation.y = car.yaw;
    m.rotation.x = -pitchVis;
    m.rotation.z = 0;

    if (car.flipTimer > 0) {
      var t = 1 - car.flipTimer / 0.45;
      var ang = t * Math.PI * 2;
      if (car.flipKind === 'z') m.rotation.z = ang * car.flipSign;
      else m.rotation.x += ang * car.flipSign;
    }

    // wheels
    var vF = car.vel.x * Math.sin(car.yaw) + car.vel.z * Math.cos(car.yaw);
    car.roll += (vF * (dt || 0)) / Math.max(0.2, car.wheelR);
    for (var i = 0; i < car.wheels.length; i++) {
      var w = car.wheels[i];
      w.node.rotation.x = car.roll;
      w.node.rotation.y = w.front ? car.steerVis * 0.45 : 0;
    }

    // boost flames
    var boosting = car.boosting;
    for (var f = 0; f < car.flames.length; f++) {
      var fl = car.flames[f];
      fl.visible = boosting;
      if (boosting) {
        var pulse = 0.85 + Math.sin((time || 0) * 40 + f * 2.1) * 0.22;
        fl.scale.set(0.75 * pulse, 0.75 * pulse, 1);
      }
    }

    // shadow
    if (car.blob) {
      var h = Math.max(0, car.pos.y - car.hitbox.hy);
      car.blob.position.set(car.pos.x, 0.02, car.pos.z);
      car.blob.rotation.set(-Math.PI / 2, car.yaw, 0);
      var k = 1 + h * 0.03;
      car.blob.scale.set(k, k, 1);
      car.blob.material.opacity = 0.62 / (1 + h * 0.14);
    }

    if (car.light) car.light.intensity = 5 + (car.boosting ? 7 : 0);
  }

  BL.Physics = {
    P: P,
    createBall: createBall,
    createCar: createCar,
    resetBall: resetBall,
    resetCar: resetCar,
    updateCar: updateCar,
    tryJump: tryJump,
    stepWorld: stepWorld,
    syncCar: syncCar,
    collideBallWalls: collideBallWalls
  };

})(window);
