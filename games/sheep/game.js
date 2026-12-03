/**
 * games/sheep/game.js - 羊了个羊
 *
 * DOM 渲染，3 关。多层错位堆叠卡牌，只有最上层（未被遮挡）可点；
 * 点击入底部 7 格槽，槽中 3 个相同图案自动消除。
 * 所有图案为 emoji，无外部图片。关卡只在内存中串联（advanceLevel）。
 */

import { GameBase } from '../../assets/js/core/GameBase.js';
import Utils from '../../assets/js/core/Utils.js';
import { getGame } from '../../assets/js/data/games.js';

const meta = getGame('sheep');

const CARD_W = 56;
const CARD_H = 56;
const SLOT_X0 = 12;
const SLOT_Y = 562;
const SLOT_STEP = 48;

const ICONS = [
  '🐑', '🐺', '🌿', '🍀', '🐐', '🥕', '🌻', '🍎',
  '🐄', '🌽', '🍃', '🐖', '🥬', '🍐', '🐔'
];

const LEVELS = [
  { layers: 3, per: 6, cols: 4, kinds: 6 },
  { layers: 4, per: 9, cols: 5, kinds: 12 },
  { layers: 5, per: 9, cols: 5, kinds: 15 }
];

class SheepGame extends GameBase {
  constructor() {
    // DOM 渲染：不传 canvas，由外壳提供 .game-stage
    super({ id: meta.id, width: meta.width, height: meta.height });

    this._buildUI();

    // start() 不调用 init()，构造时自行初始化
    this.init();
  }

  // ---------------------------------------------------------------- UI

  _buildUI() {
    var stage = document.querySelector('.game-stage');
    if (!stage) return;
    this.stage = stage;

    var ui = document.createElement('div');
    ui.setAttribute('data-dom-layer', '');
    ui.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:5;';

    // 固定 360x640 逻辑画布，按舞台实际宽度整体缩放，坐标换算保持精确
    var inner = document.createElement('div');
    inner.style.cssText = [
      'position:absolute', 'left:0', 'top:0', 'width:360px', 'height:640px',
      'transform-origin:top left', 'pointer-events:none'
    ].join(';');
    ui.appendChild(inner);

    var board = document.createElement('div');
    board.style.cssText = 'position:absolute;inset:0;pointer-events:none;';
    inner.appendChild(board);

    var slotBar = document.createElement('div');
    slotBar.style.cssText = [
      'position:absolute', 'left:6px', 'top:546px', 'width:348px', 'height:84px',
      'border-radius:14px', 'background:rgba(18,34,26,.92)',
      'border:1px solid rgba(255,255,255,.12)'
    ].join(';');
    inner.appendChild(slotBar);

    var slotEls = [];
    for (var i = 0; i < 7; i++) {
      var box = document.createElement('div');
      box.style.cssText = [
        'position:absolute', 'left:' + (SLOT_X0 + i * SLOT_STEP) + 'px',
        'top:' + (SLOT_Y - 4) + 'px', 'width:52px', 'height:52px',
        'border-radius:10px', 'border:1px dashed rgba(255,255,255,.22)',
        'box-sizing:border-box'
      ].join(';');
      inner.appendChild(box);
      slotEls.push(box);
    }

    var notice = document.createElement('div');
    notice.style.cssText = [
      'position:absolute', 'left:50%', 'top:70px', 'transform:translateX(-50%)',
      'padding:9px 20px', 'border-radius:12px', 'background:rgba(12,28,20,.9)',
      'color:#eaffd6', 'font-size:20px', 'font-weight:700', 'letter-spacing:2px',
      'white-space:nowrap', 'opacity:0', 'transition:opacity .2s', 'z-index:9999'
    ].join(';');
    inner.appendChild(notice);

    var tip = document.createElement('div');
    tip.style.cssText = [
      'position:absolute', 'left:0', 'right:0', 'top:14px', 'text-align:center',
      'color:rgba(255,255,255,.78)', 'font-size:12px', 'letter-spacing:1px'
    ].join(';');
    inner.appendChild(tip);

    var loading = document.createElement('div');
    loading.textContent = '牌堆生成中...';
    loading.style.cssText = [
      'position:absolute', 'inset:0', 'display:flex', 'align-items:center',
      'justify-content:center', 'background:linear-gradient(160deg,#173d2a,#0d2418)',
      'color:#bfe0bd', 'font-size:14px', 'letter-spacing:2px', 'z-index:10000'
    ].join(';');
    inner.appendChild(loading);

    stage.appendChild(ui);
    this._inner = inner;
    this._board = board;
    this._noticeEl = notice;
    this._tipEl = tip;
    this._loadingEl = loading;
    this._slotEls = slotEls;

    this._resize = () => {
      var rect = stage.getBoundingClientRect();
      var s = (rect.width || 360) / 360;
      inner.style.transform = 'scale(' + s + ')';
    };
    this._resize();
    window.addEventListener('resize', this._resize);
    if (typeof ResizeObserver !== 'undefined') {
      this._ro = new ResizeObserver(this._resize);
      this._ro.observe(stage);
    }
  }

