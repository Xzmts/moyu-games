/**
 * games/ninja/game.js - 水果忍者（Canvas / 无物理）
 *
 * 玩法要点：
 * - 水果抛物线飞出，手指划过（刀锋线段-圆相交）切开；
 * - 一刀切中 >= 3 个触发 combo，第 4 个起每个额外 +2；
 * - 切到炸弹直接结束；漏掉水果 -1 命，3 命耗尽结束；
 * - 经典模式 60 秒到时结束。
 * 所有实体使用对象池，重开后状态完全复位，不产生残留。
 */

import { GameBase } from '../../assets/js/core/GameBase.js';
import Utils from '../../assets/js/core/Utils.js';
import { getGame } from '../../assets/js/data/games.js';

const meta = getGame('ninja');

const GRAVITY = 900;        // px/s^2
const ROUND_TIME = 60;      // 秒
const MAX_LIVES = 3;
const TRAIL_MS = 100;       // 刀锋轨迹保留时间
const SLICE_FADE = 700;     // 切开半片淡出时间

const FRUIT_TYPES = [
  { emoji: '\u{1F349}', color: '#4caf50', inner: '#ff7a90', r: 26 }, // 西瓜
  { emoji: '\u{1F34A}', color: '#ff9800', inner: '#ffd180', r: 23 }, // 橘子
  { emoji: '\u{1F34B}', color: '#fdd835', inner: '#fff9c4', r: 21 }, // 柠檬
  { emoji: '\u{1F34E}', color: '#e53935', inner: '#ff8a80', r: 22 }, // 苹果
  { emoji: '\u{1F95D}', color: '#8bc34a', inner: '#dcedc8', r: 21 }, // 猕猴桃
  { emoji: '\u{1F353}', color: '#ef5350', inner: '#ffab91', r: 20 }, // 草莓
  { emoji: '\u{1F34D}', color: '#ffb300', inner: '#ffe082', r: 24 }  // 菠萝
];

class NinjaGame extends GameBase {
  constructor() {
    super({
      id: meta.id,
      canvas: document.getElementById('game-canvas'),
      width: meta.width,
      height: meta.height
    });

    this._buildPools();
    if (this.ctx) {
      this.bgGrad = this.ctx.createLinearGradient(0, 0, 0, this.height);
      this.bgGrad.addColorStop(0, '#16283a');
      this.bgGrad.addColorStop(1, '#0b131d');
    }

    if (this.input) {
      this.input.on('down', (p) => {
        if (this.state !== 'running') return;
        this.strokeCuts = 0;
        this.trailLast = this._pushTrail(p.x, p.y, null);
      });

      this.input.on('move', (p) => {
        if (this.state !== 'running') return;
        var last = this.trailLast;
        var pt = this._pushTrail(p.x, p.y, last);
        this.trailLast = pt;
        if (last && last.active && Utils.dist2(last.x, last.y, p.x, p.y) > 6) {
          this._sliceSegment(last.x, last.y, p.x, p.y);
        }
      });

      this.input.on('up', () => {
        this.strokeCuts = 0;
        this.trailLast = null;
      });
    }

    // GameBase 构造函数不会调用 init()，首次进入游戏必须自行初始化
    this.init();
  }

  _buildPools() {
    this.fruits = [];
    for (var i = 0; i < 48; i++) {
      this.fruits.push({
        active: false, bomb: false, x: 0, y: 0, vx: 0, vy: 0, r: 20,
        type: null, rot: 0, spin: 0, sliced: false, sliceT: 0,
        cutAngle: 0, perpX: 0, perpY: 0
      });
    }
    this.trail = [];
    for (var j = 0; j < 48; j++) {
      this.trail.push({ active: false, x: 0, y: 0, px: 0, py: 0, life: 0 });
    }
    this.pops = [];
    for (var k = 0; k < 24; k++) {
      this.pops.push({ active: false, x: 0, y: 0, text: '', color: '#fff', life: 0, max: 900 });
    }
  }

