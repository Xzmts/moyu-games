# 摸鱼一下 - 休闲游戏站

19 款单手可玩的迷你游戏。原生 HTML / CSS / JavaScript，无框架、无构建、无 npm、无网络请求。成绩存本机 localStorage，免登录，默认静音。

## 本地运行

ES Module 不能通过 `file://` 直接打开，必须用本地静态服务器。

Python（推荐，无需安装依赖）：

```bash
cd E:/游戏网站
python -m http.server 8080
```

然后浏览器打开 `http://localhost:8080/`。

Node 环境也可以：

```bash
npx serve . -l 8080
```

> 修改代码后刷新浏览器即可。框架层与游戏层都是原生 ES Module，改动即时生效。

## 部署到 GitHub Pages

1. 在 GitHub 新建一个仓库，例如 `moyu-games`。
2. 把本目录（仓库根 = 站点根）整个推送到 `main` 分支。
3. 仓库页面进入 **Settings -> Pages**。
4. Build and deployment 选择 **Deploy from a branch**，Branch 选 `main`，目录选 `/ (root)`，保存。
5. 等待部署完成，访问 `https://<用户名>.github.io/<仓库名>/`。

`.nojekyll` 已随仓库提供，用于禁用 Jekyll 处理，避免下划线开头目录被忽略。

### 路径约定（很重要）

- 站点根 = 仓库根。
- 全站只用相对路径，不写仓库名，便于换仓库名零改动。
- 页面在 `games/<id>/` 两级深，资源一律 `../../assets/...`、`../../vendor/...`。
- 返回首页一律 `../../index.html`。

## 目录结构

```
index.html                  首页 / 游戏大厅
404.html                    引导回首页
.nojekyll                   禁用 Jekyll
assets/
  css/                      variables / base / components / layout / game-shell
  js/
    core/                   GameBase Loop Input Storage ShellBridge Audio Utils
    ui/                     HomeApp GameShell components
    data/games.js           19 款游戏元数据（唯一数据源）
  img/
    logo.svg
    icons/<id>.svg          19 个游戏图标
vendor/matter.min.js        Matter.js 0.20.0 真库（MIT，主理人放置）
games/<id>/                 index.html + game.js
```

## 架构约定

- `GameBase` 负责生命周期与主循环编排，子类只实现 `init()` / `update(dt)` / `render(alpha)`。
- `Loop` 是固定时间步循环，逻辑步长约 16.67ms，`alpha` 用于帧间插值。
- `Input` 统一 Pointer / Touch / Mouse，回调坐标已换算到游戏逻辑坐标（与 DPR、CSS 缩放无关）。
- `Storage` 统一封装最高分 / 最近游玩 / 设置，游戏代码不碰原始 key。key 为下划线格式 `moyu_<id>_best` / `moyu_recent` / `moyu_settings`。
- `ShellBridge` 是游戏与外壳之间唯一的通信通道。
- `Audio` 为 no-op 空实现，全站静音。
- 切后台自动暂停；回到前台保持暂停，必须由玩家主动点"继续"恢复。
- 短 id 命名（大小写敏感）：`snake` / `tetris` / `breakout` / `goldminer` / `pinball` / `bubble` / `zuma` / `suika` / `sheep` / `flappy` / `piano` / `jump` / `whack` / `ninja` / `angrybirds` / `cutrope` / `plane` / `temple` / `doodle`。
- 关卡制游戏（`bubble` / `zuma` / `sheep` / `angrybirds` / `cutrope`）用 `this.advanceLevel()` 串联关卡，只在本次会话内有效，关卡进度绝不写入 localStorage；每次打开从第 1 关开始，最高分照常持久化。
- 不做音效、老板键、排行榜、横屏适配、账号、分享。

## 如何新增一款游戏

新增一款游戏 = 加 3 个文件 + 在 `games.js` 追加 1 条记录，核心层零改动。

### 1. 注册元数据

