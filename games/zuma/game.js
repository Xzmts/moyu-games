/**
 * games/zuma/game.js - 祖玛
 *
 * Canvas 渲染，3 关。彩球沿 Catmull-Rom 样条轨道向洞口滚动，
 * 中心炮台插球，同色 >=3 消除；消除后两端以回弹速度闭合，
 * 闭合瞬间再次判定形成连锁（×2 / ×3）。
 * 关卡只在内存中串联（advanceLevel），绝不写 localStorage。
 */

import { GameBase } from '../../assets/js/core/GameBase.js';
import Utils from '../../assets/js/core/Utils.js';
import { getGame } from '../../assets/js/data/games.js';

const meta = getGame('zuma');

const BR = 12;            // 球半径
const SPACING = 23;       // 球链间距
const RETRACT = 190;      // 回弹闭合速度 px/s
const SHOT_SPEED = 660;   // px/s

const COLORS = [
  '#ff5a6e', '#ffc93c', '#4fc3f7',
  '#5ed3a0', '#b07cff', '#ff8a3d'
];

// 每关轨道控制点（末点为洞口），炮台位置单独给出
const LEVELS = [
  {
    cannon: { x: 180, y: 386 },
    points: [
      [-30, 120], [80, 108], [205, 100], [300, 135], [322, 220],
      [258, 282], [140, 282], [62, 332], [62, 420], [142, 470],
      [262, 470], [302, 530], [302, 616]
    ],
    count: 22, colors: 4, speed: 11
  },
  {
    cannon: { x: 176, y: 246 },
    points: [
      [388, 100], [280, 88], [150, 100], [52, 152], [40, 262],
      [104, 332], [224, 340], [302, 382], [302, 472], [230, 532],
      [120, 532], [48, 492], [38, 566]
    ],
    count: 28, colors: 5, speed: 14
  },
  {
    cannon: { x: 180, y: 430 },
    points: [
      [-30, 566], [82, 574], [202, 562], [302, 502], [302, 402],
      [220, 340], [100, 340], [50, 268], [72, 178], [162, 148],
      [262, 180], [302, 240], [180, 56]
    ],
    count: 34, colors: 6, speed: 17
  }
];

function catmull(p0, p1, p2, p3, t) {
  var t2 = t * t;
  var t3 = t2 * t;
  return 0.5 * (
    2 * p1 + (-p0 + p2) * t +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  );
}

class ZumaGame extends GameBase {
  constructor() {
    super({
      id: meta.id,
      canvas: document.getElementById('game-canvas'),
      width: meta.width,
      height: meta.height
    });

    this._buildUI();

    if (this.input) {
      this.input.on('down', (p) => this._onDown(p));
      this.input.on('move', (p) => this._onMove(p));
      this.input.on('up', (p) => this._onUp(p));
    }

    // 框架 start() 不调用 init()，必须在构造时自行初始化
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

    var swap = document.createElement('button');
    swap.textContent = '换球';
    swap.setAttribute('type', 'button');
    swap.style.cssText = [
      'pointer-events:auto', 'position:absolute', 'left:12px', 'bottom:12px',
      'padding:7px 14px', 'border-radius:999px', 'border:1px solid rgba(255,255,255,.45)',
      'background:rgba(24,18,38,.86)', 'color:#fff', 'font-size:13px',
      'font-weight:600', 'letter-spacing:1px', 'cursor:pointer', 'touch-action:manipulation'
    ].join(';');
    swap.addEventListener('click', (e) => {
      e.preventDefault();
      this._swapBall();
    });
    ui.appendChild(swap);

    var notice = document.createElement('div');
    notice.style.cssText = [
      'position:absolute', 'left:50%', 'top:20%', 'transform:translate(-50%,-50%)',
      'padding:10px 22px', 'border-radius:14px', 'background:rgba(16,12,28,.88)',
      'color:#ffe9a8', 'font-size:22px', 'font-weight:700', 'letter-spacing:2px',
      'white-space:nowrap', 'opacity:0', 'transition:opacity .18s'
    ].join(';');
    ui.appendChild(notice);

    var loading = document.createElement('div');
    loading.textContent = '准备中...';
    loading.style.cssText = [
      'position:absolute', 'inset:0', 'display:flex', 'align-items:center',
      'justify-content:center', 'background:linear-gradient(160deg,#21162e,#3a243c)',
      'color:#d9b8c8', 'font-size:14px', 'letter-spacing:2px', 'z-index:2'
    ].join(';');
    ui.appendChild(loading);

    stage.appendChild(ui);
    this._noticeEl = notice;
    this._loadingEl = loading;
  }

