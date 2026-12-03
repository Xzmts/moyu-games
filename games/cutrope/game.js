/**
 * games/cutrope/game.js - 割绳子（Matter.js 物理，3 关）
 *
 * 糖果由 1~3 根 Matter.Constraint 悬挂；手指 swipe 划过绳段即割断，
 * 可割次数 = 绳子总数；糖果进小怪物嘴 +1000，每颗星 +500；
 * 掉出屏幕或超时失败；全关卡通关走 advanceLevel 串联。
 */
import { GameBase } from '../../assets/js/core/GameBase.js';
import { getGame } from '../../assets/js/data/games.js';

var Matter = window.Matter;
var Bodies = Matter.Bodies;
var Body = Matter.Body;
var Composite = Matter.Composite;
var Constraint = Matter.Constraint;
var Events = Matter.Events;

var meta = getGame('cutrope');
var TAU = Math.PI * 2;
var CANDY_R = 16;
var TIME_LIMIT = 25;

var LEVELS = [
  {
    candy: { x: 150, y: 210 },
    anchors: [{ x: 150, y: 90 }],
    monster: { x: 150, y: 540 },
    stars: [{ x: 150, y: 300 }, { x: 150, y: 390 }, { x: 150, y: 470 }]
  },
  {
    candy: { x: 160, y: 200 },
    anchors: [{ x: 110, y: 90 }, { x: 210, y: 90 }],
    monster: { x: 270, y: 520 },
    stars: [{ x: 200, y: 300 }, { x: 240, y: 380 }, { x: 265, y: 460 }]
  },
  {
    candy: { x: 180, y: 200 },
    anchors: [{ x: 110, y: 85 }, { x: 180, y: 85 }, { x: 250, y: 85 }],
    monster: { x: 70, y: 540 },
    stars: [{ x: 130, y: 270 }, { x: 90, y: 360 }, { x: 70, y: 460 }]
  }
];

class CutRopeGame extends GameBase {
  constructor() {
    super({
      id: meta.id,
      canvas: document.getElementById('game-canvas'),
      width: meta.width,
      height: meta.height
    });

    if (this.input) {
      this.input.on('down', (p) => {
        if (this.state !== 'running' || this.resolving) return;
        this.swipe.active = true;
        this.swipe.x = p.x;
        this.swipe.y = p.y;
        this.trail = [{ x: p.x, y: p.y, t: 1 }];
      });
      this.input.on('move', (p) => {
        if (this.state !== 'running' || !this.swipe.active || this.resolving) return;
        var dx = p.x - this.swipe.x;
        var dy = p.y - this.swipe.y;
        this.trail.push({ x: p.x, y: p.y, t: 1 });
        if (this.trail.length > 24) this.trail.shift();
        if (Math.hypot(dx, dy) >= 3 && this.candy) {
          var a = { x: this.swipe.x, y: this.swipe.y };
          var b = { x: p.x, y: p.y };
          for (var i = 0; i < this.ropes.length; i++) {
            var rope = this.ropes[i];
            if (rope.cut) continue;
            var c = rope.anchor;
            var d = this.candy.position;
            if (segIntersect(a, b, c, { x: d.x, y: d.y })) {
              this._cutRope(rope);
            }
          }
        }
        this.swipe.x = p.x;
        this.swipe.y = p.y;
      });
      this.input.on('up', () => {
        this.swipe.active = false;
      });
    }

    // 框架首次 mount 只调用 start()，不会自动调用 init()，这里自行初始化。
    this.init();
  }

  init() {
    this.score = 0;
    this.bridge.setScore(0);
    this._buildLevel(1);
  }

  // 供 GameBase.advanceLevel() 调用：只重建本关实体，保留分数
  loadLevel(n) {
    this._buildLevel(n);
  }

