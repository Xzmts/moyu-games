/**
 * games/whack/game.js - 打地鼠（DOM 渲染）
 *
 * 规则：3x3 洞口；地鼠随机冒出停留 0.8-1.2s 后缩回；点冒出的 +1 消失；
 * 点空洞或已缩回 = 失误 +1；3 失误或 60s 到结束（取先到者）；
 * 金地鼠 10% 概率 +5；失误不扣分只累计；tap 地鼠。
 */

import { GameBase } from '../../assets/js/core/GameBase.js';
import Utils from '../../assets/js/core/Utils.js';
import { getGame } from '../../assets/js/data/games.js';

const meta = getGame('whack');

const CSS = [
  '.whack-layer{position:absolute;inset:0;display:flex;flex-direction:column;',
  'background:linear-gradient(180deg,#8ed0ff 0%,#d9f2ff 34%,#7bbd55 34%,#4c9136 100%);',
  'font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;user-select:none;',
  '-webkit-user-select:none;touch-action:manipulation;overflow:hidden;}',
  '.whack-hud{display:flex;justify-content:space-around;align-items:center;',
  'padding:10px 8px 6px;color:#fff;font-size:13px;text-shadow:0 1px 2px rgba(0,0,0,.35);}',
  '.whack-hud b{font-size:19px;display:block;line-height:1.2;}',
  '.whack-miss{letter-spacing:2px;color:#ffd43b;font-size:17px;}',
  '.whack-board{flex:1;display:flex;align-items:center;justify-content:center;padding:0 12px;}',
  '.whack-grid{width:100%;max-width:330px;aspect-ratio:1/1;display:grid;',
  'grid-template-columns:repeat(3,1fr);grid-template-rows:repeat(3,1fr);gap:8px;}',
  '.whack-hole{position:relative;border-radius:50%;overflow:hidden;',
  'background:radial-gradient(ellipse at 50% 32%,#3a2415 0%,#5b3a22 55%,#7d5736 100%);',
  'box-shadow:inset 0 6px 10px rgba(0,0,0,.55),0 2px 0 rgba(255,255,255,.12);',
  'cursor:pointer;-webkit-tap-highlight-color:transparent;}',
  '.whack-mole{position:absolute;left:16%;right:16%;bottom:0;height:76%;border-radius:48% 48% 30% 30%;',
  'background:radial-gradient(circle at 40% 30%,#c69768,#8a5a34 70%);',
  'transform:translateY(105%);transition:transform .11s ease-out;',
  'box-shadow:0 -3px 8px rgba(0,0,0,.25);}',
  '.whack-hole.up .whack-mole{transform:translateY(0);}',
  '.whack-hole.gold .whack-mole{background:radial-gradient(circle at 40% 30%,#ffe680,#e6a417 70%);}',
  '.whack-face{position:absolute;left:0;right:0;top:26%;height:34%;}',
  '.whack-eye{position:absolute;width:13%;height:13%;min-width:4px;min-height:4px;border-radius:50%;',
  'background:#2b1b10;top:10%;}',
  '.whack-eye.l{left:26%;}.whack-eye.r{right:26%;}',
  '.whack-nose{position:absolute;left:44%;top:48%;width:12%;height:9%;border-radius:50%;background:#f0a0a0;}',
  '.whack-pop .whack-mole{background:#fff3bf!important;}',
  '.whack-bad{animation:whackBad .25s ease-out;}',
  '@keyframes whackBad{0%,100%{transform:translateX(0)}25%{transform:translateX(-5px)}75%{transform:translateX(5px)}}',
  '.whack-foot{padding:0 12px 12px;color:#fff;text-align:center;font-size:12px;',
  'text-shadow:0 1px 2px rgba(0,0,0,.4);line-height:1.5;}'
].join('');

class WhackGame extends GameBase {
  constructor() {
    // DOM 渲染游戏不传 canvas
    super({ id: meta.id, canvas: null, width: meta.width, height: meta.height });

    var stage = document.querySelector('.game-stage');
    if (!stage) stage = document.body;

    this._layer = document.createElement('div');
    this._layer.setAttribute('data-dom-layer', '');
    this._layer.className = 'whack-layer';
    var style = document.createElement('style');
    style.textContent = CSS;
    this._layer.appendChild(style);
    this._layer.insertAdjacentHTML('beforeend', CSS_TEMPLATE());
    stage.appendChild(this._layer);

    this._timeEl = this._layer.querySelector('[data-time]');
    this._scoreEl = this._layer.querySelector('[data-score2]');
    this._missEl = this._layer.querySelector('[data-miss]');

    this._holes = [];
    var nodes = this._layer.querySelectorAll('.whack-hole');
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      var hole = {
        el: node,
        active: false,
        golden: false,
        remain: 0
      };
      this._holes.push(hole);
      (function (self, h) {
        h.el.addEventListener('pointerdown', function (e) {
          if (e && e.preventDefault) e.preventDefault();
          self._hit(h);
        });
      })(this, hole);
    }

