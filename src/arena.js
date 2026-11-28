/* ===========================================================
   BOOST LEAGUE — arena: geometry, collision segments, boost pads
   =========================================================== */
(function (global) {
  'use strict';

  var BL = global.BL = global.BL || {};

  var A = {
    halfX: 40,
    halfZ: 60,
    wallH: 16,
    ceilH: 16,
    goalW: 20,
    goalH: 8.6,
    goalD: 8,
    chamfer: 9
  };
  BL.ARENA = A;

  var CH = A.chamfer;
  var X = A.halfX;
  var Z = A.halfZ;
  var GW = A.goalW / 2;

  /* ---------------------------------------------------------
     BOOST PADS
     --------------------------------------------------------- */
  var BIG_PADS = [
    [-30, 40], [30, 40],
    [-30, 0], [30, 0],
    [-30, -40], [30, -40]
  ];
  var SMALL_PADS = [
    [-14, 50], [14, 50], [-36, 46], [36, 46],
    [-24, 30], [24, 30], [-36, 16], [36, 16],
    [-14, 8], [14, 8], [-14, -8], [14, -8],
    [-36, -16], [36, -16], [-24, -30], [24, -30],
    [-36, -46], [36, -46], [-14, -50], [14, -50]
  ];

  BL.ARENA_PADS = SMALL_PADS.map(function (p) {
    return [p[0], p[1], 1.5];
  }).concat(BIG_PADS.map(function (p) {
    return [p[0], p[1], 2.9];
  }));

  /* ---------------------------------------------------------
     COLLISION SEGMENTS (vertical planes, thin)
     Each: { ax, az, bx, bz, y0, y1 }
     --------------------------------------------------------- */
  function buildSegments() {
    var segs = [];
    function seg(ax, az, bx, bz, y0, y1) {
      segs.push({ ax: ax, az: az, bx: bx, bz: bz, y0: y0 == null ? 0 : y0, y1: y1 == null ? A.wallH : y1 });
    }

    // --- perimeter (with goal mouth gaps) ---
    seg(-X + CH, Z, -GW, Z);                 // south, left of goal
    seg(GW, Z, X - CH, Z);                   // south, right of goal
    seg(X - CH, Z, X, Z - CH);               // SE chamfer
    seg(X, Z - CH, X, -Z + CH);              // east
    seg(X, -Z + CH, X - CH, -Z);             // NE chamfer
    seg(X - CH, -Z, GW, -Z);                 // north, right of goal
    seg(-GW, -Z, -X + CH, -Z);               // north, left of goal
    seg(-X + CH, -Z, -X, -Z + CH);           // NW chamfer
    seg(-X, -Z + CH, -X, Z - CH);            // west
    seg(-X, Z - CH, -X + CH, Z);             // SW chamfer

    // --- panels above each goal mouth (crossbars) ---
    seg(-GW, Z, GW, Z, A.goalH, A.wallH);
    seg(-GW, -Z, GW, -Z, A.goalH, A.wallH);

    // --- goal boxes ---
    [1, -1].forEach(function (s) {
      var z0 = s * Z;
      var z1 = s * (Z + A.goalD);
      seg(-GW, z0, -GW, z1, 0, A.goalH);     // left post wall
      seg(GW, z0, GW, z1, 0, A.goalH);       // right post wall
      seg(-GW, z1, GW, z1, 0, A.goalH);      // back of net
    });

    return segs;
  }

  /* ---------------------------------------------------------
     MATHS FOR WALL MESHES
     --------------------------------------------------------- */
  function scaledPlane(w, h, su, sv) {
    var geo = new THREE.PlaneGeometry(w, h, 1, 1);
    var uv = geo.attributes.uv;
    for (var i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
    }
    uv.needsUpdate = true;
    return geo;
  }

  function wallAngle(ax, az, bx, bz) {
    return Math.atan2(-(bz - az), bx - ax);
  }

  /* ---------------------------------------------------------
     BUILD
     --------------------------------------------------------- */
  function buildArena(scene) {
    var group = new THREE.Group();
    scene.add(group);

    var T = BL.Textures;

    /* ---------------- floor ---------------- */
    var floorGeo = new THREE.PlaneGeometry(A.halfX * 2, A.halfZ * 2);
    var floorMat = new THREE.MeshStandardMaterial({
      map: T.pitch,
      roughness: 0.86,
      metalness: 0.12,
      color: 0xffffff
    });
    var floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    group.add(floor);

    // dark apron outside the walls so there is never a visible void
    var apronMat = new THREE.MeshStandardMaterial({ color: 0x05080e, roughness: 0.95, metalness: 0.05 });
    var apron = new THREE.Mesh(new THREE.PlaneGeometry(320, 320), apronMat);
    apron.rotation.x = -Math.PI / 2;
    apron.position.y = -0.35;
    group.add(apron);

    /* ---------------- wall panels ---------------- */
    var wallMat = new THREE.MeshStandardMaterial({
      map: T.wall,
      color: 0xd6e4f0,
      metalness: 0.28,
      roughness: 0.5,
      side: THREE.DoubleSide
    });
    var trimMat = new THREE.MeshStandardMaterial({
      color: 0x59d2ff, emissive: 0x2ea8ff, emissiveIntensity: 1.9,
      metalness: 0.4, roughness: 0.3
    });
    var trimMatHot = new THREE.MeshStandardMaterial({
      color: 0xffb15c, emissive: 0xff8a2e, emissiveIntensity: 1.9,
      metalness: 0.4, roughness: 0.3
    });

    var rim = [];
    var wallSegs = [];

    function wallPanel(ax, az, bx, bz, y0, y1, mat, trimMatRef, texScale) {
      var dx = bx - ax, dz = bz - az;
      var len = Math.sqrt(dx * dx + dz * dz);
      var h = y1 - y0;
      if (len < 0.01 || h < 0.01) return;
      var geo = scaledPlane(len, h, len / (texScale || 8), h / (texScale || 8));
      var mesh = new THREE.Mesh(geo, mat);
      mesh.position.set((ax + bx) / 2, y0 + h / 2, (az + bz) / 2);
      mesh.rotation.y = wallAngle(ax, az, bx, bz);
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      group.add(mesh);

      if (trimMatRef) {
        var tg = new THREE.BoxGeometry(len * 0.995, 0.30, 0.34);
        var tm = new THREE.Mesh(tg, trimMatRef);
        tm.position.set((ax + bx) / 2, y1 - 1.15, (az + bz) / 2);
        tm.rotation.y = mesh.rotation.y;
        group.add(tm);

        var tg2 = new THREE.BoxGeometry(len * 0.995, 0.14, 0.26);
        var tm2 = new THREE.Mesh(tg2, trimMatRef);
        tm2.position.set((ax + bx) / 2, y0 + 0.45, (az + bz) / 2);
        tm2.rotation.y = mesh.rotation.y;
        group.add(tm2);

        rim.push(tm, tm2);
      }
    }

    // perimeter panels, matching the collision segments exactly
    var perim = [
      [-X + CH, Z, -GW, Z, 0, A.wallH],
      [GW, Z, X - CH, Z, 0, A.wallH],
      [X - CH, Z, X, Z - CH, 0, A.wallH],
      [X, Z - CH, X, -Z + CH, 0, A.wallH],
      [X, -Z + CH, X - CH, -Z, 0, A.wallH],
      [X - CH, -Z, GW, -Z, 0, A.wallH],
      [-GW, -Z, -X + CH, -Z, 0, A.wallH],
      [-X + CH, -Z, -X, -Z + CH, 0, A.wallH],
      [-X, -Z + CH, -X, Z - CH, 0, A.wallH],
      [-X, Z - CH, -X + CH, Z, 0, A.wallH]
    ];
    perim.forEach(function (p) {
      wallPanel(p[0], p[1], p[2], p[3], p[4], p[5], wallMat, trimMat, 8);
      wallSegs.push({ ax: p[0], az: p[1], bx: p[2], bz: p[3], y0: p[4], y1: p[5] });
    });

    // panels above each goal mouth
    [[-GW, Z, GW, Z], [-GW, -Z, GW, -Z]].forEach(function (p) {
      wallPanel(p[0], p[1], p[2], p[3], A.goalH, A.wallH, wallMat, null, 8);
      wallSegs.push({ ax: p[0], az: p[1], bx: p[2], bz: p[3], y0: A.goalH, y1: A.wallH });
    });

    // goal box walls
    [1, -1].forEach(function (s) {
      var z0 = s * Z, z1 = s * (Z + A.goalD);
      var tm = s > 0 ? trimMat : trimMatHot;
      wallPanel(-GW, z0, -GW, z1, 0, A.goalH, wallMat, null, 8);
      wallPanel(GW, z0, GW, z1, 0, A.goalH, wallMat, null, 8);
      wallPanel(-GW, z1, GW, z1, 0, A.goalH, wallMat, null, 8);
      wallSegs.push({ ax: -GW, az: z0, bx: -GW, bz: z1, y0: 0, y1: A.goalH });
      wallSegs.push({ ax: GW, az: z0, bx: GW, bz: z1, y0: 0, y1: A.goalH });
      wallSegs.push({ ax: -GW, az: z1, bx: GW, bz: z1, y0: 0, y1: A.goalH });
    });

    /* ---------------- goals (net + frame) ---------------- */
    var netMat = new THREE.MeshBasicMaterial({
      map: T.net,
      transparent: true,
      opacity: 0.62,
      side: THREE.DoubleSide,
      depthWrite: false
    });

    function buildGoal(sign, hex) {
      var z0 = sign * Z;
      var z1 = sign * (Z + A.goalD);
      var midZ = (z0 + z1) / 2;
      var frameMat = new THREE.MeshStandardMaterial({
        color: hex, emissive: hex, emissiveIntensity: 2.2, metalness: 0.5, roughness: 0.25
      });

      // net surfaces
      var back = new THREE.Mesh(new THREE.PlaneGeometry(A.goalW, A.goalH), netMat);
      back.position.set(0, A.goalH / 2, z1);
      group.add(back);

      [-1, 1].forEach(function (sx) {
        var side = new THREE.Mesh(new THREE.PlaneGeometry(A.goalD, A.goalH), netMat);
        side.position.set(sx * GW, A.goalH / 2, midZ);
        side.rotation.y = Math.PI / 2;
        group.add(side);
      });

      var roof = new THREE.Mesh(new THREE.PlaneGeometry(A.goalW, A.goalD), netMat);
      roof.position.set(0, A.goalH, midZ);
      roof.rotation.x = -Math.PI / 2;
      group.add(roof);

      // frame
      var postGeo = new THREE.BoxGeometry(0.42, A.goalH, 0.42);
      [-1, 1].forEach(function (sx) {
        var post = new THREE.Mesh(postGeo, frameMat);
        post.position.set(sx * GW, A.goalH / 2, z0);
        group.add(post);
      });
      var bar = new THREE.Mesh(new THREE.BoxGeometry(A.goalW + 0.42, 0.42, 0.42), frameMat);
      bar.position.set(0, A.goalH, z0);
      group.add(bar);

      // goal line glow
      var line = new THREE.Mesh(
        new THREE.PlaneGeometry(A.goalW, 0.55),
        new THREE.MeshBasicMaterial({
          map: T.glowWhite, color: hex, transparent: true,
          opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false
        })
      );
      line.rotation.x = -Math.PI / 2;
      line.position.set(0, 0.02, z0);
      group.add(line);

      return { sign: sign, z0: z0, z1: z1, hex: hex };
    }

    var goals = [
      buildGoal(1, 0x2ea8ff),    // south goal — defended by BLUE
      buildGoal(-1, 0xff8a2e)    // north goal — defended by ORANGE
    ];

    /* ---------------- stands ---------------- */
    T.crowd.repeat.set(7, 1);
    var crowdMat = new THREE.MeshStandardMaterial({
      map: T.crowd, color: 0x8fa3b8, roughness: 0.95, metalness: 0.0, side: THREE.DoubleSide
    });
    var standMat = new THREE.MeshStandardMaterial({ color: 0x070c14, roughness: 0.9, metalness: 0.1 });

    function stand(x, z, w, d, rotY) {
      var g = new THREE.Group();
      g.position.set(x, 0, z);
      g.rotation.y = rotY;
      var base = new THREE.Mesh(new THREE.BoxGeometry(w, A.wallH + 6, d), standMat);
      base.position.y = (A.wallH + 6) / 2;
      base.rotation.x = -0.06;
      g.add(base);
      var crowd = new THREE.Mesh(
        new THREE.PlaneGeometry(w * 0.98, A.wallH + 3),
        crowdMat
      );
      crowd.position.set(0, (A.wallH + 6) / 2, d / 2 + 0.06);
      crowd.rotation.x = 0.10;
      g.add(crowd);
      group.add(g);
    }

    stand(0, Z + 18, 118, 4, Math.PI);
    stand(0, -Z - 18, 118, 4, 0);
    stand(X + 16, 0, 148, 4, -Math.PI / 2);
    stand(-X - 16, 0, 148, 4, Math.PI / 2);

    /* ---------------- boost pads ---------------- */
    var pads = [];

    function addPad(x, z, big) {
      var r = big ? 2.9 : 1.5;
      var pg = new THREE.Group();
      pg.position.set(x, 0.03, z);

      var discGeo = new THREE.CircleGeometry(r, 6);
      var disc = new THREE.Mesh(discGeo, new THREE.MeshBasicMaterial({
        map: T.padRing,
        color: big ? 0xffd27a : 0xffb347,
        transparent: true,
        opacity: big ? 0.95 : 0.7,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      }));
      disc.rotation.x = -Math.PI / 2;
      disc.rotation.z = Math.PI / 6;
      pg.add(disc);

      var halo = new THREE.Mesh(discGeo, new THREE.MeshBasicMaterial({
        map: T.glowOrange,
        color: 0xffc266,
        transparent: true,
        opacity: 0.35,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      }));
      halo.rotation.x = -Math.PI / 2;
      halo.rotation.z = Math.PI / 6;
      halo.scale.setScalar(big ? 1.7 : 1.35);
      pg.add(halo);

      // hover core
      var core = new THREE.Mesh(
        new THREE.SphereGeometry(big ? 0.55 : 0.32, 12, 8),
        new THREE.MeshBasicMaterial({ color: 0xffe1a8, transparent: true, opacity: 0.9 })
      );
      core.position.y = big ? 1.0 : 0.55;
      pg.add(core);

      group.add(pg);

      pads.push({
        x: x, z: z, big: big, radius: r,
        value: big ? 100 : 12,
        respawn: big ? 10 : 4,
        node: pg,
        disc: disc,
        halo: halo,
        core: core,
        active: true,
        timer: 0,
        phase: Math.random() * Math.PI * 2
      });
    }

    SMALL_PADS.forEach(function (p) { addPad(p[0], p[1], false); });
    BIG_PADS.forEach(function (p) { addPad(p[0], p[1], true); });

    /* ---------------- kickoff marks ---------------- */
    var markMat = new THREE.MeshBasicMaterial({
      color: 0x9fe4ff, transparent: true, opacity: 0.18,
      blending: THREE.AdditiveBlending, depthWrite: false
    });
    var mark = new THREE.Mesh(new THREE.CircleGeometry(3.2, 32), markMat);
    mark.rotation.x = -Math.PI / 2;
    mark.position.y = 0.015;
    group.add(mark);

    return {
      group: group,
      walls: wallSegs,
      pads: pads,
      goals: goals,
      trim: rim,
      kickoffMark: mark
    };
  }

  /* ---------------------------------------------------------
     KICKOFF FORMATION
     slot 0 = the closest position to the ball
     --------------------------------------------------------- */
  function kickoffPositions(teamSize) {
    var all = [
      { x: 0, z: 34 },
      { x: -17, z: 48 },
      { x: 17, z: 48 }
    ];
    return all.slice(0, Math.max(1, Math.min(3, teamSize)));
  }

  BL.buildArena = buildArena;
  BL.kickoffPositions = kickoffPositions;
  BL.buildSegments = buildSegments;

})(window);
