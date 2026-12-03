/**
 * Loop.js - requestAnimationFrame 固定时间步循环
 * accumulator 积累真实时间，按固定 step 调用 update(dt)，
 * 剩余不足一步的部分换算为 alpha 传给 render 做帧间插值。
 */

export class Loop {
  constructor(update, render, step) {
    this.update = update;
    this.render = render;
    this.step = step || 1000 / 60; // 约 16.67ms
    this.acc = 0;
    this.last = 0;
    this.rafId = 0;
    this.running = false;
    this._tick = this._tick.bind(this);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    this.acc = 0;
    this.rafId = requestAnimationFrame(this._tick);
  }

  stop() {
    this.running = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = 0;
    this.acc = 0;
  }

  _tick(now) {
    if (!this.running) return;

    var frame = now - this.last;
    this.last = now;

    // 切后台回来时 frame 可能极大，钳制以避免一次性补算上万步（死亡螺旋）
    if (frame > 250) frame = 250;
    if (frame < 0) frame = 0;

    this.acc += frame;
    while (this.acc >= this.step) {
      this.update(this.step);
      this.acc -= this.step;
    }

    var alpha = this.acc / this.step;
    this.render(alpha);

    if (this.running) {
      this.rafId = requestAnimationFrame(this._tick);
    }
  }
}

export default Loop;