    this.init();
  }

  init() {
    this.score = 0;
    this._misses = 0;
    this._timeLeft = 60;
    this._spawnDelay = 0.4;
    this._activeHole = null;
    for (var i = 0; i < this._holes.length; i++) {
      this._holes[i].active = false;
      this._holes[i].golden = false;
      this._holes[i].remain = 0;
      this._holes[i].el.classList.remove('up', 'gold', 'whack-pop', 'whack-bad');
    }
    this.bridge.setScore(0);
    this._updateHud();
  }

  _updateHud() {
    if (this._timeEl) this._timeEl.textContent = String(Math.ceil(this._timeLeft));
    if (this._scoreEl) this._scoreEl.textContent = String(this.score);
    if (this._missEl) {
      var s = '';
      for (var i = 0; i < 3; i++) s += i < this._misses ? 'X' : 'O';
      this._missEl.textContent = s;
    }
  }

  _hit(hole) {
    if (this.state !== 'running') return;
    if (hole.active) {
      var pts = hole.golden ? 5 : 1;
      this.score += pts;
      this.bridge.setScore(this.score);
      hole.el.classList.add('whack-pop');
      this._hideHole(hole);
      var self = this;
      setTimeout(function () { hole.el.classList.remove('whack-pop'); }, 120);
      this._spawnDelay = Utils.rand(0.16, 0.4);
      this._updateHud();
    } else {
      this._misses++;
      hole.el.classList.remove('whack-bad');
      void hole.el.offsetWidth;
      hole.el.classList.add('whack-bad');
      this._updateHud();
      if (this._misses >= 3) this.gameOver(this.score);
    }
  }

  _hideHole(hole) {
    hole.active = false;
    hole.golden = false;
    hole.remain = 0;
    hole.el.classList.remove('up', 'gold');
    if (this._activeHole === hole) this._activeHole = null;
  }

  update(dt) {
    if (this.state !== 'running') return;
    var s = dt / 1000;

    this._timeLeft -= s;
    if (this._timeLeft <= 0) {
      this._timeLeft = 0;
      this._updateHud();
      this.gameOver(this.score);
      return;
    }
    this._updateHud();

    if (this._activeHole) {
      var h = this._activeHole;
      h.remain -= s;
      if (h.remain <= 0) {
        this._hideHole(h);
        this._spawnDelay = Utils.rand(0.2, 0.55);
      }
      return;
    }

    this._spawnDelay -= s;
    if (this._spawnDelay <= 0) {
      var idx = Utils.randInt(0, this._holes.length - 1);
      var hole = this._holes[idx];
      hole.active = true;
      hole.golden = Math.random() < 0.1;
      hole.remain = Utils.rand(0.8, 1.2);
      hole.el.classList.toggle('gold', hole.golden);
      hole.el.classList.add('up');
      this._activeHole = hole;
    }
  }

  render(alpha) {
    // DOM 渲染，无需 canvas 绘制
  }
}

// 结构模板与样式分离，避免每次 init 重建 DOM
function CSS_TEMPLATE() {
  var holes = '';
  for (var i = 0; i < 9; i++) {
    holes += '<div class="whack-hole"><div class="whack-mole">' +
      '<div class="whack-face"><span class="whack-eye l"></span>' +
      '<span class="whack-eye r"></span><span class="whack-nose"></span></div>' +
      '</div></div>';
  }
  return '<div class="whack-hud">' +
    '<div>时间<b data-time>60</b></div>' +
    '<div>得分<b data-score2>0</b></div>' +
    '<div>失误<div class="whack-miss" data-miss>OOO</div></div>' +
    '</div>' +
    '<div class="whack-board"><div class="whack-grid">' + holes + '</div></div>' +
    '<div class="whack-foot">地鼠冒头就点 · 普通 +1 · 金地鼠 +5<br>点空或点到已缩回 = 失误 +1 · 3 次失误或 60 秒结束</div>';
}

const game = new WhackGame();
export default game;
