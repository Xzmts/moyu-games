/**
 * games/tetris/game.js - 俄罗斯方块
 *
 * 规则：10x20 网格、7 种标准 tetromino；满行消除；
 * 每消 10 行升 1 级、下落间隔缩短；消 1/2/3/4 行 = 100/300/500/800 x 等级；
 * 软降 +1/格、硬降 +2/格；左右 swipe 平移，tap 顺时针旋转；
 * 下 swipe 软降，向下 hold(>=300ms) 硬降；显示下一块预览。
 */

import { GameBase } from '../../assets/js/core/GameBase.js';
import Utils from '../../assets/js/core/Utils.js';
import { getGame } from '../../assets/js/data/games.js';

const meta = getGame('tetris');

const COLS = 10;
const ROWS = 20;
const CELL = 22;
const BX = 20;
const BY = 100;

const SHAPES = {
  I: [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]],
  O: [[1, 1], [1, 1]],
  T: [[0, 1, 0], [1, 1, 1], [0, 0, 0]],
  S: [[0, 1, 1], [1, 1, 0], [0, 0, 0]],
  Z: [[1, 1, 0], [0, 1, 1], [0, 0, 0]],
  J: [[1, 0, 0], [1, 1, 1], [0, 0, 0]],
  L: [[0, 0, 1], [1, 1, 1], [0, 0, 0]]
};

const COLORS = {
  I: '#3ddcff',
  O: '#ffd54f',
  T: '#b97bff',
  S: '#69db7c',
  Z: '#ff6b7a',
  J: '#5b8cff',
  L: '#ffa94d'
};

const TYPES = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];
const LINE_SCORE = [0, 100, 300, 500, 800];

function cloneMatrix(m) {
  return m.map(function (row) { return row.slice(); });
}

function rotateCW(m) {
  var n = m.length;
  var out = [];
  for (var y = 0; y < n; y++) {
    var row = [];
    for (var x = 0; x < n; x++) row.push(m[n - 1 - x][y]);
    out.push(row);
  }
  return out;
}

function drawCell(ctx, x, y, color, alpha, inset) {
  var pad = inset === undefined ? 1 : inset;
  ctx.globalAlpha = alpha === undefined ? 1 : alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  var px = BX + x * CELL + pad;
  var py = BY + y * CELL + pad;
  var s = CELL - pad * 2;
  ctx.moveTo(px + 3, py);
  ctx.arcTo(px + s, py, px + s, py + s, 3);
  ctx.arcTo(px + s, py + s, px, py + s, 3);
  ctx.arcTo(px, py + s, px, py, 3);
  ctx.arcTo(px, py, px + s, py, 3);
  ctx.closePath();
  ctx.fill();
  ctx.globalAlpha = 1;
}

class TetrisGame extends GameBase {
  constructor() {
    super({
      id: meta.id,
      canvas: document.getElementById('game-canvas'),
      width: meta.width,
      height: meta.height
    });

    this._gesture = null;
    if (this.input) {
      this.input.on('down', (p) => {
        if (this.state !== 'running') return;
        this._gesture = { x: p.x, y: p.y, t: performance.now(), moved: false };
      });

      // 左右 swipe 即时响应；下 swipe 软降；拖住不放超过 300ms 再下拉 = 硬降
      this.input.on('move', (p) => {
        var g = this._gesture;
        if (this.state !== 'running' || !g || g.moved) return;
        var dx = p.x - g.x;
        var dy = p.y - g.y;
        if (Math.abs(dx) >= 30 && Math.abs(dx) >= Math.abs(dy)) {
          g.moved = true;
          this._move(dx > 0 ? 1 : -1, 0);
        } else if (dy >= 30 && Math.abs(dy) > Math.abs(dx)) {
          g.moved = true;
          if (performance.now() - g.t >= 300) this._hardDrop();
          else this._softDrop();
        }
      });

      this.input.on('up', (p) => {
        var g = this._gesture;
        this._gesture = null;
        if (this.state !== 'running' || !g || g.moved) return;
        var dx = p.x - g.x;
        var dy = p.y - g.y;
        var dur = performance.now() - g.t;
        if (dur >= 300 && Math.abs(dx) < 30 && Math.abs(dy) < 30) {
          this._hardDrop();
        } else if (Math.abs(dx) >= 30 && Math.abs(dx) >= Math.abs(dy)) {
          this._move(dx > 0 ? 1 : -1, 0);
        } else if (dy >= 30 && Math.abs(dy) > Math.abs(dx)) {
          this._softDrop();
        } else {
          this._rotate();
        }
      });
    }

    this.init();
  }

