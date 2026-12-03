/**
 * GameShell.js - 游戏页引导器
 * 读 games.js 元数据 -> 构建外壳 -> 动态导入 game.js -> 绑定生命周期与结算。
 * 每个游戏页的 index.html 只需调用 GameShell.mount(id, root)。
 */

import { getGame } from '../data/games.js';
import { Storage } from '../core/Storage.js';
import { components } from './components.js';

// 致命错误兜底：替换整个 root，而不是只改 stage。
// 否则 shellTemplate 里 position:fixed 的 start 遮罩会盖在错误提示上，
// 且因为提前 return 按钮未绑定，用户会卡在"开始游戏"面板点击无反应。
function showFatal(root, title, detail) {
  root.innerHTML =
    '<div class="overlay">' +
      '<div class="overlay-panel">' +
        '<h2 class="overlay-title">' + title + '</h2>' +
        '<p class="overlay-desc">' + detail + '</p>' +
        '<a class="btn btn-primary" href="../../index.html">返回首页</a>' +
      '</div>' +
    '</div>';
}

export const GameShell = {
  async mount(id, root) {
    var meta = getGame(id);
    if (!meta) {
      showFatal(root, '游戏不存在', '这个游戏没有收录，回大厅看看别的吧');
      return;
    }

    Storage.touchRecent(id);

    root.innerHTML = components.shellTemplate(meta);
    var stage = root.querySelector('.game-stage');
    var ratio = meta.width / meta.height;
    stage.style.aspectRatio = meta.width + ' / ' + meta.height;
    // 宽度同时受容器与可用高度约束，保证任意宽高比都不拉伸
    stage.style.width = 'min(100%, calc((100dvh - 140px) * ' + ratio.toFixed(4) + '))';
    if (meta.render === 'dom') {
      var canvas = stage.querySelector('#game-canvas');
      if (canvas) canvas.style.display = 'none';
    }

    var scoreEl = root.querySelector('[data-score]');
    var bestEl = root.querySelector('[data-best]');
    var levelEl = root.querySelector('[data-level-num]');
    var startOverlay = root.querySelector('[data-overlay="start"]');
    var pauseOverlay = root.querySelector('[data-overlay="pause"]');
    var resultOverlay = root.querySelector('[data-overlay="result"]');
    var resultScoreEl = root.querySelector('[data-result-score]');
    var resultBestEl = root.querySelector('[data-result-best]');
    var recordEl = root.querySelector('[data-result-record]');

    var game;
    try {
      // 相对于本模块 assets/js/ui/ -> 站点根需回退三级
      // ?v=2 用于部署后强制刷新浏览器/CDN 缓存（改代码后递增此版本号）
      var mod = await import('../../../games/' + id + '/game.js?v=2');
      game = mod.default;
    } catch (err) {
      showFatal(root, '游戏载入失败', '资源可能尚未就绪，请稍后重试或返回大厅');
      console.error('[GameShell] import failed:', err);
      return;
    }

    if (!game || typeof game.start !== 'function') {
      // 空模块 / 无 default 导出 / 未继承 GameBase 都走这里
      showFatal(root, '这款游戏还在实现中', '先回大厅玩别的吧，马上就来');
      console.error('[GameShell] invalid game module:', id);
      return;
    }

    game.bridge.setConfig(meta);

    var refreshBest = function () {
      if (bestEl) bestEl.textContent = String(game.bridge.getBest());
    };
    refreshBest();

    function show(el) {
      if (el) el.hidden = false;
    }
    function hide(el) {
      if (el) el.hidden = true;
    }

    // 外壳按钮
    var byAction = function (name) {
      return root.querySelector('[data-action="' + name + '"]');
    };
    var startBtn = byAction('start');
    var resumeBtn = byAction('resume');
    var restartBtns = root.querySelectorAll('[data-action="restart"]');
    var homeBtns = root.querySelectorAll('[data-action="home"]');

    if (startBtn) {
      startBtn.addEventListener('click', function () {
        hide(startOverlay);
        game.start();
      });
    }
    if (resumeBtn) {
      resumeBtn.addEventListener('click', function () {
        hide(pauseOverlay);
        game.resume();
      });
    }
    restartBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        hide(pauseOverlay);
        hide(resultOverlay);
        hide(startOverlay);
        if (scoreEl) scoreEl.textContent = '0';
        game.restart();
      });
    });
    homeBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        game.bridge.goHome();
      });
    });

    // 游戏 -> 外壳 回调
    game.bridge.onPause(function () {
      show(pauseOverlay); // 保持暂停态，等待玩家主动点继续
    });

    game.bridge.onLevel(function (level) {
      // 仅多关游戏存在该节点；关卡进度只在内存，不持久化
      if (levelEl) levelEl.textContent = String(level);
    });

    game.bridge.onGameOver(function (info) {
      if (scoreEl) scoreEl.textContent = String(info.score);
      if (resultScoreEl) resultScoreEl.textContent = String(info.score);
      if (resultBestEl) resultBestEl.textContent = String(game.bridge.getBest());
      if (recordEl) recordEl.hidden = !info.isRecord;
      refreshBest();
      show(resultOverlay);
    });

    // 实时得分（游戏调用 bridge.setScore 触发）
    window.addEventListener('moyu_score', function (e) {
      if (!scoreEl || !e.detail || e.detail.id !== id) return;
      scoreEl.textContent = String(e.detail.score);
    });
  }
};

export default GameShell;