  _toast(text, ms) {
    if (!this._noticeEl) return;
    this._noticeEl.textContent = text;
    this._noticeEl.style.opacity = text ? '1' : '0';
    this.toastTime = text ? (ms || 1100) : 0;
  }

  // ---------------------------------------------------------------- 生命周期

  init() {
    this.score = 0;
    this.level = 1;
    this._buildLevel(1);
    if (this._loadingEl) this._loadingEl.style.display = 'none';
    this.bridge.setScore(0);
  }

  // 基类 advanceLevel() 传入即将进入的关号 n（从 2 开始），只重置本关实体
  loadLevel(n) {
    this._buildLevel(n);
    if (this._loadingEl) this._loadingEl.style.display = 'none';
  }

  _buildLevel(n) {
    var cfg = LEVELS[Math.min(n, LEVELS.length) - 1];
    this.cards = [];
    this.slots = [];
    this.dying = [];
    this.ended = false;
    this.clearTimer = 0;
    this.toastTime = 0;

    // 清理上一关残留卡牌
    if (this._board) this._board.innerHTML = '';

    // 每种图案恰好 3 张，保证理论上可解
    var deck = [];
    for (var k = 0; k < cfg.kinds; k++) {
      for (var q = 0; q < 3; q++) deck.push(k);
    }
    deck = this._shuffle(deck);

    var idx = 0;
    var totalWidth = (cfg.cols - 1) * 66 + CARD_W;
    var baseX = (360 - totalWidth) / 2;
    var rows = Math.ceil(cfg.per / cfg.cols);

    for (var layer = 0; layer < cfg.layers; layer++) {
      for (var j = 0; j < cfg.per; j++) {
        var col = j % cfg.cols;
        var row = Math.floor(j / cfg.cols);
        // 层间错位：上层相对下层右移/下移，形成真实遮挡
        var ox = (layer % 2) * 26 + Math.floor(layer / 2) * 8;
        var oy = layer * 30;
        var x = baseX + col * 66 + ox;
        var y = 96 + row * 64 + oy;
        x = Utils.clamp(x, 6, 360 - CARD_W - 6);
        y = Utils.clamp(y, 44, 530 - CARD_H);
        this._makeCard(deck[idx++], x, y, layer * 100 + j);
      }
    }

    if (this._tipEl) {
      this._tipEl.textContent = n === 1
        ? '点最上层的牌，凑齐 3 张相同图案'
        : '障碍重重，小心槽位满 7 格';
    }
    this._refreshHints();
    this._toast('第 ' + n + ' 关', 1000);
  }