  _toast(text, ms) {
    if (!this._noticeEl) return;
    this._noticeEl.textContent = text;
    this._noticeEl.style.opacity = text ? '1' : '0';
    this.toastTime = text ? (ms || 900) : 0;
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
    this.cfg = cfg;
    this.cannon = { x: cfg.cannon.x, y: cfg.cannon.y };
    this.maxColors = cfg.colors;
    this.speed = cfg.speed;
    this._samplePath(cfg.points);

    this.chain = [];
    for (var i = 0; i < cfg.count; i++) {
      var color = Utils.randInt(0, this.maxColors - 1);
      // 初始球链不出现三连，避免开局自动消除
      if (i >= 2 && this.chain[i - 1].color === color && this.chain[i - 2].color === color) {
        color = (color + 1 + Utils.randInt(0, this.maxColors - 2)) % this.maxColors;
      }
      this.chain.push({ color: color, prog: (cfg.count - 1 - i) * SPACING });
    }

    this.shot = null;
    this.aiming = false;
    this.aimDir = { x: 0, y: -1 };
    this.current = this._pickColor();
    this.next = this._pickColor();
    this.particles = [];
    this.retracting = false;
    this.pendingMultiplier = 1;
    this.clearTimer = 0;
    this.toastTime = 0;
    if (this._noticeEl) this._noticeEl.style.opacity = '0';
    this._toast('第 ' + n + ' 关', 1000);
  }

  _samplePath(ctrl) {
    var pts = [];
    for (var i = 0; i < ctrl.length - 1; i++) {
      var p0 = ctrl[Math.max(0, i - 1)];
      var p1 = ctrl[i];
      var p2 = ctrl[i + 1];
      var p3 = ctrl[Math.min(ctrl.length - 1, i + 2)];
      var steps = 18;
      for (var s = 0; s < steps; s++) {
        var t = s / steps;
        pts.push({
          x: catmull(p0[0], p1[0], p2[0], p3[0], t),
          y: catmull(p0[1], p1[1], p2[1], p3[1], t)
        });
      }
    }
    var last = ctrl[ctrl.length - 1];
    pts.push({ x: last[0], y: last[1] });

    var acc = 0;
    this.path = [];
    for (var k = 0; k < pts.length; k++) {
      if (k > 0) {
        var dx = pts[k].x - pts[k - 1].x;
        var dy = pts[k].y - pts[k - 1].y;
        acc += Math.sqrt(dx * dx + dy * dy);
      }
      this.path.push({ x: pts[k].x, y: pts[k].y, s: acc });
    }
    this.pathLen = acc;
    this.hole = { x: last[0], y: last[1] };
  }

  _posAt(prog) {
    var path = this.path;
    if (prog <= 0) {
      return { x: path[0].x, y: path[0].y, tx: 1, ty: 0 };
    }
    if (prog >= this.pathLen) {
      var a = path[path.length - 2];
      var b = path[path.length - 1];
      return { x: b.x, y: b.y, tx: b.x - a.x, ty: b.y - a.y };
    }
    var lo = 0;
    var hi = path.length - 1;
    while (lo + 1 < hi) {
      var mid = (lo + hi) >> 1;
      if (path[mid].s <= prog) lo = mid;
      else hi = mid;
    }
    var p = path[lo];
    var q = path[hi];
    var span = q.s - p.s || 1;
    var t = (prog - p.s) / span;
    return {
      x: Utils.lerp(p.x, q.x, t),
      y: Utils.lerp(p.y, q.y, t),
      tx: (q.x - p.x) / span,
      ty: (q.y - p.y) / span
    };
  }

