# 摸鱼小游戏站 测试与验收方案

> 负责人：凌无缺（qa-engineer）
> 适用阶段：实现成员自测 + 上线前最终验收
> 验收原则：**验收标准必须在开发前定义**。本方案即标准，任何"做完了再补验收口径"的做法不予接受。
> 项目形态：19 款纯静态小游戏（原生 HTML/CSS/JS、无构建、GitHub Pages、移动端竖屏、localStorage 存储）。
> 修订记录：v1.1 依据 team-lead 裁决，统一 localStorage key 为下划线短 id，补齐 19 款逐款计分规则。

---

## 1. 测试策略

### 1.1 策略总纲

本项目是纯静态、无框架、无构建的单页式游戏集合，游戏逻辑分散在 19 份独立脚本中，且高度依赖移动端真机手感（触摸、长按、拖拽、物理）。**因此测试重心是"真机手动为主 + 轻量自动化辅助"，而不是重型自动化测试框架。** 引入 Playwright/Selenium 等框架的成本远高于收益，且无法验证手感与帧率。

### 1.2 测试金字塔落地

| 层级 | 本层测什么 | 责任方 | 自动化目标 | 手段 |
|------|-----------|--------|-----------|------|
| 单元层（最薄） | 纯逻辑：`Storage.setBest` 严格大于判定、`getRecent` 排序与截断、`getSetting` 默认值、`Loop` 固定步长与后台 frame 钳制；各游戏计分/碰撞纯函数（若已拆出） | 实现成员 | 关键路径 100% 手工脚本验证 | 浏览器控制台直接调用并断言 |
| 集成层（中等） | Storage 与游戏计分联动、Loop 与切后台暂停联动、页面切换与 localStorage 持久化、多关串联、key 格式一致性 | 实现成员 + QA | 控制台脚本批量校验 | 控制台脚本 + DevTools Application 面板 |
| E2E / 真机手动层（最厚） | 19 款逐款手玩、核心操作手感、计分/结束/重开、布局、暂停恢复、返回首页清理、性能、兼容性 | QA 主导，实现成员自测 | 手动为主，冒烟集脚本辅助 | 真机 + Chrome DevTools 设备模拟 |

### 1.3 回归策略与冒烟集

每次代码改动合入后必须跑"**全站冒烟 8 条**"（约 5 分钟）：

1. 首页 19 张卡片全部可见、可点
2. 进入 snake，能开局并吃到食物计分（每食物 +10）
3. 让 snake 撞墙结束，出现结算面板
4. 点重开，分数归零、蛇复位
5. 刷新页面，最高分仍保留且 key 为 `moyu_snake_best`
6. 切后台再回前台，仍处于暂停且需手动继续
7. 返回首页 10 次，无卡顿、无报错、无重复响应
8. 控制台 0 error、Network 面板站外请求 0

冒烟全绿才允许进入逐款回归。任一条失败即打回，不做"带病提测"。

### 1.4 测试数据与环境策略

- 每轮测试开始前，在独立浏览器 profile 中清空 `moyu_` 前缀的 localStorage key，保证初始态一致。
- **key 基线（权威）**：`moyu_<id>_best`（如 `moyu_snake_best`）、`moyu_recent`、`moyu_settings`，下划线 + 短 id。19 个短 id：snake / tetris / breakout / goldminer / pinball / bubble / zuma / suika / sheep / flappy / piano / jump / whack / ninja / angrybirds / cutrope / plane / temple / doodle。禁止冒号格式或长 id 变体。
- 准备固定分数序列（如 0 → 5 → 10 → 3 → 12）验证"严格大于才写入"。
- 固定两个视口：360×640（小屏基准）、430×932（大屏基准）。
- 物理类游戏（pinball/suika/angrybirds/cutrope）单独在真机上复测，模拟器手感不作为放行依据。

---

## 2. 通用验收清单（全站级）

> 采用 Given/When/Then 格式，每条均可直接照做核对。优先级：P0=阻塞上线，P1=严重，P2=一般。

### G-01 首页 19 张卡片全部可见可点
- **Given** 在 360×640 视口打开首页
- **When** 浏览首页并检查卡片
- **Then** 19 张游戏卡片全部渲染（snake/tetris/breakout/goldminer/pinball/bubble/zuma/suika/sheep/flappy/piano/jump/whack/ninja/angrybirds/cutrope/plane/temple/doodle），无缺图、无占位空白，每张可点击进入对应游戏。优先级 P0

### G-02 分类筛选
- **Given** 首页加载完成
- **When** 依次点选每个分类标签
- **Then** 仅显示该分类下的游戏，卡片数与分类定义一致；切到"全部"恢复 19 张；无空白分类。优先级 P1

### G-03 搜索
- **Given** 首页加载完成
- **When** 在搜索框输入游戏中文名或 id 片段（如"蛇"/"snake"）
- **Then** 实时过滤出匹配游戏；输入无匹配词时显示空态提示而非报错；清空搜索框恢复全部。优先级 P1

### G-04 随机一局
- **Given** 首页加载完成
- **When** 连续点击"随机一局"20 次
- **Then** 每次都进入一个真实存在的游戏页，从不跳到 404/空白；进入的游戏 id 均在 19 款短 id 列表内。优先级 P1

### G-05 最近游玩
- **Given** 依次进入 snake、tetris、suika 并各玩一下后返回首页
- **When** 查看"最近游玩"区域
- **Then** 显示这 3 款且按时间倒序（suika 在前）；重复进入同一游戏不产生重复条目；最多 8 条；数据落在 `moyu_recent`。优先级 P1

