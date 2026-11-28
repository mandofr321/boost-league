/* ===========================================================
   BOOST LEAGUE — bot brains
   Six labelled skill tiers. Each tier is slower to react,
   aims worse, boosts less and flies less than the next.
   =========================================================== */
(function (global) {
  'use strict';

  var BL = global.BL = global.BL || {};

  var DIFFICULTIES = [
    {
      id: 'rookie', name: 'Rookie', color: '#7ad46f', stars: 1,
      desc: 'Barely knows the controls. Whiffs a lot.',
      reaction: 0.52, speedMul: 0.68, aimError: 9.0, boostUse: 0.06,
      aerial: 0.0, jumpChance: 0.10, aggression: 0.30, defend: 0.35
    },
    {
      id: 'prospect', name: 'Prospect', color: '#5fd0c0', stars: 2,
      desc: 'Finds the ball, forgets the goal.',
      reaction: 0.40, speedMul: 0.80, aimError: 6.0, boostUse: 0.22,
      aerial: 0.10, jumpChance: 0.28, aggression: 0.45, defend: 0.45
    },
    {
      id: 'challenger', name: 'Challenger', color: '#57b6ff', stars: 3,
      desc: 'Solid ground play, shaky in the air.',
      reaction: 0.29, speedMul: 0.89, aimError: 3.8, boostUse: 0.42,
      aerial: 0.30, jumpChance: 0.50, aggression: 0.60, defend: 0.60
    },
    {
      id: 'allstar', name: 'All-Star', color: '#a67cff', stars: 4,
      desc: 'Rotates properly and takes real shots.',
      reaction: 0.21, speedMul: 0.96, aimError: 2.3, boostUse: 0.62,
      aerial: 0.50, jumpChance: 0.70, aggression: 0.75, defend: 0.72
    },
    {
      id: 'champion', name: 'Champion', color: '#ff9b3d', stars: 5,
      desc: 'Reads the bounce before you do.',
      reaction: 0.15, speedMul: 1.00, aimError: 1.3, boostUse: 0.82,
      aerial: 0.75, jumpChance: 0.85, aggression: 0.86, defend: 0.82
    },
    {
      id: 'legend', name: 'Legend', color: '#ff4d6d', stars: 6,
      desc: 'Grand final energy. Aerial threats every ball.',
      reaction: 0.10, speedMul: 1.00, aimError: 0.6, boostUse: 1.00,
      aerial: 0.95, jumpChance: 0.95, aggression: 0.95, defend: 0.9
    }
  ];

  function getDifficulty(id) {
    for (var i = 0; i < DIFFICULTIES.length; i++) if (DIFFICULTIES[i].id === id) return DIFFICULTIES[i];
    return DIFFICULTIES[2];
  }

  var BOT_NAMES = [
    'TurboKnight', 'NitroWolf', 'ApexRogue', 'SonicDrift', 'HexBolt', 'VortexKid',
    'MidnightAce', 'RocketJax', 'SkySplitter', 'IronPilot', 'GoosePrime', 'DeltaWing',
    'ChromeFox', 'RiftRacer', 'NovaStrike', 'BlitzHavoc', 'ZeroGee', 'TitanSpur',
    'PixelFang', 'HaloBurst', 'WraithLane', 'CometChaser', 'FrostByte', 'EchoNine',
    'PulseRider', 'SolarFlare', 'GhostShift', 'NeonKoi', 'StaticSurge', 'OnyxTalon'
  ];

  function pickName(used) {
    for (var tries = 0; tries < 60; tries++) {
      var n = BOT_NAMES[(Math.random() * BOT_NAMES.length) | 0];
      if (!used[n]) { used[n] = true; return n; }
    }
    return 'Bot' + ((Math.random() * 900 + 100) | 0);
  }

  /* ---------------------------------------------------------
     helpers
     --------------------------------------------------------- */
  function wrap(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  function headingError(car, tx, tz) {
    var dx = tx - car.pos.x;
    var dz = tz - car.pos.z;
    return wrap(Math.atan2(dx, dz) - car.yaw);
  }

  /* ---------------------------------------------------------
     create
     --------------------------------------------------------- */
  function createBot(car, difficulty, sign, usedNames) {
    var d = typeof difficulty === 'string' ? getDifficulty(difficulty) : difficulty;
    var brain = {
      car: car,
      d: d,
      sign: sign,                 // +1 defends +z (blue), -1 defends -z (orange)
      target: new THREE.Vector3(0, 0, sign * 30),
      timer: Math.random() * 0.2,
      mode: 'attack',
      jumpCd: 0,
      padWish: null,
      wobble: Math.random() * Math.PI * 2,
      name: usedNames ? pickName(usedNames) : 'Bot',
      panic: 0
    };
    return brain;
  }

  /* ---------------------------------------------------------
     target selection
     --------------------------------------------------------- */
  function decide(brain, world) {
    var car = brain.car;
    var d = brain.d;
    var ball = world.ball;
    var b = ball.pos;

    var ownGoalZ = brain.sign * (BL.ARENA.halfZ - 3);
    var oppGoalZ = -brain.sign * (BL.ARENA.halfZ - 3);

    // direction from the ball toward the opponent goal
    var tox = 0 - b.x;
    var toz = oppGoalZ - b.z;
    var tl = Math.sqrt(tox * tox + toz * toz) || 1;
    tox /= tl; toz /= tl;

    var myDist = Math.sqrt(
      (b.x - car.pos.x) * (b.x - car.pos.x) + (b.z - car.pos.z) * (b.z - car.pos.z)
    );

    // which side of the ball am I on? negative = behind it, ready to strike
    var side = (car.pos.x - b.x) * tox + (car.pos.z - b.z) * toz;

    // who is closest on my team?
    var closest = null, closestDist = 1e9;
    for (var i = 0; i < world.cars.length; i++) {
      var c = world.cars[i];
      if (c.team !== car.team) continue;
      var dd = (b.x - c.pos.x) * (b.x - c.pos.x) + (b.z - c.pos.z) * (b.z - c.pos.z);
      if (dd < closestDist) { closestDist = dd; closest = c; }
    }
    var iAmClosest = (closest === car);

    var ballOnOurHalf = (b.z * brain.sign) > 0;
    var ballThreat = ball.vel.z * brain.sign > 6 && b.z * brain.sign > -10;

    // ---- choose a mode ----
    var mode;
    if (!ballTop()) {
      if (iAmClosest) {
        mode = side < -1.2 ? 'strike' : 'attack';
      } else {
        mode = ballOnOurHalf ? 'defend' : 'support';
      }
      if (!iAmClosest && (ballThreat || (ballOnOurHalf && myDist < 16))) mode = 'defend';
    } else {
      mode = iAmClosest ? 'attack' : 'support';
    }

    function ballTop() { return b.y > 6.5; }

    // ---- defensive override: if the ball is closer to our goal than we are ----
    var ballToOwn = Math.abs(b.z - ownGoalZ);
    var myToOwn = Math.abs(car.pos.z - ownGoalZ);
    if (ballToOwn < 22 && myToOwn > ballToOwn + 6 && Math.random() < d.defend) {
      mode = 'defend';
    }

    brain.mode = mode;

    var err = (Math.random() - 0.5) * d.aimError;

    if (mode === 'defend') {
      // stand between the ball and our own goal
      var gx = 0 - b.x;
      var gz = ownGoalZ - b.z;
      var gl = Math.sqrt(gx * gx + gz * gz) || 1;
      gx /= gl; gz /= gl;
      brain.target.set(
        b.x + gx * 9 + err * 0.6,
        0,
        b.z + gz * 9
      );
    } else if (mode === 'support') {
      var midZ = (b.z + ownGoalZ) * 0.5;
      var lateral = (car.pos.x > b.x ? 1 : -1) * 14;
      brain.target.set(clamp(b.x + lateral, -30, 30), 0, clamp(midZ, -52, 52));
    } else if (mode === 'strike') {
      // already behind the ball: drive through it towards their goal
      brain.target.set(b.x + tox * 5.5, 0, b.z + toz * 5.5);
    } else {
      // attack: get to the far side of the ball first
      var approach = 5.5 + Math.min(5, myDist * 0.16);
      brain.target.set(b.x - tox * approach + err, 0, b.z - toz * approach);
    }

    brain.target.x = clamp(brain.target.x, -34, 34);
    brain.target.z = clamp(brain.target.z, -55, 55);

    // ---- boost pad hunting (only when nothing urgent is happening) ----
    brain.padWish = null;
    if (car.boost < 32 && mode !== 'defend' && myDist > 22) {
      var best = null, bestD = 1e9;
      for (var p = 0; p < world.pads.length; p++) {
        var pad = world.pads[p];
        if (!pad.active || !pad.big) continue;
        var pd = (pad.x - car.pos.x) * (pad.x - car.pos.x) + (pad.z - car.pos.z) * (pad.z - car.pos.z);
        if (pd < bestD && pd < 34 * 34) { bestD = pd; best = pad; }
      }
      if (best && Math.sqrt(bestD) < myDist * 1.15) brain.padWish = best;
    }
  }

  /* ---------------------------------------------------------
     per-step control
     --------------------------------------------------------- */
  function updateBrain(brain, world, dt) {
    var car = brain.car;
    var d = brain.d;
    var ball = world.ball;
    var input = car.input;

    input.throttle = 0;
    input.steer = 0;
    input.jump = false;
    input.boost = false;
    input.slide = false;

    if (car.frozen) return input;

    // ---------------- kickoff ----------------
    if (world.phase === 'kickoff') {
      var kb = headingError(car, ball.pos.x, ball.pos.z);
      input.steer = clamp(kb * 2.4, -1, 1);
      input.throttle = Math.abs(kb) < 1.4 ? 1 : 0.55;
      input.boost = car.boost > 20 && Math.abs(kb) < 0.25 && d.boostUse > 0.2;
      return input;
    }

    brain.timer -= dt;
    if (brain.timer <= 0) {
      brain.timer = d.reaction * (0.72 + Math.random() * 0.6);
      decide(brain, world);
    }
    if (brain.jumpCd > 0) brain.jumpCd -= dt;

    var target = brain.target;
    if (brain.padWish && brain.padWish.active) {
      target = { x: brain.padWish.x, z: brain.padWish.z };
    }

    var err = headingError(car, target.x, target.z);
    var absErr = Math.abs(err);

    input.steer = clamp(err * 2.3, -1, 1);

    if (absErr < 1.25) input.throttle = 1;
    else if (absErr < 2.1) input.throttle = 0.55;
    else input.throttle = 0.35;

    input.throttle *= d.speedMul;

    // ---------------- boost ----------------
    var ballDist = Math.sqrt(
      (ball.pos.x - car.pos.x) * (ball.pos.x - car.pos.x) +
      (ball.pos.z - car.pos.z) * (ball.pos.z - car.pos.z)
    );

    if (car.onGround && car.boost > 12 && absErr < 0.22 && ballDist > 11) {
      if (Math.random() < d.boostUse * 0.6) {
        input.boost = true;
        input.throttle = Math.max(input.throttle, 0.85);
      }
    }
    // kickoff burst
    if (Math.random() < d.boostUse * 0.05 && car.boost > 40 && absErr < 0.15) input.boost = true;

    // ---------------- jumps and aerials ----------------
    var horiz = Math.sqrt(
      (ball.pos.x - car.pos.x) * (ball.pos.x - car.pos.x) +
      (ball.pos.z - car.pos.z) * (ball.pos.z - car.pos.z)
    );
    var ballHigh = ball.pos.y > car.pos.y + 1.8;

    if (brain.jumpCd <= 0 && car.onGround && ballHigh && horiz < 7.5) {
      if (Math.random() < d.aerial * 0.9) {
        input.jump = true;
        brain.jumpCd = 0.9;
      } else if (Math.random() < d.jumpChance * 0.25) {
        input.jump = true;
        brain.jumpCd = 0.7;
      }
    }

    // aerial follow-up: keep boosting toward the ball while airborne
    if (!car.onGround && car.airTime < 1.1 && ball.pos.y > car.pos.y + 0.5 && horiz < 9) {
      if (car.boost > 8) input.boost = true;
      var ae = headingError(car, ball.pos.x, ball.pos.z);
      input.steer = clamp(ae * 2.0, -1, 1);
      if (car.pitch > -0.55) input.throttle = -1;   // nose up
      else input.throttle = 0;
    }

    // ---------------- recovery: stuck facing a wall ----------------
    var spd = Math.sqrt(car.vel.x * car.vel.x + car.vel.z * car.vel.z);
    if (spd < 2.5 && car.onGround && absErr > 2.6) {
      input.throttle = -0.8;
      input.steer = -input.steer;
    }

    return input;
  }

  /* ---------------------------------------------------------
     in-match chat lines (purely cosmetic, keeps the arena alive)
     --------------------------------------------------------- */
  var QUICK_CHAT = {
    goal: ['Nice shot!', 'Calculated.', 'What a save!', 'Siiick!', 'Great pass!'],
    conceded: ['What a save!', 'Sorry!', 'No problem.', 'Defending…'],
    kickoff: ['Let’s go!', 'I got it!', 'All yours.']
  };

  function quickChat(kind) {
    var pool = QUICK_CHAT[kind] || QUICK_CHAT.goal;
    return pool[(Math.random() * pool.length) | 0];
  }

  BL.AI = {
    DIFFICULTIES: DIFFICULTIES,
    getDifficulty: getDifficulty,
    createBot: createBot,
    updateBrain: updateBrain,
    pickName: pickName,
    quickChat: quickChat,
    BOT_NAMES: BOT_NAMES
  };

})(window);
