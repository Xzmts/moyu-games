/**
 * games/doodle/game.js - 涂鸦跳跃（Canvas / 无物理引擎）
 *
 * 玩法要点：
 * - 角色自动弹跳，落到平台再次弹起；平台随机生成，含移动平台与易碎平台；
 * - 左右拖动水平移动，从一侧出屏另一侧进入；
 * - 碰怪物或掉出屏幕底部结束；轻触发射子弹可消灭怪物；
 * - 每上升 100px +1，踩掉怪物 +10；
 * - 弹跳带 squash / stretch 形变，镜头随上升滚动并回收下方旧平台。
 * 对象池复用全部实体，重开后无残留。
 */

import { GameBase } from '../../assets/js/core/GameBase.js';
import Utils from '../../assets/js/core/Utils.js';
import { getGame } from '../../assets/js/data/games.js';

const meta = getGame('doodle');

const GRAVITY = 1700;   // px/s^2
const JUMP_V = -720;    // 起跳速度，最大上升高度约 152px
const START_Y = 540;
const PLAYER_W = 32;
const PLAYER_H = 40;

class DoodleGame extends GameBase {
  constructor() {
    super({
      id: meta.id,
      canvas: document.getElementById('game-canvas'),
      width: meta.width,
      height: meta.height
    });

    this.player = { x: 180, y: START_Y, vy: 0, w: PLAYER_W, h: PLAYER_H };
    this._buildPools();
    if (this.ctx) {
      this.bgGrad = this.ctx.createLinearGradient(0, 0, 0, this.height);
      this.bgGrad.addColorStop(0, '#eaf7fb');
      this.bgGrad.addColorStop(1, '#cfeaf2');
    }

    if (this.input) {
      this.input.on('down', () => {
        if (this.state !== 'running') return;
        this._fireBullet();
      });

      this.input.on('move', (p) => {
        if (this.state !== 'running') return;
        // dx 为本次事件相对上一点的横向位移（已换算为逻辑坐标）
        this.player.x += p.dx * 1.4;
        this._wrapPlayer();
      });

      this.input.on('up', () => {
        // 无持续状态需要清理
      });
    }

    // GameBase 构造函数不会调用 init()，首次进入游戏必须自行初始化
    this.init();
  }

  _buildPools() {
    this.platforms = [];
    for (var i = 0; i < 40; i++) {
      this.platforms.push({
        active: false, broken: false, breakT: 0, x: 0, y: 0, w: 0,
        type: 'normal', vx: 0, monster: null
      });
    }
    this.monsters = [];
    for (var j = 0; j < 14; j++) {
      this.monsters.push({
        active: false, plat: null, relX: 0, dir: 1, speed: 0,
        x: 0, y: 0, w: 26, h: 24
      });
    }
    this.bullets = [];
    for (var k = 0; k < 20; k++) {
      this.bullets.push({ active: false, x: 0, y: 0 });
    }
    this.pops = [];
    for (var m = 0; m < 16; m++) {
      this.pops.push({ active: false, x: 0, y: 0, text: '', life: 0, max: 850 });
    }
  }

  init() {
    this.score = 0;
    this.killScore = 0;
    this.maxRise = 0;
    this.bridge.setScore(0);

    this.player.x = 180;
    this.player.y = START_Y;
    this.player.vy = 0;

    this.cameraY = 0;
    this.highestY = 0;
    this.shootCD = 0;
    this.sqT = 999;
    this.stretch = 1;
    this.hintLife = 2600;

    for (var i = 0; i < this.platforms.length; i++) {
      this.platforms[i].active = false;
      this.platforms[i].broken = false;
      this.platforms[i].monster = null;
    }
    for (var j = 0; j < this.monsters.length; j++) this.monsters[j].active = false;
    for (var k = 0; k < this.bullets.length; k++) this.bullets[k].active = false;
    for (var m = 0; m < this.pops.length; m++) this.pops[m].active = false;

    this._spawnPlatform(580);
    // 起始平台必须在角色正下方，否则开局会直接掉出屏幕
    var first = null;
    for (var n = 0; n < this.platforms.length; n++) {
      if (this.platforms[n].active && this.platforms[n].y === 580) {
        first = this.platforms[n];
        break;
      }
    }
    if (first) first.x = Utils.clamp(180 - first.w / 2, 4, this.width - first.w - 4);
    this._fillAbove();
  }

  _free(list) {
    for (var i = 0; i < list.length; i++) {
      if (!list[i].active) return list[i];
    }
    return null;
  }

  _popup(x, y, text) {
    var slot = this._free(this.pops);
    if (!slot) {
      slot = this.pops[0];
      for (var i = 1; i < this.pops.length; i++) {
        if (this.pops[i].life < slot.life) slot = this.pops[i];
      }
    }
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.text = text;
    slot.life = slot.max;
  }

