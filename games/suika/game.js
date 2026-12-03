/**
 * games/suika/game.js - 合成大西瓜（Matter.js 物理）
 *
 * 11 级水果同级合并升级；合并得分 = 三角数 n*(n-1)/2（n 为新等级）；
 * 合出大西瓜额外 +100；水果静止后越过顶部警戒线持续 2 秒结束。
 * 顶部左右拖动决定投放 x，松手投放；右上角显示下一个水果。
 */
import { GameBase } from '../../assets/js/core/GameBase.js';
import { clamp } from '../../assets/js/core/Utils.js';
import { getGame } from '../../assets/js/data/games.js';

var Matter = window.Matter;
var Bodies = Matter.Bodies;
var Body = Matter.Body;
var Composite = Matter.Composite;
var Events = Matter.Events;

var meta = getGame('suika');
var TAU = Math.PI * 2;

var LEFT = 24;
var RIGHT = 336;
var FLOOR = 612;
var WARN_Y = 140;
var DROP_Y = 70;
var MAX_FRUITS = 40;

// 等级 1..11，半径逐級增大
var FRUITS = [
  null,
  { name: '葡萄', r: 14, color: '#a569bd', emoji: '🍇' },
  { name: '樱桃', r: 18, color: '#e74c3c', emoji: '🍒' },
  { name: '橘子', r: 23, color: '#f39c12', emoji: '🍊' },
  { name: '柠檬', r: 28, color: '#f4d03f', emoji: '🍋' },
  { name: '奇异果', r: 34, color: '#8bc34a', emoji: '🥝' },
  { name: '番茄', r: 40, color: '#e74c3c', emoji: '🍅' },
  { name: '桃子', r: 47, color: '#ffb7b2', emoji: '🍑' },
  { name: '菠萝', r: 55, color: '#ffd54f', emoji: '🍍' },
  { name: '椰子', r: 64, color: '#8d6e63', emoji: '🥥' },
  { name: '半瓜', r: 74, color: '#aed581', emoji: '🍈' },
  { name: '大西瓜', r: 86, color: '#4caf50', emoji: '🍉' }
];

