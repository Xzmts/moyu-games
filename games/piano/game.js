/**
 * games/piano/game.js - 别踩白块（DOM 渲染，无 canvas）
 *
 * 玩法要点：
 * - 4 列格子持续下落，每行恰好 1 个黑块；
 * - 按从下到上的顺序点黑块，每块 +1；
 * - 点白块、或黑块越过底部判定线即结束；
 * - 每正确 20 块下落速度 +10%（第 20、40 块处生效）；
 * - rAF 驱动（Loop 的 render）逐帧写 CSS transform，不用 transition，
 *   与固定步长逻辑严格同步；touch-action:none 防止移动页面滚动。
 */

import { GameBase } from '../../assets/js/core/GameBase.js';
import Utils from '../../assets/js/core/Utils.js';
import { getGame } from '../../assets/js/data/games.js';

const meta = getGame('piano');

const COLS = 4;
const ROW_SLOTS = 8;        // 复用的行槽位数（含屏幕上下缓冲）
const BASE_SPEED = 1.05;    // 每秒下落行数
const STEP_MS = 1000 / 60;

const TILE_STYLE =
  'position:absolute;left:0;top:0;width:25%;height:25%;box-sizing:border-box;' +
  'border:1px solid #d7dee5;background:#ffffff;touch-action:none;cursor:pointer;' +
  'user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;' +
  'will-change:transform;';

class PianoGame extends GameBase {
  constructor() {
    // DOM 渲染类游戏不传 canvas
    super({ id: meta.id, width: meta.width, height: meta.height });

    this._buildDom();
    // GameBase 构造函数不会调用 init()，首次进入必须自行初始化
    this.init();
  }

  _buildDom() {
    var stage = document.querySelector('.game-stage');
    if (!stage) return;

    var layer = document.createElement('div');
    layer.setAttribute('data-dom-layer', '');
    layer.style.cssText =
      'position:absolute;inset:0;overflow:hidden;touch-action:none;background:#f7f9fb;' +
      'user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;';
    this.domLayer = layer;

    this.rows = [];
    this.tiles = [];
    for (var r = 0; r < ROW_SLOTS; r++) {
      var cells = [];
      for (var c = 0; c < COLS; c++) {
        var tile = document.createElement('div');
        tile.style.cssText = TILE_STYLE;
        tile.addEventListener('pointerdown', this._onTile.bind(this, r, c));
        layer.appendChild(tile);
        cells.push(tile);
      }
      this.tiles.push(cells);
      this.rows.push({ slot: r, idx: r, col: 0 });
    }

    // 底部判定线：位于第 4 行顶部
    var line = document.createElement('div');
    line.style.cssText =
      'position:absolute;left:0;top:75%;width:100%;height:2px;' +
      'background:rgba(61,220,151,0.75);pointer-events:none;z-index:2;';
    layer.appendChild(line);

    // 点击反馈光斑对象池
    this.flashes = [];
    for (var f = 0; f < 10; f++) {
      var fl = document.createElement('div');
      fl.style.cssText =
        'position:absolute;left:0;top:0;width:25%;height:25%;' +
        'background:rgba(61,220,151,0.55);pointer-events:none;z-index:3;opacity:0;' +
        'will-change:transform,opacity;';
      layer.appendChild(fl);
      this.flashes.push({ el: fl, slot: 0, col: 0, life: 0 });
    }

    stage.appendChild(layer);
  }

  init() {
    this.score = 0;
    this.correct = 0;
    this.nextIdx = 0;
    this.progress = 0;
    this.speed = BASE_SPEED;
    this.bridge.setScore(0);

    for (var r = 0; r < this.rows.length; r++) {
      this._resetRow(this.rows[r], r);
    }
    for (var f = 0; f < this.flashes.length; f++) {
      this.flashes[f].life = 0;
      this.flashes[f].el.style.opacity = '0';
    }
    this._applyTransforms(0);
  }

