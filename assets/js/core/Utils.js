/**
 * Utils.js - 公共数学与几何工具
 * clamp / lerp / rand / 缓动 / AABB / 圆碰撞 / 网格工具
 */

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function rand(min, max) {
  return min + Math.random() * (max - min);
}

export function randInt(min, max) {
  return Math.floor(rand(min, max + 1));
}

export function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

// 缓动函数：t 取值 0..1
export function easeOutQuad(t) {
  return t * (2 - t);
}

export function easeInQuad(t) {
  return t * t;
}

export function easeInOutQuad(t) {
  return t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
}

export function easeOutCubic(t) {
  var u = t - 1;
  return u * u * u + 1;
}

// 轴对齐矩形碰撞，矩形以左上角 (x, y) + 宽高 (w, h) 表示
export function aabb(a, b) {
  return (
    a.x < b.x + b.w &&
    a.x + a.w > b.x &&
    a.y < b.y + b.h &&
    a.y + a.h > b.y
  );
}

// 圆碰撞，圆心 (x, y) + 半径 r
export function circleHit(a, b) {
  var dx = a.x - b.x;
  var dy = a.y - b.y;
  var r = a.r + b.r;
  return dx * dx + dy * dy <= r * r;
}

export function dist2(ax, ay, bx, by) {
  var dx = ax - bx;
  var dy = ay - by;
  return dx * dx + dy * dy;
}

// 点是否在矩形内
export function pointInRect(px, py, rect) {
  return px >= rect.x && px <= rect.x + rect.w && py >= rect.y && py <= rect.y + rect.h;
}

// ---------- 网格工具（俄罗斯方块 / 羊了个羊 / 棋盘类） ----------

export function createGrid(cols, rows, value) {
  var v = value === undefined ? 0 : value;
  var g = [];
  for (var y = 0; y < rows; y++) {
    var row = [];
    for (var x = 0; x < cols; x++) row.push(v);
    g.push(row);
  }
  return g;
}

export function gridGet(g, x, y) {
  if (y < 0 || y >= g.length) return undefined;
  if (x < 0 || x >= g[y].length) return undefined;
  return g[y][x];
}

export function gridSet(g, x, y, v) {
  if (y < 0 || y >= g.length) return false;
  if (x < 0 || x >= g[y].length) return false;
  g[y][x] = v;
  return true;
}

export function eachCell(g, cb) {
  for (var y = 0; y < g.length; y++) {
    for (var x = 0; x < g[y].length; x++) {
      cb(g[y][x], x, y);
    }
  }
}

// 同时提供具名与默认导出，兼容两种写法:
//   import { Utils } from '...'    （README / snake 骨架）
//   import Utils from '...'       （game-batch 成员当前写法）
export const Utils = {
  clamp: clamp,
  lerp: lerp,
  rand: rand,
  randInt: randInt,
  pick: pick,
  easeOutQuad: easeOutQuad,
  easeInQuad: easeInQuad,
  easeInOutQuad: easeInOutQuad,
  easeOutCubic: easeOutCubic,
  aabb: aabb,
  circleHit: circleHit,
  dist2: dist2,
  pointInRect: pointInRect,
  createGrid: createGrid,
  gridGet: gridGet,
  gridSet: gridSet,
  eachCell: eachCell
};

export default Utils;