### G-06 最高分持久化与严格大于写入
- **Given** 清空本地数据后进入 snake，最高分为 0
- **When** 玩一局得 10 分结束 → 刷新页面 → 再玩一局得 5 分结束 → 再玩一局得 20 分结束
- **Then** 刷新后最高分仍为 10；得 5 分后最高分仍为 10（5 不大于 10，不写入）；得 20 分后最高分变为 20（严格大于才写入）。写入值等于本局分数而非累加值。优先级 P0

### G-13 localStorage key 格式与类型专项（key 漂移防护）
- **Given** 全新浏览器 profile，`moyu_snake_best` / `moyu_recent` / `moyu_settings` 均不存在
- **When** 进入 snake 玩一局得 10 分结束；打开 DevTools → Application → Local Storage 检查 key；刷新页面后再玩一局得 5 分结束
- **Then** key `moyu_snake_best` 存在且值为数字字符串 "10"；不存在 `moyu:best:snake` 或长 id 变体；最近游玩落在 `moyu_recent`、设置落在 `moyu_settings`；刷新后最高分仍显示 10；得 5 分后 `moyu_snake_best` 值仍为 10（未被改写）。优先级 P0
- 可用 7.4(a) 控制台脚本批量实锤全部 19 个 key，确认无冒号残留。

### G-07 切后台自动暂停 + 回前台手动继续
- **Given** 正在游戏中且游戏进行中
- **When** 切到后台（切 App / 切标签页），停留 3 秒后切回
- **Then** 切换瞬间游戏逻辑自动暂停（Loop.stop 或等价），回到前台后画面保持暂停态，**不会自动恢复**，必须手动点"继续"才恢复；恢复后无瞬间跳帧/一次性补算大量步数（Loop 的 frame 已被钳制）。优先级 P0

### G-08 返回首页无残留定时器/事件监听
- **Given** 进入任一游戏
- **When** 重复"进入游戏 → 返回首页"10 次，并在每次返回后重新进入游戏
- **Then** 游戏只响应一次输入（无一次点击触发两次计分/移动），速度不逐次变快，控制台无内存泄漏警告或重复错误；返回首页后无后台仍在跑的计时器（可借 DevTools Memory 拍快照对比监听器数量）。优先级 P0

### G-09 视口无横向滚动
- **Given** 分别设置视口 360×640 与 430×932
- **When** 打开首页并进入 3 款代表游戏（snake / suika / angrybirds）
- **Then** 两个视口下页面宽度均不超出视口，无横向滚动条；核心操作区位于下半屏，单手拇指可达。优先级 P0

### G-10 默认静音无声音
- **Given** 全新安装、未改任何设置
- **When** 打开首页并进入任意游戏完整玩一局
- **Then** 全程无任何声音输出，系统音量开启也听不到；设置项默认值为静音且落在 `moyu_settings`。优先级 P1

### G-11 站外网络请求数 = 0
- **Given** 打开 DevTools Network 面板并清空记录
- **When** 从首页开始浏览、进入并玩通 3 款游戏、返回首页
- **Then** Network 中无任何指向非本站域名的请求（含 CDN、字体、统计、图片外链），站外请求数 = 0；所有资源均来自本地。优先级 P0

### G-12 控制台错误数 = 0
- **Given** 打开 DevTools Console 并清零
- **When** 完整执行 G-11 的操作序列
- **Then** Console 中 error 数 = 0（warning 需记录但不阻塞）；无 404、无脚本异常、无未捕获 Promise rejection。优先级 P0

### G-14 模块导入导出一致性（全站白屏防护）— 已修复并验证，保留为长期回归项
- **Given** 19 个 `games/<id>/game.js` 与 `assets/js/core/Utils.js` 均已落盘，且 Utils.js 为 default + 具名双导出
- **When** 执行 7.4(f) 正向验证：确认 7 个核心模块均具备 default + 具名双导出、三种导入写法均可用；再在浏览器逐个打开 19 个游戏页
- **Then** 三种写法 `import Utils` / `import { Utils }` / `import { clamp }` 均可加载且指向同一对象；19 个游戏页均正常渲染、可进开始态、无 SyntaxError、无白屏，控制台 error 0。优先级 P0
- **状态：已修复并验证（G-14 通过）**。缺陷历程：发现时 Utils.js 仅 default 导出，11 款 + README 骨架用具名导入导致白屏；frontend-engineer 在框架层补 `export const Utils`（第 110 行）+ `export default Utils`（第 130 行）修复，非各游戏改导入。
- **验证证据**：①QA 用 Node 真实 ESM import 实测 `named_exists=true default_exists=true same_ref=true fn_count=17 all_fn=true`；②team-lead 独立 ESM 实测 `UtilsDefault === UtilsNamed // true`、`ESM_IMPORT_ALL_OK`；③system-architect 全仓库 import/export 交叉校验（具名 48 条 + 默认 14 条 = 62 条，缺失导出/缺失文件 0 条）。三种 import 写法全部合法、指向同一对象。
- **保留为长期回归项**：防止未来有人误删具名导出导致骨架写法失效。任何对 core 模块导出的改动后必须重跑本条。

---

## 3. 19 款游戏逐款测试用例表

> 每款至少 4 条：核心操作 / 计分 / 结束判定 / 重开。操作步骤按真机或 DevTools 设备模拟可直接执行。**计分判定以场景定义文档 v1.1 的权威规则为准，预期结果列已写明具体数值。** 另含 2 条有限道具专项（goldminer-05 / plane-05），共 78 条。