  _pickColor() {
    var present = [];
    for (var i = 0; i < this.chain.length; i++) {
      if (present.indexOf(this.chain[i].color) < 0) present.push(this.chain[i].color);
    }
    if (!present.length) return Utils.randInt(0, this.maxColors - 1);
    return Utils.pick(present);
  }

  _swapBall() {
    if (this.state !== 'running' || this.clearTimer > 0 || this.shot) return;
    var t = this.current;
    this.current = this.next;
    this.next = t;
  }

  // ---------------------------------------------------------------- 输入

  _setAim(p) {
    var dx = p.x - this.cannon.x;
    var dy = p.y - this.cannon.y;
    var len = Math.sqrt(dx * dx + dy * dy) || 1;
    this.aimDir = { x: dx / len, y: dy / len };
  }

  _onDown(p) {
    if (this.state !== 'running' || this.clearTimer > 0 || this.shot) return;
    this.aiming = true;
    this._setAim(p);
  }

  _onMove(p) {
    if (!this.aiming || this.state !== 'running') return;
    this._setAim(p);
  }

  _onUp(p) {
    if (!this.aiming) return;
    this.aiming = false;
    if (this.state !== 'running' || this.shot || this.clearTimer > 0) return;
    this._setAim(p);
    this._fire();
  }

  _fire() {
    this.shot = {
      x: this.cannon.x + this.aimDir.x * 24,
      y: this.cannon.y + this.aimDir.y * 24,
      vx: this.aimDir.x * SHOT_SPEED,
      vy: this.aimDir.y * SHOT_SPEED,
      color: this.current
    };
    this.current = this.next;
    this.next = this._pickColor();
  }

  // ---------------------------------------------------------------- 逻辑

  update(dt) {
    if (this.state !== 'running') return;
    var sec = dt / 1000;

    if (this.toastTime > 0) {
      this.toastTime -= dt;
      if (this.toastTime <= 0) this._toast('');
    }

    if (this.clearTimer > 0) {
      this.clearTimer -= dt;
      if (this.clearTimer <= 0) {
        if (this.level >= LEVELS.length) this.gameOver(this.score);
        else this.advanceLevel();
      }
      return;
    }

    this._updateChain(sec);
    if (this.state !== 'running') return;
    this._updateShot(sec);
    this._updateParticles(sec);
  }

  _updateChain(sec) {
    var chain = this.chain;
    var i;
    for (i = 0; i < chain.length; i++) chain[i].prog += this.speed * sec;

    for (i = 1; i < chain.length; i++) {
      var desired = chain[i - 1].prog - SPACING;
      if (chain[i].prog < desired) {
        chain[i].prog = Math.min(desired, chain[i].prog + RETRACT * sec);
      } else {
        chain[i].prog = desired;
      }
    }

    if (this.retracting && chain.length >= 2) {
      var maxGap = 0;
      for (i = 1; i < chain.length; i++) {
        var gap = chain[i - 1].prog - chain[i].prog - SPACING;
        if (gap > maxGap) maxGap = gap;
      }
      if (maxGap <= 2.5) {
        this.retracting = false;
        this._scanChainReaction();
      }
    }

    if (chain.length && chain[0].prog >= this.pathLen) {
      this.gameOver(this.score);
    }
  }

  _updateShot(sec) {
    var shot = this.shot;
    if (!shot) return;

    var steps = 3;
    for (var s = 0; s < steps; s++) {
      shot.x += shot.vx * sec / steps;
      shot.y += shot.vy * sec / steps;

      if (!this.chain.length) break;
      var best = -1;
      var bestD = Infinity;
      var hitR = BR * 2 - 1;
      for (var i = 0; i < this.chain.length; i++) {
        var pos = this._posAt(this.chain[i].prog);
        var dx = shot.x - pos.x;
        var dy = shot.y - pos.y;
        var d = dx * dx + dy * dy;
        if (d < bestD) { bestD = d; best = i; }
      }
      if (best >= 0 && bestD <= hitR * hitR) {
        this.shot = null;
        this._insert(shot, best);
        return;
      }
      if (shot.x < -30 || shot.x > this.width + 30 ||
          shot.y < -30 || shot.y > this.height + 30) {
        this.shot = null;
        return;
      }
    }
  }

