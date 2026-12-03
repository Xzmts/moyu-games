/**
 * games/angrybirds/game.js - 愤怒的小鸟（Matter.js 物理，3 关）
 *
 * 弹弓拖拽发射；普通鸟 + 加速鸟（飞行中 tap 加速一次）；
 * 木/石/玻璃三类可破坏方块与绿猪；击杀每头猪 +5000、每毁一块 +500、
 * 通关时每只未使用鸟 +10000；全灭绿猪过关，鸟用尽仍有猪则失败。
 */
import { GameBase } from '../../assets/js/core/GameBase.js';
import { getGame } from '../../assets/js/data/games.js';

var Matter = window.Matter;
var Bodies = Matter.Bodies;
var Body = Matter.Body;
var Composite = Matter.Composite;
var Events = Matter.Events;

var meta = getGame('angrybirds');
var TAU = Math.PI * 2;

var ANCHOR = { x: 78, y: 430 };
var BIRD_R = 14;
var GROUND_Y = 570;
var MAX_PULL = 90;
// Matter 默认重力：gravity.y * gravity.scale * dt^2，约 0.278 px/step^2
var G_STEP = 0.278;

var MAT = {
  wood: { color: '#c98b5e', stroke: '#8d5e3c', density: 0.0015, friction: 0.6, restitution: 0.05, hp: 3 },
  stone: { color: '#9e9e9e', stroke: '#6d6d6d', density: 0.004, friction: 0.7, restitution: 0.02, hp: 6 },
  glass: { color: '#7fd6f0', stroke: '#3aa6c9', density: 0.0008, friction: 0.3, restitution: 0.1, hp: 1 }
};

// 每关：鸟序列、方块、绿猪、静态平台
var LEVELS = [
  {
    birds: ['normal', 'normal', 'speed'],
    blocks: [
      { x: 248, y: 525, w: 18, h: 90, mat: 'wood' },
      { x: 312, y: 525, w: 18, h: 90, mat: 'wood' },
      { x: 280, y: 474, w: 96, h: 16, mat: 'wood' }
    ],
    pigs: [{ x: 280, y: 554, r: 16 }],
    platforms: []
  },
  {
    birds: ['normal', 'speed', 'normal', 'normal'],
    blocks: [
      { x: 214, y: 525, w: 18, h: 90, mat: 'wood' },
      { x: 326, y: 525, w: 18, h: 90, mat: 'stone' },
      { x: 270, y: 470, w: 128, h: 18, mat: 'wood' },
      { x: 270, y: 428, w: 44, h: 44, mat: 'glass' },
      { x: 236, y: 396, w: 90, h: 16, mat: 'stone' }
    ],
    pigs: [
      { x: 252, y: 554, r: 16 },
      { x: 300, y: 554, r: 16 }
    ],
    platforms: []
  },
  {
    birds: ['normal', 'speed', 'normal', 'speed', 'normal'],
    blocks: [
      { x: 210, y: 525, w: 18, h: 90, mat: 'stone' },
      { x: 330, y: 525, w: 18, h: 90, mat: 'wood' },
      { x: 270, y: 474, w: 140, h: 16, mat: 'wood' },
      { x: 240, y: 430, w: 30, h: 44, mat: 'glass' },
      { x: 300, y: 430, w: 30, h: 44, mat: 'glass' },
      { x: 270, y: 398, w: 112, h: 16, mat: 'wood' },
      { x: 270, y: 366, w: 44, h: 32, mat: 'stone' }
    ],
    pigs: [
      { x: 255, y: 554, r: 16 },
      { x: 315, y: 554, r: 16 },
      { x: 270, y: 514, r: 15 }
    ],
    platforms: [{ x: 180, y: 560, w: 70, h: 20 }]
  }
];