| 游戏 | 用例编号 | 操作步骤 | 预期结果 |
|------|---------|---------|---------|
| snake 贪吃蛇 | snake-01 | 开局向右移动，快速连按"左"方向键 | 蛇继续向右，不立即 180° 反向撞到自身身体而结束 |
| snake 贪吃蛇 | snake-02 | 连续吃到 3 颗食物 | 每颗食物 +10（累计 +30）；每吃一颗速度 +5%（tick 下限 80ms）；最高分显示同步更新 |
| snake 贪吃蛇 | snake-03 | 让蛇头撞到墙边界（或自身） | 立即结束本局，弹出结算面板显示本局分数与历史最高分，操控停止响应 |
| snake 贪吃蛇 | snake-04 | 结算面板点"重新开始" | 蛇恢复初始长度与位置、方向复位、分数归 0，历史最高分保留 |
| tetris 俄罗斯方块 | tetris-01 | 方块下落时按左/右/上（旋转）、轻按下（软降）、重按下（硬降） | 方块平移/旋转；软降 +1 分/格、硬降 +2 分/格；贴墙旋转不穿出边界 |
| tetris 俄罗斯方块 | tetris-02 | 分别消 1 行、2 行、3 行、4 行（等级 1） | 依次得 100 / 300 / 500 / 800 分（= 基数 × 等级）；计分与消行数一致 |
| tetris 俄罗斯方块 | tetris-03 | 让方块堆叠触顶无法再生成 | 本局结束并弹出结算，最高分按严格大于写入 |
| tetris 俄罗斯方块 | tetris-04 | 结算后点"重新开始" | 棋盘清空、分数归 0、新方块正常生成 |
| breakout 打砖块 | breakout-01 | 左右移动挡板接球 | 挡板跟随手指/按键移动，能把小球反弹回上方 |
| breakout 打砖块 | breakout-02 | 击碎 3 块砖（球始终未落地）；另一次让球落地后再击碎 | 每砖 +10；未落地期间连击每块额外 +5；落地后连击重置；清空全部砖进入通关 |
| breakout 打砖块 | breakout-03 | 让小球越过挡板落出底部，重复至生命耗尽 | 每漏一次生命 -1；生命归 0 时结束本局并弹出结算 |
| breakout 打砖块 | breakout-04 | 结束/通关后点"重新开始" | 砖块阵列全部恢复、球与挡板复位、分数与生命重置 |
| goldminer 黄金矿工 | goldminer-01 | 钩子左右摆动时点击放下 | 钩子沿当前角度伸出抓取物品并收回 |
| goldminer 黄金矿工 | goldminer-02 | 分别抓小金块、大金块、钻石、石头 | 依次 +$50 / +$250 / +$600 / +$20；分数按物品类型精确累加 |
| goldminer 黄金矿工 | goldminer-03 | 60 秒计时到且未达目标分数 | 停止一切操作并弹出总分结算，显示未达标判定 |
| goldminer 黄金矿工 | goldminer-04 | 结算后点"重新开始" | 计时重置为 60s、分数归 0、场景物品重新生成 |
| goldminer 黄金矿工 | goldminer-05 | 连续使用炸药 2 次后再次点击炸药 | 前 2 次生效，第 3 次点击无效（炸药限 2 个，用完不能再点） |
| pinball 弹球台 | pinball-01 | 按左/右挡板键弹球 | 对应挡板弹起，能把球击回台面，物理响应跟手 |
| pinball 弹球台 | pinball-02 | 分别撞击 bumper、打完一组 target、球进 outlane | 依次 +100 / +500 / +50；分数精确累加，球反弹不穿模不卡死 |
| pinball 弹球台 | pinball-03 | 让 3 个球依次从底部掉落 | 每掉一球剩余球数 -1；3 球用尽后结束本局并结算 |
| pinball 弹球台 | pinball-04 | 结算后点"重新开始" | 球回到发射位、分数与剩余球数重置、无残留物理体 |
| bubble 泡泡龙 | bubble-01 | 拖动瞄准后点击发射 | 泡泡沿瞄准方向飞行并吸附到网格，同色 3 连即消除 |
| bubble 泡泡龙 | bubble-02 | 触发一次 3 连消除；再让一批泡泡失去支撑掉落（数量 ≥5） | 消除 +10；掉落泡泡每个 +20；单次掉落 ≥5 额外 +50；分数精确累加 |
| bubble 泡泡龙 | bubble-03 | 清空全部泡泡；另起一局让泡泡下压触底线 | 清空则提示过关并进入下一关；触底则结束本局并结算 |
| bubble 泡泡龙 | bubble-04 | 结束后点"重新开始" | 第 1 关泡泡阵列复位、分数归 0 |
| zuma 祖玛 | zuma-01 | 移动发射器瞄准并点击，把彩球插入球链 | 彩球插入轨道球链，同色 3 连触发消除并可连锁 |
| zuma 祖玛 | zuma-02 | 触发一次单段消除；再触发第 2 段、第 3 段连锁 | 消球 +10；第 2 段 ×2、第 3 段 ×3；分数精确累加 |
| zuma 祖玛 | zuma-03 | 清空球链；另起一局让球链走进洞 | 清空则过关进入下一关；进洞则结束本局并结算 |
| zuma 祖玛 | zuma-04 | 结束后点"重新开始" | 球链复位、分数归 0 |
| suika 合成大西瓜 | suika-01 | 在顶部点击/拖动放置水果 | 水果从落点垂直下落，最终位置与落点一致 |
| suika 合成大西瓜 | suika-02 | 逐级合成水果，最终合出大西瓜 | 合并依次 +1/+3/+6/+10/+15/+21/+28/+36/+45/+55（三角数列）；合出大西瓜额外 +100 |
| suika 合成大西瓜 | suika-03 | 让水果堆积超过顶部警戒线并持续 | 结束本局并弹出结算 |
| suika 合成大西瓜 | suika-04 | 结算后点"重新开始" | 棋盘清空、分数归 0、无残留物理体 |
| sheep 羊了个羊 | sheep-01 | 点击牌面使其入槽，凑齐 3 张相同图案 | 牌移入底部槽位，凑齐 3 张同图案自动消除 |
| sheep 羊了个羊 | sheep-02 | 成功消除 3 张；再通关当前关 | 消除 3 块 +10；通关 +100 |
| sheep 羊了个羊 | sheep-03 | 让槽位放满 7 张且无法消除；另起一局清空全部牌 | 槽满 7 且无法消除即结束；清空全部牌则过关进入下一关 |
| sheep 羊了个羊 | sheep-04 | 结束后点"重新开始" | 牌堆与槽位复位、进度归 0 |
| flappy Flappy Bird | flappy-01 | 点击/轻触使鸟扑腾，松开 | 鸟向上扑腾，松开后受重力下落，手感跟手 |
| flappy Flappy Bird | flappy-02 | 让鸟穿过 3 组水管 | 每过一管 +1，累计 +3；最高分同步更新 |
| flappy Flappy Bird | flappy-03 | 让鸟撞到水管/地面/天花板 | 立即结束并弹出结算面板 |
| flappy Flappy Bird | flappy-04 | 结算后点"重新开始" | 鸟回初始位置、水管重置、分数归 0 |
| piano 别踩白块 | piano-01 | 按从左到右顺序点击黑块；另一次故意点白块 | 黑块消除、每块 +1；点白块或漏点立即结束 |
| piano 别踩白块 | piano-02 | 连续正确踩 45 个黑块（跨越 2 个 20 块节点） | 每块 +1（累计 45 分）；每 20 块下落速度 +10%（第 20、40 块处生效） |
| piano 别踩白块 | piano-03 | 踩白块或漏点到最后一行 | 结束本局并弹出结算 |
| piano 别踩白块 | piano-04 | 结算后点"重新开始" | 棋盘复位、分数归 0、下落速度回到初始值 |
| jump 跳一跳 | jump-01 | 长按蓄力不同时长后松开 | 角色按蓄力时长跳出对应距离，落在方块上站稳 |
| jump 跳一跳 | jump-02 | 依次：落平台普通区、落中心区、连续 3 次中心、之后落一次普通区 | 普通区 +1；中心区（宽度中间 30%）第 1 次 +2、第 2 次 +4、第 3 次 +6（第 n 次 = 2n）；随后落普通区 +1 且连击重置 |
| jump 跳一跳 | jump-03 | 蓄力过猛/不足使角色跳空 | 掉落并结束本局，弹出结算 |
| jump 跳一跳 | jump-04 | 结算后点"重新开始" | 方块序列与角色复位、分数与连击归 0 |
| whack 打地鼠 | whack-01 | 普通地鼠冒出时点击它 | 判定命中、地鼠消失、有命中反馈 |
| whack 打地鼠 | whack-02 | 命中 5 只普通、1 只金地鼠；再点 3 次空洞 | 普通 +1、金地鼠 +5（10% 概率）；点空洞或已缩回记为失误 +1（只累计不扣分） |
| whack 打地鼠 | whack-03 | 累计 3 次失误；另起一局等待 60s 到 | 3 失误或 60s 到即结束并弹出总分结算 |
| whack 打地鼠 | whack-04 | 结算后点"重新开始" | 计时重置、分数与失误数归 0、地鼠重新随机冒出 |
| ninja 水果忍者 | ninja-01 | 手指划过屏幕上飞出的水果 | 水果被切成两半并飞散，切割方向跟随手势 |
| ninja 水果忍者 | ninja-02 | 一刀切中 4 个水果 | 切果每个 +1；一刀同时切 ≥3 触发 combo，第 4 个额外 +2（每多 1 个 +2） |
| ninja 水果忍者 | ninja-03 | 切到炸弹；另起一局漏掉 3 个水果 | 切炸弹直接结束；漏果 -1 命，3 命耗尽结束；均有明确反馈 |
| ninja 水果忍者 | ninja-04 | 结算后点"重新开始" | 状态复位、分数归 0、命数回满、无残留水果/特效 |
| angrybirds 愤怒的小鸟 | angrybirds-01 | 拖拽弹弓瞄准并松手 | 小鸟按力度/角度发射，物理轨迹合理、不穿模 |
| angrybirds 愤怒的小鸟 | angrybirds-02 | 击中 1 头绿猪、击碎 2 块结构、通关后剩余 1 只鸟 | 猪 +5000、块 +500/块、剩余鸟 +10000；分数精确累加 |
| angrybirds 愤怒的小鸟 | angrybirds-03 | 消灭全部绿猪；另起一局用尽小鸟仍有绿猪 | 全灭则过关进入下一关；小鸟用尽则失败结算 |
| angrybirds 愤怒的小鸟 | angrybirds-04 | 结算后点"重新开始" | 当前关卡结构、小鸟数量、分数复位 |
| cutrope 割绳子 | cutrope-01 | 滑动割断绳子 | 绳子断开，糖果在重力/绳索约束下摆动或下落 |
| cutrope 割绳子 | cutrope-02 | 让糖果吃到 3 颗星星后进入小鸟嘴 | 到嘴 +1000、每星 +500，本关合计 +2500；评价星级正确 |
| cutrope 割绳子 | cutrope-03 | 糖果进嘴；另一次让糖果掉出屏幕/超时 | 进嘴则过关进入下一关；掉出/超时则失败结算 |
| cutrope 割绳子 | cutrope-04 | 结算后点"重新开始" | 当前关卡绳子与糖果复位、分数归 0 |
| plane 飞机大战 | plane-01 | 触摸拖动飞机 | 飞机跟随手指移动，子弹自动发射并能击落敌机 |
| plane 飞机大战 | plane-02 | 分别击落小敌机、大敌机、Boss | 依次 +10 / +50 / +1000；分数精确累加 |
| plane 飞机大战 | plane-03 | 让飞机被击中直至生命耗尽 | 每次受击生命 -1；耗尽后结束并结算 |
| plane 飞机大战 | plane-04 | 结算后点"重新开始" | 敌机/子弹清空、生命与分数复位 |
| plane 飞机大战 | plane-05 | 连续使用炸弹 3 次后再次点击炸弹 | 前 3 次生效，第 4 次点击无效（炸弹限 3 次，用完不能再点） |
| temple 神庙逃亡 | temple-01 | 左右滑变道、上滑跳、下滑滑铲 | 角色执行对应动作并能躲避相应障碍 |
| temple 神庙逃亡 | temple-02 | 跑动 100 米并收集 2 枚金币 | 每米 +1（100 分）、每金币 +5（10 分），合计 110 分 |
| temple 神庙逃亡 | temple-03 | 撞到障碍或坠落 | 立即结束并弹出结算 |
| temple 神庙逃亡 | temple-04 | 结算后点"重新开始" | 跑道与角色复位、分数归 0 |
| doodle 涂鸦跳跃 | doodle-01 | 左右倾斜/触摸控制角色 | 角色左右移动并踩平台持续向上跳 |
| doodle 涂鸦跳跃 | doodle-02 | 上升 300px 并踩中 1 只怪 | 每上升 100px +1（300px 得 3 分）、踩怪 +10，合计 13 分 |
| doodle 涂鸦跳跃 | doodle-03 | 让角色掉落出屏幕底部 | 结束本局并弹出结算 |
| doodle 涂鸦跳跃 | doodle-04 | 结算后点"重新开始" | 平台与角色复位、分数归 0 |