  _insert(shot, nearest) {
    var pos = this._posAt(this.chain[nearest].prog);
    var ahead = (shot.x - pos.x) * pos.tx + (shot.y - pos.y) * pos.ty;
    var index = ahead > 0 ? nearest : nearest + 1;
    if (index > this.chain.length) index = this.chain.length;

    var newProg = index === 0
      ? this.chain[0].prog + SPACING
      : this.chain[index - 1].prog - SPACING;
    this.chain.splice(index, 0, { color: shot.color, prog: newProg });
    for (var i = index + 1; i < this.chain.length; i++) {
      this.chain[i].prog = this.chain[i - 1].prog - SPACING;
    }

    var run = this._runAt(index);
    if (run.length >= 3) this._eliminate(run, 1);
  }

  _runAt(index) {
    var color = this.chain[index].color;
    var a = index;
    var b = index;
    while (a > 0 && this.chain[a - 1].color === color) a--;
    while (b < this.chain.length - 1 && this.chain[b + 1].color === color) b++;
    var out = [];
    for (var i = a; i <= b; i++) out.push(i);
    return out;
  }

  // 消除后右侧球链以回弹速度闭合，闭合瞬间再判定连锁
  _scanChainReaction() {
    var groups = [];
    var start = 0;
    for (var i = 1; i <= this.chain.length; i++) {
      if (i === this.chain.length || this.chain[i].color !== this.chain[start].color) {
        if (i - start >= 3) {
          var g = [];
          for (var k = start; k < i; k++) g.push(k);
          groups.push(g);
        }
        start = i;
      }
    }
    if (groups.length) this._eliminate(groups[0], this.pendingMultiplier);
    else this.pendingMultiplier = 1;
  }

  _eliminate(indices, multiplier) {
    var self = this;
    indices.forEach(function (idx) {
      var ball = self.chain[idx];
      if (!ball) return;
      var p = self._posAt(ball.prog);
      for (var k = 0; k < 6; k++) {
        self.particles.push({
          x: p.x, y: p.y,
          vx: Utils.rand(-90, 90),
          vy: Utils.rand(-90, 90),
          life: 1,
          color: COLORS[ball.color]
        });
      }
    });

    var set = {};
    indices.forEach(function (i) { set[i] = true; });
    this.chain = this.chain.filter(function (_, i) { return !set[i]; });

    var gain = indices.length * 10 * multiplier;
    this._addScore(gain);
    if (multiplier >= 2) this._toast('连锁 x' + multiplier, 900);

    this.retracting = true;
    this.pendingMultiplier = multiplier + 1;

    if (!this.chain.length) {
      this.retracting = false;
      this.clearTimer = 1300;
      this._toast(this.level >= LEVELS.length ? '全部通关！' : '过关！', 0);
    }
  }

  _updateParticles(sec) {
    for (var i = this.particles.length - 1; i >= 0; i--) {
      var p = this.particles[i];
      p.x += p.vx * sec;
      p.y += p.vy * sec;
      p.life -= sec * 1.8;
      if (p.life <= 0) this.particles.splice(i, 1);
    }
  }

  _addScore(n) {
    this.score += n;
    this.bridge.setScore(this.score);
  }

  // ---------------------------------------------------------------- 渲染

  render(alpha) {
    var ctx = this.ctx;
    if (!ctx) return;

    var bg = ctx.createLinearGradient(0, 0, 0, this.height);
    bg.addColorStop(0, '#2a1c32');
    bg.addColorStop(1, '#140e1e');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, this.width, this.height);

