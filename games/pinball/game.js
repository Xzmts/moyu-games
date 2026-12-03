/**
 * games/pinball/game.js - 弹球台（Matter.js 物理）
 *
 * 规则：3 球；bumper +100；一组 target 全打完 +500；outlane +50；
 * 球从底部掉落失 1 球，3 球用尽结算。
 * 按住左半屏 = 左挡板，右半屏 = 右挡板；球在发射区时轻 tap 发射。
 */
import { GameBase } from '../../assets/js/core/GameBase.js';
import { getGame } from '../../assets/js/data/games.js';

var Matter = window.Matter;
var Bodies = Matter.Bodies;
var Body = Matter.Body;
var Composite = Matter.Composite;
var Events = Matter.Events;

var meta = getGame('pinball');
var TAU = Math.PI * 2;

class PinballGame extends GameBase {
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
        if (this.ballState === 'ready') {
          this._launch();
          return;
        }
        this._setPress(p.x);
      });
      this.input.on('move', (p) => {
        if (this.state !== 'running') return;
        this._setPress(p.x);
      });
      this.input.on('up', () => {
        this._setPress(null);
      });
    }

    // 框架首次 mount 只调用 start()，不会自动调用 init()，这里自行初始化。
    this.init();
  }

  // ---------- 初始化与物理世界 ----------

  init() {
    this.score = 0;
    this.ballsLeft = 3;
    this.ball = null;
    this.ballState = 'ready';
    this.targetsDown = 0;
    this.message = '';
    this.messageT = 0;
    this.hintT = 0;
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

    this.bodies = [];
    this.bumpers = [];
    this.targets = [];

    var self = this;
    function add(body, kind) {
      body.gdata = body.gdata || {};
      body.gdata.kind = kind;
      Composite.add(self.world, body);
      self.bodies.push(body);
      return body;
    }
    var wall = { isStatic: true, friction: 0.02, restitution: 0.38 };

    // 外框
    add(Bodies.rectangle(7, 320, 14, 630, wall), 'wall');
    add(Bodies.rectangle(353, 320, 14, 630, wall), 'wall');
    add(Bodies.rectangle(180, 10, 360, 14, wall), 'wall');

    // 右侧发射通道 + 顶部导流挡板
    add(Bodies.rectangle(314, 360, 10, 500, wall), 'lane');
    add(Bodies.rectangle(330, 62, 82, 12, Object.assign({}, wall, { angle: 0.55 })), 'lane');

    // 底部斜侧壁
    add(Bodies.rectangle(66, 518, 142, 10, Object.assign({}, wall, { angle: 0.745 })), 'wall');
    add(Bodies.rectangle(274, 518, 116, 10, Object.assign({}, wall, { angle: 2.158 })), 'wall');

    // 缓冲胶（bumper）
    var bumperDefs = [
      { x: 120, y: 210 }, { x: 240, y: 210 }, { x: 180, y: 124 }
    ];
    for (var i = 0; i < bumperDefs.length; i++) {
      var d = bumperDefs[i];
      var b = Bodies.circle(d.x, d.y, 25, {
        isStatic: true,
        restitution: 1.05,
        friction: 0.01
      });
      b.gdata = { kind: 'bumper', flash: 0, lastHit: 0 };
      Composite.add(this.world, b);
      this.bodies.push(b);
      this.bumpers.push(b);
    }

    // 目标组（target）：全部打亮 +500 并重置
    for (var j = 0; j < 4; j++) {
      var t = Bodies.rectangle(232 + j * 24, 306, 15, 32, {
        isStatic: true,
        restitution: 0.5,
        friction: 0.05
      });
      t.gdata = { kind: 'target', down: false, lastHit: 0, flash: 0 };
      Composite.add(this.world, t);
      this.bodies.push(t);
      this.targets.push(t);
    }

    // 挡板：静态刚体手动绕支点旋转（运动学控制，稳定不抖）
    this.flippers = {
      left: this._makeFlipper(150, 580, 36, -0.4, 0.46),
      right: this._makeFlipper(210, 580, -36, 0.4, -0.46)
    };
    this._setPress(null);

    this._spawnBall();

    Events.on(this.engine, 'collisionStart', (ev) => {
      var now = performance.now();
      for (var k = 0; k < ev.pairs.length; k++) {
        var a = ev.pairs[k].bodyA;
        var b = ev.pairs[k].bodyB;
        var ga = a.gdata || {};
        var gb = b.gdata || {};
        var ballBody = ga.kind === 'ball' ? a : (gb.kind === 'ball' ? b : null);
        if (!ballBody) continue;
        var other = ballBody === a ? b : a;
        var g = other.gdata || {};
        if (g.kind === 'bumper') {
          if (now - (g.lastHit || 0) > 100) {
            g.lastHit = now;
            g.flash = 1;
            this._addScore(100);
            var dx = ballBody.position.x - other.position.x;
            var dy = ballBody.position.y - other.position.y;
            var len = Math.hypot(dx, dy) || 1;
            Body.setVelocity(ballBody, { x: dx / len * 9, y: dy / len * 9 - 2 });
          }
        } else if (g.kind === 'target') {
          if (!g.down && now - (g.lastHit || 0) > 150) {
            g.down = true;
            g.flash = 1;
            g.lastHit = now;
            this.targetsDown++;
            if (this.targetsDown >= this.targets.length) {
              this._addScore(500);
              this._say('TARGET BONUS +500', 1.4);
              this.targetsDown = 0;
              for (var q = 0; q < this.targets.length; q++) {
                this.targets[q].gdata.down = false;
              }
            }
          }
        } else if (g.kind === 'flipper' && g.pressed) {
          var fx = ballBody.position.x - g.pivotX;
          var fy = ballBody.position.y - g.pivotY;
          var fl = Math.hypot(fx, fy) || 1;
          Body.setVelocity(ballBody, { x: fx / fl * 10, y: fy / fl * 10 - 5 });
        }
      }
    });
  }

  _makeFlipper(pivotX, pivotY, pivotOffset, rest, active) {
    var cx = pivotX - pivotOffset * Math.cos(rest);
    var cy = pivotY - pivotOffset * Math.sin(rest);
    var f = Bodies.rectangle(cx, cy, 72, 14, {
      isStatic: true,
      chamfer: { radius: 7 },
      restitution: 0.5,
      friction: 0.05
    });
    f.gdata = {
      kind: 'flipper', pivotX: pivotX, pivotY: pivotY,
      pivotOffset: pivotOffset, rest: rest, active: active, pressed: false
    };
    Composite.add(this.world, f);
    this.bodies.push(f);
    return f;
  }

  _spawnBall() {
    var b = Bodies.circle(332, 560, 11, {
      restitution: 0.42,
      friction: 0.005,
      frictionAir: 0.0008,
      density: 0.002
    });
    b.gdata = { kind: 'ball' };
    Composite.add(this.world, b);
    Body.setStatic(b, true);
    this.ball = b;
    this.ballState = 'ready';
    this.hintT = 0;
  }

  _launch() {
    if (this.ballState !== 'ready' || !this.ball) return;
    Body.setStatic(this.ball, false);
    Body.setVelocity(this.ball, { x: -1.2, y: -22.5 });
    this.ballState = 'live';
  }

  _setPress(x) {
    if (!this.flippers) return;
    this.flippers.left.gdata.pressed = x !== null && x < 180;
    this.flippers.right.gdata.pressed = x !== null && x >= 180;
  }

  _addScore(n) {
    this.score += n;
    this.bridge.setScore(this.score);
  }

  _say(text, sec) {
    this.message = text;
    this.messageT = sec;
  }

  _loseBall(x) {
    // 两侧外道额外 +50 奖励分
    if (x < 86 || x > 274) {
      this._addScore(50);
      this._say('OUTLANE +50', 1.1);
    }
    if (this.ball) {
      Composite.remove(this.world, this.ball);
      var idx = this.bodies.indexOf(this.ball);
      if (idx >= 0) this.bodies.splice(idx, 1);
    }
    this.ball = null;
    this.ballState = 'dead';
    this.ballsLeft--;
    if (this.ballsLeft > 0) {
      this._spawnBall();
    } else {
      this.gameOver(this.score);
    }
  }

  // ---------- 固定步长逻辑 ----------

  update(dt) {
    if (this.state !== 'running') return;
    var step = Math.min(dt, 20);
    var sec = step / 1000;

    var f = this.flippers.left;
    var ta = f.gdata.pressed ? f.gdata.active : f.gdata.rest;
    var na = f.angle + (ta - f.angle) * 0.45;
    Body.setAngle(f, na);
    Body.setPosition(f, {
      x: f.gdata.pivotX - f.gdata.pivotOffset * Math.cos(na),
      y: f.gdata.pivotY - f.gdata.pivotOffset * Math.sin(na)
    });

    f = this.flippers.right;
    ta = f.gdata.pressed ? f.gdata.active : f.gdata.rest;
    na = f.angle + (ta - f.angle) * 0.45;
    Body.setAngle(f, na);
    Body.setPosition(f, {
      x: f.gdata.pivotX - f.gdata.pivotOffset * Math.cos(na),
      y: f.gdata.pivotY - f.gdata.pivotOffset * Math.sin(na)
    });

    Matter.Engine.update(this.engine, step);

    if (this.ballState === 'live' && this.ball) {
      var p = this.ball.position;
      if (p.y > 646 || p.x < -30 || p.x > 392) {
        this._loseBall(p.x);
      }
    }

    for (var i = 0; i < this.bumpers.length; i++) {
      var g = this.bumpers[i].gdata;
      if (g.flash > 0) g.flash = Math.max(0, g.flash - sec * 3.5);
    }
    for (var j = 0; j < this.targets.length; j++) {
      var tg = this.targets[j].gdata;
      if (tg.flash > 0) tg.flash = Math.max(0, tg.flash - sec * 2.5);
    }
    if (this.messageT > 0) this.messageT = Math.max(0, this.messageT - sec);
    this.hintT += sec;
  }

  // ---------- 绘制 ----------

  render(alpha) {
    var ctx = this.ctx;
    if (!ctx) return;
    var W = this.width, H = this.height;

    ctx.clearRect(0, 0, W, H);
    var bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#241d55');
    bg.addColorStop(1, '#0c0a20');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = 'rgba(255,255,255,0.03)';
    ctx.fillRect(14, 18, 300, 600);

    // 墙体与通道
    for (var i = 0; i < this.bodies.length; i++) {
      var b = this.bodies[i];
      var k = b.gdata && b.gdata.kind;
      if (k === 'wall' || k === 'lane') {
        drawPoly(ctx, b, k === 'lane' ? '#433a86' : '#5b4fb0', '#8a7dff');
      }
    }

    // bumper
    for (var m = 0; m < this.bumpers.length; m++) {
      var bu = this.bumpers[m];
      var fl = bu.gdata.flash;
      ctx.beginPath();
      ctx.arc(bu.position.x, bu.position.y, bu.circleRadius + 7 + fl * 9, 0, TAU);
      ctx.fillStyle = 'rgba(138,125,255,' + (0.12 + fl * 0.28) + ')';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(bu.position.x, bu.position.y, bu.circleRadius, 0, TAU);
      ctx.fillStyle = fl > 0.05 ? '#ffffff' : '#8a7dff';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#c9c2ff';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(bu.position.x, bu.position.y, bu.circleRadius * 0.45, 0, TAU);
      ctx.fillStyle = fl > 0.05 ? '#8a7dff' : '#3a2f78';
      ctx.fill();
    }

    // target
    for (var t = 0; t < this.targets.length; t++) {
      var tb = this.targets[t];
      var tgv = tb.gdata;
      drawPoly(ctx, tb,
        tgv.down ? '#ffd166' : (tgv.flash > 0.05 ? '#ffffff' : '#ef6ea8'),
        tgv.down ? '#fff3c4' : '#ffb3cd');
    }

    // 挡板
    var fla = this.flippers.left;
    var flb = this.flippers.right;
    drawPoly(ctx, fla, fla.gdata.pressed ? '#ffd166' : '#ff8a65', '#ffe0a3');
    drawPoly(ctx, flb, flb.gdata.pressed ? '#ffd166' : '#ff8a65', '#ffe0a3');
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath();
    ctx.arc(fla.gdata.pivotX, fla.gdata.pivotY, 4, 0, TAU);
    ctx.arc(flb.gdata.pivotX, flb.gdata.pivotY, 4, 0, TAU);
    ctx.fill();

    // 球
    if (this.ball) {
      var bp = this.ball.position;
      ctx.beginPath();
      ctx.arc(bp.x, bp.y, 11, 0, TAU);
      var rg = ctx.createRadialGradient(bp.x - 3, bp.y - 4, 1, bp.x, bp.y, 12);
      rg.addColorStop(0, '#ffffff');
      rg.addColorStop(0.6, '#d7dbe8');
      rg.addColorStop(1, '#7c8296');
      ctx.fillStyle = rg;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // 发射区提示
    if (this.ballState === 'ready') {
      ctx.save();
      ctx.globalAlpha = 0.55 + 0.35 * Math.sin(this.hintT * 4);
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.strokeRect(319, 440, 28, 160);
      ctx.setLineDash([]);
      ctx.fillStyle = '#ffd166';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('TAP', 332, 430);
      ctx.restore();
    }

    // 剩余球数
    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.font = '11px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('BALLS', 20, 34);
    for (var q = 0; q < 3; q++) {
      ctx.beginPath();
      ctx.arc(62 + q * 18, 30, 6, 0, TAU);
      ctx.fillStyle = q < this.ballsLeft ? '#ffd166' : 'rgba(255,255,255,0.16)';
      ctx.fill();
    }

    if (this.messageT > 0) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, this.messageT * 2);
      ctx.fillStyle = '#ffd166';
      ctx.font = 'bold 20px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(this.message, W / 2, 380);
      ctx.restore();
    }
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
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

export default new PinballGame();