在 `assets/js/data/games.js` 的 `RAW` 数组里追加一条：

```js
{ id: 'mygame', name: '我的游戏', category: 'arcade',
  render: 'canvas', physics: false, levels: 1, width: 360, height: 640,
  tags: ['标签一', '标签二'], desc: '一句话玩法说明', accent: '#3ddc97' }
```

`id` 为短 id（小写字母、无连字符），同时用作目录名、最高分 key 后缀和图标文件名。`path` 与 `icon` 由 games.js 自动生成。`physics` 为布尔值，true 的 4 款（pinball / suika / angrybirds / cutrope）在 index.html 引入 Matter.js。`levels >= 3` 的 5 款显示关卡 HUD。

### 2. 建目录与页面

`games/<id>/index.html` 直接复制任一现有游戏的模板，只需改 `<title>` 和 `GameShell.mount('<id>', ...)` 的 id。

`games/<id>/game.js` 参照 `games/snake/game.js` 骨架：

```js
import { GameBase } from '../../assets/js/core/GameBase.js';
import { Utils } from '../../assets/js/core/Utils.js';
import { getGame } from '../../assets/js/data/games.js';

const meta = getGame('<id>');

class MyGame extends GameBase {
  constructor() {
    super({ id: meta.id, canvas: document.getElementById('game-canvas'),
            width: meta.width, height: meta.height });
    if (this.input) {
      this.input.on('down', (p) => { /* p.x p.y 为逻辑坐标 */ });
    }
  }

  init() {
    this.score = 0;
    // 重置所有状态
  }

  update(dt) {
    // 固定步长逻辑，dt ≈ 16.67
    // 结束时调用 this.gameOver(this.score)
  }

  render(alpha) {
    // 绘制；alpha 为帧间插值系数
  }
}

const game = new MyGame();
export default game;
```

### 3. 加图标

`assets/img/icons/<id>.svg`，48x48 viewBox，简洁几何风格。

### 可用工具函数

从 `../../assets/js/core/Utils.js` 具名导入：

`clamp(v, lo, hi)`、`lerp(a, b, t)`、`rand(min, max)`、`randInt(min, max)`、`pick(arr)`、`easeOutQuad(t)`、`easeInQuad(t)`、`easeInOutQuad(t)`、`easeOutCubic(t)`、`aabb(a, b)`、`circleHit(a, b)`、`dist2(ax, ay, bx, by)`、`pointInRect(px, py, rect)`、`createGrid(cols, rows, value)`、`gridGet(g, x, y)`、`gridSet(g, x, y, v)`、`eachCell(g, cb)`。

矩形用 `{x, y, w, h}`（左上角起点），圆用 `{x, y, r}`。

### 外壳可用 API

继承后实例上可直接使用：

- `this.state`：`idle` / `running` / `paused` / `over`
- `this.score`：当前分数，记得在 `init()` 里重置
- `this.level`：当前关卡，从 1 开始；`restart()` 会重置为 1
- `this.ctx`：2D 绘制上下文，已按 DPR 缩放，直接用逻辑坐标绘制
- `this.input.on(type, cb)`：`down` / `move` / `up`
- `this.bridge.setScore(n)`：实时刷新 HUD 得分（不写存储）
- `this.bridge.getBest()`：读取本机最高分
- `this.gameOver(score)`：结束游戏，自动报分并弹出结算面板
- `this.advanceLevel()`：多关游戏通关后调用，level++、重置本关、保持 running（关卡不落盘）；子类实现 `loadLevel(n)` 只重置本关实体（n 为即将进入的关号），不提供则退回 `init()` 并保留分数
- `this.audio`：no-op 音效对象，调用不会出错也不会发声

DOM 渲染类游戏（如 `sheep`、`piano`、`whack`）不传 `canvas`，通过 `document.querySelector('.game-stage')` 拿到容器，自建一个 `<div data-dom-layer>` 铺满并放入自己的节点；事件自行绑定。