    this._drawTrack(ctx);
    this._drawHole(ctx);

    // 球链
    for (var i = this.chain.length - 1; i >= 0; i--) {
      var p = this._posAt(this.chain[i].prog);
      this._drawBall(ctx, p.x, p.y, COLORS[this.chain[i].color], BR);
    }

    // 粒子
    for (var k = 0; k < this.particles.length; k++) {
      var pt = this.particles[k];
      ctx.globalAlpha = Math.max(0, pt.life);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 飞行球
    if (this.shot) this._drawBall(ctx, this.shot.x, this.shot.y, COLORS[this.shot.color], BR);

    // 辅助线
    if (this.aiming && !this.shot) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,232,170,.55)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 8]);
      ctx.beginPath();
      ctx.moveTo(this.cannon.x, this.cannon.y);
      ctx.lineTo(
        this.cannon.x + this.aimDir.x * 180,
        this.cannon.y + this.aimDir.y * 180
      );
      ctx.stroke();
      ctx.restore();
    }

    // 炮台
    ctx.fillStyle = '#4caf7d';
    ctx.beginPath();
    ctx.arc(this.cannon.x, this.cannon.y, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#2e7d5b';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.save();
    ctx.translate(this.cannon.x, this.cannon.y);
    ctx.rotate(Math.atan2(this.aimDir.y, this.aimDir.x));
    ctx.fillStyle = '#7bd6a6';
    ctx.fillRect(0, -6, 30, 12);
    ctx.restore();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(this.cannon.x - 7, this.cannon.y - 8, 4, 0, Math.PI * 2);
    ctx.arc(this.cannon.x + 7, this.cannon.y - 8, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#183a2a';
    ctx.beginPath();
    ctx.arc(this.cannon.x - 7, this.cannon.y - 8, 2, 0, Math.PI * 2);
    ctx.arc(this.cannon.x + 7, this.cannon.y - 8, 2, 0, Math.PI * 2);
    ctx.fill();

    this._drawBall(ctx, this.cannon.x, this.cannon.y + 14, COLORS[this.current], BR - 1);

    // 下一发预览
    ctx.fillStyle = 'rgba(255,235,245,.8)';
    ctx.font = '11px -apple-system, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('下一发', this.width - 14, this.height - 34);
    this._drawBall(ctx, this.width - 30, this.height - 16, COLORS[this.next], 9);
  }

  _drawTrack(ctx) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(this.path[0].x, this.path[0].y);
    for (var i = 1; i < this.path.length; i++) ctx.lineTo(this.path[i].x, this.path[i].y);
    ctx.strokeStyle = '#4a3348';
    ctx.lineWidth = 34;
    ctx.stroke();
    ctx.strokeStyle = '#6b4b64';
    ctx.lineWidth = 28;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,220,235,.16)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // 轨道枕木：沿路径每 26px 画一条短刻线，强化轨道感
    ctx.strokeStyle = 'rgba(24,14,26,.34)';
    ctx.lineWidth = 2;
    for (var s = 0; s < this.pathLen; s += 26) {
      var p = this._posAt(s);
      var nx = -p.ty;
      var ny = p.tx;
      var len = Math.sqrt(nx * nx + ny * ny) || 1;
      nx /= len; ny /= len;
      ctx.beginPath();
      ctx.moveTo(p.x - nx * 13, p.y - ny * 13);
      ctx.lineTo(p.x + nx * 13, p.y + ny * 13);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawHole(ctx) {
    var h = this.hole;
    var g = ctx.createRadialGradient(h.x, h.y, 2, h.x, h.y, 20);
    g.addColorStop(0, '#000');
    g.addColorStop(0.7, '#1a0f1c');
    g.addColorStop(1, '#5a374f');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(h.x, h.y, 19, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#b989a8';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  _drawBall(ctx, x, y, color, r) {
    var g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, 1, x, y, r);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.22, color);
    g.addColorStop(1, color);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,.32)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

const game = new ZumaGame();
export default game;
