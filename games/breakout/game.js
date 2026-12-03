/**
 * games/breakout/game.js - 打砖块
 *
 * 规则：底部挡板 + 1 球；顶部 5 行砖块（每行一色）；
 * 球碰砖消失并反弹、碰侧墙/顶墙反弹；球落底掉 1 命（共 3 命）球复位；
 * 清空进下一关（球速 +10%）；每砖 +10；未落地连续击砖 combo 每块额外 +5；
 * 按住挡板区左右 drag 移动挡板；tap 发球/继续。
 */

import { GameBase } from '../../assets/js/core/GameBase.js';
import Utils from '../../assets/js/core/Utils.js';
import { getGame } from '../../assets/js/data/games.js';

const meta = getGame('breakout');

const COLS = 9;
const ROWS = 5;
const BW = 36;
const BH = 20;
const GAP_X = 2;
const GAP_Y = 4;
const BRICK_X = 10;
const BRICK_Y = 96;
const WALL = 0;

const PADDLE_W = 72;
const PADDLE_H = 12;
const PADDLE_Y = 590;
const BALL_R = 6;
const BASE_SPEED = 260;

const ROW_COLORS = ['#ff6b81', '#ffa94d', '#ffd43b', '#69db7c', '#4dabf7'];

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

class BreakoutGame extends GameBase {
  constructor() {
    super({
      id: meta.id,
      canvas: document.getElementById('game-canvas'),
      width: meta.width,
      height: meta.height
    });

    this._dragging = false;
    if (this.input) {
      this.input.on('down', (p) => {
        if (this.state !== 'running') return;
        if (this._clearTimer > 0) return;
        if (this._serving) this._launch();
        if (p.y >= 470 || this._serving) {
          this._dragging = true;
          this._paddleTarget = p.x;
        }
      });

      this.input.on('move', (p) => {
        if (this.state !== 'running' || !this._dragging) return;
        this._paddleTarget = p.x;
      });

      this.input.on('up', () => {
        this._dragging = false;
      });
    }

    this.init();
  }

  init() {
    this.score = 0;
    this.level = 1;
    this.lives = 3;
    this.combo = 0;
    this._acc = 0;
    this._dragging = false;
    this._clearTimer = 0;
    this._speed = BASE_SPEED;
    this._paddleX = this.width / 2;
    this._paddleTarget = this.width / 2;
    this._trail = [];
    this._buildBricks();
    this._resetBall();
  }

  _buildBricks() {
    this._bricks = [];
    var totalW = COLS * BW + (COLS - 1) * GAP_X;
    var offsetX = (this.width - totalW) / 2;
    for (var r = 0; r < ROWS; r++) {
      for (var c = 0; c < COLS; c++) {
        this._bricks.push({
          x: offsetX + c * (BW + GAP_X),
          y: BRICK_Y + r * (BH + GAP_Y),
          w: BW,
          h: BH,
          row: r,
          alive: true
        });
      }
    }
    this._remaining = this._bricks.length;
  }

  _resetBall() {
    this._serving = true;
    this.combo = 0;
    this._trail = [];
    this.ball = { x: this._paddleX, y: PADDLE_Y - BALL_R - 2, vx: 0, vy: 0 };
  }

  _launch() {
    this._serving = false;
    var angle = Utils.rand(-0.42, 0.42);
    this.ball.vx = Math.sin(angle) * this._speed;
    this.ball.vy = -Math.cos(angle) * this._speed;
  }

  _loseLife() {
    this.lives--;
    this._resetBall();
    if (this.lives <= 0) {
      this.gameOver(this.score);
    }
  }