---

## 4. 5 款多关游戏专项

> 涉及：bubble / zuma / sheep / angrybirds / cutrope。三件事必须同时成立：**至少 3 关、单会话内串联、不跨会话存档**。

| 游戏 | 专项项 | 操作 | 预期结果 |
|------|--------|------|---------|
| bubble 泡泡龙 | 逐关串联 | 从第 1 关起按顺序清空泡泡，连续通关 3 关 | 自动进入第 2、3 关，关卡号递增，累计分数在会话内延续 |
| bubble 泡泡龙 | 不跨会话存档 | 通关第 2 关后刷新页面并重新进入游戏 | 从第 1 关重新开始，不恢复到第 2 关进度 |
| bubble 泡泡龙 | 通关提示 | 每关清空目标 | 出现"过关"提示；最后一关通关出现全部通关提示 |
| zuma 祖玛 | 逐关串联 | 从第 1 关起连续清空球链 3 关 | 关卡号递增、难度/轨道按设计变化，累计分数延续 |
| zuma 祖玛 | 不跨会话存档 | 第 2 关中途刷新并重新进入 | 回到第 1 关初始态，无跨会话进度残留 |
| zuma 祖玛 | 通关提示 | 每关清空球链 | 出现过关提示，最后一关有通关结算 |
| sheep 羊了个羊 | 逐关串联 | 连续通关 3 关 | 关卡号递增，牌堆重新生成，累计分数/进度按设计延续 |
| sheep 羊了个羊 | 不跨会话存档 | 第 2 关刷新后重进 | 回到第 1 关，槽位与牌堆复位 |
| sheep 羊了个羊 | 通关提示 | 清空当前关全部牌 | 出现"过关"提示；槽满失败有明确失败提示 |
| angrybirds 愤怒的小鸟 | 逐关串联 | 全灭绿猪连续通关 3 关 | 自动加载下一关结构、小鸟数量按关卡设置，累计分数延续 |
| angrybirds 愤怒的小鸟 | 不跨会话存档 | 第 2 关中途刷新后重进 | 回到第 1 关，不保留第 2 关建筑破坏状态 |
| angrybirds 愤怒的小鸟 | 通关提示 | 全灭绿猪 | 出现过关提示与星级评价，最后一关有通关结算 |
| cutrope 割绳子 | 逐关串联 | 糖果进嘴连续通关 3 关 | 自动加载下一关绳子布局，星星评价按关累计 |
| cutrope 割绳子 | 不跨会话存档 | 第 2 关刷新后重进 | 回到第 1 关，不保留第 2 关割绳状态 |
| cutrope 割绳子 | 通关提示 | 糖果进嘴 / 掉出屏幕 | 成功有过关提示与星星数，失败有明确失败提示 |