  _buildLevel(n) {
    var def = LEVELS[Math.min(n, LEVELS.length) - 1];
    if (this.engine) {
      Events.off(this.engine);
      Composite.clear(this.engine.world, false, true);
    }
    this.engine = Matter.Engine.create();
    this.engine.gravity.y = 1;
    this.world = this.engine.world;

    this.ropes = [];
    this.stars = [];
    this.particles = [];
    this.swipe = { active: false, x: 0, y: 0 };
    this.trail = [];
    this.cutsUsed = 0;
    this.starsTaken = 0;
    this.timeLeft = TIME_LIMIT;
    this.resolving = false;
    this.resolveT = 0;
    this.pendingResult = '';
    this.message = '';
    this.messageT = 0;
    this.monster = { x: def.monster.x, y: def.monster.y, r: 30 };

    var candy = Bodies.circle(def.candy.x, def.candy.y, CANDY_R, {
      restitution: 0.12,
      friction: 0.05,
      frictionAir: 0.004,
      density: 0.0016
    });
    candy.gdata = { kind: 'candy' };
    Composite.add(this.world, candy);
    this.candy = candy;

    for (var i = 0; i < def.anchors.length; i++) {
      var an = def.anchors[i];
      var len = Math.hypot(candy.position.x - an.x, candy.position.y - an.y);
      var con = Constraint.create({
        pointA: { x: an.x, y: an.y },
        bodyB: candy,
        length: len,
        stiffness: 0.92,
        damping: 0.04
      });
      Composite.add(this.world, con);
      this.ropes.push({ constraint: con, anchor: { x: an.x, y: an.y }, cut: false });
    }

    for (var j = 0; j < def.stars.length; j++) {
      this.stars.push({ x: def.stars[j].x, y: def.stars[j].y, r: 11, taken: false, pulse: 0 });
    }
  }

  _cutRope(rope) {
    rope.cut = true;
    this.cutsUsed++;
    Composite.remove(this.world, rope.constraint);
    var p = this.candy.position;
    var mx = (rope.anchor.x + p.x) / 2;
    var my = (rope.anchor.y + p.y) / 2;
    this._burst(mx, my, '#8d5524', 6);
  }

  _burst(x, y, color, n) {
    for (var i = 0; i < n; i++) {
      var a = (i / n) * TAU;
      this.particles.push({
        x: x, y: y, vx: Math.cos(a) * 2.6, vy: Math.sin(a) * 2.6 - 1,
        color: color, t: 1
      });
    }
  }

  _addScore(n) {
    this.score += n;
    this.bridge.setScore(this.score);
  }

  _say(text, sec) {
    this.message = text;
    this.messageT = sec;
  }

  _win() {
    if (this.resolving) return;
    this.resolving = true;
    this.resolveT = 1.4;
    this.pendingResult = 'win';
    this._addScore(1000);
    this._say('+1000', 1.2);
    this._burst(this.monster.x, this.monster.y, '#ffd166', 10);
  }

  _lose() {
    if (this.resolving) return;
    this.resolving = true;
    this.resolveT = 1.4;
    this.pendingResult = 'lose';
  }

  // ---------- 固定步长逻辑 ----------

