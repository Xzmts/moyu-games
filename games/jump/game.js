/**
 * games/jump/game.js - 跳一跳
 *
 * 规则：角色立平台；hold 蓄力（蓄力条 0→max 对应距离 0→max），松手起跳；
 * 落平台 +1；落平台中心区（宽度中间 30%）+2；连续中心命中第 n 次得 2n 分；
 * 非中心则 +1 并重置连击；落空结束；平台间距/大小随机；蓄力阶段可无限思考。
 */

import { GameBase } from '../../assets/js/core/GameBase.js';
import Utils from '../../assets/js/core/Utils.js';
import { getGame } from '../../assets/js/data/games.js';

const meta = getGame('jump');

const PLAT_Y = 426;
const CHARGE_MS = 1400;
const MAX_DIST = 200;
const CAM_ANCHOR = 108;

function lerp(a, b, t) {
  return a + (b - a) * t;
}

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

class JumpGame extends GameBase {
  constructor() {
    super({
      id: meta.id,
      canvas: document.getElementById('game-canvas'),
      width: meta.width,
      height: meta.height
    });

    if (this.input) {
      this.input.on('down', () => {
        if (this.state !== 'running' || this._phase !== 'stand') return;
        this._charging = true;
        this._chargeMs = 0;
        this._charge = 0;
      });

      this.input.on('up', () => {
        if (this.state !== 'running') return;
        if (!this._charging || this._phase !== 'stand') return;
        this._charging = false;
        this._launch();
      });
    }

    this.init();
  }

  init() {
    this.score = 0;
    this.level = 1;
    this._combo = 0;
    this._phase = 'stand';
    this._charging = false;
    this._chargeMs = 0;
    this._charge = 0;
    this._jumpT = 0;
    this._jumpDur = 1;
    this._jumpFrom = 0;
    this._jumpTo = 0;
    this._arc = 0;
    this._fallV = 0;
    this._fallY = 0;
    this._toast = null;
    this._camX = 0;
    this._camTarget = 0;
    this._current = { x: 200, w: 72 };
    this._camX = this._current.x + this._current.w / 2 - CAM_ANCHOR;
    this._camTarget = this._camX;
    this._next = this._makeNext(this._current);
  }

  _makeNext(from) {
    var w = Utils.rand(50, 82);
    var dist = Utils.rand(64, 150);
    var center = from.x + from.w / 2 + dist;
    return { x: center - w / 2, w: w };
  }

  _launch() {
    this._phase = 'jump';
    this._jumpT = 0;
    this._jumpFrom = this._current.x + this._current.w / 2;
    this._jumpTo = this._jumpFrom + this._charge * MAX_DIST;
    this._arc = 76 + this._charge * 46;
    this._jumpDur = 340 + this._charge * 220;
  }

  _land(landX) {
    var n = this._next;
    var left = n.x;
    var right = n.x + n.w;
    if (landX < left || landX > right) {
      this._phase = 'fall';
      this._fallV = 0;
      this._fallY = PLAT_Y;
      return;
    }

    var center = n.x + n.w / 2;
    var isCenter = Math.abs(landX - center) <= n.w * 0.15;
    var pts;
    if (isCenter) {
      this._combo++;
      pts = 2 * this._combo;
    } else {
      this._combo = 0;
      pts = 1;
    }
    this.score += pts;
    this.bridge.setScore(this.score);
    this._toast = {
      text: '+' + pts + (isCenter ? ' 完美 x' + this._combo : ''),
      t: 900,
      color: isCenter ? '#ffd43b' : '#a5f3d0'
    };

    this._current = n;
    this._next = this._makeNext(n);
    this._camTarget = n.x + n.w / 2 - CAM_ANCHOR;
    this._phase = 'stand';
    this._charge = 0;
    this._chargeMs = 0;
  }

  update(dt) {
    if (this.state !== 'running') return;

    this._camX = lerp(this._camX, this._camTarget, Math.min(1, dt / 110));

    if (this._toast) {
      this._toast.t -= dt;
      if (this._toast.t <= 0) this._toast = null;
    }

    if (this._phase === 'stand' && this._charging) {
      this._chargeMs += dt;
      // 蓄力条满后可无限等待，不会自动起跳
      this._charge = Math.min(1, this._chargeMs / CHARGE_MS);
      return;
    }

    if (this._phase === 'jump') {
      this._jumpT += dt;
      var t = Math.min(1, this._jumpT / this._jumpDur);
      if (t >= 1) {
        this._land(this._jumpTo);
      }
      return;
    }

    if (this._phase === 'fall') {
      this._fallV += 1600 * (dt / 1000);
      this._fallY += this._fallV * (dt / 1000);
      if (this._fallY > this.height + 40) this.gameOver(this.score);
    }
  }

  _charX() {
    if (this._phase === 'jump') {
      var t = Math.min(1, this._jumpT / this._jumpDur);
      var e = t * t * (3 - 2 * t);
      return lerp(this._jumpFrom, this._jumpTo, e) - this._camX;
    }
    return this._current.x + this._current.w / 2 - this._camX;
  }

