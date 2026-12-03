/**
 * games/bubble/game.js - 泡泡龙
 *
 * Canvas 渲染，3 关。六边形交错网格，同色相连 >=3 消除，
 * 失去顶部支撑的泡泡整簇掉落；每发射 5 步顶部下推一行。
 * 关卡只在内存中串联（advanceLevel），绝不写 localStorage。
 */

import { GameBase } from '../../assets/js/core/GameBase.js';
import Utils from '../../assets/js/core/Utils.js';
import { getGame } from '../../assets/js/data/games.js';

const meta = getGame('bubble');

const R = 16;            // 泡泡半径
const COLS = 11;         // 偶数行最多列数
const ROW_H = 28;        // 六边形行距（约 sqrt(3)*R）
const TOP_Y = 34;        // 第 0 行中心 y
const DEATH_Y = 512;     // 死亡线
const CANNON_X = 180;
const CANNON_Y = 578;
const SHOT_SPEED = 620;  // px/s

const COLORS = [
  '#ff5a6e', '#ffc93c', '#4fc3f7',
  '#5ed3a0', '#b07cff', '#ff8a3d'
];

class BubbleGame extends GameBase {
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

    // 框架 start() 不调用 init()，必须在构造时自行初始化，否则首局空白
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
      'pointer-events:auto', 'position:absolute', 'left:12px', 'bottom:14px',
      'padding:7px 14px', 'border-radius:999px', 'border:1px solid rgba(255,255,255,.45)',
      'background:rgba(20,28,44,.82)', 'color:#fff', 'font-size:13px',
      'font-weight:600', 'letter-spacing:1px', 'cursor:pointer', 'touch-action:manipulation'
    ].join(';');
    swap.addEventListener('click', (e) => {
      e.preventDefault();
      this._swapBall();
    });
    ui.appendChild(swap);

    var nextLabel = document.createElement('div');
    nextLabel.textContent = '下一发';
    nextLabel.style.cssText = [
      'position:absolute', 'right:14px', 'bottom:40px', 'color:rgba(255,255,255,.8)',
      'font-size:11px', 'letter-spacing:1px'
    ].join(';');
    ui.appendChild(nextLabel);

    var notice = document.createElement('div');
    notice.style.cssText = [
      'position:absolute', 'left:50%', 'top:42%', 'transform:translate(-50%,-50%)',
      'padding:12px 26px', 'border-radius:14px', 'background:rgba(12,18,32,.88)',
      'color:#fff', 'font-size:24px', 'font-weight:700', 'letter-spacing:2px',
      'white-space:nowrap', 'opacity:0', 'transition:opacity .18s'
    ].join(';');
    ui.appendChild(notice);

    // 空 / 加载态：外壳只提供 start/pause/result/error，加载态由本层给出
    var loading = document.createElement('div');
    loading.textContent = '准备中...';
    loading.style.cssText = [
      'position:absolute', 'inset:0', 'display:flex', 'align-items:center',
      'justify-content:center', 'background:linear-gradient(160deg,#101a34,#1b2a4a)',
      'color:#9fb4d8', 'font-size:14px', 'letter-spacing:2px', 'z-index:2'
    ].join(';');
    ui.appendChild(loading);

    stage.appendChild(ui);
    this._swapBtn = swap;
    this._noticeEl = notice;
    this._loadingEl = loading;
  }

  _toast(text, ms) {
    if (!this._noticeEl) return;
    this._noticeEl.textContent = text;
    this._noticeEl.style.opacity = text ? '1' : '0';
    this.toastTime = text ? (ms || 1200) : 0;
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
    this.maxColors = Math.min(6, 3 + n); // 4 / 5 / 6 色递增
    var rowCount = 7 + n;                // 8 / 9 / 10 行递增

    this.rows = [];
    var offset = 0;
    for (var r = 0; r < rowCount; r++) {
      var row = { offset: offset, cells: [] };
      var len = COLS - offset;
      for (var c = 0; c < len; c++) {
        row.cells.push(Utils.randInt(0, this.maxColors - 1));
      }
      this.rows.push(row);
      offset = 1 - offset;
    }

    this.shots = 0;
    this.pendingPush = false;
    this.shot = null;
    this.falling = [];
    this.aiming = false;
    this.aimDir = { x: 0, y: -1 };
    this.current = this._pickColor();
    this.next = this._pickColor();
    this.clearTimer = 0;
    this.toastTime = 0;
    this.gameEnded = false;
    if (this._noticeEl) this._noticeEl.style.opacity = '0';
    this._toast('第 ' + n + ' 关', 1100);
  }

  _pickColor() {
    var present = [];
    for (var r = 0; r < this.rows.length; r++) {
      var cells = this.rows[r].cells;
      for (var c = 0; c < cells.length; c++) {
        if (cells[c] >= 0 && present.indexOf(cells[c]) < 0) present.push(cells[c]);
      }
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

  // ---------------------------------------------------------------- 网格工具

  _cellX(r, c) {
    return R + c * 2 * R + this.rows[r].offset * R;
  }

  _cellY(r) {
    return TOP_Y + r * ROW_H;
  }

  _inside(r, c) {
    return r >= 0 && r < this.rows.length &&
      c >= 0 && c < this.rows[r].cells.length;
  }

  _neighbors(r, c) {
    var out = [];
    var myOffset = this.rows[r].offset;
    var self = this;
    [[-1, r - 1], [1, r + 1]].forEach(function (pair) {
      var j = pair[1];
      if (j < 0 || j >= self.rows.length) return;
      var delta = (myOffset - self.rows[j].offset) * 0.5;
      var lo = c + Math.floor(delta);
      var hi = c + Math.ceil(delta);
      [lo, hi].forEach(function (cc) {
        if (self._inside(j, cc)) out.push([j, cc]);
      });
    });
    [[c - 1, r], [c + 1, r]].forEach(function (pair) {
      if (self._inside(pair[1], pair[0])) out.push([pair[1], pair[0]]);
    });
    return out;
  }

  _hasOccupiedNeighbor(r, c) {
    var ns = this._neighbors(r, c);
    for (var i = 0; i < ns.length; i++) {
      if (this.rows[ns[i][0]].cells[ns[i][1]] >= 0) return true;
    }
    return false;
  }

  _occupiedCount() {
    var n = 0;
    for (var r = 0; r < this.rows.length; r++) {
      var cells = this.rows[r].cells;
      for (var c = 0; c < cells.length; c++) if (cells[c] >= 0) n++;
    }
    return n;
  }

  // ---------------------------------------------------------------- 输入

  _setAim(p) {
    var dx = p.x - CANNON_X;
    var dy = p.y - CANNON_Y;
    if (dy > -24) dy = -24;
    var len = Math.sqrt(dx * dx + dy * dy) || 1;
    var ux = dx / len;
    var uy = dy / len;
    // 限制到与竖直方向最大约 72 度，避免过于水平
    if (uy > -0.3) {
      uy = -0.3;
      ux = (ux >= 0 ? 1 : -1) * Math.sqrt(1 - uy * uy);
    }
    this.aimDir = { x: ux, y: uy };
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
      x: CANNON_X,
      y: CANNON_Y - 22,
      vx: this.aimDir.x * SHOT_SPEED,
      vy: this.aimDir.y * SHOT_SPEED,
      color: this.current
    };
    this.current = this.next;
    this.next = this._pickColor();
    this.shots++;
    if (this.shots % 5 === 0) this.pendingPush = true;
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
        if (this.level >= 3) this.gameOver(this.score);
        else this.advanceLevel();
      }
      return;
    }
    if (this.gameEnded) return;

    this._updateShot(sec);
    this._updateFalling(sec);
  }

  _updateShot(sec) {
    var shot = this.shot;
    if (!shot) return;

    var steps = 3;
    for (var s = 0; s < steps; s++) {
      shot.x += shot.vx * sec / steps;
      shot.y += shot.vy * sec / steps;

      if (shot.x < R) { shot.x = R; shot.vx = Math.abs(shot.vx); }
      if (shot.x > this.width - R) {
        shot.x = this.width - R;
        shot.vx = -Math.abs(shot.vx);
      }

      if (shot.y - R <= TOP_Y) {
        this._land(shot, null);
        return;
      }

      var hit = this._findHit(shot);
      if (hit) {
        this._land(shot, hit);
        return;
      }
    }
  }

  _findHit(shot) {
    var threshold = (2 * R - 1) * (2 * R - 1);
    for (var r = 0; r < this.rows.length; r++) {
      var rowY = TOP_Y + r * ROW_H;
      // 子弹在该行下方 -> 继续往更靠下的行找；已越过该行上方 -> 后面的行更靠下，可停止
      if (shot.y > rowY + 2 * R) continue;
      if (shot.y < rowY - 2 * R) break;
      var cells = this.rows[r].cells;
      for (var c = 0; c < cells.length; c++) {
        if (cells[c] < 0) continue;
        var dx = shot.x - this._cellX(r, c);
        var dy = shot.y - this._cellY(r);
        if (dx * dx + dy * dy <= threshold) return { r: r, c: c };
      }
    }
    return null;
  }

  _land(shot, hit) {
    this.shot = null;

    var approxRow = Math.round((shot.y - TOP_Y) / ROW_H);
    var minR = Math.max(0, Math.min(approxRow, hit ? hit.r : approxRow) - 1);
    var maxR = Math.min(this.rows.length, Math.max(approxRow, hit ? hit.r : 0) + 2);
    if (maxR < minR + 1) maxR = minR + 1;

    var best = null;
    var bestD = Infinity;
    var self = this;
    function consider(r, c) {
      if (!self._inside(r, c) || self.rows[r].cells[c] >= 0) return;
      if (r > 0 && !self._hasOccupiedNeighbor(r, c)) return;
      var dx = shot.x - self._cellX(r, c);
      var dy = shot.y - self._cellY(r);
      var d = dx * dx + dy * dy;
      if (d < bestD) { bestD = d; best = { r: r, c: c }; }
    }

    for (var r = minR; r < maxR; r++) {
      var len = this.rows[r].cells.length;
      var centerC = Math.round((shot.x - R - this.rows[r].offset * R) / (2 * R));
      for (var c = centerC - 2; c <= centerC + 2; c++) consider(r, c);
    }
    if (!best) {
      for (var rr = 0; rr < this.rows.length; rr++) {
        for (var cc = 0; cc < this.rows[rr].cells.length; cc++) consider(rr, cc);
      }
    }
    // 顶部撞墙时可能需要新增一行
    if (!best && maxR >= this.rows.length) {
      var off = 1 - this.rows[this.rows.length - 1].offset;
      var row = { offset: off, cells: [] };
      for (var k = 0; k < COLS - off; k++) row.cells.push(-1);
      this.rows.push(row);
      best = { r: this.rows.length - 1, c: Math.round((shot.x - R - off * R) / (2 * R)) };
      best.c = Utils.clamp(best.c, 0, row.cells.length - 1);
    }
    if (!best) return;

    this.rows[best.r].cells[best.c] = shot.color;
    this._resolve(best.r, best.c);
  }

  // 同色消除 + 断开簇掉落
  _resolve(r, c) {
    var color = this.rows[r].cells[c];
    var group = this._floodSame(r, c, color);
    if (group.length >= 3) {
      var self = this;
      group.forEach(function (g) {
        self.falling.push({
          x: self._cellX(g[0], g[1]),
          y: self._cellY(g[0]),
          color: color,
          vy: -60,
          life: 1,
          popped: true
        });
        self.rows[g[0]].cells[g[1]] = -1;
      });
      this._addScore(group.length * 10);

      var loose = this._findLoose();
      if (loose.length) {
        loose.forEach(function (g) {
          self.falling.push({
            x: self._cellX(g[0], g[1]),
            y: self._cellY(g[0]),
            color: self.rows[g[0]].cells[g[1]],
            vy: Utils.rand(40, 140),
            life: 1,
            popped: false
          });
          self.rows[g[0]].cells[g[1]] = -1;
        });
        var gain = loose.length * 20 + (loose.length >= 5 ? 50 : 0);
        this._addScore(gain);
      }
    }

    if (this.pendingPush) {
      this.pendingPush = false;
      this._pushRow();
    }

    if (this._occupiedCount() === 0) {
      this.clearTimer = 1300;
      this._toast(this.level >= 3 ? '全部通关！' : '过关！', 0);
      return;
    }

    if (this._checkDeath()) this.gameOver(this.score);
  }

  _floodSame(r, c, color) {
    var seen = {};
    var stack = [[r, c]];
    var out = [];
    while (stack.length) {
      var cur = stack.pop();
      var key = cur[0] + ',' + cur[1];
      if (seen[key]) continue;
      seen[key] = true;
      if (!this._inside(cur[0], cur[1])) continue;
      if (this.rows[cur[0]].cells[cur[1]] !== color) continue;
      out.push(cur);
      var ns = this._neighbors(cur[0], cur[1]);
      for (var i = 0; i < ns.length; i++) stack.push(ns[i]);
    }
    return out;
  }

  // 从顶行出发做连通性搜索，未访问到的全部掉落
  _findLoose() {
    var seen = {};
    var stack = [];
    for (var c = 0; c < this.rows[0].cells.length; c++) {
      if (this.rows[0].cells[c] >= 0) stack.push([0, c]);
    }
    while (stack.length) {
      var cur = stack.pop();
      var key = cur[0] + ',' + cur[1];
      if (seen[key]) continue;
      seen[key] = true;
      var ns = this._neighbors(cur[0], cur[1]);
      for (var i = 0; i < ns.length; i++) {
        var n = ns[i];
        if (this.rows[n[0]].cells[n[1]] >= 0) stack.push(n);
      }
    }
    var loose = [];
    for (var r = 0; r < this.rows.length; r++) {
      for (var cc = 0; cc < this.rows[r].cells.length; cc++) {
        if (this.rows[r].cells[cc] < 0) continue;
        if (!seen[r + ',' + cc]) loose.push([r, cc]);
      }
    }
    return loose;
  }

  _pushRow() {
    var topOffset = this.rows.length ? this.rows[0].offset : 0;
    var off = 1 - topOffset;
    var row = { offset: off, cells: [] };
    for (var c = 0; c < COLS - off; c++) row.cells.push(Utils.randInt(0, this.maxColors - 1));
    this.rows.unshift(row);
    this._toast('下压！', 700);
  }

  _checkDeath() {
    for (var r = 0; r < this.rows.length; r++) {
      if (this._cellY(r) + R >= DEATH_Y) {
        var cells = this.rows[r].cells;
        for (var c = 0; c < cells.length; c++) if (cells[c] >= 0) return true;
      }
    }
    return false;
  }

  _updateFalling(sec) {
    for (var i = this.falling.length - 1; i >= 0; i--) {
      var f = this.falling[i];
      f.vy += 1100 * sec;
      f.y += f.vy * sec;
      f.life -= sec * (f.popped ? 2.1 : 0.85);
      if (f.life <= 0 || f.y > this.height + 40) this.falling.splice(i, 1);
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
    bg.addColorStop(0, '#101a34');
    bg.addColorStop(1, '#1c2c4b');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, this.width, this.height);

    // 死亡线
    ctx.save();
    ctx.strokeStyle = 'rgba(255,96,110,.65)';
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 7]);
    ctx.beginPath();
    ctx.moveTo(0, DEATH_Y);
    ctx.lineTo(this.width, DEATH_Y);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = 'rgba(255,140,150,.8)';
    ctx.font = '11px -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('危险线', 8, DEATH_Y - 6);

    // 网格泡泡
    for (var r = 0; r < this.rows.length; r++) {
      var cells = this.rows[r].cells;
      for (var c = 0; c < cells.length; c++) {
        if (cells[c] < 0) continue;
        this._drawBubble(this._cellX(r, c), this._cellY(r), COLORS[cells[c]], 1);
      }
    }

    // 掉落动画
    for (var i = 0; i < this.falling.length; i++) {
      var f = this.falling[i];
      ctx.globalAlpha = Math.max(0, f.life);
      this._drawBubble(f.x, f.y, COLORS[f.color], f.popped ? 0.6 : 1);
      ctx.globalAlpha = 1;
    }

    // 辅助线
    if (this.aiming && !this.shot) this._drawAim(ctx);

    // 飞行中的泡泡
    if (this.shot) this._drawBubble(this.shot.x, this.shot.y, COLORS[this.shot.color], 1);

    // 炮台
    ctx.fillStyle = '#243454';
    ctx.beginPath();
    ctx.arc(CANNON_X, CANNON_Y, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#4a6aa0';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.save();
    ctx.translate(CANNON_X, CANNON_Y);
    ctx.rotate(Math.atan2(this.aimDir.y, this.aimDir.x) + Math.PI / 2);
    ctx.fillStyle = '#6f93cc';
    ctx.fillRect(-7, -34, 14, 22);
    ctx.restore();
    this._drawBubble(CANNON_X, CANNON_Y - 4, COLORS[this.current] || COLORS[0], 0.92);

    // 下一发预览
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    ctx.font = '11px -apple-system, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('下一发', this.width - 14, this.height - 38);
    this._drawBubble(this.width - 30, this.height - 20, COLORS[this.next] || COLORS[0], 0.72);
  }

  _drawBubble(x, y, color, scale) {
    var ctx = this.ctx;
    var rr = R * scale;
    ctx.beginPath();
    ctx.arc(x, y, rr, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(0,0,0,.25)';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x - rr * 0.3, y - rr * 0.32, rr * 0.28, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    ctx.fill();
  }

  _drawAim(ctx) {
    var x = CANNON_X;
    var y = CANNON_Y - 24;
    var dx = this.aimDir.x;
    var dy = this.aimDir.y;
    var pts = [];
    for (var i = 0; i < 90; i++) {
      x += dx * 8;
      y += dy * 8;
      if (x < 12) { x = 12; dx = Math.abs(dx); }
      if (x > this.width - 12) { x = this.width - 12; dx = -Math.abs(dx); }
      if (y <= TOP_Y) break;
      if (i % 3 === 0) pts.push([x, y]);
    }
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,.42)';
    for (var j = 0; j < pts.length; j++) {
      ctx.beginPath();
      ctx.arc(pts[j][0], pts[j][1], 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

const game = new BubbleGame();
export default game;