---

## 5. 缺陷定级标准

| 级别 | 定义 | 典型场景 | 修复时限 | 放行影响 |
|------|------|---------|---------|---------|
| P0 阻塞 | 核心功能不可用、数据错误/丢失、隐私或安全红线 | 任一游戏无法启动/白屏（含模块导入导出不匹配导致的 SyntaxError，G-14 失败）；最高分低于历史仍被写入；localStorage key 非下划线短 id 或出现冒号残留（G-13 失败）；切后台暂停失效导致回来即死；站外请求泄露；控制台异常导致游戏中断；返回首页定时器泄漏累积崩溃 | 立即修复，**修复前禁止上线** | 阻塞放行（No-Go） |
| P1 严重 | 主要功能受损但有临时绕行，或明显不达标 | 某游戏结束判定错误；计分与权威规则不符（如消 4 行未按 800×等级）；多关游戏无法进入下一关；帧率长期低于 30fps；TTI 超过 2s | 上线前必须修复 | 未修复不得放行 |
| P2 一般 | 次要功能或体验瑕疵，不影响主流程 | 个别按钮文案错误；某机型轻微布局偏移；偶发动画卡顿；combo 提示不显眼 | 上线后首个迭代修复 | 不阻塞，需登记责任人 |
| P3 轻微 | 视觉/文案小瑕疵 | 颜色偏差、间距不齐、错别字 | 排期处理 | 不阻塞 |

**处理原则**：P0/P1 必须在放行门禁前清零；P2/P3 允许带病上线但必须进缺陷清单并指定责任人。任何级别缺陷都要有"发现→定级→责任人→修复→复测→关闭"的闭环记录。