  init() {
    this.score = 0;
    this.bridge.setScore(0);
    this.lives = MAX_LIVES;
    this.elapsed = 0;
    this.timeLeft = ROUND_TIME;
    this.spawnTimer = 500;
    this.strokeCuts = 0;
    this.trailLast = null;
    this.comboN = 0;
    this.comboLife = 0;
    this.flash = 0;

    for (var i = 0; i < this.fruits.length; i++) this.fruits[i].active = false;
    for (var j = 0; j < this.trail.length; j++) this.trail[j].active = false;
    for (var k = 0; k < this.pops.length; k++) this.pops[k].active = false;
  }

  _freeFruit() {
    for (var i = 0; i < this.fruits.length; i++) {
      if (!this.fruits[i].active) return this.fruits[i];
    }
    return null;
  }

  _pushTrail(x, y, last) {
    var slot = null;
    for (var i = 0; i < this.trail.length; i++) {
      if (!this.trail[i].active) { slot = this.trail[i]; break; }
    }
    if (!slot) {
      slot = this.trail[0];
      for (var j = 1; j < this.trail.length; j++) {
        if (this.trail[j].life < slot.life) slot = this.trail[j];
      }
    }
    slot.active = true;
    slot.px = last && last.active ? last.x : x;
    slot.py = last && last.active ? last.y : y;
    slot.x = x;
    slot.y = y;
    slot.life = TRAIL_MS;
    return slot;
  }

  _popup(x, y, text, color, life) {
    var slot = null;
    for (var i = 0; i < this.pops.length; i++) {
      if (!this.pops[i].active) { slot = this.pops[i]; break; }
    }
    if (!slot) {
      slot = this.pops[0];
      for (var j = 1; j < this.pops.length; j++) {
        if (this.pops[j].life < slot.life) slot = this.pops[j];
      }
    }
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.text = text;
    slot.color = color || '#ffffff';
    slot.max = life || 900;
    slot.life = slot.max;
  }

  // 线段 AB 与圆 (cx, cy, r) 是否相交
  _segCircle(ax, ay, bx, by, cx, cy, r) {
    var dx = bx - ax;
    var dy = by - ay;
    var len2 = dx * dx + dy * dy;
    var t = len2 > 0 ? ((cx - ax) * dx + (cy - ay) * dy) / len2 : 0;
    t = Utils.clamp(t, 0, 1);
    var px = ax + t * dx;
    var py = ay + t * dy;
    return Utils.dist2(px, py, cx, cy) <= r * r;
  }

  _launchFruit(x, isBomb) {
    var f = this._freeFruit();
    if (!f) return;
    var type = isBomb ? null : FRUIT_TYPES[Utils.randInt(0, FRUIT_TYPES.length - 1)];
    f.active = true;
    f.bomb = !!isBomb;
    f.type = type;
    f.x = x;
    f.y = this.height + 42 + Utils.rand(0, 24);
    var targetX = Utils.rand(70, 290);
    f.vx = (targetX - x) * 0.65 + Utils.rand(-28, 28);
    f.vy = -Utils.rand(720, 880);
    f.r = isBomb ? 24 : type.r;
    f.rot = Utils.rand(-0.6, 0.6);
    f.spin = Utils.rand(-2.4, 2.4);
    f.sliced = false;
    f.sliceT = 0;
    f.cutAngle = 0;
    f.perpX = 0;
    f.perpY = 0;
  }

  _spawnWave() {
    var n = Utils.randInt(1, 3);
    var baseX = Utils.rand(80, 280);
    var bombChance = this.elapsed > 8 ? 0.16 : 0.06;
    for (var i = 0; i < n; i++) {
      var isBomb = (i === n - 1) && Math.random() < bombChance;
      var x = baseX + (i - (n - 1) / 2) * Utils.rand(36, 48) + Utils.rand(-6, 6);
      this._launchFruit(Utils.clamp(x, 38, this.width - 38), isBomb);
    }
  }

