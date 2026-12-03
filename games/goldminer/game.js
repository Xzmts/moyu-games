/**
 * games/goldminer/game.js - 黄金矿工
 *
 * 规则：顶部钩爪左右摆动；tap 放钩抓物后收回；
 * 小金块 $50 / 大金块 $250 / 钻石 $600 / 石头 $20；
 * 每关目标金额（L1 $650，逐关递增）限时 60s；达标进下一关、未达标结束；
 * 炸药 2 个，抓取重物回收途中点炸药按钮炸掉；tap 屏幕放钩、tap 炸药按钮使用。
 * 关卡串联用 advanceLevel()，只存本会话。
 */

import { GameBase } from '../../assets/js/core/GameBase.js';
import Utils from '../../assets/js/core/Utils.js';
import { getGame } from '../../assets/js/data/games.js';

const meta = getGame('goldminer');

const PIVOT_X = 180;
const PIVOT_Y = 84;
const MIN_LEN = 26;
const MAX_LEN = 470;
const SWING_LIMIT = 1.24;
const SWING_SPEED = 1.15;
const EXTEND_SPEED = 440;
const RETRACT_BASE = 310;

const BOMB = { x: 278, y: 552, w: 68, h: 58 };

const KINDS = {
  small: { value: 50, r: 13, weight: 1, color: '#ffcf3f', label: '$50' },
  big: { value: 250, r: 22, weight: 2, color: '#ffb300', label: '$250' },
  diamond: { value: 600, r: 14, weight: 1, color: '#5ce1ff', label: '$600' },
  rock: { value: 20, r: 20, weight: 3, color: '#8a8f98', label: '$20' }
};

