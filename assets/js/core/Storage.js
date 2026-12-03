/**
 * Storage.js - localStorage 统一封装
 * 架构 v1.1 key 格式: moyu_<id>_best / moyu_recent / moyu_settings
 * 启动探测不可用时自动降级为内存 Map，保证游戏逻辑不中断
 */

var K_RECENT = 'moyu_recent';
var K_SETTINGS = 'moyu_settings';
var K_PROBE = 'moyu_probe';

var memory = new Map();
var available = true;

function keyBest(gameId) {
  return 'moyu_' + gameId + '_best';
}

// 启动探测：能否读写 localStorage
(function probe() {
  try {
    var t = K_PROBE;
    window.localStorage.setItem(t, '1');
    window.localStorage.removeItem(t);
  } catch (e) {
    available = false;
  }
})();

function rawGet(k) {
  if (available) {
    try {
      return window.localStorage.getItem(k);
    } catch (e) {
      available = false; // 运行中失效，降级内存
    }
  }
  return memory.has(k) ? memory.get(k) : null;
}

function rawSet(k, v) {
  if (available) {
    try {
      window.localStorage.setItem(k, v);
      return true;
    } catch (e) {
      available = false; // 配额满 / 隐私模式，降级内存
    }
  }
  memory.set(k, v);
  return false;
}

function toInt(v) {
  var n = parseInt(v, 10);
  return isFinite(n) ? n : 0;
}

var Storage = {
  // 动态反映当前是否真正落在 localStorage 上
  get available() {
    return available;
  },

  getBest: function (gameId) {
    return Math.max(0, toInt(rawGet(keyBest(gameId))));
  },

  setBest: function (gameId, score) {
    var s = Math.max(0, toInt(score));
    var prev = this.getBest(gameId);
    if (s > prev) {
      rawSet(keyBest(gameId), String(s));
      return true; // 破纪录
    }
    return false;
  },

  getRecent: function () {
    var raw = rawGet(K_RECENT);
    if (!raw) return [];
    try {
      var arr = JSON.parse(raw);
      if (!Array.isArray(arr)) return [];
      return arr
        .filter(function (x) {
          return x && typeof x.id === 'string' && typeof x.ts === 'number';
        })
        .sort(function (a, b) {
          return b.ts - a.ts;
        })
        .slice(0, 8);
    } catch (e) {
      return [];
    }
  },

  touchRecent: function (gameId) {
    var arr = this.getRecent().filter(function (x) {
      return x.id !== gameId;
    });
    arr.unshift({ id: gameId, ts: Date.now() });
    rawSet(K_RECENT, JSON.stringify(arr.slice(0, 8)));
  },

  getSetting: function (k, def) {
    var obj = {};
    var raw = rawGet(K_SETTINGS);
    if (raw) {
      try {
        obj = JSON.parse(raw) || {};
      } catch (e) {
        obj = {};
      }
    }
    return Object.prototype.hasOwnProperty.call(obj, k) ? obj[k] : def;
  },

  setSetting: function (k, v) {
    var obj = {};
    var raw = rawGet(K_SETTINGS);
    if (raw) {
      try {
        obj = JSON.parse(raw) || {};
      } catch (e) {
        obj = {};
      }
    }
    obj[k] = v;
    rawSet(K_SETTINGS, JSON.stringify(obj));
  }
};

export { Storage };
export default Storage;
