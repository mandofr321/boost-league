/* ===========================================================
   BOOST LEAGUE — procedural texture factory
   Everything is drawn at runtime on a <canvas>, so the game
   has zero external asset dependencies and runs from file://.
   =========================================================== */
(function (global) {
  'use strict';

  var BL = global.BL = global.BL || {};

  var ran = (function () {
    var s = 1337;
    return function () {
      s = (s * 1664525 + 1013904223) % 4294967296;
      return s / 4294967296;
    };
  })();

  function makeCanvas(w, h) {
    var c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  function finish(canvas, opts) {
    opts = opts || {};
    var t = new THREE.CanvasTexture(canvas);
    t.colorSpace = opts.data ? THREE.NoColorSpace : THREE.SRGBColorSpace;
    t.wrapS = opts.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    t.wrapT = opts.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    t.anisotropy = 8;
    if (opts.repeat) t.repeat.set(opts.repeat[0], opts.repeat[1]);
    t.needsUpdate = true;
    return t;
  }

  /* ---------------------------------------------------------
     PITCH  (top-down map of the whole field)
     world x -40..40  ->  canvas x 0..W
     world z -60..60  ->  canvas y 0..H
     --------------------------------------------------------- */
  function buildPitch() {
    var W = 1024, H = 1536;
    var PPM = W / 80;                       // pixels per metre (12.8)
    var c = makeCanvas(W, H);
    var g = c.getContext('2d');

    var mx = function (x) { return (x + 40) * PPM; };
    var mz = function (z) { return (z + 60) * PPM; };
    var m = function (v) { return v * PPM; };

    // --- base ---
    var grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#0a1622');
    grad.addColorStop(0.5, '#0d1c2b');
    grad.addColorStop(1, '#0a1622');
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);

    // --- team side tints ---
    g.fillStyle = 'rgba(255,138,46,0.055)';
    g.fillRect(0, 0, W, H / 2);
    g.fillStyle = 'rgba(46,168,255,0.055)';
    g.fillRect(0, H / 2, W, H / 2);

    // --- fine hex weave ---
    g.save();
    g.strokeStyle = 'rgba(120,200,255,0.045)';
    g.lineWidth = 1;
    var hr = 26, dx = hr * 1.5, dy = Math.sqrt(3) * hr;
    for (var col = -1; col * dx < W + dx; col++) {
      for (var row = -1; row * dy < H + dy; row++) {
        var cx = col * dx;
        var cy = row * dy + (col % 2 ? dy / 2 : 0);
        g.beginPath();
        for (var i = 0; i < 6; i++) {
          var a = Math.PI / 3 * i;
          var px = cx + Math.cos(a) * hr;
          var py = cy + Math.sin(a) * hr;
          if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
        }
        g.closePath();
        g.stroke();
      }
    }
    g.restore();

    // --- grain ---
    g.save();
    for (var n = 0; n < 5200; n++) {
      var gx = ran() * W, gy = ran() * H;
      g.fillStyle = 'rgba(255,255,255,' + (0.012 + ran() * 0.03) + ')';
      g.fillRect(gx, gy, 1 + ran() * 2, 1 + ran() * 2);
    }
    g.restore();

    // --- markings helper ---
    function stroke(w, color, blur, fn) {
      g.save();
      g.strokeStyle = color;
      g.lineWidth = w;
      g.shadowColor = color;
      g.shadowBlur = blur;
      g.lineJoin = 'round';
      fn();
      g.restore();
    }

    var LINE = 'rgba(120,215,255,0.62)';

    // outer boundary (inset from the physical walls)
    stroke(7, LINE, 18, function () {
      g.strokeRect(mx(-37), mz(-57), m(74), m(114));
    });

    // halfway line
    stroke(6, LINE, 16, function () {
      g.beginPath();
      g.moveTo(mx(-37), mz(0));
      g.lineTo(mx(37), mz(0));
      g.stroke();
    });

    // centre circle + spot
    stroke(6, LINE, 16, function () {
      g.beginPath();
      g.arc(mx(0), mz(0), m(10), 0, Math.PI * 2);
      g.stroke();
      g.beginPath();
      g.arc(mx(0), mz(0), m(2.4), 0, Math.PI * 2);
      g.stroke();
    });

    // penalty boxes on both ends
    [1, -1].forEach(function (s) {
      var gz = s * 60;                       // goal line
      var depth = 14;
      stroke(6, LINE, 16, function () {
        g.beginPath();
        g.moveTo(mx(-19), mz(gz));
        g.lineTo(mx(-19), mz(gz - s * depth));
        g.lineTo(mx(19), mz(gz - s * depth));
        g.lineTo(mx(19), mz(gz));
        g.stroke();
      });
      // goal mouth box
      stroke(5, 'rgba(120,215,255,0.4)', 12, function () {
        g.beginPath();
        g.moveTo(mx(-10), mz(gz));
        g.lineTo(mx(-10), mz(gz - s * 5));
        g.lineTo(mx(10), mz(gz - s * 5));
        g.lineTo(mx(10), mz(gz));
        g.stroke();
      });
      // arc
      stroke(4, 'rgba(120,215,255,0.28)', 10, function () {
        g.beginPath();
        g.arc(mx(0), mz(gz - s * (depth + 4)), m(12), 0, Math.PI * 2);
        g.stroke();
      });
    });

    // corner chevrons
    g.save();
    g.strokeStyle = 'rgba(255,138,46,0.5)';
    g.lineWidth = 5;
    g.shadowColor = 'rgba(255,138,46,0.7)';
    g.shadowBlur = 14;
    g.strokeRect(mx(-2.5), mz(-57), m(5), m(4));
    g.strokeRect(mx(-2.5), mz(53), m(5), m(4));
    g.restore();

    // boost-pad scorch rings (visual anchoring for the pickups)
    g.save();
    g.strokeStyle = 'rgba(255,190,80,0.09)';
    g.lineWidth = 2;
    BL_TEXTURE_PADS.forEach(function (p) {
      g.beginPath();
      g.arc(mx(p[0]), mz(p[1]), m(p[2] || 1.4), 0, Math.PI * 2);
      g.stroke();
    });
    g.restore();

    return finish(c, { clamp: true });
  }

  // pad layout is shared with arena.js — declared here first (see arena.js)
  var BL_TEXTURE_PADS = [];

  /* ---------------------------------------------------------
     WALLS
     --------------------------------------------------------- */
  function buildWall() {
    var S = 512;
    var c = makeCanvas(S, S);
    var g = c.getContext('2d');

    var grad = g.createLinearGradient(0, 0, 0, S);
    grad.addColorStop(0, '#16222f');
    grad.addColorStop(0.55, '#101a25');
    grad.addColorStop(1, '#0a1119');
    g.fillStyle = grad;
    g.fillRect(0, 0, S, S);

    // panel seams
    g.strokeStyle = 'rgba(90,160,220,0.16)';
    g.lineWidth = 3;
    for (var i = 0; i <= S; i += 128) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i, S); g.stroke();
      g.beginPath(); g.moveTo(0, i); g.lineTo(S, i); g.stroke();
    }

    // brushed highlights
    for (var y = 0; y < S; y += 4) {
      g.fillStyle = 'rgba(255,255,255,' + (ran() * 0.022) + ')';
      g.fillRect(0, y, S, 1);
    }

    // rivets
    g.fillStyle = 'rgba(150,205,255,0.22)';
    for (var yy = 64; yy < S; yy += 128) {
      for (var xx = 64; xx < S; xx += 128) {
        g.beginPath();
        g.arc(xx, yy, 3.4, 0, Math.PI * 2);
        g.fill();
      }
    }

    // grime gradient at the bottom
    var dirt = g.createLinearGradient(0, S * 0.7, 0, S);
    dirt.addColorStop(0, 'rgba(0,0,0,0)');
    dirt.addColorStop(1, 'rgba(0,0,0,0.55)');
    g.fillStyle = dirt;
    g.fillRect(0, 0, S, S);

    return finish(c);
  }

  /* ---------------------------------------------------------
     BALL
     --------------------------------------------------------- */
  function buildBall() {
    var W = 1024, H = 512;
    var c = makeCanvas(W, H);
    var g = c.getContext('2d');

    g.fillStyle = '#10161f';
    g.fillRect(0, 0, W, H);

    var r = 46, dx = r * 1.5, dy = Math.sqrt(3) * r;
    for (var col = -1; col * dx < W + dx; col++) {
      for (var row = -1; row * dy < H + dy; row++) {
        var cx = col * dx;
        var cy = row * dy + (col % 2 ? dy / 2 : 0);
        var shaded = ((col * 7 + row * 13) % 3 + 3) % 3;
        var fill = shaded === 0 ? '#ffffff' : (shaded === 1 ? '#dfe8f2' : '#c8d4e2');
        g.beginPath();
        for (var i = 0; i < 6; i++) {
          var a = Math.PI / 3 * i;
          var px = cx + Math.cos(a) * (r - 2.5);
          var py = cy + Math.sin(a) * (r - 2.5);
          if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
        }
        g.closePath();
        g.fillStyle = fill;
        g.fill();
        g.strokeStyle = '#1a2432';
        g.lineWidth = 5;
        g.stroke();
      }
    }

    // cyan accent ring around the equator
    g.save();
    g.globalAlpha = 0.85;
    var ring = g.createLinearGradient(0, H / 2 - 26, 0, H / 2 + 26);
    ring.addColorStop(0, 'rgba(67,245,233,0)');
    ring.addColorStop(0.5, 'rgba(67,245,233,0.55)');
    ring.addColorStop(1, 'rgba(67,245,233,0)');
    g.fillStyle = ring;
    g.fillRect(0, H / 2 - 26, W, 52);
    g.restore();

    return finish(c, { clamp: true });
  }

  /* ---------------------------------------------------------
     GOAL NET
     --------------------------------------------------------- */
  function buildNet() {
    var S = 256;
    var c = makeCanvas(S, S);
    var g = c.getContext('2d');
    g.clearRect(0, 0, S, S);
    g.strokeStyle = 'rgba(220,240,255,0.55)';
    g.lineWidth = 2;
    var step = 22;
    for (var i = 0; i <= S; i += step) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i, S); g.stroke();
      g.beginPath(); g.moveTo(0, i); g.lineTo(S, i); g.stroke();
    }
    g.strokeStyle = 'rgba(120,220,255,0.35)';
    g.lineWidth = 4;
    for (var j = 0; j <= S; j += step * 4) {
      g.beginPath(); g.moveTo(j, 0); g.lineTo(j, S); g.stroke();
      g.beginPath(); g.moveTo(0, j); g.lineTo(S, j); g.stroke();
    }
    return finish(c, { repeat: [3, 2] });
  }

  /* ---------------------------------------------------------
     CARBON FIBRE (car lower body / trim)
     --------------------------------------------------------- */
  function buildCarbon() {
    var S = 128;
    var c = makeCanvas(S, S);
    var g = c.getContext('2d');
    g.fillStyle = '#0e131b';
    g.fillRect(0, 0, S, S);
    for (var y = 0; y < S; y += 8) {
      for (var x = 0; x < S; x += 8) {
        var alt = ((x / 8 + y / 8) % 2) === 0;
        g.fillStyle = alt ? '#161d27' : '#0b0f16';
        g.fillRect(x, y, 8, 8);
        g.fillStyle = alt ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.015)';
        g.fillRect(x, y, 8, 2);
      }
    }
    return finish(c);
  }

  /* ---------------------------------------------------------
     RADIAL GLOW (boost pads, particles, blob shadows)
     --------------------------------------------------------- */
  function buildGlow(inner, mid) {
    var S = 128;
    var c = makeCanvas(S, S);
    var g = c.getContext('2d');
    var grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    grad.addColorStop(0, inner);
    grad.addColorStop(0.42, mid);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, S, S);
    return finish(c, { clamp: true });
  }

  function buildPadRing() {
    var S = 128;
    var c = makeCanvas(S, S);
    var g = c.getContext('2d');
    g.clearRect(0, 0, S, S);

    var grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    grad.addColorStop(0, 'rgba(255,240,200,0.95)');
    grad.addColorStop(0.35, 'rgba(255,180,70,0.55)');
    grad.addColorStop(0.75, 'rgba(255,150,40,0.16)');
    grad.addColorStop(1, 'rgba(255,140,30,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, S, S);

    g.strokeStyle = 'rgba(255,215,120,0.9)';
    g.lineWidth = 4;
    g.beginPath();
    for (var i = 0; i < 6; i++) {
      var a = Math.PI / 3 * i + Math.PI / 6;
      var px = S / 2 + Math.cos(a) * (S * 0.36);
      var py = S / 2 + Math.sin(a) * (S * 0.36);
      if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
    }
    g.closePath();
    g.stroke();

    return finish(c, { clamp: true });
  }

  /* ---------------------------------------------------------
     CROWD (stands)
     --------------------------------------------------------- */
  function buildCrowd() {
    var W = 512, H = 128;
    var c = makeCanvas(W, H);
    var g = c.getContext('2d');
    g.fillStyle = '#070b12';
    g.fillRect(0, 0, W, H);

    var palette = ['#2ea8ff', '#ff8a2e', '#43f5e9', '#f2f7ff', '#5b7ea8', '#c94f4f'];
    for (var row = 0; row < 9; row++) {
      var y = 8 + row * 14;
      for (var x = 0; x < W; x += 7) {
        if (ran() < 0.12) continue;
        g.fillStyle = palette[(ran() * palette.length) | 0];
        g.globalAlpha = 0.25 + ran() * 0.6;
        g.beginPath();
        g.arc(x + ran() * 3, y + ran() * 3, 1.6 + ran() * 1.5, 0, Math.PI * 2);
        g.fill();
      }
    }
    g.globalAlpha = 1;

    var fade = g.createLinearGradient(0, 0, 0, H);
    fade.addColorStop(0, 'rgba(7,11,18,0.95)');
    fade.addColorStop(0.35, 'rgba(7,11,18,0.15)');
    fade.addColorStop(1, 'rgba(7,11,18,0.9)');
    g.fillStyle = fade;
    g.fillRect(0, 0, W, H);

    return finish(c);
  }

  /* ---------------------------------------------------------
     BOOST FLAME (sprite)
     --------------------------------------------------------- */
  function buildFlame() {
    var W = 64, H = 64;
    var c = makeCanvas(W, H);
    var g = c.getContext('2d');
    var grad = g.createRadialGradient(W / 2, H * 0.72, 0, W / 2, H * 0.7, H * 0.6);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.28, 'rgba(120,230,255,0.95)');
    grad.addColorStop(0.6, 'rgba(60,150,255,0.5)');
    grad.addColorStop(1, 'rgba(40,90,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
    return finish(c, { clamp: true });
  }

  /* ---------------------------------------------------------
     public
     --------------------------------------------------------- */
  BL.Textures = {
    init: function (pads) {
      BL_TEXTURE_PADS = pads || [];
      this.pitch = buildPitch();
      this.wall = buildWall();
      this.ball = buildBall();
      this.net = buildNet();
      this.carbon = buildCarbon();
      this.glowWhite = buildGlow('rgba(255,255,255,0.95)', 'rgba(255,255,255,0.35)');
      this.glowOrange = buildGlow('rgba(255,200,110,1)', 'rgba(255,150,40,0.5)');
      this.glowBlue = buildGlow('rgba(150,225,255,1)', 'rgba(46,168,255,0.5)');
      this.padRing = buildPadRing();
      this.crowd = buildCrowd();
      this.flame = buildFlame();
      this.shadow = buildGlow('rgba(0,0,0,0.62)', 'rgba(0,0,0,0.24)');
      return this;
    }
  };

})(window);