class SuikaGame extends GameBase {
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
        this.dragging = true;
        this.currentLevel = this.nextLevel;
        this.nextLevel = this._randomLevel();
        this.dropX = this._clampX(p.x, this.currentLevel);
        this.dropCd = 0;
      });
      this.input.on('move', (p) => {
        if (this.state !== 'running' || !this.dragging) return;
        this.dropX = this._clampX(p.x, this.currentLevel);
      });
      this.input.on('up', () => {
        if (this.state !== 'running' || !this.dragging) return;
        this.dragging = false;
        this._drop();
      });
    }

    // 框架首次 mount 只调用 start()，不会自动调用 init()，这里自行初始化。
    this.init();
  }

  init() {
    this.score = 0;
    this.fruits = [];
    this.pending = [];
    this.particles = [];
    this.dragging = false;
    this.dangerT = 0;
    this.sinceDrop = 1;
    this.dropCd = 0;
    this.message = '';
    this.messageT = 0;
    this.currentLevel = this._randomLevel();
    this.nextLevel = this._randomLevel();
    this.dropX = 180;
    this._buildWorld();
    this.bridge.setScore(0);
  }

  _buildWorld() {
    if (this.engine) {
      Events.off(this.engine);
      Composite.clear(this.engine.world, false, true);
    }
    this.engine = Matter.Engine.create();
    this.engine.gravity.y = 1;
    this.world = this.engine.world;

    var wall = { isStatic: true, friction: 0.4, restitution: 0.1 };
    Composite.add(this.world, [
      Bodies.rectangle(LEFT - 7, 330, 14, 620, wall),
      Bodies.rectangle(RIGHT + 7, 330, 14, 620, wall),
      Bodies.rectangle(180, FLOOR + 8, 340, 16, wall)
    ]);

    Events.on(this.engine, 'collisionStart', (ev) => {
      for (var i = 0; i < ev.pairs.length; i++) {
        var a = ev.pairs[i].bodyA;
        var b = ev.pairs[i].bodyB;
        var ga = a.gdata || {};
        var gb = b.gdata || {};
        if (ga.kind !== 'fruit' || gb.kind !== 'fruit') continue;
        if (ga.merging || gb.merging || ga.level !== gb.level || ga.level >= 11) continue;
        ga.merging = true;
        gb.merging = true;
        this.pending.push([a, b]);
      }
    });
  }

  _randomLevel() {
    var r = Math.random();
    if (r < 0.3) return 1;
    if (r < 0.6) return 2;
    if (r < 0.85) return 3;
    return 4;
  }

  _clampX(x, level) {
    var r = FRUITS[level].r;
    return clamp(x, LEFT + r + 3, RIGHT - r - 3);
  }

  _createFruit(level, x, y, vx, vy) {
    var f = Bodies.circle(x, y, FRUITS[level].r, {
      restitution: 0.14,
      friction: 0.28,
      frictionStatic: 0.55,
      frictionAir: 0.002,
      density: 0.001,
      slop: 0.02
    });
    f.gdata = { kind: 'fruit', level: level, merging: false, pulse: 1 };
    if (typeof vx === 'number') Body.setVelocity(f, { x: vx, y: vy });
    Composite.add(this.world, f);
    this.fruits.push(f);
    return f;
  }

  _removeFruit(body) {
    Composite.remove(this.world, body);
    var idx = this.fruits.indexOf(body);
    if (idx >= 0) this.fruits.splice(idx, 1);
  }

  _drop() {
    if (this.dropCd > 0) return;
    if (this.fruits.length >= MAX_FRUITS) {
      this._say('箱子已满', 1.2);
      return;
    }
    this._createFruit(this.currentLevel, this.dropX, DROP_Y, 0, 0);
    this.sinceDrop = 0;
    this.dropCd = 0.34;
  }

  _addScore(n) {
    this.score += n;
    this.bridge.setScore(this.score);
  }

  _say(text, sec) {
    this.message = text;
    this.messageT = sec;
  }

  _burst(x, y, color) {
    for (var i = 0; i < 7; i++) {
      var a = (i / 7) * TAU;
      this.particles.push({
        x: x, y: y,
        vx: Math.cos(a) * 2.4, vy: Math.sin(a) * 2.4 - 1,
        color: color, t: 1
      });
    }
  }

  _processMerges() {
    if (!this.pending.length) return;
    for (var i = 0; i < this.pending.length; i++) {
      var a = this.pending[i][0];
      var b = this.pending[i][1];
      if (a.gdata.removed || b.gdata.removed) continue;
      var level = a.gdata.level;
      var x = (a.position.x + b.position.x) / 2;
      var y = (a.position.y + b.position.y) / 2;
      var vx = (a.velocity.x + b.velocity.x) / 2;
      var vy = (a.velocity.y + b.velocity.y) / 2;
      a.gdata.removed = true;
      b.gdata.removed = true;
      this._removeFruit(a);
      this._removeFruit(b);

      var next = level + 1;
      this._createFruit(next, x, y, vx, vy);
      this._addScore(next * (next - 1) / 2);
      if (next === 11) {
        this._addScore(100);
        this._say('大西瓜 +100', 1.8);
      }
      this._burst(x, y, FRUITS[next].color);
    }
    this.pending.length = 0;
  }

  // ---------- 固定步长逻辑 ----------

  update(dt) {
    if (this.state !== 'running') return;
    var step = Math.min(dt, 20);
    var sec = step / 1000;

    Matter.Engine.update(this.engine, step);
    this._processMerges();

    if (this.dropCd > 0) this.dropCd = Math.max(0, this.dropCd - sec);
    if (this.sinceDrop < 1) this.sinceDrop = Math.min(1, this.sinceDrop + sec / 0.7);

    // 警戒线：静止且顶部越线持续 2 秒结束
    if (this.sinceDrop >= 1) {
      var over = false;
      for (var i = 0; i < this.fruits.length; i++) {
        var f = this.fruits[i];
        var speed = Math.hypot(f.velocity.x, f.velocity.y);
        if (f.position.y - f.circleRadius < WARN_Y && speed < 0.6) {
          over = true;
          break;
        }
      }
      this.dangerT = over ? this.dangerT + sec : 0;
      if (this.dangerT >= 2) {
        this.gameOver(this.score);
        return;
      }
    } else {
      this.dangerT = 0;
    }

    for (var j = 0; j < this.fruits.length; j++) {
      var g = this.fruits[j].gdata;
      if (g.pulse > 0) g.pulse = Math.max(0, g.pulse - sec * 2.5);
    }
    for (var k = this.particles.length - 1; k >= 0; k--) {
      var p = this.particles[k];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.12;
      p.t -= sec * 1.6;
      if (p.t <= 0) this.particles.splice(k, 1);
    }
    if (this.messageT > 0) this.messageT = Math.max(0, this.messageT - sec);
  }

  // ---------- 绘制 ----------

  render(alpha) {
    var ctx = this.ctx;
    if (!ctx) return;
    var W = this.width, H = this.height;

    ctx.clearRect(0, 0, W, H);
    var bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#fff4e6');
    bg.addColorStop(1, '#ffe0c2');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // 箱体
    ctx.fillStyle = '#fffaf2';
    ctx.fillRect(LEFT, 110, RIGHT - LEFT, FLOOR - 110);
    ctx.strokeStyle = '#c98b5e';
    ctx.lineWidth = 6;
    ctx.strokeRect(LEFT - 3, 112, RIGHT - LEFT + 6, FLOOR - 112);

    // 警戒线
    var danger = this.dangerT > 0;
    ctx.save();
    ctx.setLineDash([8, 6]);
    ctx.strokeStyle = danger ? '#e53935' : 'rgba(230,81,0,0.45)';
    ctx.lineWidth = danger ? 3 : 2;
    ctx.globalAlpha = danger ? 0.7 + 0.3 * Math.sin(this.dangerT * 12) : 1;
    ctx.beginPath();
    ctx.moveTo(LEFT, WARN_Y);
    ctx.lineTo(RIGHT, WARN_Y);
    ctx.stroke();
    ctx.restore();

    // 投放引导线
    if (this.state === 'running') {
      var guideLevel = this.dragging ? this.currentLevel : this.nextLevel;
      var gr = FRUITS[guideLevel].r;
      var gx = this._clampX(this.dropX, guideLevel);
      ctx.save();
      ctx.setLineDash([4, 6]);
      ctx.strokeStyle = 'rgba(120,90,60,0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(gx, DROP_Y + gr);
      ctx.lineTo(gx, FLOOR);
      ctx.stroke();
      ctx.restore();
      this._drawFruit(ctx, gx, DROP_Y, gr, FRUITS[guideLevel], 0.5 + (this.dragging ? 0 : 0.12));
    }

    // 水果
    for (var i = 0; i < this.fruits.length; i++) {
      var f = this.fruits[i];
      var info = FRUITS[f.gdata.level];
      this._drawFruit(ctx, f.position.x, f.position.y, f.circleRadius, info, 1,
        f.angle, f.gdata.pulse);
    }

    // 合并粒子
    for (var k = 0; k < this.particles.length; k++) {
      var p = this.particles[k];
      ctx.globalAlpha = Math.max(0, p.t);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 下一个水果预览
    ctx.fillStyle = 'rgba(90,60,40,0.75)';
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('NEXT', 30, 36);
    var nx = FRUITS[this.nextLevel];
    this._drawFruit(ctx, 86, 44, Math.min(nx.r, 20), nx, 1);

    // 危险读秒
    if (this.dangerT > 0) {
      ctx.fillStyle = '#e53935';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('危险 ' + (2 - this.dangerT).toFixed(1) + 's', RIGHT, 36);
    }

    if (this.messageT > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, this.messageT * 2);
      ctx.fillStyle = '#d84315';
      ctx.font = 'bold 22px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(this.message, W / 2, 300);
      ctx.restore();
    }
  }

  _drawFruit(ctx, x, y, r, info, alpha, angle, pulse) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    if (angle) ctx.rotate(angle);
    var scale = 1 + (pulse || 0) * 0.12;
    ctx.scale(scale, scale);

    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fillStyle = info.color;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(0,0,0,0.16)';
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(-r * 0.32, -r * 0.38, r * 0.24, r * 0.14, -0.6, 0, TAU);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fill();

    var fs = Math.max(10, Math.min(r * 1.15, 46));
    ctx.font = fs + 'px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(info.emoji, 0, 1);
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

export default new SuikaGame();
