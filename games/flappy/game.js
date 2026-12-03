/**
 * games/flappy/game.js - Flappy Bird
 *
 * 规则：小鸟持续重力；tap 给向上瞬时速度；上下管道对（缝隙 120px）左移；
 * 穿过一对 +1；撞管/地/天花板结束；tap 屏幕任意处扑翼。
 */

import { GameBase } from '../../assets/js/core/GameBase.js';
import Utils from '../../assets/js/core/Utils.js';
import { getGame } from '../../assets/js/data/games.js';

const meta = getGame('flappy');

const BIRD_X = 112;
const BIRD_R = 12;
const GRAVITY = 1150;
const FLAP_V = -385;
const MAX_FALL = 520;

const PIPE_W = 64;
const PIPE_GAP = 120;
const PIPE_SPEED = 152;
const PIPE_INTERVAL = 1.55;
const GROUND_Y = 574;

function circleRect(cx, cy, r, rect) {
  var nx = Utils.clamp(cx, rect.x, rect.x + rect.w);
  var ny = Utils.clamp(cy, rect.y, rect.y + rect.h);
  var dx = cx - nx;
  var dy = cy - ny;
  return dx * dx + dy * dy <= r * r;
}

class FlappyGame extends GameBase {
  constructor() {
    super({
      id: meta.id,
      canvas: document.getElementById('game-canvas'),
      width: meta.width,
      height: meta.height
    });

    if (this.input) {
      this.input.on('down', () => {
        if (this.state !== 'running') return;
        this._flap();
      });
    }

    this.init();
  }

  init() {
    this.score = 0;
    this._birdY = 280;
    this._vy = 0;
    this._wing = 0;
    this._pipes = [];
    this._spawnTimer = 0.9;
    this._scroll = 0;
    this._flash = 0;
  }

  _flap() {
    this._vy = FLAP_V;
    this._wing = 1;
  }

  _addPipe() {
    var center = Utils.rand(140, GROUND_Y - 140);
    var top = center - PIPE_GAP / 2;
    this._pipes.push({ x: this.width + 10, top: top, passed: false });
  }

  update(dt) {
    if (this.state !== 'running') return;
    var s = dt / 1000;

    this._vy = Math.min(MAX_FALL, this._vy + GRAVITY * s);
    this._birdY += this._vy * s;
    this._wing = Math.max(0, this._wing - s * 4);
    this._scroll += PIPE_SPEED * s;
    if (this._flash > 0) this._flash -= dt;

    // 天花板 / 地面
    if (this._birdY - BIRD_R <= 0 || this._birdY + BIRD_R >= GROUND_Y) {
      this._birdY = Utils.clamp(this._birdY, BIRD_R, GROUND_Y - BIRD_R);
      this.gameOver(this.score);
      return;
    }

    this._spawnTimer -= s;
    if (this._spawnTimer <= 0) {
      this._addPipe();
      this._spawnTimer += PIPE_INTERVAL;
    }

    for (var i = 0; i < this._pipes.length; i++) {
      var p = this._pipes[i];
      p.x -= PIPE_SPEED * s;

      var topRect = { x: p.x, y: -10, w: PIPE_W, h: p.top + 10 };
      var bottomRect = { x: p.x, y: p.top + PIPE_GAP, w: PIPE_W, h: GROUND_Y - (p.top + PIPE_GAP) };
      if (circleRect(BIRD_X, this._birdY, BIRD_R - 1, topRect) ||
          circleRect(BIRD_X, this._birdY, BIRD_R - 1, bottomRect)) {
        this.gameOver(this.score);
        return;
      }

      if (!p.passed && p.x + PIPE_W < BIRD_X - BIRD_R) {
        p.passed = true;
        this.score++;
        this.bridge.setScore(this.score);
        this._flash = 220;
      }
    }

    while (this._pipes.length && this._pipes[0].x + PIPE_W < -10) this._pipes.shift();
  }

  render(alpha) {
    var ctx = this.ctx;
    if (!ctx) return;

    ctx.clearRect(0, 0, this.width, this.height);
    var sky = ctx.createLinearGradient(0, 0, 0, this.height);
    sky.addColorStop(0, '#4fc3f7');
    sky.addColorStop(0.7, '#a8e6ff');
    sky.addColorStop(1, '#d8f5ff');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, this.width, this.height);