  _brickHit(b) {
    var dx = this.ball.x - (b.x + b.w / 2);
    var dy = this.ball.y - (b.y + b.h / 2);
    var overlapX = (BALL_R + b.w / 2) - Math.abs(dx);
    var overlapY = (BALL_R + b.h / 2) - Math.abs(dy);
    if (overlapX <= 0 || overlapY <= 0) return false;

    b.alive = false;
    this._remaining--;
    if (overlapX < overlapY) {
      this.ball.vx = -this.ball.vx;
      this.ball.x += dx > 0 ? 2 : -2;
    } else {
      this.ball.vy = -this.ball.vy;
      this.ball.y += dy > 0 ? 2 : -2;
    }

    // 球未落地期间连击：第 1 块 +10，之后每块额外 +5
    this.score += 10 + (this.combo > 0 ? 5 * this.combo : 0);
    this.combo++;
    this.bridge.setScore(this.score);

    if (this._remaining <= 0 && this._clearTimer <= 0) {
      this._clearTimer = 800;
    }
    return true;
  }

  update(dt) {
    if (this.state !== 'running') return;
    var s = dt / 1000;

    // 挡板跟手：直接定位，保证触摸响应
    this._paddleX = clamp(this._paddleTarget, PADDLE_W / 2 + WALL, this.width - PADDLE_W / 2 - WALL);

    if (this._clearTimer > 0) {
      this._clearTimer -= dt;
      if (this._clearTimer <= 0) {
        this.level++;
        this._speed = BASE_SPEED * Math.pow(1.1, this.level - 1);
        this._buildBricks();
        this._resetBall();
      }
      return;
    }

    if (this._serving || !this.ball) {
      this.ball.x = this._paddleX;
      this.ball.y = PADDLE_Y - BALL_R - 2;
      return;
    }

    var speed = Math.sqrt(this.ball.vx * this.ball.vx + this.ball.vy * this.ball.vy);
    var steps = Math.max(1, Math.ceil(speed * s / (BALL_R * 0.7)));
    var sub = s / steps;

    for (var i = 0; i < steps; i++) {
      var b = this.ball;
      b.x += b.vx * sub;
      b.y += b.vy * sub;

      if (b.x - BALL_R < WALL) {
        b.x = WALL + BALL_R;
        b.vx = Math.abs(b.vx);
      } else if (b.x + BALL_R > this.width - WALL) {
        b.x = this.width - WALL - BALL_R;
        b.vx = -Math.abs(b.vx);
      }
      if (b.y - BALL_R < WALL) {
        b.y = WALL + BALL_R;
        b.vy = Math.abs(b.vy);
      }

      // 砖块碰撞（一个子步最多碎一块）
      for (var k = 0; k < this._bricks.length; k++) {
        var brick = this._bricks[k];
        if (brick.alive && this._brickHit(brick)) break;
      }

      // 挡板反弹：落点决定反弹角度
      if (b.vy > 0 && b.y + BALL_R >= PADDLE_Y && b.y - BALL_R <= PADDLE_Y + PADDLE_H &&
          b.x >= this._paddleX - PADDLE_W / 2 - BALL_R &&
          b.x <= this._paddleX + PADDLE_W / 2 + BALL_R) {
        b.y = PADDLE_Y - BALL_R - 0.5;
        var ratio = clamp((b.x - this._paddleX) / (PADDLE_W / 2), -1, 1);
        var angle = ratio * 1.05;
        b.vx = Math.sin(angle) * this._speed;
        b.vy = -Math.cos(angle) * this._speed;
      }

      if (b.y - BALL_R > this.height) {
        this._loseLife();
        return;
      }
    }

    this._trail.push({ x: this.ball.x, y: this.ball.y });
    if (this._trail.length > 8) this._trail.shift();
  }

  render(alpha) {
    var ctx = this.ctx;
    if (!ctx) return;

    ctx.clearRect(0, 0, this.width, this.height);
    var bg = ctx.createLinearGradient(0, 0, 0, this.height);
    bg.addColorStop(0, '#1b1035');
    bg.addColorStop(1, '#0d0a22');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, this.width, this.height);

