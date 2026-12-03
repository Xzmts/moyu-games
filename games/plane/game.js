/**
 * games/plane/game.js - 飞机大战
 *
 * Canvas 渲染，单关。战机底部自动开火（每 0.2s 一发），
 * 敌机下移并发弹，3 条命、受伤 1 秒无敌；每 30s 出现 Boss。
 * 炸弹限 3 次，点击清空全屏敌机与敌弹。
 */

import { GameBase } from '../../assets/js/core/GameBase.js';
import Utils from '../../assets/js/core/Utils.js';
import { getGame } from '../../assets/js/data/games.js';

const meta = getGame('plane');

const PLAYER_R = 15;
const FIRE_INTERVAL = 200;   // ms
const INVINCIBLE = 1000;     // ms
const BOSS_INTERVAL = 30000; // ms

class PlaneGame extends GameBase {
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
      this.input.on('up', () => { this.dragging = false; });
    }

    // 框架 start() 不调用 init()，构造时自行初始化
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

    var bomb = document.createElement('button');
    bomb.textContent = '炸弹 x3';
    bomb.setAttribute('type', 'button');
    bomb.style.cssText = [
      'pointer-events:auto', 'position:absolute', 'right:12px', 'bottom:14px',
      'padding:9px 15px', 'border-radius:999px',
      'border:1px solid rgba(255,190,120,.75)',
      'background:rgba(72,30,18,.88)', 'color:#ffd9a8', 'font-size:13px',
      'font-weight:700', 'letter-spacing:1px', 'cursor:pointer', 'touch-action:manipulation'
    ].join(';');
    bomb.addEventListener('click', (e) => {
      e.preventDefault();
      this._useBomb();
    });
    ui.appendChild(bomb);

    var lives = document.createElement('div');
    lives.style.cssText = [
      'position:absolute', 'left:12px', 'bottom:16px', 'color:#ffe6e6',
      'font-size:13px', 'font-weight:600', 'text-shadow:0 1px 3px #000'
    ].join(';');
    ui.appendChild(lives);

    var notice = document.createElement('div');
    notice.style.cssText = [
      'position:absolute', 'left:50%', 'top:34%', 'transform:translate(-50%,-50%)',
      'padding:12px 24px', 'border-radius:12px', 'background:rgba(20,10,10,.88)',
      'color:#ffcf6e', 'font-size:22px', 'font-weight:700', 'letter-spacing:2px',
      'white-space:nowrap', 'opacity:0', 'transition:opacity .2s'
    ].join(';');
    ui.appendChild(notice);

    var loading = document.createElement('div');
    loading.textContent = '战机就绪中...';
    loading.style.cssText = [
      'position:absolute', 'inset:0', 'display:flex', 'align-items:center',
      'justify-content:center', 'background:linear-gradient(160deg,#0b1730,#16294a)',
      'color:#9dbbe0', 'font-size:14px', 'letter-spacing:2px', 'z-index:2'
    ].join(';');
    ui.appendChild(loading);

    stage.appendChild(ui);
    this._bombBtn = bomb;
    this._livesEl = lives;
    this._noticeEl = notice;
    this._loadingEl = loading;
  }

  _toast(text, ms) {
    if (!this._noticeEl) return;
    this._noticeEl.textContent = text;
    this._noticeEl.style.opacity = text ? '1' : '0';
    this.toastTime = text ? (ms || 900) : 0;
  }

  _refreshLives() {
    if (this._livesEl) {
      this._livesEl.textContent = '生命 ' + '♥'.repeat(Math.max(0, this.lives));
    }
    if (this._bombBtn) this._bombBtn.textContent = '炸弹 x' + this.bombs;
  }

  // ---------------------------------------------------------------- 生命周期

  init() {
    this.score = 0;
    this.player = { x: 180, y: 558, r: PLAYER_R, inv: 0 };
    this.bullets = [];
    this.enemies = [];
    this.enemyBullets = [];
    this.explosions = [];
    this.lives = 3;
    this.bombs = 3;
    this.elapsed = 0;
    this.fireTimer = 0;
    this.spawnTimer = 0;
    this.nextBossAt = BOSS_INTERVAL;
    this.dragging = false;
    this.dragOffset = { x: 0, y: 0 };
    this.toastTime = 0;
    this.ended = false;
    this._refreshLives();
    if (this._loadingEl) this._loadingEl.style.display = 'none';
    this.bridge.setScore(0);
  }

  // ---------------------------------------------------------------- 输入

  _onDown(p) {
    if (this.state !== 'running' || this.ended) return;
    this.dragging = true;
    this.dragOffset.x = this.player.x - p.x;
    this.dragOffset.y = this.player.y - p.y;
  }

  _onMove(p) {
    if (!this.dragging || this.state !== 'running' || this.ended) return;
    this.player.x = Utils.clamp(p.x + this.dragOffset.x, 22, this.width - 22);
    this.player.y = Utils.clamp(p.y + this.dragOffset.y, 380, this.height - 30);
  }

  _useBomb() {
    if (this.state !== 'running' || this.ended || this.bombs <= 0) return;
    this.bombs--;
    var self = this;
    this.enemies.forEach(function (e) {
      self.explosions.push({ x: e.x, y: e.y, r: 6, life: 1, color: '#ffb64d' });
    });
    this.enemies = [];
    this.enemyBullets = [];
    this._refreshLives();
    this._toast(this.bombs > 0 ? '清屏！' : '炸弹已用尽', 800);
  }

  // ---------------------------------------------------------------- 逻辑

  update(dt) {
    if (this.state !== 'running') return;
    var sec = dt / 1000;

    if (this.toastTime > 0) {
      this.toastTime -= dt;
      if (this.toastTime <= 0) this._toast('');
    }
    if (this.ended) return;

    this.elapsed += dt;
    if (this.player.inv > 0) this.player.inv -= dt;

    // 自动开火
    this.fireTimer += dt;
    while (this.fireTimer >= FIRE_INTERVAL) {
      this.fireTimer -= FIRE_INTERVAL;
      this.bullets.push({
        x: this.player.x - 6, y: this.player.y - 16, vx: 0, vy: -640, r: 4
      });
      this.bullets.push({
        x: this.player.x + 6, y: this.player.y - 16, vx: 0, vy: -640, r: 4
      });
    }

    // 生成普通敌机
    this.spawnTimer += dt;
    var spawnEvery = Math.max(420, 820 - this.elapsed / 100);
    if (this.spawnTimer >= spawnEvery) {
      this.spawnTimer = 0;
      this._spawnEnemy();
    }

    // 每 30s 出现 Boss（场上已有 Boss 则跳过，等下次）
    if (this.elapsed >= this.nextBossAt) {
      this.nextBossAt += BOSS_INTERVAL;
      var hasBoss = false;
      for (var bi = 0; bi < this.enemies.length; bi++) {
        if (this.enemies[bi].type === 'boss') hasBoss = true;
      }
      if (!hasBoss) {
        this.enemies.push({
          type: 'boss', x: 180, y: -60, hp: 220, maxHp: 220,
          w: 92, h: 66, r: 38, fire: 800, phase: 0, t: 0
        });
        this._toast('BOSS 来袭！', 1800);
      }
    }

    this._updateBullets(sec);
    this._updateEnemies(sec);
    this._updateEnemyBullets(sec);
    this._updateExplosions(sec);
    this._checkPlayerHits();
  }

  _spawnEnemy() {
    var big = Math.random() < 0.24;
    var x = Utils.rand(40, this.width - 40);
    if (big) {
      this.enemies.push({
        type: 'big', x: x, y: -34, hp: 40, maxHp: 40,
        w: 48, h: 42, r: 24, fire: 1100, phase: Utils.rand(0, 6), t: 0
      });
    } else {
      this.enemies.push({
        type: 'small', x: x, y: -24, hp: 10, maxHp: 10,
        w: 30, h: 28, r: 15, fire: 1600, phase: Utils.rand(0, 6), t: 0
      });
    }
  }

  _updateBullets(sec) {
    for (var i = this.bullets.length - 1; i >= 0; i--) {
      var b = this.bullets[i];
      b.y += b.vy * sec;
      if (b.y < -20) { this.bullets.splice(i, 1); continue; }

      var hit = false;
      for (var j = 0; j < this.enemies.length; j++) {
        var e = this.enemies[j];
        var dx = b.x - e.x;
        var dy = b.y - e.y;
        if (Math.abs(dx) <= e.w / 2 + b.r && Math.abs(dy) <= e.h / 2 + b.r) {
          e.hp -= 10;
          this.explosions.push({ x: b.x, y: b.y, r: 3, life: 1, color: '#fff1a8' });
          hit = true;
          if (e.hp <= 0) this._killEnemy(j);
          break;
        }
      }
      if (hit) this.bullets.splice(i, 1);
    }
  }

  _killEnemy(index) {
    var e = this.enemies[index];
    this.enemies.splice(index, 1);
    var gain = e.type === 'boss' ? 1000 : (e.type === 'big' ? 50 : 10);
    this._addScore(gain);
    for (var k = 0; k < (e.type === 'boss' ? 18 : 7); k++) {
      this.explosions.push({
        x: e.x + Utils.rand(-e.w / 2, e.w / 2),
        y: e.y + Utils.rand(-e.h / 2, e.h / 2),
        r: Utils.rand(3, 7),
        life: 1,
        color: Utils.pick(['#ffd45e', '#ff7a45', '#ff4d4d'])
      });
    }
    this._toast('+' + gain, 600);
  }

  _updateEnemies(sec) {
    for (var i = this.enemies.length - 1; i >= 0; i--) {
      var e = this.enemies[i];
      e.t += sec;
      if (e.type === 'boss') {
        if (e.y < 96) e.y += 70 * sec;
        else {
          e.y = 96;
          e.x = 180 + Math.sin(e.t * 0.9) * 108;
        }
      } else {
        var speed = e.type === 'big' ? 74 : 116;
        e.y += speed * sec;
        e.x += Math.sin(e.t * 2 + e.phase) * 22 * sec;
        e.x = Utils.clamp(e.x, 24, this.width - 24);
        if (e.y > this.height + 50) { this.enemies.splice(i, 1); continue; }
      }

      e.fire -= dtMs(sec);
      if (e.fire <= 0 && e.y > 10) {
        e.fire = e.type === 'boss' ? 620 : (e.type === 'big' ? 1100 : 1650);
        this._enemyShoot(e);
      }
    }
  }

  _enemyShoot(e) {
    var speed = e.type === 'boss' ? 260 : 220;
    var angles;
    if (e.type === 'boss') angles = [-0.5, -0.25, 0, 0.25, 0.5];
    else if (e.type === 'big') angles = [-0.28, 0, 0.28];
    else angles = [0];
    for (var i = 0; i < angles.length; i++) {
      var a = angles[i];
      this.enemyBullets.push({
        x: e.x, y: e.y + e.h / 2,
        vx: Math.sin(a) * speed,
        vy: Math.cos(a) * speed,
        r: 5
      });
    }
  }

  _updateEnemyBullets(sec) {
    for (var i = this.enemyBullets.length - 1; i >= 0; i--) {
      var b = this.enemyBullets[i];
      b.x += b.vx * sec;
      b.y += b.vy * sec;
      if (b.y > this.height + 20 || b.x < -20 || b.x > this.width + 20) {
        this.enemyBullets.splice(i, 1);
      }
    }
  }

  _updateExplosions(sec) {
    for (var i = this.explosions.length - 1; i >= 0; i--) {
      var p = this.explosions[i];
      p.y += 60 * sec;
      p.life -= sec * 1.9;
      if (p.life <= 0) this.explosions.splice(i, 1);
    }
  }

  _checkPlayerHits() {
    if (this.player.inv > 0) return;
    var p = this.player;
    var i;
    for (i = 0; i < this.enemyBullets.length; i++) {
      var b = this.enemyBullets[i];
      var dx = b.x - p.x;
      var dy = b.y - p.y;
      var rr = p.r + b.r;
      if (dx * dx + dy * dy <= rr * rr) {
        this.enemyBullets.splice(i, 1);
        this._hurtPlayer();
        return;
      }
    }
    for (i = 0; i < this.enemies.length; i++) {
      var e = this.enemies[i];
      if (Math.abs(e.x - p.x) <= e.w / 2 + p.r &&
          Math.abs(e.y - p.y) <= e.h / 2 + p.r) {
        this._hurtPlayer();
        return;
      }
    }
  }

  _hurtPlayer() {
    if (this.player.inv > 0 || this.ended) return;
    this.lives--;
    this.player.inv = INVINCIBLE;
    this._refreshLives();
    this.explosions.push({ x: this.player.x, y: this.player.y, r: 12, life: 1, color: '#ff5252' });
    if (this.lives <= 0) {
      this.ended = true;
      this.gameOver(this.score);
    } else {
      this._toast('剩余生命 ' + this.lives, 800);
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
    bg.addColorStop(0, '#08132c');
    bg.addColorStop(1, '#1a3154');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, this.width, this.height);

    // 滚动星空
    var offset = (this.elapsed / 45) % 40;
    ctx.fillStyle = 'rgba(255,255,255,.28)';
    for (var i = 0; i < 46; i++) {
      var sx = (i * 83 + 37) % this.width;
      var sy = (i * 131 + offset) % this.height;
      ctx.fillRect(sx, sy, 1.6, 1.6);
    }

    // 玩家子弹
    ctx.fillStyle = '#9be8ff';
    for (var b = 0; b < this.bullets.length; b++) {
      var pb = this.bullets[b];
      ctx.fillRect(pb.x - 2, pb.y - 8, 4, 14);
    }

    // 敌机
    for (var j = 0; j < this.enemies.length; j++) this._drawEnemy(ctx, this.enemies[j]);

    // 敌弹
    for (var k = 0; k < this.enemyBullets.length; k++) {
      var eb = this.enemyBullets[k];
      ctx.beginPath();
      ctx.arc(eb.x, eb.y, eb.r, 0, Math.PI * 2);
      ctx.fillStyle = '#ff7c6c';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.55)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // 爆炸粒子
    for (var m = 0; m < this.explosions.length; m++) {
      var ex = this.explosions[m];
      ctx.globalAlpha = Math.max(0, ex.life);
      ctx.fillStyle = ex.color;
      ctx.beginPath();
      ctx.arc(ex.x, ex.y, ex.r * ex.life, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 玩家机（无敌闪烁）
    if (this.player.inv <= 0 || Math.floor(this.elapsed / 90) % 2 === 0) {
      this._drawPlayer(ctx);
    }

    // 进度提示：距下次 Boss
    ctx.fillStyle = 'rgba(255,255,255,.5)';
    ctx.font = '11px -apple-system, sans-serif';
    ctx.textAlign = 'center';
    var remain = Math.max(0, Math.ceil((this.nextBossAt - this.elapsed) / 1000));
    ctx.fillText('BOSS ' + remain + 's', this.width / 2, 22);
  }

  _drawPlayer(ctx) {
    var p = this.player;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.fillStyle = '#7ad7ff';
    ctx.beginPath();
    ctx.moveTo(0, -22);
    ctx.lineTo(14, 12);
    ctx.lineTo(0, 6);
    ctx.lineTo(-14, 12);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#2e8fd0';
    ctx.fillRect(-4, -2, 8, 16);
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.moveTo(0, -20);
    ctx.lineTo(4, -6);
    ctx.lineTo(-4, -6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  _drawEnemy(ctx, e) {
    ctx.save();
    ctx.translate(e.x, e.y);
    if (e.type === 'boss') {
      ctx.fillStyle = '#b04de0';
      ctx.beginPath();
      ctx.moveTo(-46, -30); ctx.lineTo(-16, -18); ctx.lineTo(16, -18);
      ctx.lineTo(46, -30); ctx.lineTo(38, 30); ctx.lineTo(-38, 30);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ff5d7a';
      ctx.beginPath(); ctx.arc(-16, -4, 6, 0, Math.PI * 2);
      ctx.arc(16, -4, 6, 0, Math.PI * 2); ctx.fill();
      // 血条
      ctx.fillStyle = 'rgba(0,0,0,.6)';
      ctx.fillRect(-44, -42, 88, 7);
      ctx.fillStyle = '#ff5d7a';
      ctx.fillRect(-44, -42, 88 * Math.max(0, e.hp / e.maxHp), 7);
    } else if (e.type === 'big') {
      ctx.fillStyle = '#ff8a4c';
      ctx.beginPath();
      ctx.moveTo(-24, -14); ctx.lineTo(0, -20); ctx.lineTo(24, -14);
      ctx.lineTo(18, 18); ctx.lineTo(-18, 18);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#5a2b14';
      ctx.fillRect(-10, -2, 20, 6);
    } else {
      ctx.fillStyle = '#ff5f7e';
      ctx.beginPath();
      ctx.moveTo(-15, -12); ctx.lineTo(0, -16); ctx.lineTo(15, -12);
      ctx.lineTo(12, 12); ctx.lineTo(-12, 12);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#5a1424';
      ctx.fillRect(-7, -2, 14, 5);
    }
    ctx.restore();
  }
}

// 秒 -> 毫秒
function dtMs(sec) {
  return sec * 1000;
}

const game = new PlaneGame();
export default game;