  update(dt) {
    if (this.state !== 'running') return;
    var step = Math.min(dt, 20);
    var sec = step / 1000;

    if (!this.resolving) {
      Matter.Engine.update(this.engine, step);
      this.timeLeft -= sec;
      if (this.timeLeft <= 0) {
        this.timeLeft = 0;
        this._lose();
      }
    }

    // 星星
    if (this.candy) {
      var cp = this.candy.position;
      for (var i = 0; i < this.stars.length; i++) {
        var st = this.stars[i];
        if (st.taken) continue;
        var dx = cp.x - st.x;
        var dy = cp.y - st.y;
        if (dx * dx + dy * dy <= (CANDY_R + st.r) * (CANDY_R + st.r)) {
          st.taken = true;
          this.starsTaken++;
          this._addScore(500);
          this._say('STAR +500', 0.9);
          this._burst(st.x, st.y, '#ffd166', 6);
        }
        if (st.pulse > 0) st.pulse = Math.max(0, st.pulse - sec * 2);
      }

      // 进嘴判定
      if (!this.resolving) {
        var mx = cp.x - this.monster.x;
        var my = cp.y - (this.monster.y + 14);
        var reach = 24 + CANDY_R * 0.3;
        if (mx * mx + my * my <= reach * reach) {
          this._win();
        } else if (cp.y > this.height + 40 || cp.x < -50 || cp.x > this.width + 50) {
          this._lose();
        }
      }
    }

    for (var k = this.particles.length - 1; k >= 0; k--) {
      var p = this.particles[k];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.12;
      p.t -= sec * 1.5;
      if (p.t <= 0) this.particles.splice(k, 1);
    }
    for (var q = this.trail.length - 1; q >= 0; q--) {
      this.trail[q].t -= sec * 2.2;
      if (this.trail[q].t <= 0) this.trail.splice(q, 1);
    }
    if (this.messageT > 0) this.messageT = Math.max(0, this.messageT - sec);

    if (this.resolving) {
      this.resolveT -= sec;
      if (this.resolveT <= 0) {
        var result = this.pendingResult;
        this.resolving = false;
        this.pendingResult = '';
        if (result === 'win') {
          if (this.level < LEVELS.length) {
            this.advanceLevel();
          } else {
            this._say('全部通关！', 1);
            this.gameOver(this.score);
          }
        } else {
          this.gameOver(this.score);
        }
      }
    }
  }

  // ---------- 绘制 ----------

