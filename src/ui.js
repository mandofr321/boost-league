/* ===========================================================
   BOOST LEAGUE — menus, garage, matchmaking queue, HUD banners
   =========================================================== */
(function (global) {
  'use strict';

  var BL = global.BL = global.BL || {};

  var UI = {
    el: {},
    selectedCar: 'octane',
    mode: 2,
    difficulty: 'challenger',
    timers: [],
    inMatch: false,
    current: 'menu'
  };

  var SCREENS = ['menu', 'garage', 'play', 'queue', 'controls', 'pause', 'results'];

  function $(id) { return document.getElementById(id); }

  function clearTimers() {
    for (var i = 0; i < UI.timers.length; i++) global.clearTimeout(UI.timers[i]);
    UI.timers.length = 0;
  }

  function later(fn, ms) {
    UI.timers.push(global.setTimeout(fn, ms));
  }

  /* =====================================================
     SCREENS
     ===================================================== */
  UI.gotoScreen = function (name) {
    clearTimers();
    UI.current = name;
    for (var i = 0; i < SCREENS.length; i++) {
      var s = $('screen-' + SCREENS[i]);
      if (s) s.classList.toggle('hidden', SCREENS[i] !== name);
    }
    var hud = $('hud');
    if (hud) hud.classList.add('hidden');
    UI.inMatch = false;

    if (name === 'garage') UI.renderGarage();
    if (name === 'play') UI.renderPlay();
    var mn = $('menu-car-name');
    if (mn) mn.textContent = BL.getCar(UI.selectedCar).name;
  };

  UI.enterMatch = function (game) {
    clearTimers();
    for (var i = 0; i < SCREENS.length; i++) {
      var s = $('screen-' + SCREENS[i]);
      if (s) s.classList.add('hidden');
    }
    var hud = $('hud');
    if (hud) hud.classList.remove('hidden');
    UI.inMatch = true;
    UI.current = 'match';
    var gb = $('goal-banner');
    if (gb) gb.classList.add('hidden');
    var feed = $('killfeed');
    if (feed) feed.innerHTML = '';
    game.updateHudScore();
  };

  UI.togglePause = function () {
    var game = BL.Game;
    if (!UI.inMatch) return;
    if (game.state === 'paused') {
      game.resume();
      $('screen-pause').classList.add('hidden');
    } else {
      if (game.pause()) $('screen-pause').classList.remove('hidden');
    }
  };

  UI.toggleCam = function () {
    BL.Game.toggleBallCam();
  };

  /* =====================================================
     GARAGE
     ===================================================== */
  UI.renderGarage = function () {
    var grid = $('car-grid');
    if (!grid) return;
    grid.innerHTML = '';

    BL.CARS.forEach(function (def) {
      var card = document.createElement('div');
      card.className = 'car-card' + (def.id === UI.selectedCar ? ' selected' : '');
      card.style.setProperty('--sw-a', def.swatch[0]);
      card.style.setProperty('--sw-b', def.swatch[1]);
      card.innerHTML =
        '<div class="cc-swatch"></div>' +
        '<div class="cc-name">' + def.name + '</div>' +
        '<div class="cc-box">' +
        def.hitbox.l.toFixed(2) + ' × ' + def.hitbox.w.toFixed(2) + ' × ' + def.hitbox.h.toFixed(2) + ' m' +
        '</div>' +
        (def.id === UI.selectedCar ? '<div class="cc-lock">EQUIPPED</div>' : '');
      card.addEventListener('click', function () {
        UI.selectedCar = def.id;
        UI.renderGarage();
      });
      grid.appendChild(card);
    });

    UI.renderCarDetail();
  };

  UI.renderCarDetail = function () {
    var box = $('car-detail');
    if (!box) return;
    var def = BL.getCar(UI.selectedCar);
    var bars = BL.carStatBars(def);
    var html =
      '<div class="cd-top">' +
        '<div class="cd-name">' + def.name + '</div>' +
        '<div class="cd-tag">' + def.tag + '</div>' +
      '</div>' +
      '<p class="cd-desc">' + def.desc + '</p>';

    bars.forEach(function (b) {
      html += '<div class="stat-row">' +
        '<div class="stat-label">' + b.label + '</div>' +
        '<div class="stat-track"><div class="stat-fill" style="width:' + Math.round(b.v * 100) + '%"></div></div>' +
        '</div>';
    });

    box.innerHTML = html;
  };

  /* =====================================================
     PLAY SETUP
     ===================================================== */
  UI.renderPlay = function () {
    var modeList = $('mode-list');
    if (modeList) {
      modeList.innerHTML = '';
      [1, 2, 3].forEach(function (n) {
        var b = document.createElement('button');
        b.className = 'chip' + (UI.mode === n ? ' selected' : '');
        b.innerHTML = (n + 'v' + n) + '<small>' + (n === 1 ? 'DUEL' : n === 2 ? 'DOUBLES' : 'STANDARD') + '</small>';
        b.addEventListener('click', function () {
          UI.mode = n;
          UI.renderPlay();
        });
        modeList.appendChild(b);
      });
    }

    var tierList = $('difficulty-list');
    if (tierList) {
      tierList.innerHTML = '';
      BL.AI.DIFFICULTIES.forEach(function (d) {
        var b = document.createElement('button');
        b.className = 'tier' + (UI.difficulty === d.id ? ' selected' : '');
        b.style.setProperty('--tier-color', d.color);
        var stars = '';
        for (var i = 0; i < 6; i++) stars += i < d.stars ? '★' : '☆';
        b.innerHTML =
          '<div class="t-name">' + d.name + '</div>' +
          '<div class="t-desc">' + d.desc + '</div>' +
          '<div class="t-stars">' + stars + '</div>';
        b.addEventListener('click', function () {
          UI.difficulty = d.id;
          UI.renderPlay();
        });
        tierList.appendChild(b);
      });
    }

    var mini = $('mini-car-row');
    if (mini) {
      mini.innerHTML = '';
      BL.CARS.forEach(function (def) {
        var b = document.createElement('button');
        b.className = 'chip' + (UI.selectedCar === def.id ? ' selected' : '');
        b.textContent = def.name;
        b.addEventListener('click', function () {
          UI.selectedCar = def.id;
          UI.renderPlay();
        });
        mini.appendChild(b);
      });
    }
  };

  /* =====================================================
     QUEUE
     ===================================================== */
  UI.startQueue = function () {
    var game = BL.Game;
    if (game.world) { game.clearWorld(); game.ball.mesh.visible = false; game.ball.blob.visible = false; }

    UI.gotoScreen('queue');
    clearTimers();

    var total = UI.mode * 2;
    var used = Object.create(null);
    var diff = BL.AI.getDifficulty(UI.difficulty);

    var slots = $('queue-slots');
    slots.innerHTML = '';

    var slotEls = [];
    for (var i = 0; i < total; i++) {
      var d = document.createElement('div');
      d.className = 'slot empty ' + (i < UI.mode ? 'blue-side' : 'orange-side');
      d.innerHTML = '<div class="s-av"></div><div class="s-body"><div class="s-name">…</div><div class="s-rank">waiting</div></div>';
      slots.appendChild(d);
      slotEls.push(d);
    }

    // player occupies slot 0
    slotEls[0].classList.remove('empty');
    slotEls[0].querySelector('.s-name').textContent = 'YOU';
    slotEls[0].querySelector('.s-rank').textContent = BL.getCar(UI.selectedCar).name + ' • ' + (UI.mode === 1 ? 'DUEL' : 'TEAM');
    slotEls[0].style.setProperty('--av-a', '#2ea8ff');
    slotEls[0].style.setProperty('--av-b', '#43f5e9');

    var status = $('queue-status');
    status.classList.remove('found');
    status.textContent = 'SEARCHING FOR MATCH';

    var fill = $('queue-fill');
    fill.style.width = (100 / total) + '%';

    var order = [];
    for (var j = 1; j < total; j++) order.push(j);

    var delay = 420;
    order.forEach(function (idx) {
      delay += 380 + Math.random() * 520;
      later(function () {
        var el = slotEls[idx];
        el.classList.remove('empty');
        var name = BL.AI.pickName(used);
        el.querySelector('.s-name').textContent = name;
        var roll = Math.random();
        var shown = diff;
        if (roll > 0.82) shown = BL.AI.getDifficulty('rookie');
        else if (roll > 0.66) shown = BL.AI.getDifficulty('prospect');
        el.querySelector('.s-rank').textContent = shown.name;
        var pall = [['#ff8a2e', '#ffd08a'], ['#a67cff', '#d9c4ff'], ['#57b6ff', '#a9e7ff'], ['#3fbf8f', '#a8f0d0'], ['#ff6b8a', '#ffc2ce']];
        var p = pall[idx % pall.length];
        el.style.setProperty('--av-a', p[0]);
        el.style.setProperty('--av-b', p[1]);
        fill.style.width = Math.round(((idx + 1) / total) * 100) + '%';
      }, delay);
    });

    later(function () {
      status.classList.add('found');
      status.textContent = 'MATCH FOUND';
      fill.style.width = '100%';
    }, delay + 520);

    later(function () {
      if (UI.current !== 'queue') return;
      game.startMatch({
        mode: UI.mode,
        difficulty: UI.difficulty,
        carId: UI.selectedCar
      });
    }, delay + 1350);
  };

  /* =====================================================
     BANNERS
     ===================================================== */
  UI.showGoal = function (team) {
    var b = $('goal-banner');
    if (!b) return;
    var text = $('goal-banner').querySelector('.goal-text');
    var sub = $('goal-sub');
    var playerTeam = BL.Game.player ? BL.Game.player.team : 'blue';

    text.textContent = team === playerTeam ? 'GOAL!' : 'CONCEDED';
    sub.textContent = team.toUpperCase() + ' SCORES';
    b.style.setProperty('--glow', team === 'blue' ? 'rgba(46,168,255,0.95)' : 'rgba(255,138,46,0.95)');
    text.style.color = team === 'blue' ? '#d8efff' : '#ffe6d3';
    b.classList.remove('hidden');
    b.style.animation = 'none';
    void b.offsetWidth;
    b.style.animation = '';

    UI.feed(BL.AI.quickChat(team === playerTeam ? 'goal' : 'conceded'));

    global.clearTimeout(UI._goalTimer);
    UI._goalTimer = global.setTimeout(function () {
      b.classList.add('hidden');
    }, 2600);
  };

  UI.onOvertime = function () {
    UI.feed('OVERTIME — next goal wins');
  };

  UI.feed = function (text) {
    var feed = $('killfeed');
    if (!feed) return;
    var d = document.createElement('div');
    d.textContent = text;
    feed.appendChild(d);
    global.setTimeout(function () {
      if (d.parentNode) d.parentNode.removeChild(d);
    }, 3600);
    while (feed.children.length > 4) feed.removeChild(feed.firstChild);
  };

  UI.pulseBoost = function () {
    var f = $('boost-fill');
    if (!f) return;
    f.style.filter = 'brightness(2.4)';
    global.clearTimeout(UI._boostTimer);
    UI._boostTimer = global.setTimeout(function () {
      f.style.filter = '';
    }, 160);
  };

  UI.showResults = function (score, overtime) {
    var game = BL.Game;
    var playerTeam = game.player ? game.player.team : 'blue';
    var mine = score[playerTeam];
    var theirs = score[playerTeam === 'blue' ? 'orange' : 'blue'];

    $('result-blue').textContent = score.blue;
    $('result-orange').textContent = score.orange;

    var title = $('result-title');
    title.classList.remove('win', 'lose');
    if (mine > theirs) {
      title.textContent = 'VICTORY';
      title.classList.add('win');
    } else if (mine < theirs) {
      title.textContent = 'DEFEAT';
      title.classList.add('lose');
    } else {
      title.textContent = 'DRAW';
    }

    var sub = $('result-sub');
    sub.textContent = (overtime ? 'OVERTIME • ' : '') +
      BL.AI.getDifficulty(UI.difficulty).name + ' • ' +
      (UI.mode + 'v' + UI.mode) + ' • ' + BL.getCar(UI.selectedCar).name;

    $('screen-results').classList.remove('hidden');
    $('hud').classList.add('hidden');
  };

  /* =====================================================
     WIRING
     ===================================================== */
  UI.init = function () {
    document.addEventListener('click', function (e) {
      var t = e.target;
      while (t && t !== document.body) {
        if (t.dataset && t.dataset.action) {
          UI.handle(t.dataset.action);
          return;
        }
        t = t.parentNode;
      }
    });
    UI.gotoScreen('menu');
  };

  UI.handle = function (action) {
    var game = BL.Game;
    switch (action) {
      case 'goto-menu':
        $('screen-pause').classList.add('hidden');
        $('screen-results').classList.add('hidden');
        game.quitToMenu();
        break;
      case 'goto-play':
        UI.gotoScreen('play');
        break;
      case 'goto-garage':
        UI.gotoScreen('garage');
        break;
      case 'goto-controls':
        UI.gotoScreen('controls');
        break;
      case 'search':
        UI.startQueue();
        break;
      case 'cancel-queue':
        clearTimers();
        UI.gotoScreen('play');
        break;
      case 'resume':
        $('screen-pause').classList.add('hidden');
        game.resume();
        break;
      case 'toggle-cam':
        game.toggleBallCam();
        break;
      case 'quit-match':
        $('screen-pause').classList.add('hidden');
        $('screen-results').classList.add('hidden');
        game.quitToMenu();
        break;
      case 'rematch':
        $('screen-results').classList.add('hidden');
        game.rematch();
        break;
    }
  };

  BL.UI = UI;

})(window);