    // 云
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    for (var c = 0; c < 4; c++) {
      var cx = ((c * 127 - this._scroll * 0.18) % (this.width + 160) + (this.width + 160)) % (this.width + 160) - 80;
      var cy = 80 + (c % 3) * 70;
      ctx.beginPath();
      ctx.arc(cx, cy, 20, 0, Math.PI * 2);
      ctx.arc(cx + 22, cy + 5, 15, 0, Math.PI * 2);
      ctx.arc(cx - 20, cy + 6, 14, 0, Math.PI * 2);
      ctx.fill();
    }

    // 管道
    for (var i = 0; i < this._pipes.length; i++) {
      var p = this._pipes[i];
      var g1 = ctx.createLinearGradient(p.x, 0, p.x + PIPE_W, 0);
      g1.addColorStop(0, '#2e8b3d');
      g1.addColorStop(0.25, '#68d16f');
      g1.addColorStop(0.7, '#3ba544');
      g1.addColorStop(1, '#216b2c');
      ctx.fillStyle = g1;
      ctx.fillRect(p.x, -10, PIPE_W, p.top + 10);
      ctx.fillRect(p.x, p.top + PIPE_GAP, PIPE_W, GROUND_Y - p.top - PIPE_GAP);
      ctx.fillStyle = '#1f6e2d';
      ctx.fillRect(p.x - 4, p.top - 20, PIPE_W + 8, 20);
      ctx.fillRect(p.x - 4, p.top + PIPE_GAP, PIPE_W + 8, 20);
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      ctx.fillRect(p.x + 6, 0, 6, p.top);
      ctx.fillRect(p.x + 6, p.top + PIPE_GAP, 6, GROUND_Y - p.top - PIPE_GAP);
    }

    // 地面
    ctx.fillStyle = '#d9b26b';
    ctx.fillRect(0, GROUND_Y, this.width, this.height - GROUND_Y);
    ctx.fillStyle = '#86bf4a';
    ctx.fillRect(0, GROUND_Y, this.width, 8);
    ctx.strokeStyle = 'rgba(120,80,30,0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    var off = (this._scroll * 0.8) % 28;
    for (var gx = -off; gx < this.width; gx += 28) {
      ctx.moveTo(gx, GROUND_Y + 8);
      ctx.lineTo(gx - 12, this.height);
    }
    ctx.stroke();

    // 小鸟
    ctx.save();
    ctx.translate(BIRD_X, this._birdY);
    var tilt = Utils.clamp(this._vy / 480, -0.45, 1.1);
    ctx.rotate(tilt);
    ctx.fillStyle = '#ffd43b';
    ctx.beginPath();
    ctx.ellipse(0, 0, BIRD_R + 2, BIRD_R, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff922b';
    ctx.beginPath();
    ctx.ellipse(-4, -3 + this._wing * 4, 7, 5 + this._wing * 2, -0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(5, -4, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1b1b1b';
    ctx.beginPath();
    ctx.arc(6.5, -4, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff922b';
    ctx.beginPath();
    ctx.moveTo(11, 0);
    ctx.lineTo(17, 2);
    ctx.lineTo(11, 4);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // 分数
    ctx.textAlign = 'center';
    ctx.font = 'bold 54px -apple-system, sans-serif';
    ctx.lineWidth = 5;
    ctx.strokeStyle = 'rgba(30,60,30,0.55)';
    ctx.strokeText(String(this.score), this.width / 2, 90);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(String(this.score), this.width / 2, 90);
    if (this._flash > 0) {
      ctx.globalAlpha = this._flash / 220;
      ctx.fillStyle = '#fff3bf';
      ctx.font = 'bold 20px -apple-system, sans-serif';
      ctx.fillText('+1', this.width / 2, 124);
      ctx.globalAlpha = 1;
    }

    ctx.fillStyle = 'rgba(30,70,50,0.8)';
    ctx.font = '13px -apple-system, sans-serif';
    ctx.fillText('点击任意处扑翼 · 穿过管道 +1', this.width / 2, 612);
  }
}

const game = new FlappyGame();
export default game;