  _charY() {
    if (this._phase === 'fall') return this._fallY;
    if (this._phase === 'jump') {
      var t = Math.min(1, this._jumpT / this._jumpDur);
      return PLAT_Y - Math.sin(Math.PI * t) * this._arc;
    }
    var squash = this._charging ? this._charge * 10 : 0;
    return PLAT_Y + squash;
  }

  _drawPlatform(ctx, plat, color) {
    var x = plat.x - this._camX;
    if (x > this.width + 40 || x + plat.w < -40) return;
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    roundRect(ctx, x, PLAT_Y + 8, plat.w, 26, 8);
    ctx.fill();
    ctx.fillStyle = color;
    roundRect(ctx, x, PLAT_Y - 16, plat.w, 30, 8);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    roundRect(ctx, x + 4, PLAT_Y - 13, plat.w - 8, 6, 3);
    ctx.fill();
    // 中心区标记（中间 30%）
    var cw = plat.w * 0.3;
    ctx.fillStyle = 'rgba(255,255,255,0.17)';
    roundRect(ctx, x + plat.w / 2 - cw / 2, PLAT_Y - 12, cw, 4, 2);
    ctx.fill();
  }

  render(alpha) {
    var ctx = this.ctx;
    if (!ctx) return;

    ctx.clearRect(0, 0, this.width, this.height);
    var bg = ctx.createLinearGradient(0, 0, 0, this.height);
    bg.addColorStop(0, '#9be7d4');
    bg.addColorStop(1, '#e8fbf1');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, this.width, this.height);

    // 远景装饰
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    for (var i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(60 + i * 130, 110 + (i % 2) * 40, 30 - i * 5, 0, Math.PI * 2);
      ctx.fill();
    }

    // 地面
    ctx.fillStyle = '#d9e6dc';
    ctx.fillRect(0, PLAT_Y + 28, this.width, this.height - PLAT_Y - 28);

    this._drawPlatform(ctx, this._next, '#4fb8a8');
    this._drawPlatform(ctx, this._current, '#2b8f80');

    // 角色
    var cx = this._charX();
    var cy = this._charY();
    var stretch = this._phase === 'jump' ? 1.12 : (this._charging ? 1 - this._charge * 0.22 : 1);
    var w = 30 / stretch;
    var h = 36 * stretch;
    ctx.save();
    ctx.translate(cx, cy);
    if (this._phase === 'fall') ctx.rotate(0.5);
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.beginPath();
    ctx.ellipse(0, h / 2 + 2, 16, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff6b6b';
    roundRect(ctx, -w / 2, -h, w, h, 8);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-6, -h * 0.62, 3.2, 0, Math.PI * 2);
    ctx.arc(6, -h * 0.62, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2b2b2b';
    ctx.beginPath();
    ctx.arc(-5, -h * 0.62, 1.5, 0, Math.PI * 2);
    ctx.arc(7, -h * 0.62, 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 顶部信息
    ctx.textAlign = 'center';
    ctx.fillStyle = '#1d5f56';
    ctx.font = 'bold 20px -apple-system, sans-serif';
    ctx.fillText('跳一跳', this.width / 2, 52);
    ctx.fillStyle = '#2b8f80';
    ctx.font = 'bold 26px -apple-system, sans-serif';
    ctx.fillText(String(this.score), this.width / 2, 92);
    if (this._combo > 0) {
      ctx.fillStyle = '#f59f00';
      ctx.font = '13px -apple-system, sans-serif';
      ctx.fillText('中心连击 x' + this._combo + ' → 下一中心 +' + (2 * (this._combo + 1)), this.width / 2, 116);
    }

    if (this._toast) {
      ctx.globalAlpha = Math.min(1, this._toast.t / 300);
      ctx.fillStyle = this._toast.color;
      ctx.font = 'bold 22px -apple-system, sans-serif';
      ctx.fillText(this._toast.text, this.width / 2, 178);
      ctx.globalAlpha = 1;
    }

    // 蓄力条
    var barW = 240;
    var barX = (this.width - barW) / 2;
    var barY = 566;
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    roundRect(ctx, barX, barY, barW, 18, 9);
    ctx.fill();
    ctx.strokeStyle = '#79c9b9';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    if (this._charge > 0) {
      var fill = ctx.createLinearGradient(barX, 0, barX + barW, 0);
      fill.addColorStop(0, '#3ddc97');
      fill.addColorStop(1, '#ffd43b');
      ctx.fillStyle = fill;
      roundRect(ctx, barX + 2, barY + 2, (barW - 4) * this._charge, 14, 7);
      ctx.fill();
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = '#2b6b60';
    ctx.font = '12px -apple-system, sans-serif';
    ctx.fillText('按住蓄力 · 松手起跳 · 中心 +2n', this.width / 2, 610);
  }
}

const game = new JumpGame();
export default game;
