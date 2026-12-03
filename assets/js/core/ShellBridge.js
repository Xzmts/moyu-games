/**
 * ShellBridge.js - 游戏 <-> 外壳 通信桥
 * 游戏侧只依赖此桥，不直接接触 DOM 外壳结构。
 */

import { Storage } from './Storage.js';

export class ShellBridge {
  constructor(gameId) {
    this.gameId = gameId;
    this._overCbs = new Set();
    this._pauseCbs = new Set();
    this._levelCbs = new Set();
    this._config = {};
  }

  getBest() {
    return Storage.getBest(this.gameId);
  }

  // 报分 = 写最高分 + 通知外壳刷新；返回是否破纪录
  reportScore(score) {
    var isRecord = Storage.setBest(this.gameId, score);
    try {
      window.dispatchEvent(
        new CustomEvent('moyu_score', {
          detail: { id: this.gameId, score: score, isRecord: isRecord }
        })
      );
    } catch (e) {
      // 老浏览器无 CustomEvent 时静默降级，不影响游戏
    }
    return isRecord;
  }

  // 实时刷新外壳 HUD 得分，不写存储
  setScore(score) {
    try {
      window.dispatchEvent(
        new CustomEvent('moyu_score', {
          detail: { id: this.gameId, score: score, isRecord: false, live: true }
        })
      );
    } catch (e) {}
  }

  getConfig() {
    return this._config;
  }

  setConfig(cfg) {
    this._config = cfg || {};
  }

  goHome() {
    window.location.href = '../../index.html';
  }

  onGameOver(cb) {
    this._overCbs.add(cb);
    return () => this._overCbs.delete(cb);
  }

  onPause(cb) {
    this._pauseCbs.add(cb);
    return () => this._pauseCbs.delete(cb);
  }

  onLevel(cb) {
    this._levelCbs.add(cb);
    return () => this._levelCbs.delete(cb);
  }

  emitGameOver(info) {
    this._overCbs.forEach(function (cb) {
      cb(info);
    });
  }

  emitPause(info) {
    this._pauseCbs.forEach(function (cb) {
      cb(info);
    });
  }

  emitLevel(level) {
    this._levelCbs.forEach(function (cb) {
      cb(level);
    });
  }
}

export default ShellBridge;