  _resetRow(row, idx) {
    row.idx = idx;
    row.col = Utils.randInt(0, COLS - 1);
    var cells = this.tiles[row.slot];
    if (!cells) return;
    for (var c = 0; c < COLS; c++) {
      var black = c === row.col;
      cells[c].style.background = black ? '#263238' : '#ffffff';
      cells[c].style.borderColor = black ? '#263238' : '#d7dee5';
    }
  }

  _onTile(slot, col, e) {
    if (this.state !== 'running') return;
    if (e && e.preventDefault) e.preventDefault();

    var row = this.rows[slot];
    if (!row) return;

    // 白块：直接结束
    if (col !== row.col) {
      this.gameOver(this.score);
      return;
    }
    // 已点过或尚未轮到的黑块：忽略，支持快速连续点击下一个
    if (row.idx !== this.nextIdx) return;

    this.correct++;
    this.score++;
    this.bridge.setScore(this.score);
    this.nextIdx++;
    // 每 20 块速度 +10%（第 20、40 块处生效）
    if (this.correct % 20 === 0) this.speed *= 1.1;

    this._flash(slot, col);
    this._recycleRows();
  }

  _recycleRows() {
    var maxIdx = 0;
    for (var i = 0; i < this.rows.length; i++) {
      if (this.rows[i].idx > maxIdx) maxIdx = this.rows[i].idx;
    }
    for (var j = 0; j < this.rows.length; j++) {
      var row = this.rows[j];
      if (row.idx < this.nextIdx - 1) {
        maxIdx++;
        this._resetRow(row, maxIdx);
      }
    }
  }

  _flash(slot, col) {
    for (var i = 0; i < this.flashes.length; i++) {
      var fl = this.flashes[i];
      if (fl.life > 0) continue;
      fl.activeSlot = slot;
      fl.col = col;
      fl.life = 260;
      fl.el.style.opacity = '1';
      break;
    }
  }

  update(dt) {
    if (this.state !== 'running') return;
    this.progress += this.speed * dt / 1000;

    // 黑块越过底部：pos = 3 + (progress - idx) >= 4 即完全出界
    if (this.progress - this.nextIdx >= 1.04) {
      this.gameOver(this.score);
      return;
    }

    for (var i = 0; i < this.flashes.length; i++) {
      var fl = this.flashes[i];
      if (fl.life > 0) {
        fl.life -= dt;
        if (fl.life <= 0) fl.el.style.opacity = '0';
      }
    }
  }

  render(alpha) {
    // alpha 为当前帧剩余不足一步的比例，用它预告部分步长，保证 DOM 与逻辑同步
    var p = this.progress + alpha * this.speed * STEP_MS / 1000;
    this._applyTransforms(p);

    for (var i = 0; i < this.flashes.length; i++) {
      var fl = this.flashes[i];
      if (fl.life <= 0) continue;
      var row = this.rows[fl.activeSlot];
      if (!row) continue;
      var pos = 3 - (row.idx - p);
      fl.el.style.transform =
        'translate3d(' + (fl.col * 100) + '%,' + (pos * 100) + '%,0)';
      fl.el.style.opacity = String(Utils.clamp(fl.life / 260, 0, 1));
    }
  }

  _applyTransforms(progress) {
    for (var r = 0; r < this.rows.length; r++) {
      var row = this.rows[r];
      var pos = 3 - (row.idx - progress);
      var y = pos * 100;
      var cells = this.tiles[r];
      if (!cells) continue;
      for (var c = 0; c < COLS; c++) {
        cells[c].style.transform = 'translate3d(' + (c * 100) + '%,' + y + '%,0)';
      }
    }
  }

  destroy() {
    super.destroy();
    if (this.domLayer && this.domLayer.parentNode) {
      this.domLayer.parentNode.removeChild(this.domLayer);
    }
    this.tiles = [];
    this.rows = [];
    this.flashes = [];
  }
}

export default new PianoGame();