    // 砖块
    for (var i = 0; i < this._bricks.length; i++) {
      var b = this._bricks[i];
      if (!b.alive) continue;
      var col = ROW_COLORS[b.row % ROW_COLORS.length];
      ctx.fillStyle = col;
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.fillRect(b.x + 1, b.y + 1, b.w - 2, 3);
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      ctx.fillRect(b.x + 1, b.y + b.h - 3, b.w - 2, 2);
    }

    // 球拖尾
    for (var t = 0; t < this._trail.length; t++) {
      var q = this._trail[t];
      ctx.globalAlpha = (t + 1) / this._trail.length * 0.35;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(q.x, q.y, BALL_R * (t + 1) / this._trail.length, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 球
    if (this.ball) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(this.ball.x, this.ball.y, BALL_R, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(160,200,255,0.9)';
      ctx.beginPath();
      ctx.arc(this.ball.x - 1.5, this.ball.y - 1.5, 2, 0, Math.PI * 2);
      ctx.fill();
    }

    // 挡板
    ctx.fillStyle = '#7ee7fa';
    ctx.beginPath();
    ctx.moveTo(this._paddleX - PADDLE_W / 2 + 6, PADDLE_Y);
    ctx.lineTo(this._paddleX + PADDLE_W / 2 - 6, PADDLE_Y);
    ctx.quadraticCurveTo(this._paddleX + PADDLE_W / 2, PADDLE_Y, this._paddleX + PADDLE_W / 2, PADDLE_Y + 6);
    ctx.lineTo(this._paddleX + PADDLE_W / 2, PADDLE_Y + PADDLE_H - 2);
    ctx.quadraticCurveTo(this._paddleX + PADDLE_W / 2, PADDLE_Y + PADDLE_H, this._paddleX + PADDLE_W / 2 - 6, PADDLE_Y + PADDLE_H);
    ctx.lineTo(this._paddleX - PADDLE_W / 2 + 6, PADDLE_Y + PADDLE_H);
    ctx.quadraticCurveTo(this._paddleX - PADDLE_W / 2, PADDLE_Y + PADDLE_H, this._paddleX - PADDLE_W / 2, PADDLE_Y + PADDLE_H - 2);
    ctx.lineTo(this._paddleX - PADDLE_W / 2, PADDLE_Y + 6);
    ctx.quadraticCurveTo(this._paddleX - PADDLE_W / 2, PADDLE_Y, this._paddleX - PADDLE_W / 2 + 6, PADDLE_Y);
    ctx.closePath();
    ctx.fill();

    // 顶部信息
    ctx.textAlign = 'left';
    ctx.fillStyle = '#c7b8ff';
    ctx.font = 'bold 14px -apple-system, sans-serif';
    ctx.fillText('第 ' + this.level + ' 关', 14, 40);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ff9bb0';
    ctx.font = '14px -apple-system, sans-serif';
    ctx.fillText('生命 ' + this.lives, this.width - 14, 40);

    if (this.combo > 0) {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffd43b';
      ctx.font = 'bold 16px -apple-system, sans-serif';
      ctx.fillText('连击 x' + this.combo + ' (每块 +' + (5 * this.combo) + ')', this.width / 2, 66);
    }

    ctx.textAlign = 'center';
    if (this._clearTimer > 0) {
      ctx.fillStyle = '#ffd43b';
      ctx.font = 'bold 30px -apple-system, sans-serif';
      ctx.fillText('过关!', this.width / 2, this.height / 2);
    } else if (this._serving) {
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.font = 'bold 20px -apple-system, sans-serif';
      ctx.fillText(this.lives === 3 ? '点击发球' : '点击继续', this.width / 2, this.height / 2 + 40);
      ctx.fillStyle = '#b6a8e0';
      ctx.font = '12px -apple-system, sans-serif';
      ctx.fillText('按住下方区域左右拖动可移动挡板', this.width / 2, this.height / 2 + 64);
    }
  }
}

const game = new BreakoutGame();
export default game;
