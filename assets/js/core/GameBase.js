/**
 * GameBase.js - 所有游戏继承的基类
 *
 * 状态机: idle -> ready -> running <-> paused -> over
 * 子类需要实现: init() / update(dt) / render(alpha)
 *
 * 关键约定：
 * - DPR 缩放上限 2
 * - 隐藏页面即 pause()，回到前台保持 paused，
 *   由玩家主动点"继续"才 resume()
 */

import { Loop } from './Loop.js';
import { Input } from './Input.js';
import { ShellBridge } from './ShellBridge.js';
import { Audio } from './Audio.js';

export class GameBase {
  constructor(cfg) {
    cfg = cfg || {};
    this.id = cfg.id || 'unknown';
    this.canvas = cfg.canvas || null;
    this.width = cfg.width || 360;
    this.height = cfg.height || 640;
    this.state = 'idle';
    this.score = 0;
    this.level = 1;
    this.ctx = null;
    this.audio = Audio;
    this.bridge = new ShellBridge(this.id);

    if (this.canvas) {
      this.ctx = this.canvas.getContext('2d');
      this._setupCanvas();
    }

    this.loop = new Loop(
      (dt) => this.update(dt),
      (alpha) => this.render(alpha)
    );

    if (this.canvas) {
      this.input = new Input(this.canvas, this.width, this.height);
    }

    this._bindLifecycle();
  }

  _setupCanvas() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.dpr = dpr;
    this.canvas.width = Math.round(this.width * dpr);
    this.canvas.height = Math.round(this.height * dpr);
    if (this.ctx) {
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    // 显示尺寸交给 CSS（.game-canvas），Input 用 getBoundingClientRect 换算坐标
  }

  _bindLifecycle() {
    this._onVisibility = () => {
      // 隐藏即暂停；回到前台不做任何自动恢复，保持 paused
      if (document.hidden) this.pause();
    };
    this._onPageHide = () => this.pause();
    document.addEventListener('visibilitychange', this._onVisibility);
    window.addEventListener('pagehide', this._onPageHide);
  }

  // ---------- 子类实现 ----------

  init() {
    // 重置所有状态与资源（含 this.score = 0）
  }

  update(dt) {
    // 固定步长逻辑，dt ≈ 16.67ms
  }

  render(alpha) {
    // 绘制，alpha 为帧间插值系数 0..1
  }

  // ---------- 生命周期 ----------

  start() {
    if (this.state === 'running') return;
    this.state = 'running';
    this.loop.start();
  }

  pause() {
    if (this.state !== 'running') return;
    this.state = 'paused';
    this.loop.stop();
    this.bridge.emitPause({ state: this.state });
  }

  resume() {
    if (this.state !== 'paused') return;
    this.state = 'running';
    this.loop.start();
  }

  restart() {
    this.level = 1;
    this.init();
    this.bridge.emitLevel(1);
    this.start();
  }

  // 多关游戏专用：通关后进入下一关。
  // 重置本关实体但保留分数，保持 running，关卡进度不写入 localStorage。
  // 架构 v1.1: 子类实现 loadLevel(n) 只重置本关，n 为即将进入的关号。
  // 兼容早期骨架的 resetLevel()；两者皆无则退回 init() 并保留分数。
  advanceLevel() {
    if (this.state !== 'running') return this.level;
    var keepScore = this.score;
    var next = (this.level || 1) + 1;
    if (typeof this.loadLevel === 'function') {
      this.loadLevel(next);
    } else if (typeof this.resetLevel === 'function') {
      this.resetLevel();
    } else {
      this.init();
    }
    this.score = keepScore;
    this.level = next;
    this.bridge.emitLevel(next);
    return next;
  }

  gameOver(score) {
    if (typeof score === 'number') this.score = score;
    this.state = 'over';
    this.loop.stop();
    var isRecord = this.bridge.reportScore(this.score);
    this.bridge.emitGameOver({ score: this.score, isRecord: isRecord });
  }

  destroy() {
    this.loop.stop();
    if (this.input) this.input.destroy();
    document.removeEventListener('visibilitychange', this._onVisibility);
    window.removeEventListener('pagehide', this._onPageHide);
  }
}

export default GameBase;
