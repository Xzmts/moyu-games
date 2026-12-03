/**
 * games/temple/game.js - 神庙逃亡
 *
 * Canvas 2D 伪 3D：透视缩放（远处小近处大）+ 分层视差，无 WebGL。
 * 角色自动前进；T 型路口左右滑选方向；高障碍上滑跳、低障碍下滑铲；
 * 金币 +5、距离每米 +1；撞障碍 / 坠落 / 被怪物追上即结束。无尽模式。
 */

import { GameBase } from '../../assets/js/core/GameBase.js';
import Utils from '../../assets/js/core/Utils.js';
import { getGame } from '../../assets/js/data/games.js';

const meta = getGame('temple');

const FOCAL = 26;
const HORIZON = 176;
const BASE_Y = 628;
const LANE_W = 92;
const CX = 180;
const SWIPE_MIN = 30;
const TAP_MS = 300;
const TAP_DIST = 10;

class TempleGame extends GameBase {
  constructor() {
    super({
      id: meta.id,
      canvas: document.getElementById('game-canvas'),
      width: meta.width,
      height: meta.height
    });

    this._buildUI();

    if (this.input) {
      this.input.on('down', (p) => {
        this.down = { x: p.x, y: p.y, t: performance.now() };
      });
      this.input.on('up', (p) => this._onUp(p));
    }

    // 框架 start() 不调用 init()，构造时自行初始化
    this.init();
  }

  _buildUI() {
    var stage = document.querySelector('.game-stage');
    if (!stage) return;
    var ui = document.createElement('div');
    ui.setAttribute('data-dom-layer', '');
    ui.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:5;';
    var loading = document.createElement('div');
    loading.textContent = '神庙开启中...';
    loading.style.cssText = [
      'position:absolute', 'inset:0', 'display:flex', 'align-items:center',
      'justify-content:center', 'background:linear-gradient(160deg,#3c2a1c,#17110c)',
      'color:#e0c39c', 'font-size:14px', 'letter-spacing:2px', 'z-index:2'
    ].join(';');
    ui.appendChild(loading);
    stage.appendChild(ui);
    this._loadingEl = loading;
  }

  // ---------------------------------------------------------------- 生命周期

  init() {
    this.score = 0;
    this.distance = 0;
    this.coinScore = 0;
    this.speed = 8;
    this.events = [];
    this.spawnTimer = 0;
    this.lane = 0;
    this.jumpT = 0;
    this.slideT = 0;
    this.pendingTurn = 0;
    this.turnT = 0;
    this.sway = 0;
    this.monsterZ = -18;
    this.down = null;
    this.lastSwipeAt = -Infinity;
    this.toastTime = 0;
    this.ended = false;
    this.scoreShown = -1;
    if (this._loadingEl) this._loadingEl.style.display = 'none';
    this.bridge.setScore(0);
  }

  // ---------------------------------------------------------------- 手势

  _onUp(p) {
    if (this.state !== 'running' || this.ended || !this.down) return;
    var dx = p.x - this.down.x;
    var dy = p.y - this.down.y;
    var ms = performance.now() - this.down.t;
    this.down = null;

    // tap：短且位移小，不作为动作
    if (ms < TAP_MS && Math.abs(dx) < TAP_DIST && Math.abs(dy) < TAP_DIST) return;
    if (performance.now() - this.lastSwipeAt < 180) return;

    if (Math.abs(dx) >= SWIPE_MIN && Math.abs(dx) > Math.abs(dy) * 1.15) {
      this.lastSwipeAt = performance.now();
      var dir = dx > 0 ? 1 : -1;
      this.lane = Utils.clamp(this.lane + dir, -1, 1);
      this.pendingTurn = dir;
      this.turnT = 1800;
      this.sway = -dir * 18;
    } else if (dy <= -SWIPE_MIN && Math.abs(dy) > Math.abs(dx) * 1.15) {
      this.lastSwipeAt = performance.now();
      if (this.jumpT <= 0) this.jumpT = 620;
    } else if (dy >= SWIPE_MIN && Math.abs(dy) > Math.abs(dx) * 1.15) {
      this.lastSwipeAt = performance.now();
      this.slideT = 620;
    }
  }

  // ---------------------------------------------------------------- 透视

  _proj(z, lane) {
    var zz = Math.max(z, -4);
    var s = FOCAL / (FOCAL + zz);
    var cx = CX + this.sway * s;
    return {
      x: cx + lane * LANE_W * s,
      y: HORIZON + (BASE_Y - HORIZON) * s,
      s: s
    };
  }

  // ---------------------------------------------------------------- 逻辑

