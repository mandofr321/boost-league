/* ===========================================================
   BOOST LEAGUE — car chassis definitions + mesh builders
   Each chassis has a real hitbox used by the physics.
   =========================================================== */
(function (global) {
  'use strict';

  var BL = global.BL = global.BL || {};

  var TEAM_COLORS = {
    blue:   { key: 'blue',   hex: 0x2ea8ff, css: '#2ea8ff', dark: 0x0d4d8a, name: 'BLUE' },
    orange: { key: 'orange', hex: 0xff8a2e, css: '#ff8a2e', dark: 0x8a3f0d, name: 'ORANGE' }
  };

  /* ---------------------------------------------------------
     CHASSIS TABLE
     hitbox = { w, h, l }  full extents in metres
     --------------------------------------------------------- */
  var CARS = [
    {
      id: 'octane',
      name: 'Octane',
      tag: 'ALL-ROUNDER',
      desc: 'The default. Its box is balanced in every direction, so it is forgiving on the ground and predictable in the air.',
      hitbox: { w: 2.00, h: 1.10, l: 3.60 },
      stats: { speed: 1.00, accel: 1.00, handling: 1.00, boost: 1.00 },
      swatch: ['#2ea8ff', '#43f5e9'],
      shape: { cabinH: 0.46, cabinL: 0.44, cabinZ: -0.04, spoiler: 0.5, wheelR: 0.38, nose: 0.9, roofRack: 0 },
      detail: { stripe: 0xe8f7ff }
    },
    {
      id: 'dominus',
      name: 'Dominus',
      tag: 'STRIKER',
      desc: 'Long and low. The extended nose hits the ball earlier in a fifty-fifty, but the shallow box is easier to flick over.',
      hitbox: { w: 2.15, h: 0.95, l: 4.25 },
      stats: { speed: 1.03, accel: 0.98, handling: 0.96, boost: 1.00 },
      swatch: ['#48b0ff', '#a9e7ff'],
      shape: { cabinH: 0.40, cabinL: 0.38, cabinZ: -0.10, spoiler: 0.7, wheelR: 0.34, nose: 0.7, roofRack: 0 },
      detail: { stripe: 0xfff2c4 }
    },
    {
      id: 'tumbler',
      name: 'Tumbler',
      tag: 'BRAWLER',
      desc: 'The widest box in the league. Amazing for blocking and demos, terrible for tight dribbles.',
      hitbox: { w: 2.45, h: 0.82, l: 4.75 },
      stats: { speed: 1.05, accel: 0.94, handling: 0.90, boost: 1.08 },
      swatch: ['#1f6fd0', '#7fd4ff'],
      shape: { cabinH: 0.34, cabinL: 0.30, cabinZ: -0.16, spoiler: 0.9, wheelR: 0.40, nose: 0.5, roofRack: 0 },
      detail: { stripe: 0xd9f0ff }
    },
    {
      id: 'mercenary',
      name: 'Mercenary',
      tag: 'BRUISER',
      desc: 'A tall van with a huge vertical box. It wins almost every aerial challenge and can body-block the ball on the wall.',
      hitbox: { w: 2.25, h: 1.55, l: 3.95 },
      stats: { speed: 0.95, accel: 1.04, handling: 0.92, boost: 1.12 },
      swatch: ['#2f8f6f', '#8ef0c4'],
      shape: { cabinH: 0.66, cabinL: 0.62, cabinZ: 0.00, spoiler: 0.2, wheelR: 0.40, nose: 0.95, roofRack: 1 },
      detail: { stripe: 0xffe9a8 }
    },
    {
      id: 'scarab',
      name: 'Scarab',
      tag: 'AGILE',
      desc: 'Tiny and twitchy. The short wheelbase turns on a coin, at the cost of range and the weakest reach in the air.',
      hitbox: { w: 1.85, h: 1.20, l: 3.15 },
      stats: { speed: 0.98, accel: 1.09, handling: 1.12, boost: 0.92 },
      swatch: ['#7a4bff', '#c7a5ff'],
      shape: { cabinH: 0.52, cabinL: 0.50, cabinZ: -0.02, spoiler: 0.35, wheelR: 0.36, nose: 1.0, roofRack: 0 },
      detail: { stripe: 0xede6ff }
    },
    {
      id: 'breakout',
      name: 'Breakout',
      tag: 'FINESSE',
      desc: 'Flat and long, with the lowest centre of mass. Superb ground control and a very clean, predictable touch.',
      hitbox: { w: 1.95, h: 0.88, l: 4.05 },
      stats: { speed: 1.02, accel: 1.00, handling: 1.03, boost: 1.00 },
      swatch: ['#e0632f', '#ffc27a'],
      shape: { cabinH: 0.36, cabinL: 0.34, cabinZ: -0.12, spoiler: 0.85, wheelR: 0.32, nose: 0.75, roofRack: 0 },
      detail: { stripe: 0xfff0d8 }
    }
  ];

  function getCar(id) {
    for (var i = 0; i < CARS.length; i++) if (CARS[i].id === id) return CARS[i];
    return CARS[0];
  }

  /* ---------------------------------------------------------
     MESH BUILDER
     Origin = centre of the hitbox. Nose points to +Z.
     --------------------------------------------------------- */
  var sharedGeo = {};

  function boxGeo(w, h, d) {
    var key = 'b' + w.toFixed(3) + '_' + h.toFixed(3) + '_' + d.toFixed(3);
    if (!sharedGeo[key]) sharedGeo[key] = new THREE.BoxGeometry(w, h, d);
    return sharedGeo[key];
  }
  function cylGeo(r, h, seg) {
    var key = 'c' + r.toFixed(3) + '_' + h.toFixed(3) + '_' + seg;
    if (!sharedGeo[key]) sharedGeo[key] = new THREE.CylinderGeometry(r, r, h, seg);
    return sharedGeo[key];
  }

  function paint(hex, metalness, roughness) {
    return new THREE.MeshStandardMaterial({
      color: hex,
      metalness: metalness == null ? 0.55 : metalness,
      roughness: roughness == null ? 0.34 : roughness
    });
  }

  function buildCarMesh(def, team) {
    var teamDef = TEAM_COLORS[team] || TEAM_COLORS.blue;
    var hit = def.hitbox;
    var sh = def.shape;
    var W = hit.w, H = hit.h, L = hit.l;

    var group = new THREE.Group();
    var wheels = [];
    var flames = [];

    // ---- materials ----
    var bodyColor = new THREE.Color(teamDef.hex);
    bodyColor.offsetHSL(0, 0, team === 'blue' ? 0.02 : 0.0);
    var bodyMat = paint(bodyColor.getHex(), 0.35, 0.30);
    var accentMat = paint(def.detail.stripe, 0.25, 0.42);
    var carbonMat = new THREE.MeshStandardMaterial({
      color: 0xffffff, map: BL.Textures.carbon, metalness: 0.35, roughness: 0.62
    });
    var glassMat = new THREE.MeshStandardMaterial({
      color: 0x0a1520, metalness: 0.95, roughness: 0.08, transparent: true, opacity: 0.92
    });
    var tireMat = new THREE.MeshStandardMaterial({ color: 0x0b0e13, metalness: 0.2, roughness: 0.9 });
    var rimMat = new THREE.MeshStandardMaterial({ color: 0x9fb6cc, metalness: 0.8, roughness: 0.3 });
    var rimGlowMat = new THREE.MeshStandardMaterial({
      color: teamDef.hex, emissive: teamDef.hex, emissiveIntensity: 1.5, metalness: 0.6, roughness: 0.3
    });
    var headMat = new THREE.MeshStandardMaterial({
      color: 0xffffff, emissive: 0xfff0c0, emissiveIntensity: 2.4, roughness: 0.2
    });
    var tailMat = new THREE.MeshStandardMaterial({
      color: 0x330000, emissive: 0xff2a2a, emissiveIntensity: 2.0, roughness: 0.3
    });
    var nozzleMat = new THREE.MeshStandardMaterial({ color: 0x2b3440, metalness: 0.95, roughness: 0.3 });

    function add(geo, mat, x, y, z, rx, ry, rz) {
      var mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      if (rx) mesh.rotation.x = rx;
      if (ry) mesh.rotation.y = ry;
      if (rz) mesh.rotation.z = rz;
      // Only the two shell pieces cast (see the chassis and shell below):
      // the rest is covered by the soft blob shadow the car already drags
      // along, and a shadow pass over thirty small meshes per car is the
      // single most expensive thing in the frame.
      mesh.receiveShadow = true;
      group.add(mesh);
      return mesh;
    }

    var bottom = -H / 2;
    var chassisH = H * 0.42;
    var chassisY = bottom + chassisH / 2 + H * 0.06;

    // ---- main chassis (carbon) ----
    add(boxGeo(W * 0.94, chassisH, L * 0.94), carbonMat, 0, chassisY, 0).castShadow = true;

    // ---- painted shell ----
    var shellH = H * 0.30;
    var shellY = bottom + H * 0.34 + shellH / 2;
    add(boxGeo(W * 0.98, shellH, L * 0.80), bodyMat, 0, shellY, sh.cabinZ * L * 0.3).castShadow = true;

    // nose wedge
    var noseL = L * 0.22 * sh.nose;
    add(boxGeo(W * 0.80, shellH * 0.78, noseL), bodyMat, 0, shellY - H * 0.045, L * 0.34 + noseL * 0.25);
    add(boxGeo(W * 0.62, shellH * 0.42, noseL * 0.7), accentMat, 0, shellY - H * 0.02, L * 0.38 + noseL * 0.18);

    // splitter
    add(boxGeo(W * 0.86, H * 0.06, L * 0.10), carbonMat, 0, bottom + H * 0.05, L * 0.43);

    // ---- cabin ----
    var cabinH = H * sh.cabinH;
    var cabinL = L * sh.cabinL;
    var cabinY = bottom + H * 0.52 + cabinH / 2;
    var cabinZ = sh.cabinZ * L;
    add(boxGeo(W * 0.68, cabinH, cabinL), bodyMat, 0, cabinY, cabinZ);
    // windscreen
    add(boxGeo(W * 0.60, cabinH * 0.78, cabinL * 0.30), glassMat, 0, cabinY + cabinH * 0.06, cabinZ + cabinL * 0.42);
    // side glass
    add(boxGeo(W * 0.70, cabinH * 0.52, cabinL * 0.62), glassMat, 0, cabinY + cabinH * 0.10, cabinZ);
    // roof
    add(boxGeo(W * 0.62, H * 0.06, cabinL * 0.86), bodyMat, 0, cabinY + cabinH / 2, cabinZ);

    // roof rack (van)
    if (sh.roofRack) {
      add(boxGeo(W * 0.52, H * 0.05, cabinL * 0.7), carbonMat, 0, cabinY + cabinH / 2 + H * 0.08, cabinZ);
      add(boxGeo(W * 0.06, H * 0.09, cabinL * 0.7), accentMat, -W * 0.24, cabinY + cabinH / 2 + H * 0.05, cabinZ);
      add(boxGeo(W * 0.06, H * 0.09, cabinL * 0.7), accentMat, W * 0.24, cabinY + cabinH / 2 + H * 0.05, cabinZ);
    }

    // ---- spoiler ----
    if (sh.spoiler > 0.2) {
      var spY = bottom + H * 0.44 + H * 0.16 * sh.spoiler;
      var spZ = -L * 0.40;
      add(boxGeo(W * 0.92, H * 0.055, L * 0.11), bodyMat, 0, spY, spZ);
      add(boxGeo(W * 0.06, H * 0.16 * sh.spoiler, L * 0.07), carbonMat, -W * 0.35, spY - H * 0.08, spZ + L * 0.02);
      add(boxGeo(W * 0.06, H * 0.16 * sh.spoiler, L * 0.07), carbonMat, W * 0.35, spY - H * 0.08, spZ + L * 0.02);
    }

    // ---- side skirts / accent stripes ----
    add(boxGeo(W * 0.015, H * 0.07, L * 0.60), accentMat, W * 0.49, shellY - H * 0.02, -L * 0.02);
    add(boxGeo(W * 0.015, H * 0.07, L * 0.60), accentMat, -W * 0.49, shellY - H * 0.02, -L * 0.02);

    // ---- lights ----
    add(boxGeo(W * 0.20, H * 0.07, L * 0.03), headMat, -W * 0.28, shellY + H * 0.02, L * 0.46);
    add(boxGeo(W * 0.20, H * 0.07, L * 0.03), headMat, W * 0.28, shellY + H * 0.02, L * 0.46);
    add(boxGeo(W * 0.26, H * 0.06, L * 0.02), tailMat, -W * 0.26, shellY + H * 0.01, -L * 0.47);
    add(boxGeo(W * 0.26, H * 0.06, L * 0.02), tailMat, W * 0.26, shellY + H * 0.01, -L * 0.47);

    // ---- wheels ----
    var wr = Math.min(sh.wheelR, H * 0.40);
    var ww = W * 0.15;
    var wx = W * 0.44;
    var wz = L * 0.31;
    var wy = bottom + wr;
    var wheelGeo = cylGeo(wr, ww, 14);
    var rimGeo = cylGeo(wr * 0.58, ww * 1.04, 12);

    [-1, 1].forEach(function (sx) {
      [-1, 1].forEach(function (sz) {
        var wg = new THREE.Group();
        wg.position.set(sx * wx, wy, sz * wz);
        var tire = new THREE.Mesh(wheelGeo, tireMat);
        tire.rotation.z = Math.PI / 2;
        wg.add(tire);
        var rim = new THREE.Mesh(rimGeo, rimMat);
        rim.rotation.z = Math.PI / 2;
        wg.add(rim);
        var hub = new THREE.Mesh(cylGeo(wr * 0.20, ww * 1.10, 8), rimGlowMat);
        hub.rotation.z = Math.PI / 2;
        wg.add(hub);
        group.add(wg);
        wheels.push({ node: wg, front: sz > 0, side: sx });
      });
    });

    // ---- exhausts + boost flames ----
    var nozzleGeo = cylGeo(W * 0.075, L * 0.07, 10);
    [-1, 1].forEach(function (sx) {
      var nz = new THREE.Mesh(nozzleGeo, nozzleMat);
      nz.position.set(sx * W * 0.22, shellY - H * 0.06, -L * 0.47);
      nz.rotation.x = Math.PI / 2;
      group.add(nz);

      var sprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: BL.Textures.flame,
        color: teamDef.hex,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        transparent: true,
        opacity: 0.95
      }));
      sprite.position.set(sx * W * 0.22, shellY - H * 0.06, -L * 0.52);
      sprite.scale.set(0.9, 0.9, 0.9);
      sprite.visible = false;
      group.add(sprite);
      flames.push(sprite);
    });

    // ---- soft blob shadow ----
    var blob = new THREE.Mesh(
      new THREE.PlaneGeometry(W * 1.9, L * 1.35),
      new THREE.MeshBasicMaterial({
        map: BL.Textures.shadow,
        transparent: true,
        depthWrite: false,
        blending: THREE.NormalBlending,
        opacity: 0.55
      })
    );
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = bottom - 0.02;
    blob.renderOrder = 1;
    group.add(blob);

    // No PointLight per car: a point light is evaluated in the shader of
    // every lit fragment in the scene, not just the ones near the car, and
    // the emissive hubs, headlights and taillights already read as glow.

    group.userData = {
      wheels: wheels,
      flames: flames,
      def: def,
      team: teamDef.key,
      bodyMat: bodyMat,
      blob: blob
    };

    return group;
  }

  /* ---------------------------------------------------------
     stat bars for the garage UI (0..1)
     --------------------------------------------------------- */
  function statBars(def) {
    var s = def.stats;
    return [
      { label: 'Top speed', v: (s.speed - 0.90) / 0.18 },
      { label: 'Accel', v: (s.accel - 0.90) / 0.22 },
      { label: 'Handling', v: (s.handling - 0.85) / 0.30 },
      { label: 'Boost', v: (s.boost - 0.88) / 0.26 },
      { label: 'Size', v: (def.hitbox.l * def.hitbox.w) / (4.75 * 2.45) }
    ].map(function (b) {
      return { label: b.label, v: Math.max(0.08, Math.min(1, b.v)) };
    });
  }

  BL.CARS = CARS;
  BL.TEAM_COLORS = TEAM_COLORS;
  BL.getCar = getCar;
  BL.buildCarMesh = buildCarMesh;
  BL.carStatBars = statBars;

})(window);