  _shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Utils.randInt(0, i);
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  _makeCard(iconIdx, x, y, z) {
    var self = this;
    var el = document.createElement('div');
    var rot = Utils.rand(-5, 5);
    var card = {
      icon: iconIdx,
      x: x,
      y: y,
      z: z,
      el: el,
      onBoard: true
    };

    el.style.cssText = [
      'position:absolute', 'left:' + x + 'px', 'top:' + y + 'px',
      'width:' + CARD_W + 'px', 'height:' + CARD_H + 'px',
      'box-sizing:border-box', 'border-radius:9px',
      'border:2px solid rgba(255,255,255,.8)',
      'background:linear-gradient(160deg,#fffdf2,#dfe9c8)',
      'box-shadow:0 3px 0 rgba(0,0,0,.28), 0 5px 9px rgba(0,0,0,.3)',
      'display:flex', 'align-items:center', 'justify-content:center',
      'font-size:30px', 'line-height:1', 'cursor:pointer',
      'pointer-events:auto', 'touch-action:manipulation',
      'user-select:none', '-webkit-user-select:none',
      'transition:left .22s ease, top .22s ease, transform .22s ease, opacity .2s ease',
      'transform:rotate(' + rot.toFixed(1) + 'deg)'
    ].join(';');
    el.textContent = ICONS[iconIdx % ICONS.length];

    el.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      self._tapCard(card);
    });

    this._board.appendChild(el);
    this.cards.push(card);
    return card;
  }

  // 只有没有更高 z 的卡牌遮挡它时才可点
  _isTop(card) {
    var a = { x: card.x + 3, y: card.y + 3, w: CARD_W - 6, h: CARD_H - 6 };
    for (var i = 0; i < this.cards.length; i++) {
      var other = this.cards[i];
      if (other === card || !other.onBoard || other.z <= card.z) continue;
      var b = { x: other.x, y: other.y, w: CARD_W, h: CARD_H };
      if (a.x < b.x + b.w && a.x + a.w > b.x &&
          a.y < b.y + b.h && a.y + a.h > b.y) return false;
    }
    return true;
  }

  _refreshHints() {
    for (var i = 0; i < this.cards.length; i++) {
      var c = this.cards[i];
      if (!c.onBoard) continue;
      c.el.style.filter = this._isTop(c) ? 'none' : 'brightness(.62) saturate(.6)';
    }
  }

  _tapCard(card) {
    if (this.state !== 'running' || this.ended || !card.onBoard) return;
    if (!this._isTop(card)) {
      // 被遮挡：轻微抖动提示，不进槽
      card.el.style.transition = 'transform .1s';
      card.el.style.transform = 'translateX(-3px)';
      var self = this;
      window.setTimeout(function () {
        if (card.el && card.onBoard) card.el.style.transform = 'translateX(3px)';
      }, 90);
      window.setTimeout(function () {
        if (card.el && card.onBoard) card.el.style.transform = 'rotate(0deg)';
      }, 180);
      return;
    }

    card.onBoard = false;
    var slotIndex = this.slots.length;
    var sx = SLOT_X0 + slotIndex * SLOT_STEP + 2;
    this.slots.push(card);
    card.el.style.left = sx + 'px';
    card.el.style.top = SLOT_Y + 'px';
    card.el.style.transform = 'rotate(0deg) scale(.86)';
    card.el.style.zIndex = String(300 + slotIndex);

    this._resolveSlots();
    this._refreshHints();
    this._checkEnd();
  }

  // 槽中 3 个相同图案自动消除
  _resolveSlots() {
    var counts = {};
    for (var i = 0; i < this.slots.length; i++) {
      var ic = this.slots[i].icon;
      counts[ic] = (counts[ic] || 0) + 1;
    }
    for (var key in counts) {
      if (counts[key] < 3) continue;
      var removed = [];
      for (var j = 0; j < this.slots.length && removed.length < 3; j++) {
        if (this.slots[j].icon === Number(key)) removed.push(this.slots[j]);
      }
      var set = {};
      removed.forEach(function (c) { set[c.el] = true; });
      this.slots = this.slots.filter(function (c) { return !set[c.el]; });

      removed.forEach((c) => {
        c.el.style.transform = 'scale(0)';
        c.el.style.opacity = '0';
        this.dying.push({ el: c.el, t: 220 });
      });
      this._addScore(10);
      this._toast('消除 +10', 700);
      // 重新排列剩余槽位
      this.slots.forEach((c, idx) => {
        c.el.style.left = (SLOT_X0 + idx * SLOT_STEP + 2) + 'px';
      });
      break;
    }
  }

  _checkEnd() {
    var leftOnBoard = 0;
    for (var i = 0; i < this.cards.length; i++) if (this.cards[i].onBoard) leftOnBoard++;

    if (leftOnBoard === 0 && this.slots.length === 0) {
      this.ended = true;
      this._addScore(100);
      this._toast(this.level >= LEVELS.length ? '全部通关 +100' : '过关 +100', 0);
      this.clearTimer = 1200;
      return;
    }

    if (this.slots.length >= 7) {
      this.ended = true;
      this.gameOver(this.score);
    }
  }

  _addScore(n) {
    this.score += n;
    this.bridge.setScore(this.score);
  }

  // ---------------------------------------------------------------- 主循环

  update(dt) {
    if (this.state !== 'running') return;
    if (this.toastTime > 0) {
      this.toastTime -= dt;
      if (this.toastTime <= 0) this._toast('');
    }

    for (var i = this.dying.length - 1; i >= 0; i--) {
      var d = this.dying[i];
      d.t -= dt;
      if (d.t <= 0 && d.el.parentNode) d.el.parentNode.removeChild(d.el);
      if (d.t <= 0) this.dying.splice(i, 1);
    }

    if (this.clearTimer > 0) {
      this.clearTimer -= dt;
      if (this.clearTimer <= 0) {
        if (this.level >= LEVELS.length) this.gameOver(this.score);
        else this.advanceLevel();
      }
    }
  }

  render(alpha) {
    // DOM 游戏无需 canvas 绘制；缩放由 _resize() 维护
  }
}

const game = new SheepGame();
export default game;
