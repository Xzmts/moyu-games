/**
 * games.js - 19 款游戏元数据注册表（全站唯一数据源）
 * 架构 v1.1：短 id + GameMeta 结构（category / path / physics 布尔 / levels）
 * 首页卡片、分类、搜索、随机一局、外壳尺寸全部读取这里。
 * 新增一款游戏 = 加 3 个文件 + 在此追加 1 条记录，核心层零改动。
 */

export const CATEGORIES = [
  { id: 'all', name: '全部' },
  { id: 'arcade', name: '经典街机' },
  { id: 'puzzle', name: '益智消除' },
  { id: 'reaction', name: '反应挑战' },
  { id: 'adventure', name: '动作冒险' }
];

var CAT_NAME = {
  arcade: '经典街机',
  puzzle: '益智消除',
  reaction: '反应挑战',
  adventure: '动作冒险'
};

/**
 * GameMeta 字段:
 *   id       短 id，目录名 / 存储 key 后缀 / 图标文件名
 *   name     中文名
 *   category arcade | puzzle | reaction | adventure
 *   path     游戏页相对路径（由 map 生成）
 *   icon     图标相对路径（由 map 生成）
 *   desc     一句话玩法说明
 *   tags     搜索标签
 *   physics  是否使用 Matter.js（布尔）
 *   levels   关卡数，1 为单关，>=3 为多关
 * 框架附加字段（非架构契约，仅供外壳与卡片渲染使用）：
 *   render / width / height / accent / catName
 */
var RAW = [
  // ---------- arcade 经典街机 ----------
  { id: 'snake', name: '贪吃蛇', category: 'arcade', render: 'canvas', physics: false, levels: 1, width: 360, height: 640, tags: ['经典', '休闲'], desc: '经典贪吃蛇，吃到停不下来', accent: '#3ddc97' },
  { id: 'tetris', name: '俄罗斯方块', category: 'arcade', render: 'canvas', physics: false, levels: 1, width: 360, height: 640, tags: ['经典', '消除', '方块'], desc: '方块下落，拼满整行就消除', accent: '#5b8cff' },
  { id: 'breakout', name: '打砖块', category: 'arcade', render: 'canvas', physics: false, levels: 1, width: 360, height: 640, tags: ['经典', '弹球'], desc: '接住小球，砸碎所有砖块', accent: '#ff7a90' },
  { id: 'goldminer', name: '黄金矿工', category: 'arcade', render: 'canvas', physics: false, levels: 1, width: 360, height: 640, tags: ['经典', '抓宝'], desc: '看准时机，抓走金块', accent: '#ffb300' },
  { id: 'pinball', name: '弹球台', category: 'arcade', render: 'canvas', physics: true, levels: 1, width: 360, height: 640, tags: ['弹珠', '物理'], desc: '弹珠碰撞，冲高分值', accent: '#8a7dff' },

  // ---------- puzzle 益智消除 ----------
  { id: 'bubble', name: '泡泡龙', category: 'puzzle', render: 'canvas', physics: false, levels: 3, width: 360, height: 640, tags: ['消除', '射击'], desc: '射出同色气泡，连成一片消除', accent: '#4fc3f7' },
  { id: 'zuma', name: '祖玛', category: 'puzzle', render: 'canvas', physics: false, levels: 3, width: 360, height: 640, tags: ['消除', '轨道'], desc: '打断滚动的彩球链条', accent: '#ef6ea8' },
  { id: 'suika', name: '合成大西瓜', category: 'puzzle', render: 'canvas', physics: true, levels: 1, width: 360, height: 640, tags: ['合成', '水果', '物理'], desc: '相同水果碰撞合成更大的', accent: '#ff8a65' },
  { id: 'sheep', name: '羊了个羊', category: 'puzzle', render: 'dom', physics: false, levels: 3, width: 360, height: 640, tags: ['三消', '堆叠'], desc: '三张相同图案消除', accent: '#9ccc65' },

  // ---------- reaction 反应挑战 ----------
  { id: 'flappy', name: 'Flappy Bird', category: 'reaction', render: 'canvas', physics: false, levels: 1, width: 360, height: 640, tags: ['反应', '点击', '管道'], desc: '点击拍翅，穿过管道缝隙', accent: '#4fc3f7' },
  { id: 'piano', name: '别踩白块', category: 'reaction', render: 'dom', physics: false, levels: 1, width: 360, height: 640, tags: ['反应', '节奏'], desc: '只点黑块，越快越好', accent: '#37474f' },
  { id: 'jump', name: '跳一跳', category: 'reaction', render: 'canvas', physics: false, levels: 1, width: 360, height: 640, tags: ['反应', '蓄力'], desc: '按住蓄力，稳稳跳到下一格', accent: '#42b0a3' },
  { id: 'whack', name: '打地鼠', category: 'reaction', render: 'dom', physics: false, levels: 1, width: 360, height: 640, tags: ['反应', '敲打'], desc: '地鼠冒头就敲', accent: '#c98b5e' },
  { id: 'ninja', name: '水果忍者', category: 'reaction', render: 'canvas', physics: false, levels: 1, width: 360, height: 640, tags: ['反应', '划动'], desc: '划动切水果，避开炸弹', accent: '#ff5252' },

  // ---------- adventure 动作冒险 ----------
  { id: 'angrybirds', name: '愤怒的小鸟', category: 'adventure', render: 'canvas', physics: true, levels: 3, width: 360, height: 640, tags: ['弹弓', '物理'], desc: '拉弹弓砸倒绿猪', accent: '#66bb6a' },
  { id: 'cutrope', name: '割绳子', category: 'adventure', render: 'canvas', physics: true, levels: 3, width: 360, height: 640, tags: ['切割', '物理'], desc: '割断绳子把糖果送进嘴', accent: '#ff7043' },
  { id: 'plane', name: '飞机大战', category: 'adventure', render: 'canvas', physics: false, levels: 1, width: 360, height: 640, tags: ['射击', '躲避'], desc: '驾驶战机闯关', accent: '#42a5f5' },
  { id: 'temple', name: '神庙逃亡', category: 'adventure', render: 'canvas', physics: false, levels: 1, width: 360, height: 640, tags: ['跑酷', '躲避'], desc: '不停奔跑，躲开障碍', accent: '#a1887f' },
  { id: 'doodle', name: '涂鸦跳跃', category: 'adventure', render: 'canvas', physics: false, levels: 1, width: 360, height: 640, tags: ['跳跃', '攀登'], desc: '踩着平台一路向上', accent: '#26c6da' }
];

export const GAMES = RAW.map(function (g) {
  return Object.assign({
    // GameMeta 兼容: cat 为内部分类字段, category 为架构对外字段, 两者同值
    cat: g.category,
    path: 'games/' + g.id + '/index.html',
    icon: 'assets/img/icons/' + g.id + '.svg',
    catName: CAT_NAME[g.category] || '其他'
  }, g);
});

export function getGame(id) {
  for (var i = 0; i < GAMES.length; i++) {
    if (GAMES[i].id === id) return GAMES[i];
  }
  return null;
}

export function gamesByCategory(category) {
  if (!category || category === 'all') return GAMES.slice();
  return GAMES.filter(function (g) {
    return g.category === category;
  });
}

export default GAMES;