  init() {
    this.score = 0;
    this.level = 1;
    this._lines = 0;
    this._acc = 0;
    this._gesture = null;
    this._grid = Utils.createGrid(COLS, ROWS, 0);
    this._next = this._randomType();
    this._spawn();
  }

  _randomType() {
    return Utils.pick(TYPES);
  }

  _dropInterval() {
    return Math.max(80, Math.round(800 * Math.pow(0.85, this.level - 1)));
  }

  _makePiece(type) {
    var m = cloneMatrix(SHAPES[type]);
    return {
      type: type,
      matrix: m,
      x: Math.floor((COLS - m.length) / 2),
      y: 0
    };
  }

  _spawn() {
    this._piece = this._makePiece(this._next);
    this._next = this._randomType();
    this._acc = 0;
    if (this._collide(this._piece.x, this._piece.y, this._piece.matrix)) {
      this.gameOver(this.score);
    }
  }

  _collide(px, py, matrix) {
    for (var y = 0; y < matrix.length; y++) {
      for (var x = 0; x < matrix[y].length; x++) {
        if (!matrix[y][x]) continue;
        var bx = px + x;
        var by = py + y;
        if (bx < 0 || bx >= COLS || by >= ROWS) return true;
        if (by >= 0 && this._grid[by][bx]) return true;
      }
    }
    return false;
  }

  _move(dx, dy) {
    if (this.state !== 'running' || !this._piece) return false;
    if (this._collide(this._piece.x + dx, this._piece.y + dy, this._piece.matrix)) return false;
    this._piece.x += dx;
    this._piece.y += dy;
    return true;
  }

  _rotate() {
    if (this.state !== 'running' || !this._piece) return;
    var rotated = rotateCW(this._piece.matrix);
    var kicks = [0, -1, 1, -2, 2];
    for (var i = 0; i < kicks.length; i++) {
      if (!this._collide(this._piece.x + kicks[i], this._piece.y, rotated)) {
        this._piece.x += kicks[i];
        this._piece.matrix = rotated;
        return;
      }
    }
    // 贴地时尝试上抬一格完成旋转
    if (!this._collide(this._piece.x, this._piece.y - 1, rotated)) {
      this._piece.y -= 1;
      this._piece.matrix = rotated;
    }
  }

  _softDrop() {
    if (this.state !== 'running') return;
    if (this._move(0, 1)) {
      this.score += 1;
      this.bridge.setScore(this.score);
    } else {
      this._lock();
    }
  }

  _hardDrop() {
    if (this.state !== 'running') return;
    var n = 0;
    while (this._move(0, 1)) n++;
    if (n > 0) {
      this.score += n * 2;
      this.bridge.setScore(this.score);
    }
    this._lock();
  }

  _lock() {
    var p = this._piece;
    if (!p) return;
    for (var y = 0; y < p.matrix.length; y++) {
      for (var x = 0; x < p.matrix[y].length; x++) {
        if (!p.matrix[y][x]) continue;
        var by = p.y + y;
        if (by < 0) {
          this.gameOver(this.score);
          return;
        }
        this._grid[by][p.x + x] = p.type;
      }
    }
    this._clearLines();
    this._spawn();
  }

  _clearLines() {
    var cleared = 0;
    for (var y = ROWS - 1; y >= 0; y--) {
      var full = true;
      for (var x = 0; x < COLS; x++) {
        if (!this._grid[y][x]) {
          full = false;
          break;
        }
      }
      if (full) {
        this._grid.splice(y, 1);
        this._grid.unshift(new Array(COLS).fill(0));
        cleared++;
        y++;
      }
    }
    if (cleared > 0) {
      this.score += LINE_SCORE[cleared] * this.level;
      this.bridge.setScore(this.score);
      this._lines += cleared;
      while (this._lines >= this.level * 10) this.level++;
    }
  }

  update(dt) {
    if (this.state !== 'running') return;
    this._acc += dt;
    var guard = 0;
    while (this._acc >= this._dropInterval() && this.state === 'running' && guard++ < 6) {
      this._acc -= this._dropInterval();
      if (!this._move(0, 1)) this._lock();
    }
  }