---

## 6. 上线前把关清单

> 通过标准：全部条目勾选才算 Go。任一项未通过 = No-Go。共 **22 条**（新增 C-20 模块导入一致性、C-21 交付完整性、C-22 空文件机械检查）。

**功能**
- [ ] C-01 首页 19 张卡片全部可见可点，分类筛选/搜索/随机一局/最近游玩均正确（G-01~G-05）
- [ ] C-02 19 款逐款用例全部执行通过（第 3 章 78 条用例，通过率 100%，P0 用例零失败；计分判定逐条对照权威规则）
- [ ] C-03 每款游戏均具备开始/计分/结束/重开/返回首页五个环节
- [ ] C-04 最高分严格大于才写入、刷新后保留；key 为下划线短 id 且经 G-13 专项实锤无冒号残留（G-06 + G-13）
- [ ] C-20 【一票否决】19 款游戏页逐一打开，全部渲染成功、非白屏、可进开始态，Console 无 SyntaxError / 无 "does not provide an export named" 报错，任意一款失败即 No-Go（G-14 + 7.4(f) + 7.2 Console 过滤）。模块双导出静态层已清零（62 条 import/export 校验缺失 0），G-14 已验证通过；本项为最终兜底，待 QA 逐页实测复验。
- [ ] C-05 5 款多关游戏 ≥3 关串联、不跨会话存档、通关提示正常（第 4 章 15 项）
- [ ] C-06 切后台自动暂停，回前台保持暂停态且须手动继续（G-07）
- [ ] C-07 返回首页无残留定时器/事件监听，反复 10 次无加速/报错（G-08）

**性能**
- [ ] C-08 帧率 ≥30fps：两视口各抽测 3 款（含至少 2 款物理游戏）
- [ ] C-09 首页 TTI ≤2s（本地服务器 + 4G 节流模拟）
- [ ] C-10 站外网络请求数 = 0（G-11）
- [ ] C-11 控制台错误数 = 0（G-12）

**兼容与体验**
- [ ] C-12 360×640 与 430×932 两视口无横向滚动，核心操作区在下半屏（G-09）
- [ ] C-13 默认静音、全程无声音输出（G-10）
- [ ] C-14 真机竖屏单手操作可达：两款主流机型实测通过

**安全与数据**
- [ ] C-15 仅使用 localStorage，无 cookie/账号/网络请求；隐私模式或存储不可用时降级为内存不崩溃
- [ ] C-16 本地数据解析异常（损坏/非法的 localStorage 值）时自动降级、不抛异常

**交付与运维**
- [ ] C-17 GitHub Pages 部署可访问，资源路径正确、无 404、无混合内容告警
- [ ] C-18 vendor/matter.min.js 随站打包，4 款物理游戏加载与运行正常
- [ ] C-19 交付物齐全：QA.md、部署手册、全部源码与资源文件
- [ ] C-21 【交付完整性，team-lead + system-architect 双向佐证】19 款游戏均具备 init() / setScore / gameOver（含已补齐的 piano）；TODO/FIXME/占位符零命中；Matter.js 精确只在 4 款物理游戏（angrybirds/cutrope/pinball/suika）的 index.html 引入，其余 15 款零引入（QA 已 Grep 复核确认仅这 4 款引入 vendor/matter.min.js）；物理类与多关类代码量明显更高。架构侧交叉验证：`games.js` RAW 的 19 个 id 与 19 个 game.js 目录精确一一对应（无多无不匹配）；import/export 校验具名 50 + 默认 15 条、问题 0。
- [ ] C-22 【空文件机械检查，system-architect 建议】`find games -name game.js -size 0` 输出为空（当前复核：0 个空文件）。games.js 已注册 19 款、每款 index.html 动态导入其 game.js；若某 game.js 为 0 字节，GameShell.js:47-51 会显示兜底提示「这款游戏还在实现中，先去玩别的吧」或「游戏载入失败，请稍后再试」——**属 P1 功能缺失（卡片可点但玩不了），不是白屏崩溃**。piano 已由 0 字节补齐至 6972 字节，含 init/setScore/gameOver、无 TODO/占位符，此项已通过静态核验；cutrope 实测 14509 字节、3 关完整，均非空文件。

---

## 7. 测试环境与方法

### 7.1 本地预览（必须用 HTTP 服务，不能用 file://）

项目使用 ES Module（`Storage.js` / `Loop.js` 含 `export` / `import`），浏览器对 `file://` 下的模块有 CORS 限制，直接双击 HTML 会加载失败。必须在项目根目录启动静态服务器：

```bash
cd /e/游戏网站
python -m http.server 8000
```

浏览器访问 `http://localhost:8000`。验收前先在此环境跑通全站冒烟 8 条，再上 GitHub Pages 做一次线上复验。

### 7.2 Chrome DevTools 手机模拟

1. F12 → 设备工具栏（Toggle device toolbar）→ 选择响应式或自定义设备。
2. 设定视口 360×640 与 430×932，Device pixel ratio 设 2~3，勾选"移动端"。
3. Network 面板：勾选 Disable cache，按域名筛选，确认站外请求 0。
4. Console 面板：清零后完整走查，确认 error 0；在过滤框输入 `SyntaxError|export named|Failed to resolve module specifier`，预期结果为空数组（无任何匹配行）。逐页打开 19 款游戏时保持该过滤器常开。
5. Application → Local Storage：确认 key 为 `moyu_<id>_best` / `moyu_recent` / `moyu_settings`，无 `moyu:` 冒号残留。
6. Memory 面板：拍堆快照，反复进出游戏后对比监听器/定时器数量是否回落。
7. Performance 面板：录制 3~5 秒 gameplay，看 FPS 是否稳定 ≥30。

### 7.3 真机测试要点