  _sliceSegment(ax, ay, bx, by) {
    for (var i = 0; i < this.fruits.length; i++) {
      var f = this.fruits[i];
      if (!f.active || f.sliced) continue;
      if (!this._segCircle(ax, ay, bx, by, f.x, f.y, f.r + 4)) continue;

      if (f.bomb) {
        f.active = false;
        this.flash = 450;
        this._popup(f.x, f.y - 20, 'BOOM!', '#ff5252', 1200);
        this.gameOver(this.score);
        return;
      }

      f.sliced = true;
      f.sliceT = 0;
      f.cutAngle = Math.atan2(by - ay, bx - ax);
      f.perpX = -Math.sin(f.cutAngle);
      f.perpY = Math.cos(f.cutAngle);

      this.strokeCuts++;
      var gain = 1;
      // 一刀第 4 个起每个额外 +2（QA ninja-02）
      if (this.strokeCuts >= 4) gain += 2;
      this.score += gain;
      this.bridge.setScore(this.score);
      this._popup(f.x, f.y - 12, '+' + gain, '#ffffff');

      if (this.strokeCuts >= 3) {
        this.comboN = this.strokeCuts;
        this.comboLife = 1000;
      }
    }
  }

  _loseLife() {
    this.lives--;
    this._popup(this.width / 2, 132, 'MISS -1', '#ff8a80', 900);
    if (this.lives <= 0) this.gameOver(this.score);
  }

  update(dt) {
    if (this.state !== 'running') return;
    var s = dt / 1000;

    this.elapsed += s;
    this.timeLeft = ROUND_TIME - this.elapsed;
    if (this.timeLeft <= 0) {
      this.timeLeft = 0;
      this.gameOver(this.score);
      return;
    }

    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      this._spawnWave();
      // 随时间略微加快出果频率
      var pace = this.elapsed > 25 ? Utils.rand(520, 820) : Utils.rand(700, 1050);
      this.spawnTimer = pace;
    }

    for (var i = 0; i < this.fruits.length; i++) {
      var f = this.fruits[i];
      if (!f.active) continue;
      f.vy += GRAVITY * s;
      f.x += f.vx * s;
      f.y += f.vy * s;
      f.rot += f.spin * s;

      if (f.sliced) {
        f.sliceT += dt;
        if (f.sliceT >= SLICE_FADE) f.active = false;
        continue;
      }
      // 只在已经开始下落之后统计漏果，避免刚从底部抛出时误判
      if (f.vy > 0 && (
        f.y - f.r > this.height + 20 ||
        f.x < -f.r - 20 ||
        f.x > this.width + f.r + 20
      )) {
        f.active = false;
        this._loseLife();
        if (this.state !== 'running') return;
      }
    }

    for (var j = 0; j < this.trail.length; j++) {
      var t = this.trail[j];
      if (!t.active) continue;
      t.life -= dt;
      if (t.life <= 0) t.active = false;
    }

    for (var k = 0; k < this.pops.length; k++) {
      var p = this.pops[k];
      if (!p.active) continue;
      p.life -= dt;
      p.y -= 26 * s;
      if (p.life <= 0) p.active = false;
    }