  _wrapPlayer() {
    var p = this.player;
    if (p.x < -p.w / 2) p.x += this.width;
    else if (p.x > this.width + p.w / 2) p.x -= this.width;
  }

  _spawnMonster(plat) {
    var m = this._free(this.monsters);
    if (!m) return null;
    m.active = true;
    m.plat = plat;
    m.relX = Utils.rand(0, Math.max(0, plat.w - m.w));
    m.dir = Math.random() < 0.5 ? -1 : 1;
    m.speed = Utils.rand(45, 85);
    m.x = plat.x + m.relX;
    m.y = plat.y - m.h;
    return m;
  }

  _spawnPlatform(y) {
    var p = this._free(this.platforms);
    if (!p) return;
    p.active = true;
    p.broken = false;
    p.breakT = 0;
    p.monster = null;
    p.y = y;

    var r = Math.random();
    var type = 'normal';
    if (this.maxRise > 500 && r < 0.17) type = 'moving';
    else if (this.maxRise > 800 && r < 0.30) type = 'fragile';
    p.type = type;
    p.w = type === 'normal' ? Utils.rand(74, 112) : Utils.rand(62, 88);
    p.x = Utils.rand(4, this.width - p.w - 4);
    p.vx = type === 'moving'
      ? Utils.rand(55, 100) * (Math.random() < 0.5 ? -1 : 1)
      : 0;

    if (type !== 'fragile' && this.maxRise > 300 && Math.random() < 0.16) {
      p.monster = this._spawnMonster(p);
    }
    if (y < this.highestY) this.highestY = y;
  }

  // 在视野上方补足平台，保证角色总有落点
  _fillAbove() {
    while (this.highestY > this.cameraY - this.height) {
      var y = this.highestY - Utils.rand(74, 112);
      this._spawnPlatform(y);
    }
  }

  _recycleBelow() {
    var limit = this.cameraY + this.height + 140;
    for (var i = 0; i < this.platforms.length; i++) {
      var p = this.platforms[i];
      if (!p.active || p.y <= limit) continue;
      if (p.monster) {
        p.monster.active = false;
        p.monster.plat = null;
        p.monster = null;
      }
      p.active = false;
    }
  }

  _fireBullet() {
    if (this.shootCD > 0) return;
    var b = this._free(this.bullets);
    if (!b) return;
    b.active = true;
    b.x = this.player.x;
    b.y = this.player.y - PLAYER_H / 2 - 6;
    this.shootCD = 180;
  }

  _land(plat) {
    var p = this.player;
    p.y = plat.y - PLAYER_H / 2;
    p.vy = JUMP_V;
    this.sqT = 0; // 触发 squash -> stretch 动画
    if (plat.type === 'fragile') plat.breakT = 420;
    if (plat.type === 'moving') p.x += plat.vx * 0.03;
  }

  _killMonster(m, x, y) {
    m.active = false;
    if (m.plat && m.plat.monster === m) m.plat.monster = null;
    m.plat = null;
    this.killScore += 10;
    this._popup(x, y, '+10');
  }