  render(alpha) {
    var ctx = this.ctx;
    if (!ctx) return;
    var W = this.width, H = this.height;

    ctx.clearRect(0, 0, W, H);
    var bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#bfe9ff');
    bg.addColorStop(0.65, '#e8f8e0');
    bg.addColorStop(1, '#ffe6b8');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // 草地
    ctx.fillStyle = '#8fd46c';
    ctx.fillRect(0, H - 58, W, 58);
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    for (var d = 0; d < 12; d++) ctx.fillRect((d * 41) % W, H - 44 + (d % 2) * 14, 10, 3);

    // 绳子
    if (this.candy) {
      var cp = this.candy.position;
      for (var i = 0; i < this.ropes.length; i++) {
        var rope = this.ropes[i];
        if (rope.cut) continue;
        ctx.strokeStyle = '#8d5524';
        ctx.lineWidth = 3.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(rope.anchor.x, rope.anchor.y);
        ctx.lineTo(cp.x, cp.y);
        ctx.stroke();
        ctx.fillStyle = '#6d3f14';
        ctx.beginPath();
        ctx.arc(rope.anchor.x, rope.anchor.y, 6, 0, TAU);
        ctx.fill();
      }
    }

    // 星星
    for (var j = 0; j < this.stars.length; j++) {
      var st = this.stars[j];
      if (st.taken) continue;
      this._drawStar(ctx, st.x, st.y, st.r + st.pulse * 3);
    }

    // 小怪物
    this._drawMonster(ctx, this.monster.x, this.monster.y, this.monster.r);

    // 糖果
    if (this.candy) {
      var p = this.candy.position;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(this.candy.angle);
      ctx.fillStyle = '#fff1f6';
      ctx.beginPath();
      ctx.moveTo(-CANDY_R - 10, -7);
      ctx.lineTo(-CANDY_R + 2, -CANDY_R + 2);
      ctx.lineTo(-CANDY_R + 2, CANDY_R - 2);
      ctx.lineTo(-CANDY_R - 10, 7);
      ctx.moveTo(CANDY_R + 10, -7);
      ctx.lineTo(CANDY_R - 2, -CANDY_R + 2);
      ctx.lineTo(CANDY_R - 2, CANDY_R - 2);
      ctx.lineTo(CANDY_R + 10, 7);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 0, CANDY_R, 0, TAU);
      var rg = ctx.createRadialGradient(-5, -6, 2, 0, 0, CANDY_R + 2);
      rg.addColorStop(0, '#ff9ec4');
      rg.addColorStop(1, '#e5397a');
      ctx.fillStyle = rg;
      ctx.fill();
      ctx.strokeStyle = '#ad1457';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, CANDY_R * 0.62, -2.5, -1.2);
      ctx.stroke();
      ctx.restore();
    }

    // 划动轨迹
    if (this.trail.length > 1) {
      ctx.save();
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      for (var t = 1; t < this.trail.length; t++) {
        var a = this.trail[t - 1];
        var b = this.trail[t];
        ctx.globalAlpha = Math.max(0, b.t) * 0.7;
        ctx.strokeStyle = '#ff7043';
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 粒子
    for (var q = 0; q < this.particles.length; q++) {
      var pt = this.particles[q];
      ctx.globalAlpha = Math.max(0, pt.t);
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x - 3, pt.y - 3, 6, 6);
    }
    ctx.globalAlpha = 1;

    // HUD
    ctx.fillStyle = 'rgba(60,50,40,0.75)';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    var cutsLeft = 0;
    for (var c = 0; c < this.ropes.length; c++) if (!this.ropes[c].cut) cutsLeft++;
    ctx.fillText('CUTS ' + cutsLeft + '/' + this.ropes.length, 16, 26);
    ctx.textAlign = 'right';
    ctx.fillText('STAR ' + this.starsTaken + '/' + this.stars.length, W - 16, 26);
    ctx.fillStyle = this.timeLeft < 6 ? '#d84315' : 'rgba(60,50,40,0.6)';
    ctx.textAlign = 'center';
    ctx.fillText(Math.ceil(this.timeLeft) + 's', W / 2, 26);

    if (this.messageT > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, this.messageT * 2);
      ctx.fillStyle = '#c2185b';
      ctx.font = 'bold 22px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(this.message, W / 2, 340);
      ctx.restore();
    }

    if (this.resolving) {
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.fillRect(0, 250, W, 108);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 28px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(this.pendingResult === 'win' ? '过关!' : '失败', W / 2, 300);
    }
  }

  _drawStar(ctx, x, y, r) {
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    for (var i = 0; i < 10; i++) {
      var rad = i % 2 === 0 ? r : r * 0.45;
      var a = -Math.PI / 2 + i * Math.PI / 5;
      var px = Math.cos(a) * rad;
      var py = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = '#ffd166';
    ctx.fill();
    ctx.strokeStyle = '#f9a825';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  _drawMonster(ctx, x, y, r) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = '#5a3a86';
    ctx.beginPath();
    ctx.arc(0, 0, r + 5, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#8bc34a';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#33691e';
    ctx.lineWidth = 2;
    ctx.stroke();
    // 眼睛
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(-11, -12, 7, 0, TAU);
    ctx.arc(11, -12, 7, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.arc(-10, -12, 3, 0, TAU);
    ctx.arc(12, -12, 3, 0, TAU);
    ctx.fill();
    // 嘴
    ctx.fillStyle = '#3e2723';
    ctx.beginPath();
    ctx.ellipse(0, 14, 17, 12, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(-12, 8);
    ctx.lineTo(-7, 14);
    ctx.lineTo(-3, 8);
    ctx.moveTo(3, 8);
    ctx.lineTo(7, 14);
    ctx.lineTo(12, 8);
    ctx.fill();
    ctx.restore();
  }

  destroy() {
    if (this.engine) {
      Events.off(this.engine);
      Composite.clear(this.engine.world, false, true);
      this.engine = null;
    }
    super.destroy();
  }
}

function cross(a, b, c) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function segIntersect(p1, p2, p3, p4) {
  var d1 = cross(p3, p4, p1);
  var d2 = cross(p3, p4, p2);
  var d3 = cross(p1, p2, p3);
  var d4 = cross(p1, p2, p4);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) &&
    ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

export default new CutRopeGame();