  update(dt) {
    if (this.state !== 'running' || this.ended) return;
    var sec = dt / 1000;

    this.speed = Math.min(26, 8 + this.distance * 0.012);
    var advance = this.speed * sec;
    this.distance += advance;
    this.sway *= Math.pow(0.06, sec);
    if (this.jumpT > 0) this.jumpT = Math.max(0, this.jumpT - dt);
    if (this.slideT > 0) this.slideT = Math.max(0, this.slideT - dt);
    if (this.turnT > 0) {
      this.turnT = Math.max(0, this.turnT - dt);
      if (this.turnT === 0) this.pendingTurn = 0;
    }

    // 怪物缓慢逼近，成功动作把它推远
    this.monsterZ += (0.55 + this.distance * 0.0016) * sec;
    if (this.monsterZ > -1.4) {
      this._end();
      return;
    }

    this.spawnTimer += dt;
    var interval = Math.max(820, 1500 - this.distance * 1.2);
    if (this.spawnTimer >= interval) {
      this.spawnTimer = 0;
      this._spawn();
    }

    for (var i = this.events.length - 1; i >= 0; i--) {
      var e = this.events[i];
      e.z -= advance;
      if (e.z > -1) continue;
      this.events.splice(i, 1);
      this._resolveEvent(e);
      if (this.ended) return;
    }

    var total = Math.floor(this.distance) + this.coinScore;
    if (total !== this.score) {
      this.score = total;
      this.bridge.setScore(this.score);
    }
  }

  _spawn() {
    var r = Math.random();
    var lane = Utils.randInt(-1, 1);
    if (r < 0.17 && this.distance > 45) {
      this.events.push({ kind: 'junction', z: 72, correct: Math.random() < 0.5 ? -1 : 1 });
    } else if (r < 0.52) {
      this.events.push({
        kind: 'obstacle',
        type: Math.random() < 0.5 ? 'high' : 'low',
        lane: lane, z: 72
      });
    } else {
      this.events.push({ kind: 'coin', lane: lane, z: 72, spin: 0 });
    }
  }

  _resolveEvent(e) {
    if (e.kind === 'coin') {
      if (e.lane === this.lane) {
        this.coinScore += 5;
        this.monsterZ = Math.max(-18, this.monsterZ - 1.6);
        this.score = Math.floor(this.distance) + this.coinScore;
        this.bridge.setScore(this.score);
      }
      return;
    }
    if (e.kind === 'obstacle') {
      var ok = e.type === 'low' ? this.slideT > 0 : this.jumpT > 0;
      if (!ok) {
        this._end();
        return;
      }
      this.monsterZ = Math.max(-18, this.monsterZ - 2.4);
      return;
    }
    if (e.kind === 'junction') {
      if (this.pendingTurn !== e.correct) {
        this._end();
        return;
      }
      this.pendingTurn = 0;
      this.monsterZ = Math.max(-18, this.monsterZ - 3);
    }
  }

  _end() {
    this.ended = true;
    this.gameOver(this.score);
  }

  // ---------------------------------------------------------------- 渲染

  render(alpha) {
    var ctx = this.ctx;
    if (!ctx) return;

    this._drawSky(ctx);
    this._drawTrack(ctx);
    this._drawSideWalls(ctx);

    // 远处到近处绘制事件
    var sorted = this.events.slice().sort(function (a, b) { return b.z - a.z; });
    for (var i = 0; i < sorted.length; i++) this._drawEvent(ctx, sorted[i]);

    this._drawMonster(ctx);
    this._drawPlayer(ctx);

    // HUD
    ctx.fillStyle = 'rgba(255,240,210,.92)';
    ctx.font = 'bold 16px -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(Math.floor(this.distance) + ' m', 12, 28);
    ctx.font = '12px -apple-system, sans-serif';
    ctx.fillStyle = 'rgba(255,240,210,.65)';
    ctx.fillText('金币 +' + this.coinScore, 12, 46);

    var near = null;
    for (var j = 0; j < this.events.length; j++) {
      if (this.events[j].z > 0 && this.events[j].z < 30 &&
          (!near || this.events[j].z < near.z)) near = this.events[j];
    }
    if (near) {
      ctx.textAlign = 'center';
      ctx.font = 'bold 14px -apple-system, sans-serif';
      ctx.fillStyle = '#ffe9a8';
      var hint = near.kind === 'junction'
        ? (near.correct < 0 ? '< 左滑转向' : '右滑转向 >')
        : (near.kind === 'coin' ? '收集金币' : (near.type === 'low' ? '下滑滑铲' : '上滑跳跃'));
      ctx.fillText(hint, CX, 76);
    }
  }