  update(dt) {
    if (this.state !== 'running') return;
    var s = dt / 1000;
    var p = this.player;

    if (this.shootCD > 0) this.shootCD -= dt;
    if (this.hintLife > 0) this.hintLife -= dt;

    // 弹跳形变：前 80ms 压扁，随后 100ms 拉伸，再回到 1
    if (this.sqT < 240) {
      this.sqT += dt;
      var target = this.sqT < 80 ? 0.72 : (this.sqT < 180 ? 1.3 : 1);
      this.stretch += (target - this.stretch) * Math.min(1, dt / 45);
    } else {
      this.stretch += (1 - this.stretch) * Math.min(1, dt / 120);
    }

    var prevY = p.y;
    p.vy += GRAVITY * s;
    p.y += p.vy * s;
    this._wrapPlayer();
    var prevBottom = prevY + PLAYER_H / 2;

    // 平台状态
    for (var i = 0; i < this.platforms.length; i++) {
      var plat = this.platforms[i];
      if (!plat.active || plat.broken) continue;
      if (plat.type === 'moving') {
        plat.x += plat.vx * s;
        if (plat.x <= 0) { plat.x = 0; plat.vx = Math.abs(plat.vx); }
        if (plat.x + plat.w >= this.width) {
          plat.x = this.width - plat.w;
          plat.vx = -Math.abs(plat.vx);
        }
      }
      if (plat.type === 'fragile' && plat.breakT > 0) {
        plat.breakT -= dt;
        if (plat.breakT <= 0) {
          plat.broken = true;
          if (plat.monster) {
            plat.monster.active = false;
            plat.monster.plat = null;
            plat.monster = null;
          }
        }
      }
    }

    // 怪物横向巡逻
    for (var j = 0; j < this.monsters.length; j++) {
      var m = this.monsters[j];
      if (!m.active) continue;
      var home = m.plat;
      if (!home || !home.active || home.broken) {
        m.active = false;
        m.plat = null;
        continue;
      }
      m.relX += m.dir * m.speed * s;
      var maxX = Math.max(0, home.w - m.w);
      if (m.relX < 0) { m.relX = 0; m.dir = 1; }
      if (m.relX > maxX) { m.relX = maxX; m.dir = -1; }
      m.x = home.x + m.relX;
      m.y = home.y - m.h;
    }

    // 怪物碰撞：从上方落下可踩，否则结束
    var px1 = p.x - p.w / 2;
    var px2 = p.x + p.w / 2;
    var py1 = p.y - p.h / 2;
    var py2 = p.y + p.h / 2;
    for (var k = 0; k < this.monsters.length; k++) {
      var mo = this.monsters[k];
      if (!mo.active) continue;
      if (px1 >= mo.x + mo.w - 3 || px2 <= mo.x + 3 ||
          py1 >= mo.y + mo.h - 2 || py2 <= mo.y + 3) continue;
      if (p.vy > 0 && prevBottom <= mo.y + 14) {
        this._killMonster(mo, mo.x + mo.w / 2, mo.y);
        p.vy = JUMP_V * 1.05;
        this.sqT = 0;
        continue;
      }
      this.gameOver(this.score);
      return;
    }

    // 平台落地
    if (p.vy > 0) {
      var bottom = p.y + p.h / 2;
      for (var n = 0; n < this.platforms.length; n++) {
        var pl = this.platforms[n];
        if (!pl.active || pl.broken) continue;
        if (prevBottom <= pl.y + 10 && bottom >= pl.y &&
            px2 > pl.x + 2 && px1 < pl.x + pl.w - 2) {
          this._land(pl);
          break;
        }
      }
    }

    // 子弹
    for (var b = 0; b < this.bullets.length; b++) {
      var bu = this.bullets[b];
      if (!bu.active) continue;
      bu.y -= 760 * s;
      if (bu.y < this.cameraY - 40) { bu.active = false; continue; }
      for (var c = 0; c < this.monsters.length; c++) {
        var target = this.monsters[c];
        if (!target.active) continue;
        if (bu.x + 3 > target.x && bu.x - 3 < target.x + target.w &&
            bu.y + 6 > target.y && bu.y - 6 < target.y + target.h) {
          bu.active = false;
          this._killMonster(target, target.x + target.w / 2, target.y);
          break;
        }
      }
    }

    // 镜头只向上移动
    if (p.y - 300 < this.cameraY) this.cameraY = p.y - 300;

    this._recycleBelow();
    this._fillAbove();

    // 每上升 100px +1
    var rise = START_Y - p.y;
    if (rise > this.maxRise) this.maxRise = rise;
    // +1 像素容差，避免浮点误差让恰好 300px 只记 2 分
    var total = Math.floor((this.maxRise + 1) / 100) + this.killScore;
    if (total !== this.score) {
      this.score = total;
      this.bridge.setScore(this.score);
    }

    for (var q = 0; q < this.pops.length; q++) {
      var pop = this.pops[q];
      if (!pop.active) continue;
      pop.life -= dt;
      pop.y -= 26 * s;
      if (pop.life <= 0) pop.active = false;
    }

    // 掉出屏幕底部
    if (p.y - this.cameraY > this.height + 50) {
      this.gameOver(this.score);
    }
  }

  render(alpha) {
    var ctx = this.ctx;
    if (!ctx) return;
    var cam = this.cameraY;

    ctx.clearRect(0, 0, this.width, this.height);
    ctx.fillStyle = this.bgGrad;
    ctx.fillRect(0, 0, this.width, this.height);

    // 方格纸背景
    ctx.strokeStyle = 'rgba(60,140,160,0.12)';
    ctx.lineWidth = 1;
    var oy = ((-cam % 32) + 32) % 32;
    for (var y = oy; y < this.height; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(this.width, y);
      ctx.stroke();
    }
    for (var x = 0; x <= this.width; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, this.height);
      ctx.stroke();
    }

