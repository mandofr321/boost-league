/* ===========================================================
   BOOST LEAGUE — boot
   =========================================================== */
(function (global) {
  'use strict';

  function fail(msg) {
    var el = document.getElementById('loading');
    if (!el) return;
    el.innerHTML =
      '<div class="loading-inner" style="max-width:520px;text-align:center;line-height:1.7">' +
      '<div style="font-size:28px;color:#ff6a6a;letter-spacing:.2em;font-weight:900">ARENA OFFLINE</div>' +
      '<div style="letter-spacing:.06em;text-transform:none;font-size:13px">' + msg + '</div>' +
      '</div>';
    el.classList.remove('hidden');
  }

  function boot() {
    var canvas = document.getElementById('game-canvas');
    if (!canvas) { fail('The game canvas is missing.'); return; }

    if (typeof THREE === 'undefined') {
      fail('three.js failed to load. Make sure the vendor/three.min.js file is next to index.html.');
      return;
    }

    try {
      // build every texture once, then hand the arena its pad layout
      BL.Textures.init(BL.ARENA_PADS);
      BL.Game.init(canvas);
      BL.UI.init();
    } catch (err) {
      fail('Something went wrong while building the arena: ' + (err && err.message ? err.message : err));
      if (global.console) global.console.error(err);
      return;
    }

    var loading = document.getElementById('loading');
    if (loading) {
      loading.style.transition = 'opacity .45s ease';
      loading.style.opacity = '0';
      global.setTimeout(function () {
        loading.classList.add('hidden');
      }, 460);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

})(window);