class AngryBirdsGame extends GameBase {
  constructor() {
    super({
      id: meta.id,
      canvas: document.getElementById('game-canvas'),
      width: meta.width,
      height: meta.height
    });

    if (this.input) {
      this.input.on('down', (p) => {
        if (this.state !== 'running') return;
        // 飞行中的加速鸟：tap 触发一次加速
        if (this.activeBird && this.activeBird.gdata.type === 'speed' && !this.activeBird.gdata.boosted) {
          var v = this.activeBird.velocity;
          Body.setVelocity(this.activeBird, { x: v.x * 1.6, y: v.y * 1.6 });
          this.activeBird.gdata.boosted = true;
          this.activeBird.gdata.trail = 1;
          return;
        }
        if (this.activeBird || !this.readyBird || this.resolving) return;
        this.drag.active = true;
        this.drag.sx = p.x;
        this.drag.sy = p.y;
        this.drag.px = 0;
        this.drag.py = 0;
      });
      this.input.on('move', (p) => {
        if (this.state !== 'running' || !this.drag.active || !this.readyBird) return;
        var px = p.x - this.drag.sx;
        var py = p.y - this.drag.sy;
        var len = Math.hypot(px, py);
        if (len > MAX_PULL) {
          px = px / len * MAX_PULL;
          py = py / len * MAX_PULL;
        }
        this.drag.px = px;
        this.drag.py = py;
        Body.setPosition(this.readyBird, { x: ANCHOR.x + px, y: ANCHOR.y + py });
      });
      this.input.on('up', () => {
        if (this.state !== 'running' || !this.drag.active) return;
        this.drag.active = false;
        var px = this.drag.px, py = this.drag.py;
        if (Math.hypot(px, py) < 12) {
          Body.setPosition(this.readyBird, { x: ANCHOR.x, y: ANCHOR.y });
          return;
        }
        this._launch(px, py);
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

  _buildLevel(level) {
    var def = LEVELS[Math.min(level, LEVELS.length) - 1];
    if (this.engine) {
      Events.off(this.engine);
      Composite.clear(this.engine.world, false, true);
    }
    this.engine = Matter.Engine.create();
    this.engine.gravity.y = 1;
    this.world = this.engine.world;

    this.blocks = [];
    this.pigs = [];
    this.particles = [];
    this.activeBird = null;
    this.readyBird = null;
    this.drag = { active: false, sx: 0, sy: 0, px: 0, py: 0 };
    this.birdQueue = def.birds.slice();
    this.birdTotal = def.birds.length;
    this.birdsLaunched = 0;
    this.resolving = false;
    this.resolveT = 0;
    this.pendingResult = '';
    this.settleT = 0;
    this.lifeT = 0;
    this.message = '';
    this.messageT = 0;

    var self = this;
    function addStatic(body, kind) {
      body.gdata = { kind: kind };
      Composite.add(self.world, body);
      return body;
    }

    // 地面与静态平台
    addStatic(Bodies.rectangle(180, GROUND_Y + 24, 420, 48, {
      isStatic: true, friction: 0.8, restitution: 0.05
    }), 'ground');
    for (var s = 0; s < def.platforms.length; s++) {
      var pf = def.platforms[s];
      addStatic(Bodies.rectangle(pf.x, pf.y, pf.w, pf.h, {
        isStatic: true, friction: 0.7, restitution: 0.05
      }), 'ground');
    }

    // 可破坏方块
    for (var i = 0; i < def.blocks.length; i++) {
      var b = def.blocks[i];
      var m = MAT[b.mat];
      var body = Bodies.rectangle(b.x, b.y, b.w, b.h, {
        density: m.density, friction: m.friction,
        restitution: m.restitution, frictionAir: 0.004
      });
      body.gdata = { kind: 'block', mat: b.mat, hp: m.hp, maxHp: m.hp, flash: 0 };
      Composite.add(this.world, body);
      this.blocks.push(body);
    }

    // 绿猪
    for (var j = 0; j < def.pigs.length; j++) {
      var pg = def.pigs[j];
      var pig = Bodies.circle(pg.x, pg.y, pg.r, {
        density: 0.002, friction: 0.6, restitution: 0.18, frictionAir: 0.004
      });
      pig.gdata = { kind: 'pig', dead: false };
      Composite.add(this.world, pig);
      this.pigs.push(pig);
    }

    this._nextBird();

    Events.on(this.engine, 'collisionStart', (ev) => {
      for (var k = 0; k < ev.pairs.length; k++) {
        var a = ev.pairs[k].bodyA;
        var b = ev.pairs[k].bodyB;
        var ga = a.gdata || {};
        var gb = b.gdata || {};
        var rvx = a.velocity.x - b.velocity.x;
        var rvy = a.velocity.y - b.velocity.y;
        var speed = Math.hypot(rvx, rvy);

        if (ga.kind === 'pig' && !ga.dead && speed > 2) this._killPig(a);
        if (gb.kind === 'pig' && !gb.dead && speed > 2) this._killPig(b);

        if (ga.kind === 'block' && speed > 2.5) this._damage(a, speed);
        if (gb.kind === 'block' && speed > 2.5) this._damage(b, speed);
      }
    });
  }

  _nextBird() {
    if (!this.birdQueue.length) {
      this.readyBird = null;
      return;
    }
    var type = this.birdQueue.shift();
    var b = Bodies.circle(ANCHOR.x, ANCHOR.y, BIRD_R, {
      restitution: 0.35, friction: 0.4, frictionAir: 0.004
    });
    // 必须用 API 置静态：工厂 isStatic:true 不会保存 _original，
    // 之后 setStatic(false) 无法恢复质量/惯量，会导致 NaN。
    Body.setStatic(b, true);
    b.gdata = { kind: 'bird', type: type, boosted: false, trail: 0 };
    Composite.add(this.world, b);
    this.readyBird = b;
  }

  _launch(px, py) {
    var b = this.readyBird;
    if (!b) return;
    Body.setStatic(b, false);
    Body.setVelocity(b, { x: -px * 0.15, y: -py * 0.15 });
    Body.setAngularVelocity(b, 0.04);
    this.activeBird = b;
    this.readyBird = null;
    this.birdsLaunched++;
    this.settleT = 0;
    this.lifeT = 0;
  }

  _killPig(pig) {
    pig.gdata.dead = true;
    Composite.remove(this.world, pig);
    var idx = this.pigs.indexOf(pig);
    if (idx >= 0) this.pigs.splice(idx, 1);
    this._addScore(5000);
    this._say('+5000', 0.8);
    this._burst(pig.position.x, pig.position.y, '#66bb6a', 9);
  }

  _damage(block, speed) {
    var dmg = Math.max(1, Math.floor(speed / 3));
    block.gdata.hp -= dmg;
    block.gdata.flash = 1;
    if (block.gdata.hp <= 0) {
      Composite.remove(this.world, block);
      var idx = this.blocks.indexOf(block);
      if (idx >= 0) this.blocks.splice(idx, 1);
      this._addScore(500);
      this._burst(block.position.x, block.position.y, MAT[block.gdata.mat].color, 6);
    }
  }

  _burst(x, y, color, n) {
    for (var i = 0; i < n; i++) {
      var a = (i / n) * TAU;
      this.particles.push({
        x: x, y: y, vx: Math.cos(a) * 3, vy: Math.sin(a) * 3 - 1,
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
    this.resolveT = 1.5;
    this.pendingResult = 'win';
    var unused = this.birdQueue.length + (this.readyBird ? 1 : 0);
    if (unused > 0) this._addScore(unused * 10000);
  }

  _lose() {
    if (this.resolving) return;
    this.resolving = true;
    this.resolveT = 1.5;
    this.pendingResult = 'lose';
  }

  // ---------- 固定步长逻辑 ----------

  update(dt) {
    if (this.state !== 'running') return;
    var step = Math.min(dt, 20);
    var sec = step / 1000;

    Matter.Engine.update(this.engine, step);

    if (this.messageT > 0) this.messageT = Math.max(0, this.messageT - sec);

    for (var i = 0; i < this.blocks.length; i++) {
      var g = this.blocks[i].gdata;
      if (g.flash > 0) g.flash = Math.max(0, g.flash - sec * 3);
    }
    for (var k = this.particles.length - 1; k >= 0; k--) {
      var p = this.particles[k];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.14;
      p.t -= sec * 1.4;
      if (p.t <= 0) this.particles.splice(k, 1);
    }

    // 飞鸟回收
    if (this.activeBird) {
      var bd = this.activeBird;
      var pos = bd.position;
      var sp = Math.hypot(bd.velocity.x, bd.velocity.y);
      this.lifeT += sec;
      this.settleT = sp < 0.6 ? this.settleT + sec : 0;
      if (bd.gdata.trail > 0) bd.gdata.trail = Math.max(0, bd.gdata.trail - sec * 1.2);
      if (pos.x < -60 || pos.x > 420 || pos.y > 700 || this.settleT > 2.5 || this.lifeT > 14) {
        Composite.remove(this.world, bd);
        this.activeBird = null;
        if (!this.resolving) this._nextBird();
      }
    }

    // 胜负判定
    if (!this.resolving) {
      if (this.pigs.length === 0) {
        this._win();
      } else if (!this.activeBird && !this.readyBird && this.birdQueue.length === 0) {
        this._lose();
      }
    }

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
    var sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#8fd3ff');
    sky.addColorStop(0.7, '#d9f0ff');
    sky.addColorStop(1, '#fff2cf');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // 太阳与云
    ctx.fillStyle = 'rgba(255,241,150,0.9)';
    ctx.beginPath();
    ctx.arc(304, 88, 34, 0, TAU);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    this._cloud(ctx, 60, 110, 1);
    this._cloud(ctx, 230, 170, 0.7);

    // 地面
    ctx.fillStyle = '#7cbf5a';
    ctx.fillRect(0, GROUND_Y - 6, W, 12);
    ctx.fillStyle = '#a9764f';
    ctx.fillRect(0, GROUND_Y + 6, W, H - GROUND_Y - 6);
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    for (var d = 0; d < 18; d++) {
      ctx.fillRect((d * 47) % W, GROUND_Y + 18 + (d % 3) * 16, 12, 4);
    }

    // 弹弓
    ctx.strokeStyle = '#6d4326';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(64, 490);
    ctx.lineTo(62, 398);
    ctx.moveTo(92, 490);
    ctx.lineTo(94, 398);
    ctx.stroke();

    if (this.readyBird) {
      var rb = this.readyBird.position;
      ctx.strokeStyle = '#5d3a22';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(62, 398);
      ctx.lineTo(rb.x, rb.y);
      ctx.lineTo(94, 398);
      ctx.stroke();
    }

    // 方块
    for (var i = 0; i < this.blocks.length; i++) {
      var b = this.blocks[i];
      var m = MAT[b.gdata.mat];
      drawPoly(ctx, b, b.gdata.flash > 0.05 ? '#ffffff' : m.color, m.stroke);
      ctx.save();
      var c = b.position;
      ctx.translate(c.x, c.y);
      ctx.rotate(b.angle);
      ctx.strokeStyle = 'rgba(0,0,0,0.12)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (b.gdata.mat === 'wood') {
        ctx.moveTo(-b.bounds.max.x + c.x - 4, 0);
        ctx.lineTo(b.bounds.max.x - c.x - 4, 0);
      } else if (b.gdata.mat === 'stone') {
        ctx.moveTo(-6, -8); ctx.lineTo(6, 2); ctx.lineTo(-2, 10);
      } else {
        ctx.moveTo(-10, -12); ctx.lineTo(10, 10);
      }
      ctx.stroke();
      ctx.restore();
    }

    // 绿猪
    for (var j = 0; j < this.pigs.length; j++) {
      this._drawPig(ctx, this.pigs[j]);
    }

    // 鸟
    if (this.readyBird) this._drawBird(ctx, this.readyBird);
    if (this.activeBird) this._drawBird(ctx, this.activeBird);

    // 拖拽瞄准线
    if (this.drag.active && Math.hypot(this.drag.px, this.drag.py) > 12) {
      ctx.save();
      ctx.fillStyle = 'rgba(60,40,20,0.7)';
      var vx = -this.drag.px * 0.15;
      var vy = -this.drag.py * 0.15;
      for (var t = 1; t <= 32; t += 2) {
        var x = ANCHOR.x + vx * t;
        var y = ANCHOR.y + vy * t + 0.5 * G_STEP * t * t;
        if (y > GROUND_Y || x < 0 || x > W) break;
        ctx.globalAlpha = Math.max(0.15, 0.75 - t / 45);
        ctx.beginPath();
        ctx.arc(x, y, 2.5, 0, TAU);
        ctx.fill();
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

    // 剩余鸟数
    ctx.fillStyle = 'rgba(40,30,20,0.7)';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('BIRDS', 16, 28);
    var remaining = this.birdQueue.length + (this.readyBird ? 1 : 0);
    for (var n = 0; n < this.birdTotal; n++) {
      ctx.beginPath();
      ctx.arc(72 + n * 20, 24, 6, 0, TAU);
      ctx.fillStyle = n < remaining ? '#e53935' : 'rgba(0,0,0,0.15)';
      ctx.fill();
    }

    if (this.activeBird && this.activeBird.gdata.type === 'speed' && !this.activeBird.gdata.boosted) {
      ctx.fillStyle = '#1565c0';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('TAP = 加速', W / 2, 36);
    }

    if (this.messageT > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, this.messageT * 2);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 24px sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(0,0,0,0.4)';
      ctx.lineWidth = 4;
      ctx.strokeText(this.message, W / 2, 220);
      ctx.fillText(this.message, W / 2, 220);
      ctx.restore();
    }

    if (this.resolving) {
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(0, 250, W, 110);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 30px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(this.pendingResult === 'win' ? '过关!' : '失败', W / 2, 305);
    }
  }

  _cloud(ctx, x, y, s) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, TAU);
    ctx.arc(20, -8, 22, 0, TAU);
    ctx.arc(44, 0, 16, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  _drawBird(ctx, bird) {
    var p = bird.position;
    var speed = bird.gdata.type === 'speed';
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(bird.angle);
    if (bird.gdata.trail > 0) {
      ctx.globalAlpha = bird.gdata.trail * 0.5;
      ctx.fillStyle = '#64b5f6';
      ctx.beginPath();
      ctx.arc(0, 0, BIRD_R + 10, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.beginPath();
    ctx.arc(0, 0, BIRD_R, 0, TAU);
    ctx.fillStyle = speed ? '#42a5f5' : '#e53935';
    ctx.fill();
    ctx.strokeStyle = speed ? '#1565c0' : '#8e0000';
    ctx.lineWidth = 2;
    ctx.stroke();
    // 眼睛
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(4, -4, 4.5, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.arc(5.5, -4, 2, 0, TAU);
    ctx.fill();
    // 喙
    ctx.fillStyle = '#ffb300';
    ctx.beginPath();
    ctx.moveTo(11, 1);
    ctx.lineTo(21, 4);
    ctx.lineTo(11, 7);
    ctx.closePath();
    ctx.fill();
    if (speed) {
      ctx.strokeStyle = '#e3f2fd';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-2, 8);
      ctx.lineTo(8, 8);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawPig(ctx, pig) {
    var p = pig.position;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(pig.angle);
    var r = pig.circleRadius;
    ctx.fillStyle = '#66bb6a';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#2e7d32';
    ctx.lineWidth = 2;
    ctx.stroke();
    // 耳朵
    ctx.beginPath();
    ctx.moveTo(-r * 0.8, -r * 0.7);
    ctx.lineTo(-r * 0.4, -r * 1.18);
    ctx.lineTo(-r * 0.1, -r * 0.8);
    ctx.moveTo(r * 0.8, -r * 0.7);
    ctx.lineTo(r * 0.4, -r * 1.18);
    ctx.lineTo(r * 0.1, -r * 0.8);
    ctx.fillStyle = '#43a047';
    ctx.fill();
    // 眼
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(-r * 0.35, -r * 0.18, r * 0.25, 0, TAU);
    ctx.arc(r * 0.35, -r * 0.18, r * 0.25, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#111';
    ctx.beginPath();
    ctx.arc(-r * 0.3, -r * 0.16, r * 0.1, 0, TAU);
    ctx.arc(r * 0.4, -r * 0.16, r * 0.1, 0, TAU);
    ctx.fill();
    // 鼻
    ctx.fillStyle = '#43a047';
    ctx.beginPath();
    ctx.ellipse(0, r * 0.42, r * 0.42, r * 0.3, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#1b5e20';
    ctx.beginPath();
    ctx.arc(-r * 0.16, r * 0.42, r * 0.07, 0, TAU);
    ctx.arc(r * 0.16, r * 0.42, r * 0.07, 0, TAU);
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

function drawPoly(ctx, body, fill, stroke) {
  var v = body.vertices;
  if (!v || !v.length) return;
  ctx.beginPath();
  ctx.moveTo(v[0].x, v[0].y);
  for (var i = 1; i < v.length; i++) ctx.lineTo(v[i].x, v[i].y);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 2;
  ctx.stroke();
}

export default new AngryBirdsGame();