    // 平台
    for (var i = 0; i < this.platforms.length; i++) {
      var pl = this.platforms[i];
      if (!pl.active || pl.broken) continue;
      var sy = pl.y - cam;
      if (sy < -60 || sy > this.height + 60) continue;
      var color = pl.type === 'moving' ? '#42a5f5'
        : (pl.type === 'fragile' ? '#ffa726' : '#66bb6a');
      this._roundRect(ctx, pl.x, sy, pl.w, 14, 6);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      this._roundRect(ctx, pl.x + 3, sy + 10, pl.w - 6, 4, 2);
      ctx.fill();
      if (pl.type === 'moving') {
        ctx.fillStyle = '#e3f2fd';
        ctx.font = 'bold 11px -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(pl.vx > 0 ? '>>' : '<<', pl.x + pl.w / 2, sy + 11);
      } else if (pl.type === 'fragile') {
        ctx.strokeStyle = 'rgba(120,60,0,0.55)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(pl.x + pl.w * 0.35, sy + 2);
        ctx.lineTo(pl.x + pl.w * 0.5, sy + 12);
        ctx.lineTo(pl.x + pl.w * 0.62, sy + 3);
        ctx.stroke();
      }
    }

    // 怪物
    for (var j = 0; j < this.monsters.length; j++) {
      var m = this.monsters[j];
      if (!m.active) continue;
      this._drawMonster(m.x, m.y - cam);
    }

    // 子弹
    ctx.fillStyle = '#ffb300';
    for (var k = 0; k < this.bullets.length; k++) {
      var bu = this.bullets[k];
      if (!bu.active) continue;
      ctx.beginPath();
      ctx.arc(bu.x, bu.y - cam, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,179,0,0.35)';
      ctx.fillRect(bu.x - 1.5, bu.y - cam + 6, 3, 10);
      ctx.fillStyle = '#ffb300';
    }

    // 角色（squash / stretch）
    ctx.save();
    ctx.translate(this.player.x, this.player.y - cam);
    ctx.scale(1 / this.stretch, this.stretch);
    this._drawPlayer();
    ctx.restore();

    // 浮动分数
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 16px -apple-system, sans-serif';
    for (var q = 0; q < this.pops.length; q++) {
      var pop = this.pops[q];
      if (!pop.active) continue;
      ctx.globalAlpha = Utils.clamp(pop.life / (pop.max * 0.6), 0, 1);
      ctx.fillStyle = '#e65100';
      ctx.fillText(pop.text, pop.x, pop.y - cam);
    }
    ctx.globalAlpha = 1;
    ctx.textBaseline = 'alphabetic';

    if (this.hintLife > 0) {
      ctx.globalAlpha = Utils.clamp(this.hintLife / 600, 0, 1);
      ctx.fillStyle = '#37474f';
      ctx.font = '13px -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('左右拖动移动 · 轻触射击', this.width / 2, this.height - 22);
      ctx.globalAlpha = 1;
    }
  }

  _roundRect(ctx, x, y, w, h, r) {
    var rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  _drawPlayer() {
    var ctx = this.ctx;
    // 身体
    ctx.fillStyle = '#26c6da';
    this._roundRect(ctx, -13, -8, 26, 28, 9);
    ctx.fill();
    ctx.strokeStyle = '#007c91';
    ctx.lineWidth = 2;
    ctx.stroke();
    // 眼睛
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-6, -1, 5.5, 0, Math.PI * 2);
    ctx.arc(6, -1, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#263238';
    ctx.beginPath();
    ctx.arc(-5, 0, 2.2, 0, Math.PI * 2);
    ctx.arc(7, 0, 2.2, 0, Math.PI * 2);
    ctx.fill();
    // 腿
    ctx.strokeStyle = '#007c91';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-6, 20);
    ctx.lineTo(-9, 27);
    ctx.moveTo(6, 20);
    ctx.lineTo(10, 27);
    ctx.stroke();
  }

  _drawMonster(x, y) {
    var ctx = this.ctx;
    ctx.fillStyle = '#8bc34a';
    this._roundRect(ctx, x, y + 3, 26, 20, 8);
    ctx.fill();
    // 角
    ctx.beginPath();
    ctx.moveTo(x + 4, y + 5);
    ctx.lineTo(x + 1, y - 4);
    ctx.lineTo(x + 10, y + 3);
    ctx.moveTo(x + 22, y + 5);
    ctx.lineTo(x + 25, y - 4);
    ctx.lineTo(x + 16, y + 3);
    ctx.fillStyle = '#689f38';
    ctx.fill();
    // 眼睛
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x + 9, y + 11, 5, 0, Math.PI * 2);
    ctx.arc(x + 18, y + 11, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#263238';
    ctx.beginPath();
    ctx.arc(x + 10, y + 12, 2, 0, Math.PI * 2);
    ctx.arc(x + 19, y + 12, 2, 0, Math.PI * 2);
    ctx.fill();
  }
}

export default new DoodleGame();