class GoldMinerGame extends GameBase {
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
        // 炸药按钮优先判定
        if (p.x >= BOMB.x && p.x <= BOMB.x + BOMB.w &&
            p.y >= BOMB.y && p.y <= BOMB.y + BOMB.h) {
          this._useBomb();
          return;
        }
        if (this._hookState === 'swing') {
          this._hookState = 'extend';
          this._flash = null;
        }
      });
    }

    this.init();
  }

  init() {
    this.score = 0;
    this.level = 1;
    this.resetLevel();
  }

  _goal() {
    return 650 + (this.level - 1) * 300;
  }

  // 只重置本关实体：分数与关卡由 GameBase.advanceLevel 保留
  resetLevel() {
    this._timeLeft = 60;
    this._bombs = 2;
    this._hookState = 'swing';
    this._angle = 0;
    this._swingDir = 1;
    this._len = MIN_LEN;
    this._grabbed = null;
    this._flash = null;
    this._spawnObjects();
    this.bridge.setScore(this.score);
  }

  _spawnObjects() {
    var list = [];
    var smallCount = 3 + (this.level - 1);
    var bigCount = 1 + Math.floor((this.level - 1) / 2);
    var i;
    for (i = 0; i < smallCount; i++) list.push('small');
    for (i = 0; i < bigCount; i++) list.push('big');
    list.push('diamond');
    list.push('rock');
    list.push('rock');

    var placed = [];
    this._objects = [];
    for (i = 0; i < list.length; i++) {
      var kind = KINDS[list[i]];
      var x = 0;
      var y = 0;
      var ok = false;
      for (var attempt = 0; attempt < 80 && !ok; attempt++) {
        x = Utils.rand(34 + kind.r, this.width - 34 - kind.r);
        // 限制在钩爪最大伸长（PIVOT_Y + MAX_LEN = 554）可及范围内，避免刷出抓不到的宝物
        y = Utils.rand(170 + kind.r, 520 - kind.r);
        ok = true;
        for (var j = 0; j < placed.length; j++) {
          var o = placed[j];
          var dx = x - o.x;
          var dy = y - o.y;
          if (dx * dx + dy * dy < (kind.r + o.r + 12) * (kind.r + o.r + 12)) {
            ok = false;
            break;
          }
        }
      }
      var obj = { x: x, y: y, r: kind.r, type: list[i], value: kind.value, weight: kind.weight };
      placed.push(obj);
      this._objects.push(obj);
    }
  }

  _tip() {
    return {
      x: PIVOT_X + Math.sin(this._angle) * this._len,
      y: PIVOT_Y + Math.cos(this._angle) * this._len
    };
  }

  _useBomb() {
    if (this._bombs <= 0) {
      this._flash = { text: '炸药已用完', t: 900, color: '#ff8a8a' };
      return;
    }
    // 每次点击消耗 1 个；只有返程途中抓到东西时才真正炸掉
    this._bombs--;
    if (this._hookState === 'retract' && this._grabbed) {
      this._flash = { text: '炸掉了 ' + this._grabbed.label + '!', t: 1100, color: '#ffd43b' };
      this._grabbed = null;
    } else {
      this._flash = { text: '空炸了', t: 800, color: '#ffb36b' };
    }
  }

  _collect() {
    if (this._grabbed) {
      var g = this._grabbed;
      this.score += g.value;
      this.bridge.setScore(this.score);
      this._flash = { text: '+' + g.label, t: 900, color: '#7bffb0' };
      this._grabbed = null;
    }
    this._hookState = 'swing';
    this._len = MIN_LEN;
    if (this.score >= this._goal()) {
      this.advanceLevel();
      this._flash = { text: '达标! 第 ' + this.level + ' 关', t: 1400, color: '#7bffb0' };
    }
  }

  update(dt) {
    if (this.state !== 'running') return;
    var s = dt / 1000;

    if (this._flash) {
      this._flash.t -= dt;
      if (this._flash.t <= 0) this._flash = null;
    }

    this._timeLeft -= s;
    if (this._timeLeft <= 0) {
      this._timeLeft = 0;
      if (this.score >= this._goal()) this.advanceLevel();
      else this.gameOver(this.score);
      return;
    }

    if (this._hookState === 'swing') {
      this._angle += this._swingDir * SWING_SPEED * s;
      if (this._angle > SWING_LIMIT) {
        this._angle = SWING_LIMIT;
        this._swingDir = -1;
      } else if (this._angle < -SWING_LIMIT) {
        this._angle = -SWING_LIMIT;
        this._swingDir = 1;
      }
      return;
    }

    if (this._hookState === 'extend') {
      this._len += EXTEND_SPEED * s;
      var tip = this._tip();
      for (var i = 0; i < this._objects.length; i++) {
        var o = this._objects[i];
        var dx = o.x - tip.x;
        var dy = o.y - tip.y;
        if (dx * dx + dy * dy <= (o.r + 11) * (o.r + 11)) {
          this._grabbed = o;
          this._grabbed.label = '$' + o.value;
          this._objects.splice(i, 1);
          this._hookState = 'retract';
          break;
        }
      }
      if (this._len >= MAX_LEN || tip.y > this.height + 10) {
        this._hookState = 'retract';
      }
      return;
    }

    if (this._hookState === 'retract') {
      var speed = RETRACT_BASE;
      if (this._grabbed) speed /= this._grabbed.weight;
      this._len -= speed * s;
      if (this._len <= MIN_LEN) this._collect();
    }
  }

  _drawObject(ctx, o) {
    var k = KINDS[o.type];
    ctx.save();
    ctx.translate(o.x, o.y);
    if (o.type === 'diamond') {
      ctx.fillStyle = k.color;
      ctx.beginPath();
      ctx.moveTo(0, -o.r);
      ctx.lineTo(o.r * 0.8, -o.r * 0.25);
      ctx.lineTo(0, o.r);
      ctx.lineTo(-o.r * 0.8, -o.r * 0.25);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-o.r * 0.8, -o.r * 0.25);
      ctx.lineTo(o.r * 0.8, -o.r * 0.25);
      ctx.moveTo(0, -o.r);
      ctx.lineTo(0, o.r);
      ctx.stroke();
    } else if (o.type === 'rock') {
      ctx.fillStyle = k.color;
      ctx.beginPath();
      ctx.moveTo(-o.r * 0.9, o.r * 0.5);
      ctx.lineTo(-o.r * 0.7, -o.r * 0.5);
      ctx.lineTo(0, -o.r * 0.9);
      ctx.lineTo(o.r * 0.8, -o.r * 0.4);
      ctx.lineTo(o.r, o.r * 0.5);
      ctx.lineTo(0, o.r * 0.9);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.beginPath();
      ctx.moveTo(-o.r * 0.7, -o.r * 0.5);
      ctx.lineTo(0, -o.r * 0.9);
      ctx.lineTo(o.r * 0.8, -o.r * 0.4);
      ctx.lineTo(0, -o.r * 0.1);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillStyle = k.color;
      ctx.beginPath();
      ctx.ellipse(0, 0, o.r, o.r * 0.82, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.beginPath();
      ctx.ellipse(-o.r * 0.3, -o.r * 0.3, o.r * 0.25, o.r * 0.14, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(150,90,0,0.35)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.restore();
  }

  render(alpha) {
    var ctx = this.ctx;
    if (!ctx) return;

    ctx.clearRect(0, 0, this.width, this.height);
    var sky = ctx.createLinearGradient(0, 0, 0, 190);
    sky.addColorStop(0, '#57c4f5');
    sky.addColorStop(1, '#bfe9ff');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, this.width, 190);

    var dirt = ctx.createLinearGradient(0, 190, 0, this.height);
    dirt.addColorStop(0, '#b07c46');
    dirt.addColorStop(1, '#5d3b20');
    ctx.fillStyle = dirt;
    ctx.fillRect(0, 190, this.width, this.height - 190);
    ctx.fillStyle = 'rgba(0,0,0,0.06)';
    for (var d = 0; d < 9; d++) {
      ctx.beginPath();
      ctx.arc((d * 83 + 27) % this.width, 210 + (d * 47) % 400, 8 + (d % 3) * 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#4d7a36';
    ctx.fillRect(0, 184, this.width, 10);

    // 物品
    for (var i = 0; i < this._objects.length; i++) this._drawObject(ctx, this._objects[i]);

    // 钩爪与绳
    var tip = this._tip();
    ctx.strokeStyle = '#3a2a1e';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(PIVOT_X, PIVOT_Y);
    ctx.lineTo(tip.x, tip.y);
    ctx.stroke();

    ctx.save();
    ctx.translate(tip.x, tip.y);
    ctx.rotate(this._angle);
    ctx.strokeStyle = '#cfd6de';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-8, 0);
    ctx.lineTo(-8, 12);
    ctx.moveTo(8, 0);
    ctx.lineTo(8, 12);
    ctx.stroke();
    if (this._grabbed) {
      ctx.save();
      ctx.translate(0, 18 + this._grabbed.r * 0.4);
      this._drawObject(ctx, { x: 0, y: 0, r: this._grabbed.r, type: this._grabbed.type });
      ctx.restore();
    }
    ctx.restore();

    // 基座
    ctx.fillStyle = '#37474f';
    ctx.beginPath();
    ctx.arc(PIVOT_X, PIVOT_Y, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#90a4ae';
    ctx.beginPath();
    ctx.arc(PIVOT_X, PIVOT_Y, 4, 0, Math.PI * 2);
    ctx.fill();

    // 顶部 HUD
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 17px -apple-system, sans-serif';
    ctx.fillText('$' + this.score, 14, 30);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = '12px -apple-system, sans-serif';
    ctx.fillText('目标 $' + this._goal(), 14, 50);
    ctx.textAlign = 'right';
    var urgent = this._timeLeft <= 10;
    ctx.fillStyle = urgent ? '#ffd43b' : '#ffffff';
    ctx.font = 'bold 17px -apple-system, sans-serif';
    ctx.fillText(Math.ceil(this._timeLeft) + 's', this.width - 14, 30);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = '12px -apple-system, sans-serif';
    ctx.fillText('第 ' + this.level + ' 关', this.width - 14, 50);

    // 炸药按钮
    ctx.fillStyle = this._bombs > 0 ? 'rgba(230,60,60,0.92)' : 'rgba(90,90,90,0.7)';
    ctx.beginPath();
    ctx.moveTo(BOMB.x + 10, BOMB.y);
    ctx.lineTo(BOMB.x + BOMB.w - 10, BOMB.y);
    ctx.quadraticCurveTo(BOMB.x + BOMB.w, BOMB.y, BOMB.x + BOMB.w, BOMB.y + 10);
    ctx.lineTo(BOMB.x + BOMB.w, BOMB.y + BOMB.h - 10);
    ctx.quadraticCurveTo(BOMB.x + BOMB.w, BOMB.y + BOMB.h, BOMB.x + BOMB.w - 10, BOMB.y + BOMB.h);
    ctx.lineTo(BOMB.x + 10, BOMB.y + BOMB.h);
    ctx.quadraticCurveTo(BOMB.x, BOMB.y + BOMB.h, BOMB.x, BOMB.y + BOMB.h - 10);
    ctx.lineTo(BOMB.x, BOMB.y + 10);
    ctx.quadraticCurveTo(BOMB.x, BOMB.y, BOMB.x + 10, BOMB.y);
    ctx.closePath();
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px -apple-system, sans-serif';
    ctx.fillText('TNT', BOMB.x + BOMB.w / 2, BOMB.y + 28);
    ctx.font = '12px -apple-system, sans-serif';
    ctx.fillText('x' + this._bombs, BOMB.x + BOMB.w / 2, BOMB.y + 47);

    if (this._flash) {
      ctx.textAlign = 'center';
      ctx.globalAlpha = Math.min(1, this._flash.t / 300);
      ctx.fillStyle = this._flash.color;
      ctx.font = 'bold 22px -apple-system, sans-serif';
      ctx.fillText(this._flash.text, this.width / 2, 140);
      ctx.globalAlpha = 1;
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = '12px -apple-system, sans-serif';
    ctx.fillText('点击放钩 · 重物返程时点 TNT 炸掉（限 2 个）', this.width / 2, 632);
  }
}

const game = new GoldMinerGame();
export default game;
