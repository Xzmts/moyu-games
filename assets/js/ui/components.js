/**
 * components.js - 轻量 DOM 模板与事件绑定辅助
 * 无框架，用字符串模板 + 事件委托。
 */

function escapeHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[c];
  });
}

function el(tag, cls, html) {
  var node = document.createElement(tag);
  if (cls) node.className = cls;
  if (html !== undefined) node.innerHTML = html;
  return node;
}

// 事件委托：在 root 上监听，匹配 selector 的后代触发 cb(e, matchedEl)
function on(root, selector, type, cb) {
  root.addEventListener(type, function (e) {
    var target = e.target && e.target.closest ? e.target.closest(selector) : null;
    if (target && root.contains(target)) cb.call(target, e, target);
  });
}

// 首页游戏卡片
function gameCard(meta, modifiers) {
  var mod = modifiers ? ' ' + modifiers : '';
  var search = (meta.name + ' ' + meta.id + ' ' + meta.tags.join(' ') + ' ' + meta.catName).toLowerCase();
  return (
    '<a class="card-game' + mod + '" href="' + escapeHtml(meta.path) + '"' +
    ' data-id="' + escapeHtml(meta.id) + '"' +
    ' data-cat="' + escapeHtml(meta.category) + '"' +
    ' data-search="' + escapeHtml(search) + '">' +
      '<span class="card-game-icon" style="--accent:' + escapeHtml(meta.accent) + '">' +
        '<img src="' + escapeHtml(meta.icon) + '" alt="" loading="lazy">' +
      '</span>' +
      '<span class="card-game-body">' +
        '<strong class="card-game-name">' + escapeHtml(meta.name) + '</strong>' +
        '<span class="card-game-best" data-best-for="' + escapeHtml(meta.id) + '">最高 0</span>' +
      '</span>' +
      '<span class="tag tag-cat tag-cat-' + escapeHtml(meta.category) + '">' + escapeHtml(meta.catName) + '</span>' +
    '</a>'
  );
}

// 游戏页外壳骨架
function shellTemplate(meta) {
  var multiLevel = (meta.levels || 1) > 1;
  return (
    '<header class="game-topbar">' +
      '<button class="hud-btn" data-action="home" aria-label="返回首页">返回</button>' +
      '<div class="hud-title">' + escapeHtml(meta.name) + '</div>' +
      (multiLevel ? '<span class="hud-level">第 <b data-level-num>1</b> 关</span>' : '') +
      '<div class="hud-scores">' +
        '<span class="hud-score">得分 <b data-score>0</b></span>' +
        '<span class="hud-best">最高 <b data-best>0</b></span>' +
      '</div>' +
    '</header>' +
    '<main class="game-main">' +
      '<div class="game-stage">' +
        '<canvas id="game-canvas" class="game-canvas"></canvas>' +
      '</div>' +
    '</main>' +
    '<div class="overlay overlay-start" data-overlay="start">' +
      '<div class="overlay-panel">' +
        '<h2 class="overlay-title">' + escapeHtml(meta.name) + '</h2>' +
        '<p class="overlay-desc">' + escapeHtml(meta.desc || '') + '</p>' +
        '<button class="btn btn-primary" data-action="start">开始游戏</button>' +
      '</div>' +
    '</div>' +
    '<div class="overlay overlay-pause" data-overlay="pause" hidden>' +
      '<div class="overlay-panel">' +
        '<h2 class="overlay-title">已暂停</h2>' +
        '<p class="overlay-desc">切到后台会自动暂停，点继续接着玩</p>' +
        '<button class="btn btn-primary" data-action="resume">继续</button>' +
        '<button class="btn" data-action="restart">重开</button>' +
        '<button class="btn btn-ghost" data-action="home">返回首页</button>' +
      '</div>' +
    '</div>' +
    '<div class="overlay overlay-result" data-overlay="result" hidden>' +
      '<div class="overlay-panel">' +
        '<h2 class="overlay-title">游戏结束</h2>' +
        '<p class="overlay-desc">本局得分 <b data-result-score>0</b></p>' +
        '<p class="overlay-record" data-result-record hidden>新纪录！</p>' +
        '<p class="overlay-desc">历史最高 <b data-result-best>0</b></p>' +
        '<button class="btn btn-primary" data-action="restart">再玩一次</button>' +
        '<button class="btn btn-ghost" data-action="home">返回首页</button>' +
      '</div>' +
    '</div>'
  );
}

export const components = {
  escapeHtml: escapeHtml,
  el: el,
  on: on,
  gameCard: gameCard,
  shellTemplate: shellTemplate
};

export default components;