- 至少 2 款主流机型（建议一安卓一中端 iOS），必须覆盖两视口区间。
- 重点验证触摸手感：长按蓄力（jump）、拖拽发射（angrybirds）、滑动切割（ninja/cutrope）、多指/快速连点。
- 切后台用真实"按键回桌面 → 切回"验证 G-07，模拟器的页面可见性切换不等价于真机。
- 真机浏览器需确认默认静音（部分机型媒体音量与铃声音量分立）。
- 真机帧率用开发者选项"GPU 呈现模式分析"或录屏逐帧核对，避免只看模拟器。

### 7.4 无自动化框架时的轻量替代方案

**(a) 控制台脚本批量校验 localStorage**（在首页控制台执行）

```js
// 列出所有 moyu_ 前缀的 key 与值（应为下划线短 id）
Object.keys(localStorage).filter(function (k) { return k.indexOf('moyu_') === 0; })
  .forEach(function (k) { console.log(k, '=', localStorage.getItem(k)); });

// 清空测试数据（每轮开始前执行）
Object.keys(localStorage).filter(function (k) { return k.indexOf('moyu_') === 0; })
  .forEach(function (k) { localStorage.removeItem(k); });

// key 格式专项（G-13）：列出冒号格式残留，预期为空数组 []
console.log('冒号格式残留 =', Object.keys(localStorage).filter(function (k) { return k.indexOf('moyu:') === 0; }));

// 断言最高分写入逻辑与 key 格式
(function () {
  var id = 'snake';
  var key = 'moyu_' + id + '_best';
  var prev = parseInt(localStorage.getItem(key), 10) || 0;
  var S = window.Storage;
  if (!S) { console.log('Storage 未挂到 window，改用 UI 手工验证'); return; }
  var a = S.setBest(id, prev - 1);      // 应 false
  var b = S.setBest(id, prev + 100);    // 应 true
  console.log('key=', key, '低分不写入=', a === false, '高分写入=', b === true, '当前最高分=', S.getBest(id));
})();
```

**(b) 帧率打点**（在游戏中控制台执行，读取 3 秒平均 FPS）

```js
(function () {
  var n = 0, s = performance.now();
  (function f(t) {
    n++;
    if (t - s < 3000) requestAnimationFrame(f);
    else console.log('平均 FPS =', (n / ((t - s) / 1000)).toFixed(1));
  })(performance.now());
})();
```

**(c) TTI 估算**

```js
// 导航到首页后在控制台执行（domContentLoaded 到 loaded 的耗时）
var t = performance.timing;
console.log('TTI(近似) ms =', t.domContentLoadedEventEnd - t.navigationStart);
```

配合 DevTools Network 的 4G 节流（Fast 3G）复测，确保 ≤2s。

**(d) 站外请求检查**

```js
// 排除本站同源与 data/blob，列出可疑外链
performance.getEntriesByType('resource')
  .map(function (e) { return e.name; })
  .filter(function (n) {
    return n.indexOf(location.origin) !== 0 && n.indexOf('data:') !== 0 && n.indexOf('blob:') !== 0;
  });
```

**(e) 存档一致性**：用 7.4(a) 的脚本在多关游戏通关前后分别 dump key，对比确认刷新后不产生关卡进度 key。

**(f) 模块导入导出一致性 — 正向验证（G-14，已修复通过）**（在项目根目录执行，无需构建）

> 口径说明：scenario-product-manager 曾建议"扫描禁用 `import { Utils }`"，该建议**已作废**——框架补齐双导出后该写法合法，禁用会误伤正确代码。现改为**正向验证机制**：确认模块确实具备 default + 具名双导出，从机制上保证三种写法都可用。

运行时双导出验证（Node 真实 ESM import，比静态 grep 更强；本次已实跑通过）：

```bash
cd "/e/游戏网站" && node --input-type=module -e "const m = await import('./assets/js/core/Utils.js'); const d = m.default; const n = m.Utils; console.log('named_exists=', !!n, 'default_exists=', !!d, 'same_ref=', d === n, 'fn_count=', Object.keys(n).length, 'all_fn=', Object.values(n).every(function(v){return typeof v === 'function';}));"
```

预期：`named_exists= true default_exists= true same_ref= true fn_count= 17 all_fn= true`。

逐模块核对双导出（7 个 core 模块均应同时有 default 与具名导出，frontend-engineer 已核查无同类隐患）：

```bash
grep -n "export default\|export const\|export function\|export {" assets/js/core/{Storage,Loop,Input,ShellBridge,Audio,GameBase,Utils}.js
```

三种合法写法均可用（指向同一对象，任写其一即可，无需统一）：
- `import Utils from '../../assets/js/core/Utils.js'` ✓
- `import { Utils } from '../../assets/js/core/Utils.js'` ✓（README / snake 骨架）
- `import { clamp } from '../../assets/js/core/Utils.js'` ✓（suika 在用）

**权威佐证数据**：
- system-architect 全仓库 import/export 交叉校验：具名 48 条 + 默认 14 条 = 62 条，缺失导出/缺失文件 0 条 → 模块加载类白屏在静态层面已清零。
- 因此 README:99 的 `import { Utils }` 为**合法写法**，不再是缺陷，不设"残留待确认"。

**空文件机械检查（C-22）**：`find games -name game.js -size 0` 输出须为空。games.js 已注册 19 款、每款 index.html 均动态导入其 game.js，空文件会导致点进去必失败。本次实测 piano 曾为 0 字节（已补齐至 6972 字节），当前全库 0 个空文件。该检查是逐页冒烟的低成本前置守卫，但不能替代逐页打开。

**最终兜底仍是 19 页逐页真实打开**：静态校验查不出运行时逻辑错误，必须逐页确认无 SyntaxError、非白屏、可进开始态（见 C-20）。此项为一票否决。

---