  render(alpha) {
    var ctx = this.ctx;
    if (!ctx) return;

    ctx.clearRect(0, 0, this.width, this.height);
    var bg = ctx.createLinearGradient(0, 0, 0, this.height);
    bg.addColorStop(0, '#101a33');
    bg.addColorStop(1, '#0a1024');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, this.width, this.height);

    // 棋盘底
    ctx.fillStyle = '#0b1226';
    ctx.fillRect(BX - 2, BY - 2, COLS * CELL + 4, ROWS * CELL + 4);
    ctx.strokeStyle = '#334d7a';
    ctx.lineWidth = 2;
    ctx.strokeRect(BX - 2, BY - 2, COLS * CELL + 4, ROWS * CELL + 4);

    ctx.strokeStyle = 'rgba(140,170,230,0.055)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (var gx = 0; gx <= COLS; gx++) {
      ctx.moveTo(BX + gx * CELL, BY);
      ctx.lineTo(BX + gx * CELL, BY + ROWS * CELL);
    }
    for (var gy = 0; gy <= ROWS; gy++) {
      ctx.moveTo(BX, BY + gy * CELL);
      ctx.lineTo(BX + COLS * CELL, BY + gy * CELL);
    }
    ctx.stroke();

    // 已落定方块
    for (var y = 0; y < ROWS; y++) {
      for (var x = 0; x < COLS; x++) {
        if (this._grid[y][x]) drawCell(ctx, x, y, COLORS[this._grid[y][x]], 1);
      }
    }

    // 落点投影
    var p = this._piece;
    if (p && this.state === 'running') {
      var ghostY = p.y;
      while (!this._collide(p.x, ghostY + 1, p.matrix)) ghostY++;
      if (ghostY > p.y) {
        for (var gy2 = 0; gy2 < p.matrix.length; gy2++) {
          for (var gx2 = 0; gx2 < p.matrix[gy2].length; gx2++) {
            if (p.matrix[gy2][gx2] && ghostY + gy2 >= 0) {
              drawCell(ctx, p.x + gx2, ghostY + gy2, COLORS[p.type], 0.22, 5);
            }
          }
        }
      }
      // 当前方块
      for (var py = 0; py < p.matrix.length; py++) {
        for (var px = 0; px < p.matrix[py].length; px++) {
          if (p.matrix[py][px] && p.y + py >= 0) {
            drawCell(ctx, p.x + px, p.y + py, COLORS[p.type], 1);
          }
        }
      }
    }

    // 右侧信息面板
    var panelX = 254;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#9db4e0';
    ctx.font = 'bold 13px -apple-system, sans-serif';
    ctx.fillText('下一个', panelX, BY + 16);
    ctx.fillStyle = '#0b1226';
    ctx.fillRect(panelX, BY + 28, 86, 86);
    ctx.strokeStyle = '#334d7a';
    ctx.strokeRect(panelX, BY + 28, 86, 86);

    var nm = SHAPES[this._next];
    var nw = nm.length * 14;
    var ox = panelX + (86 - nw) / 2;
    var oy = BY + 28 + (86 - nm.length * 14) / 2;
    for (var ny = 0; ny < nm.length; ny++) {
      for (var nx = 0; nx < nm[ny].length; nx++) {
        if (!nm[ny][nx]) continue;
        ctx.fillStyle = COLORS[this._next];
        ctx.fillRect(ox + nx * 14 + 1, oy + ny * 14 + 1, 12, 12);
      }
    }

    ctx.fillStyle = '#9db4e0';
    ctx.font = '13px -apple-system, sans-serif';
    ctx.fillText('等级  ' + this.level, panelX, BY + 152);
    ctx.fillText('消行  ' + this._lines, panelX, BY + 178);
    ctx.fillStyle = '#5f77a8';
    ctx.font = '11px -apple-system, sans-serif';
    ctx.fillText('每 10 行升 1 级', panelX, BY + 202);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#7f97c6';
    ctx.font = '12px -apple-system, sans-serif';
    ctx.fillText('左右滑动移动 · 轻点旋转', this.width / 2, 578);
    ctx.fillText('下滑软降 +1 · 长按硬降 +2/格', this.width / 2, 600);
  }
}

const game = new TetrisGame();
export default game;