    if (this.comboLife > 0) this.comboLife -= dt;
    if (this.flash > 0) this.flash -= dt;
  }

  render(alpha) {
    var ctx = this.ctx;
    if (!ctx) return;

    ctx.clearRect(0, 0, this.width, this.height);
    ctx.fillStyle = this.bgGrad;
    ctx.fillRect(0, 0, this.width, this.height);

    // 背景装饰：斜向纹理
    ctx.strokeStyle = 'rgba(255,255,255,0.035)';
    ctx.lineWidth = 1;
    for (var g = -this.height; g < this.width; g += 34) {
      ctx.beginPath();
      ctx.moveTo(g, 0);
      ctx.lineTo(g + this.height, this.height);
      ctx.stroke();
    }

    // 水果 / 炸弹
    for (var i = 0; i < this.fruits.length; i++) {
      var f = this.fruits[i];
      if (!f.active) continue;
      if (f.sliced) this._drawSliced(f);
      else if (f.bomb) this._drawBomb(f);
      else this._drawFruit(f);
    }

    // 刀锋轨迹
    ctx.lineCap = 'round';
    for (var j = 0; j < this.trail.length; j++) {
      var t = this.trail[j];
      if (!t.active) continue;
      var k = t.life / TRAIL_MS;
      ctx.beginPath();
      ctx.moveTo(t.px, t.py);
      ctx.lineTo(t.x, t.y);
      ctx.lineWidth = 1.5 + 7 * k;
      ctx.strokeStyle = 'rgba(180,240,255,' + (0.15 + 0.85 * k) + ')';
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(t.px, t.py);
      ctx.lineTo(t.x, t.y);
      ctx.lineWidth = 1 + 2.5 * k;
      ctx.strokeStyle = 'rgba(255,255,255,' + k + ')';
      ctx.stroke();
    }

    // 浮动文字
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (var m = 0; m < this.pops.length; m++) {
      var pop = this.pops[m];
      if (!pop.active) continue;
      ctx.globalAlpha = Utils.clamp(pop.life / (pop.max * 0.6), 0, 1);
      ctx.fillStyle = pop.color;
      ctx.font = 'bold 18px -apple-system, sans-serif';
      ctx.fillText(pop.text, pop.x, pop.y);
    }
    ctx.globalAlpha = 1;

    // combo 提示
    if (this.comboLife > 0) {
      ctx.globalAlpha = Utils.clamp(this.comboLife / 400, 0, 1);
      ctx.fillStyle = '#ffd54f';
      ctx.font = 'bold 30px -apple-system, sans-serif';
      ctx.fillText('COMBO x' + this.comboN, this.width / 2, 92);
      ctx.globalAlpha = 1;
    }

    // HUD
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 16px -apple-system, sans-serif';
    ctx.fillText('TIME ' + Math.ceil(this.timeLeft) + 's', 14, 28);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ff8a80';
    var hearts = '';
    for (var h = 0; h < MAX_LIVES; h++) hearts += h < this.lives ? '\u2665' : '\u2661';
    ctx.font = 'bold 20px -apple-system, sans-serif';
    ctx.fillText(hearts, this.width - 14, 28);

    if (this.flash > 0) {
      ctx.fillStyle = 'rgba(255,60,60,' + (0.35 * this.flash / 450) + ')';
      ctx.fillRect(0, 0, this.width, this.height);
    }
  }

  _drawFruit(f) {
    var ctx = this.ctx;
    var t = f.type;
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.rotate(f.rot);
    ctx.beginPath();
    ctx.arc(0, 0, f.r, 0, Math.PI * 2);
    ctx.fillStyle = t.color;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-f.r * 0.22, -f.r * 0.22, f.r * 0.45, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fill();
    ctx.font = Math.round(f.r * 0.95) + 'px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(t.emoji, 0, 1);
    ctx.restore();
  }

  _drawBomb(f) {
    var ctx = this.ctx;
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.rotate(f.rot);
    ctx.beginPath();
    ctx.arc(0, 0, f.r, 0, Math.PI * 2);
    ctx.fillStyle = '#111418';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-f.r * 0.3, -f.r * 0.3, f.r * 0.25, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fill();
    // 引线
    ctx.beginPath();
    ctx.moveTo(0, -f.r + 2);
    ctx.quadraticCurveTo(7, -f.r - 10, 15, -f.r - 8);
    ctx.strokeStyle = '#c9a227';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(16, -f.r - 9, 4, 0, Math.PI * 2);
    ctx.fillStyle = '#ffb300';
    ctx.fill();
    ctx.restore();
  }

  _drawSliced(f) {
    var ctx = this.ctx;
    var k = Utils.clamp(f.sliceT / SLICE_FADE, 0, 1);
    var off = 2 + k * 26;
    var drop = k * k * 34;
    ctx.globalAlpha = 1 - k;
    for (var s = 0; s < 2; s++) {
      var sign = s === 0 ? -1 : 1;
      var start = s === 0 ? Math.PI / 2 : -Math.PI / 2;
      var end = s === 0 ? Math.PI * 1.5 : Math.PI / 2;
      ctx.save();
      ctx.translate(f.x + f.perpX * off * sign, f.y + f.perpY * off * sign + drop);
      ctx.rotate(f.cutAngle + f.rot);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, f.r, start, end);
      ctx.closePath();
      ctx.fillStyle = f.bomb ? '#111418' : f.type.color;
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, f.r * 0.78, start, end);
      ctx.closePath();
      ctx.fillStyle = f.bomb ? '#444' : f.type.inner;
      ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }
}

export default new NinjaGame();