## 8. 风险与待确认

### 8.1 已裁决并落入验收的事项

1. **localStorage key 格式**：team-lead 已裁决为下划线 + 短 id（`moyu_<id>_best` / `moyu_recent` / `moyu_settings`），作废冒号格式与长 id。前端工程师正在同步修改 `Storage.js` 与 `games.js`。本方案已按裁决全文改写，并新增 **G-13** 专项用例 + 7.4(a) 冒号残留检查脚本，可在上线前实锤 key 格式正确。
2. **19 款计分规则**：场景定义文档 v1.1 已补齐权威规则，第 3 章预期结果列已逐款写明具体数值（含 tetris 消行 ×等级、jump 中心连击 2n、ninja combo、suika 三角数列等）。
3. **连击 / 负面物 / 有限道具**：jump 中心连击、ninja 炸弹与漏果、whack 失误累计、goldminer 炸药 2 次、plane 炸弹 3 次均已明确并落入用例。

### 8.2 仍需在放行前盯住的风险

1. **前端 key 改动同步性（P0 风险）**：`Storage.js` 与 `games.js` 的 key 改动必须同批次完成。若一处改下划线、另一处仍用冒号，会出现"最高分写入 A key、读取 B key"的混合态，导致最高分"丢失"——这是本次修订最需要防范的回归点，务必重跑 G-13 与全站冒烟 8 条。
2. **计分规则实现偏差**：第 3 章数值均来自权威规则，但实现可能有漏项（如 tetris 忘了乘等级、bubble 漏掉掉落加分）。验收时逐条对照，不允许以"大致对"放行。
3. **音效实现待确认**：默认静音已定为 P1，若实现中预留了音效开关，需验证开关状态也正确持久化到 `moyu_settings`。
4. **无自动化测试框架**：所有"自动化"均为控制台脚本辅助，回归依赖人工执行；需保证实现成员自测与 QA 验收各有记录，避免漏测。
5. **真机覆盖有限的残余风险**：仅 2 款机型无法覆盖全部安卓碎片化，长尾机型兼容性依赖上线后观察，需在灰度期持续收集反馈。
6. **【已修复并验证 P0 · 长期回归点】Utils 具名导入导致 11 款白屏**：由 game-batch-4 / game-batch-2 / game-batch-3 独立发现，QA 复核确认。原 `Utils.js` 只有 `export default {...}`，无具名导出；`README.md:99` 骨架与 11 款游戏（snake/tetris/breakout/goldminer/pinball/flappy/jump/whack/angrybirds/cutrope/suika）写 `import { Utils } from ...` 会在浏览器抛 `SyntaxError: does not provide an export named 'Utils'`，模块加载失败、游戏页白屏。
   - **实际修复方式（team-lead 裁决）**：框架层 `Utils.js` 补 `export const Utils = {...}`（第 110 行）+ `export default Utils`（第 130 行），**非各游戏改导入**。frontend-engineer 核查全部 7 个 core 模块均为 default + 具名双导出。system-architect 明确：三种写法（default / `{ Utils }` / `{ clamp }`）均合法、指向同一对象，已改的 game.js 保留即可无需回滚，"不要改 import"旧指令作废。
   - **验证证据（三方独立）**：①QA Node 真实 ESM 导入 `named_exists=true default_exists=true same_ref=true fn_count=17 all_fn=true`；②team-lead ESM 实测 `UtilsDefault === UtilsNamed // true`、`ESM_IMPORT_ALL_OK`；③system-architect 全仓库交叉校验具名 48 + 默认 14 = 62 条，缺失导出/文件 0 条。模块加载类白屏在静态层已清零。
   - **口径纠正**：scenario-product-manager 早前"扫描禁用 `import { Utils }`"的建议**已作废**——该写法现合法，禁用会误伤正确代码；根因守卫改为正向验证双导出（7.4(f)）。README:99 的 `import { Utils }` 为合法写法，不再是缺陷。
   - **长期回归点**：任何对核心模块导出的改动后必须重跑 7.4(f) 正向验证 + Node ESM 实测 + G-14；最终兜底仍是 19 页逐页真实打开零 SyntaxError（C-20）。静态校验查不出运行时逻辑错误，两者不可互相替代。
7. **【已补齐 · 验收拦截清除】piano/game.js 曾为空文件（P1 功能缺失，非 P0 白屏）**：system-architect 审计发现 piano 已被注册（games.js:53）且 index.html 会动态导入，但 game.js 曾为 0 字节。**严重级别更正**：架构侧复核 GameShell.js:47-51，空模块/无 default 导出时会显示兜底提示「这款游戏还在实现中，先去玩别的吧」或「游戏载入失败，请稍后再试」，不是纯白屏——定级 P1（卡片可点但玩不了），须在交付前修复（任务 #30 in_progress），验收标 Fail/Blocked 即可，不按崩溃事故处理。QA 复核时该文件已补齐至 6972 字节，含 init()/setScore/gameOver、export default、无 TODO/占位符；`find games -name game.js -size 0` 输出归零。cutrope 口径更正：实测 14509 字节、3 关完整，非空文件，不按空文件拦截。C-22 机械检查为长期守卫。

### 8.3 架构侧交叉验证数据（可引用）

- 空文件归零：`find games -name game.js -size 0` → 0 个
- 19 目录 / 19 game.js 齐备；`games.js` RAW 的 19 个 id 与 19 个 game.js 目录精确一一对应（无多无不匹配）
- import/export 全仓校验：具名 50 + 默认 15 条，问题 0（新增 2 条来自 piano 补齐后的导入）
- `matter.min.js` 引入方仅 angrybirds/cutrope/pinball/suika 4 款
- 约定：逐页测试中若出现控制台 SyntaxError，QA 直接发文件+行号给 system-architect，由其定位后转 frontend-engineer
