/**
 * Input.js - 统一 Pointer / Touch / Mouse 输入
 * 把屏幕坐标换算到游戏逻辑坐标（与 DPR、CSS 缩放无关）。
 * 事件类型: down / move / up，回调收到 { x, y, dx, dy, raw }。
 */

export class Input {
  constructor(canvas, width, height) {
    this.canvas = canvas;
    this.width = width;
    this.height = height;
    this._listeners = { down: new Set(), move: new Set(), up: new Set() };
    this._last = null;
    this._pressed = false;
    this._usingPointer = 'PointerEvent' in window;

    this._onDown = this._onDown.bind(this);
    this._onMove = this._onMove.bind(this);
    this._onUp = this._onUp.bind(this);

    this._bind();
  }

  on(type, cb) {
    if (this._listeners[type]) this._listeners[type].add(cb);
    return () => {
      if (this._listeners[type]) this._listeners[type].delete(cb);
    };
  }

  off(type, cb) {
    if (this._listeners[type]) this._listeners[type].delete(cb);
  }

  _point(e) {
    var src = e;
    if (e.touches && e.touches.length) src = e.touches[0];
    else if (e.changedTouches && e.changedTouches.length) src = e.changedTouches[0];

    var rect = this.canvas.getBoundingClientRect();
    var px = (src.clientX - rect.left) / (rect.width || 1) * this.width;
    var py = (src.clientY - rect.top) / (rect.height || 1) * this.height;

    var dx = 0;
    var dy = 0;
    if (this._last) {
      dx = px - this._last.x;
      dy = py - this._last.y;
    }
    this._last = { x: px, y: py };

    return { x: px, y: py, dx: dx, dy: dy, raw: e };
  }

  _emit(type, e) {
    var p = this._point(e);
    this._listeners[type].forEach(function (cb) {
      cb(p);
    });
  }

  _onDown(e) {
    if (e.preventDefault) e.preventDefault();
    this._pressed = true;
    this._emit('down', e);
  }

  _onMove(e) {
    // 鼠标/笔未按下时的 hover 不上报，避免误触发划动类玩法
    if (!this._pressed) return;
    if (e.preventDefault) e.preventDefault();
    this._emit('move', e);
  }

  _onUp(e) {
    if (!this._pressed) return;
    if (e.preventDefault) e.preventDefault();
    this._emit('up', e);
    this._pressed = false;
    this._last = null;
  }

  _bind() {
    var c = this.canvas;
    if (this._usingPointer) {
      c.addEventListener('pointerdown', this._onDown);
      window.addEventListener('pointermove', this._onMove);
      window.addEventListener('pointerup', this._onUp);
      window.addEventListener('pointercancel', this._onUp);
    } else {
      c.addEventListener('touchstart', this._onDown, { passive: false });
      c.addEventListener('touchmove', this._onMove, { passive: false });
      c.addEventListener('touchend', this._onUp, { passive: false });
      c.addEventListener('touchcancel', this._onUp, { passive: false });
      c.addEventListener('mousedown', this._onDown);
      window.addEventListener('mousemove', this._onMove);
      window.addEventListener('mouseup', this._onUp);
    }
  }

  destroy() {
    var c = this.canvas;
    if (this._usingPointer) {
      c.removeEventListener('pointerdown', this._onDown);
      window.removeEventListener('pointermove', this._onMove);
      window.removeEventListener('pointerup', this._onUp);
      window.removeEventListener('pointercancel', this._onUp);
    } else {
      c.removeEventListener('touchstart', this._onDown);
      c.removeEventListener('touchmove', this._onMove);
      c.removeEventListener('touchend', this._onUp);
      c.removeEventListener('touchcancel', this._onUp);
      c.removeEventListener('mousedown', this._onDown);
      window.removeEventListener('mousemove', this._onMove);
      window.removeEventListener('mouseup', this._onUp);
    }
    this._listeners.down.clear();
    this._listeners.move.clear();
    this._listeners.up.clear();
    this._last = null;
    this._pressed = false;
  }
}

export default Input;
