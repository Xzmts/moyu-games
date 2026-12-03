/**
 * games/snake/game.js - 贪吃蛇
 *
 * 规则：20x20 网格，初始长度 3 朝右；每 tick 前进一格；
 * 食物 +10 且速度 +5%（tick 下限 80ms）；撞墙/撞自身结束；
 * swipe 四向改道，禁止 180 度掉头。
 */

import { GameBase } from '../../assets/js/core/GameBase.js';
import Utils from '../../assets/js/core/Utils.js';
import { getGame } from '../../assets/js/data/games.js';

const meta = getGame('snake');

const GRID = 20;
const CELL = 16;
const BOARD_X = 20;
const BOARD_Y = 150;
const BASE_TICK = 200;
const MIN_TICK = 80;

const DIRS = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 }
};

function roundRect(ctx, x, y, w, h, r) {
  var rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

class SnakeGame extends GameBase {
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
        this._gesture = { x: p.x, y: p.y, handled: false };
      });

      this.input.on('move', (p) => {
        if (this.state !== 'running' || !this._gesture || this._gesture.handled) return;
        var dx = p.x - this._gesture.x;
        var dy = p.y - this._gesture.y;
        if (Math.abs(dx) < 30 && Math.abs(dy) < 30) return;
        this._gesture.handled = true;
        this._turn(Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
      });

      this.input.on('up', (p) => {
        if (this.state !== 'running' || !this._gesture) {
          this._gesture = null;
          return;
        }
        if (!this._gesture.handled) {
          var dx = p.x - this._gesture.x;
          var dy = p.y - this._gesture.y;
          if (Math.abs(dx) >= 30 || Math.abs(dy) >= 30) {
            this._turn(Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
          }
        }
        this._gesture = null;
      });
    }

    // GameBase 与 GameShell 都不会自动调用 init()，必须自行初始化
    this.init();
  }

  init() {
    this.score = 0;
    this._gesture = null;
    this._acc = 0;
    this._eaten = 0;
    this._tickMs = BASE_TICK;
    this._dir = DIRS.right;
    this._queue = [];
    this._snake = [
      { x: 10, y: 10 },
      { x: 9, y: 10 },
      { x: 8, y: 10 }
    ];
    this._food = null;
    this._spawnFood();
  }

  _spawnFood() {
    var free = [];
    for (var y = 0; y < GRID; y++) {
      for (var x = 0; x < GRID; x++) {
        var occupied = false;
        for (var i = 0; i < this._snake.length; i++) {
          if (this._snake[i].x === x && this._snake[i].y === y) {
            occupied = true;
            break;
          }
        }
        if (!occupied) free.push({ x: x, y: y });
      }
    }
    this._food = free.length ? Utils.pick(free) : null;
  }

  // 方向校验针对队尾（最后待生效方向），避免一个 tick 内连按两次造成 180 度掉头
  _turn(name) {
    var next = DIRS[name];
    if (!next) return;
    var ref = this._queue.length ? this._queue[this._queue.length - 1] : this._dir;
    if (next.x === -ref.x && next.y === -ref.y) return;
    if (next.x === ref.x && next.y === ref.y) return;
    if (this._queue.length >= 2) return;
    this._queue.push(next);
  }

  _step() {
    if (this._queue.length) this._dir = this._queue.shift();

    var head = this._snake[0];
    var nx = head.x + this._dir.x;
    var ny = head.y + this._dir.y;

    if (nx < 0 || ny < 0 || nx >= GRID || ny >= GRID) {
      this.gameOver(this.score);
      return;
    }

    var willGrow = this._food && this._food.x === nx && this._food.y === ny;
    // 尾巴本 tick 会移开，不算撞自身（除非吃到食物增长）
    var limit = willGrow ? this._snake.length : this._snake.length - 1;
    for (var i = 0; i < limit; i++) {
      if (this._snake[i].x === nx && this._snake[i].y === ny) {
        this.gameOver(this.score);
        return;
      }
    }

    this._snake.unshift({ x: nx, y: ny });
    if (willGrow) {
      this._eaten++;
      this.score += 10;
      this.bridge.setScore(this.score);
      this._tickMs = Math.max(MIN_TICK, BASE_TICK / Math.pow(1.05, this._eaten));
      this._spawnFood();
      if (!this._food) {
        this.gameOver(this.score);
        return;
      }
    } else {
      this._snake.pop();
    }
  }

  update(dt) {
    if (this.state !== 'running') return;
    this._acc += dt;
    var guard = 0;
    while (this._acc >= this._tickMs && this.state === 'running' && guard++ < 8) {
      this._acc -= this._tickMs;
      this._step();
    }
  }

  render(alpha) {
    var ctx = this.ctx;
    if (!ctx) return;

    ctx.clearRect(0, 0, this.width, this.height);
    var bg = ctx.createLinearGradient(0, 0, 0, this.height);
    bg.addColorStop(0, '#132a2a');
    bg.addColorStop(1, '#0d1b1f');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, this.width, this.height);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#e8fbf5';
    ctx.font = 'bold 22px -apple-system, sans-serif';
    ctx.fillText('贪吃蛇', this.width / 2, 58);
    ctx.fillStyle = '#89b8ae';
    ctx.font = '13px -apple-system, sans-serif';
    ctx.fillText('长度 ' + this._snake.length + ' · 速度 x' + (BASE_TICK / this._tickMs).toFixed(2), this.width / 2, 84);

    // 棋盘
    var bx = BOARD_X;
    var by = BOARD_Y;
    var size = GRID * CELL;
    ctx.fillStyle = '#102421';
    roundRect(ctx, bx - 4, by - 4, size + 8, size + 8, 10);
    ctx.fill();
    ctx.strokeStyle = '#2c5a50';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.strokeStyle = 'rgba(120, 200, 175, 0.06)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (var g = 0; g <= GRID; g++) {
      ctx.moveTo(bx + g * CELL, by);
      ctx.lineTo(bx + g * CELL, by + size);
      ctx.moveTo(bx, by + g * CELL);
      ctx.lineTo(bx + size, by + g * CELL);
    }
    ctx.stroke();

    // 食物
    if (this._food) {
      var fx = bx + this._food.x * CELL + CELL / 2;
      var fy = by + this._food.y * CELL + CELL / 2;
      var pulse = 1 + 0.08 * Math.sin(performance.now() / 160);
      ctx.fillStyle = '#ff5d6c';
      ctx.beginPath();
      ctx.arc(fx, fy, CELL * 0.36 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath();
      ctx.arc(fx - 2, fy - 2, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }

    // 蛇身：从头到尾绘制，头部最后覆盖
    for (var i = this._snake.length - 1; i >= 0; i--) {
      var s = this._snake[i];
      var px = bx + s.x * CELL + 1;
      var py = by + s.y * CELL + 1;
      var inset = i === 0 ? 1 : 2;
      ctx.fillStyle = i === 0 ? '#5ff0a5' : (i % 2 ? '#39c98a' : '#2fb87d');
      roundRect(ctx, px + inset, py + inset, CELL - inset * 2, CELL - inset * 2, i === 0 ? 5 : 4);
      ctx.fill();
    }

    // 眼睛
    var h = this._snake[0];
    var ex = bx + h.x * CELL + CELL / 2;
    var ey = by + h.y * CELL + CELL / 2;
    var fx = this._dir.x * 3;
    var fy = this._dir.y * 3;
    var px = -this._dir.y * 3.2;
    var py = this._dir.x * 3.2;
    ctx.fillStyle = '#0d2b24';
    ctx.beginPath();
    ctx.arc(ex + fx + px, ey + fy + py, 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ex + fx - px, ey + fy - py, 1.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#7fa9a0';
    ctx.font = '13px -apple-system, sans-serif';
    ctx.fillText('滑动屏幕改变方向 · 食物 +10 分', this.width / 2, 526);
    ctx.fillStyle = '#5b8079';
    ctx.font = '12px -apple-system, sans-serif';
    ctx.fillText('每吃一颗速度 +5%（最快 80ms/格）', this.width / 2, 552);
  }
}

const game = new SnakeGame();
export default game;