  _drawSky(ctx) {
    var g = ctx.createLinearGradient(0, 0, 0, HORIZON + 40);
    g.addColorStop(0, '#1c2b3f');
    g.addColorStop(0.6, '#6b6357');
    g.addColorStop(1, '#c99c63');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, this.width, HORIZON + 40);

    // 远山视差：随距离缓慢横移
    var shift = (this.distance * 1.6) % 120;
    ctx.fillStyle = 'rgba(48,54,62,.55)';
    for (var i = -1; i < 5; i++) {
      var x = i * 120 - shift;
      ctx.beginPath();
      ctx.moveTo(x, HORIZON);
      ctx.lineTo(x + 60, HORIZON - 54);
      ctx.lineTo(x + 120, HORIZON);
      ctx.closePath();
      ctx.fill();
    }
    // 太阳
    ctx.fillStyle = 'rgba(255,220,160,.55)';
    ctx.beginPath();
    ctx.arc(288, 84, 30, 0, Math.PI * 2);
    ctx.fill();
  }

  _drawTrack(ctx) {
    var far = this._proj(FOCAL * 9, 0).y;
    var nearL = this._proj(0, -1.5);
    var nearR = this._proj(0, 1.5);
    var farL = this._proj(80, -1.5);
    var farR = this._proj(80, 1.5);

    var g = ctx.createLinearGradient(0, far, 0, BASE_Y);
    g.addColorStop(0, '#6d563e');
    g.addColorStop(1, '#b08b5c');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(farL.x, farL.y);
    ctx.lineTo(farR.x, farR.y);
    ctx.lineTo(nearR.x, nearR.y);
    ctx.lineTo(nearL.x, nearL.y);
    ctx.closePath();
    ctx.fill();

    // 车道分隔线（透视收敛）
    ctx.strokeStyle = 'rgba(255,235,190,.28)';
    ctx.lineWidth = 2;
    [-0.5, 0.5].forEach((lane) => {
      var a = this._proj(0, lane);
      var b = this._proj(80, lane);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    });

    // 横向石砖：按世界坐标滚动，近处间距大、远处密集
    var period = 5;
    var phase = this.distance % period;
    ctx.strokeStyle = 'rgba(80,58,36,.34)';
    ctx.lineWidth = 1.5;
    for (var k = 0; k < 17; k++) {
      var z = k * period - phase;
      if (z < 0) continue;
      var l = this._proj(z, -1.5);
      var r = this._proj(z, 1.5);
      ctx.beginPath();
      ctx.moveTo(l.x, l.y);
      ctx.lineTo(r.x, r.y);
      ctx.stroke();
    }
  }

  _drawSideWalls(ctx) {
    var self = this;
    [ -1.62, 1.62 ].forEach((side) => {
      var near = self._proj(0, side);
      var far = self._proj(80, side);
      ctx.fillStyle = 'rgba(58,44,32,.88)';
      ctx.beginPath();
      ctx.moveTo(near.x, near.y);
      ctx.lineTo(far.x, far.y);
      ctx.lineTo(far.x + side * 70 * far.s, far.y - 150 * far.s);
      ctx.lineTo(near.x + side * 70 * near.s, near.y - 150 * near.s);
      ctx.closePath();
      ctx.fill();

      // 墙上石柱：透视排列
      var period = 10;
      var phase = self.distance % period;
      for (var k = 0; k < 9; k++) {
        var z = k * period - phase;
        if (z < 1) continue;
        var p = self._proj(z, side);
        var w = 20 * p.s;
        var h = 130 * p.s;
        ctx.fillStyle = 'rgba(96,74,52,.92)';
        ctx.fillRect(p.x - w / 2, p.y - h, w, h);
        ctx.fillStyle = 'rgba(40,30,22,.5)';
        ctx.fillRect(p.x - w / 2, p.y - h, w * 0.3, h);
      }
    });
  }

  _drawEvent(ctx, e) {
    if (e.z > 82 || e.z < -3) return;
    if (e.kind === 'coin') {
      var c = this._proj(e.z, e.lane);
      var r = 13 * c.s;
      var cy = c.y - 44 * c.s - (this.jumpT > 0 && this.lane === e.lane ? 0 : 0);
      ctx.save();
      ctx.translate(c.x, cy);
      ctx.scale(Math.max(0.25, Math.abs(Math.cos(this.distance * 0.9))), 1);
      ctx.fillStyle = '#ffd45e';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#d39a22';
      ctx.lineWidth = Math.max(1, 2 * c.s);
      ctx.stroke();
      ctx.fillStyle = '#fff3b0';
      ctx.font = 'bold ' + Math.max(7, 12 * c.s) + 'px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('$', 0, 0);
      ctx.restore();
      return;
    }

    if (e.kind === 'obstacle') {
      var p = this._proj(e.z, e.lane);
      var w = 78 * p.s;
      if (e.type === 'high') {
        // 需要跳过的矮墙
        var h = 30 * p.s;
        ctx.fillStyle = '#7a5738';
        ctx.fillRect(p.x - w / 2, p.y - h, w, h);
        ctx.fillStyle = '#a87c4f';
        ctx.fillRect(p.x - w / 2, p.y - h, w, 6 * p.s);
        ctx.strokeStyle = 'rgba(30,20,12,.6)';
        ctx.lineWidth = 1;
        ctx.strokeRect(p.x - w / 2, p.y - h, w, h);
        ctx.fillStyle = '#ffe9a8';
        ctx.font = 'bold ' + Math.max(8, 14 * p.s) + 'px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('^', p.x, p.y - h / 2 + 4 * p.s);
      } else {
        // 需要滑铲的横杆
        var barH = 16 * p.s;
        var barY = p.y - 62 * p.s;
        ctx.fillStyle = '#5c4630';
        ctx.fillRect(p.x - w / 2, barY, w, barH);
        ctx.fillStyle = '#8a6a44';
        ctx.fillRect(p.x - w / 2, barY, w, 4 * p.s);
        ctx.fillStyle = '#3d2e1e';
        ctx.fillRect(p.x - w / 2 - 4 * p.s, barY - 4 * p.s, 6 * p.s, 80 * p.s);
        ctx.fillRect(p.x + w / 2 - 2 * p.s, barY - 4 * p.s, 6 * p.s, 80 * p.s);
      }
      return;
    }

    if (e.kind === 'junction') {
      // T 型路口：整条路被墙封住，只在正确方向留缺口
      var left = this._proj(e.z, -1.6);
      var right = this._proj(e.z, 1.6);
      var topY = left.y - 96 * left.s;
      var wallH = (left.y - topY);
      ctx.fillStyle = 'rgba(52,38,26,.94)';
      if (e.correct === 1) {
        // 右侧通行，封左侧与中间
        ctx.fillRect(left.x, topY, (right.x - left.x) * 0.62, wallH);
      } else {
        ctx.fillRect(left.x + (right.x - left.x) * 0.38, topY,
          (right.x - left.x) * 0.62, wallH);
      }
      ctx.fillStyle = '#ffd166';
      ctx.font = 'bold ' + Math.max(12, 26 * left.s) + 'px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(e.correct < 0 ? '<<<' : '>>>', CX, topY + wallH * 0.55);
    }
  }

  _drawMonster(ctx) {
    if (this.monsterZ < -12) return;
    var p = this._proj(this.monsterZ, this.lane);
    var alpha = Utils.clamp((this.monsterZ + 12) / 9, 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha;
    var s = Math.min(p.s, 1.8);
    ctx.fillStyle = '#2b1a24';
    ctx.beginPath();
    ctx.ellipse(p.x, BASE_Y - 6, 78 * s, 44 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff5a5a';
    ctx.beginPath();
    ctx.arc(p.x - 24 * s, BASE_Y - 26 * s, 6 * s, 0, Math.PI * 2);
    ctx.arc(p.x + 24 * s, BASE_Y - 26 * s, 6 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _drawPlayer(ctx) {
    var base = this._proj(0, this.lane);
    var jumpH = 0;
    if (this.jumpT > 0) {
      var t = 1 - this.jumpT / 620;
      jumpH = Math.sin(t * Math.PI) * 70;
    }
    var crouch = this.slideT > 0 ? 0.55 : 1;
    var x = base.x;
    var y = base.y - 44 - jumpH;

    ctx.save();
    ctx.translate(x, y);
    // 影子
    ctx.globalAlpha = 0.3;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(0, 44 + jumpH, 22 * crouch, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.scale(1, crouch);
    // 身体
    ctx.fillStyle = '#e8d5a8';
    ctx.fillRect(-9, -10, 18, 34);
    // 头
    ctx.fillStyle = '#f2dfb6';
    ctx.beginPath();
    ctx.arc(0, -20, 12, 0, Math.PI * 2);
    ctx.fill();
    // 帽子
    ctx.fillStyle = '#7b4a2d';
    ctx.fillRect(-13, -34, 26, 8);
    // 背包
    ctx.fillStyle = '#6d4a34';
    ctx.fillRect(-14, -4, 7, 22);
    // 腿
    ctx.fillStyle = '#4c6c8a';
    ctx.fillRect(-8, 22, 6, 16);
    ctx.fillRect(3, 22, 6, 16);
    ctx.restore();
  }
}

const game = new TempleGame();
export default game;
