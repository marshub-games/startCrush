# Color Crush — Cocos Creator 3.8.8

项目目录：`E:\GAME-cocos\startCrush`。从 `E:\GAME\start` 的 Phaser 游戏迁移，入口是 `assets/scenes/ColorCrush.scene`。

## 打开与运行

1. 在 Cocos Dashboard 中打开本目录，使用 **Creator 3.8.8**。
2. 等待资源导入，双击 `assets/scenes/ColorCrush.scene`，点击预览。
3. 设计分辨率为 **480×800**，竖屏等比缩放、居中显示；额外屏幕区域为黑色，游戏内容裁切在设计画面内。

UI 由 `ColorCrush` 组件在运行时创建，所以编辑器静态场景只包含 Canvas、Camera 和入口组件。点击预览查看完整菜单与棋盘。

## 文件结构

- `assets/scripts/ColorCrush.ts`：图片、音效加载和场景切换。
- `assets/scripts/MainMenu.ts`：原版菜单坐标、文字、装饰和动画参数。
- `assets/scripts/RevisitRewards.ts`：TikTok 首页图标 / 侧边栏任务验证、一次性领取记录与奖励道具库存。
- `assets/scripts/PlayGame.ts`：原版棋盘、计分、道具、过关、补位和结束逻辑。
- `assets/scripts/Runtime.ts`：原生 Cocos Node / Sprite / Graphics / Label / Tween / AudioSource 展示层，保留原版左上角坐标系及毫秒时序，统一做坐标和秒数换算；没有 Phaser 运行依赖或 WebView。
- `assets/resources/images/`：原图、英文封面，以及从原版直接导出的 11 张按钮与方块纹理。
- `assets/resources/audio/`：按原版音高、波形、音量包络和时序生成的 PCM 提示音，由 Cocos AudioSource 播放。
- `migration-assets.sha256.json`：图片 SHA-256 校验记录。
- `validation/`：实际浏览器测试脚本、结果和截图。

## 保留的规则

- 10×10 棋盘，42 像素方块、3 像素间隔；棋盘起点 `(16,310)`。
- 四方向连接，同色数量至少为 2 才能消除，得分为 `5 × 数量²`。
- 消除 200 ms；下落 150 ms 加逐格延迟；空列左移 200 ms 加逐列延迟。
- 洗牌和万能消除各 3 次；万能消除不加分。
- 第一关目标 500 分，每关增加 250；下一关分数清零、棋盘重建。
- 按原版规则，道具剩余次数跨关保留，重新开始时才恢复为 3 次。
- 保留无可用消除且道具用尽时的结束判定、通关提示、得分浮字、星星闪现、按钮浮动与悬停反馈。

## 本地构建

已提供 `build-web-mobile.json` 和 `build-wechatgame.json`。

```powershell
& 'C:\ProgramData\cocos\editors\Creator\3.8.8\CocosCreator.exe' --project 'E:\GAME-cocos\startCrush' --build 'configPath=E:/GAME-cocos/startCrush/build-web-mobile.json'
```

Web 输出目录：`build/web-mobile`。使用静态 HTTP 服务打开，不能直接双击 HTML。

```powershell
python -m http.server 8123 --bind 127.0.0.1 --directory 'E:\GAME-cocos\startCrush\build\web-mobile'
```

微信小游戏输出目录：`build/wechatgame`。导入微信开发者工具时填写自己的 AppID；项目没有加入账号、广告、登录、付费或上传发布操作。

## 验证与范围

使用本机 Creator 3.8.8 进行了 TypeScript 检查和 Web 构建。在真实 Chromium / Cocos 渲染器中验证了菜单进入、同色消除与计分、重力、左移、洗牌、万能消除、过关、结束重开，以及 390×844、360×640、800×480 下的等比显示和触摸。结果与截图见 `validation/verification.json` 和同目录 PNG。

测试会构造无可消除棋盘、空列等边界状态，但用户点击和触摸通过浏览器输入事件执行。四张原始 PNG 与源项目逐字节一致。不同引擎和操作系统的文字抗锯齿、字体回退与音频后端可能存在细微差异；本次没有连接实体手机执行微信真机验收，不能将浏览器验证等同于所有设备像素级一致。

复跑：启动上述 8123 服务后执行 `node validation/verify.cjs`。使用 Node 22，无 npm 依赖。浏览器路径可用 `BROWSER_EXECUTABLE` 设置，源和目标目录可用 `COLOR_CRUSH_SOURCE`、`COLOR_CRUSH_TARGET` 设置。默认路径对应本次迁移环境。

## TikTok 一次性奖励

首页 PLAY 下方增加 `Add Home` 和 `Sidebar` 入口，带文字、未领取红点、操作指引、查询和已领取状态。保持游戏原有英文界面。仅在平台 `canIUse` 和对应接口都可用时显示；普通浏览器、微信和不支持的设备隐藏入口。

- 添加图标：调用 `addShortcut` 引导添加，随后通过 `getShortcutMissionReward` 验证。从新图标打开游戏后检查资格。
- 侧边栏返回：调用 `startEntranceMission` 引导，从个人主页侧边栏再次进入后通过 `getEntranceMissionReward` 验证。
- 两项均独立领取一次，各发放 **1 次 Shuffle + 1 次 Wildcard**。只有平台返回严格的 `canReceiveReward: true` 才发放，点击、取消、跳转成功、接口异常都不算完成。不设置每日奖励。
- 启动和返回前台时自动检查，弹窗也可手动查询。支持 `TTMinis.game` 及旧 `tt` 全局接口。
- 标记与库存一起写入 Cocos 本地存储 `color-crush.revisit-rewards.v1`，防止重复点击、并发 / 重复回调、重启或跨天重复领取。写入失败不发放，可以重试。
- 每局原有 3 次免费道具先消耗，再消耗奖励库存；库存未使用时跨局保存，已消耗的奖励不会随重新开始补回。

当前项目没有账户服务，领取去重范围为**当前设备的本地存档**；清除存档、重装或换设备后的账户级去重需要登录及服务端存档，不能仅靠本地记录保证。

接口依据：[TikTok Revisit Incentives](https://developers.tiktok.com/docs/en/mini-games-sdk-revisit-incentives)、[Home Screen Shortcut](https://developers.tiktok.com/docs/en/home-screen-shortcut)。附件的每日奖励示例未采用，以本次“两项一次性”需求为准。

验证：`node validation/revisit-rewards.cjs` 运行任务和库存逻辑测试；启动 8123 Web 服务后运行 `node validation/revisit-ui.cjs`，在真实 Cocos 渲染器中注入模拟 TikTok 回调，验证点击、遮挡、奖励发放、消耗和重载。报告为 `validation/revisit-rewards-results.json`、`validation/revisit-ui-results.json`，截图为 `validation/revisit-*.png`。原有玩法回归仍使用 `validation/verify.cjs`。TypeScript 项目检查使用 `--skipLibCheck` 跳过 Creator 自带声明文件的既有错误。

已完成 Web 构建与模拟平台回调验证；尚未在 TikTok 真机验证实际添加图标和侧边栏跳转。正式验收需在 TikTok DevTool 分别选择 Home Screen Shortcut / Sidebar Entry 启动模式，并在手机完成真实操作。

## TikTok 上传包

目标小游戏 ID：`7716721615031961606`，基本信息页面：<https://developers.tiktok.com/portal/game/7716721615031961606/basic-info>。

使用 `build-tiktok.json` 以字节小游戏格式和 `tiktokCompatibility` 精简引擎配置导出到 `build/tiktok`，然后运行 `npm run tiktok:check`。检查会先把 Cocos 的 resources bundle 移入普通分包，同步 `game.json` 和 Cocos 加载配置，再调用本机 ttmg 的编译器检查源文件和编译后的包大小；每次重新导出后都要执行。字节导出保留原生 tt 启动入口，旧微信格式导出才安装兼容入口。原始图片和声音保持不变。

```powershell
& 'C:\ProgramData\cocos\editors\Creator\3.8.8\CocosCreator.exe' --project 'E:\GAME-cocos\startCrush' --build 'configPath=E:/GAME-cocos/startCrush/build-tiktok.json'
npm run tiktok:check
npm run tiktok:upload
```

上传所需的 Client Key 来自目标游戏后台，不能用组织 ID、游戏 ID 或团队 ID 代替。上传脚本默认使用当前游戏的 Client Key 和本机代理 `127.0.0.1:10808`；可用 `scripts/upload-tiktok.ps1` 的 `ClientKey`、`Note`、`Proxy` 参数覆盖。`npm run tiktok:upload` 会先自动准备分包并检查体积，失败则不会上传。最新包体报告为 `validation/tiktok-package.json` 和 `validation/tiktok-size-check.json`：源文件主包约 1.81 MiB，编译后主包约 2.74 MiB；源文件总包约 4.60 MiB。旧接口预检结果 `validation/tiktok-precheck.json` 另有未接入 login 和 createRewardedVideoAd 的警告，上传预览包不等于满足正式提审条件，也不代表新版回访奖励已经接入。

后台资料使用用户提供的值：隐私政策 <https://minigames.marshub.com/policy.html>，条款 <https://minigames.marshub.com/terms.html>，团队 ID `K9YXC86B87`，联系邮箱 `games.support@marshub.com`。这些资料是否已在后台保存仍需核实。

2026-12-08 已使用 `ttmg 0.4.5` 上传成功，目标游戏后台名称为 `start crush`，Client Key 为 `mgb6ry6r2ru7hnw0`，平台返回资源 ID `7716745488037267477`，压缩包约 3.51 MiB。上传回执见 `validation/tiktok-upload.json`；版本页面为 <https://developers.tiktok.com/portal/game/7716721615031961606/code-version>。此次只上传代码，没有提交审核或发布。

本次 CLI 查询确认后台已保存上述隐私政策、服务条款、游戏简介及图标地址；团队 ID 和联系邮箱未包含在 CLI 查询返回字段中，仍未核实。终端直连失败，使用现有本机 HTTP 代理 `127.0.0.1:10808` 后上传成功；只为上传进程设置 `HTTP_PROXY` / `HTTPS_PROXY`，未修改全局代理配置。

## 旧安卓启动兼容修复（2026-12-08）

审核员反馈旧安卓无法进入、没有错误文字。本地复现了原导出入口在 Android 缺少 `GameGlobal` 时、加载适配器之前抛出异常的问题；这是一项确定的代码缺陷，但尚未取得审核员设备日志，不能认定它就是该设备的唯一原因。

- `scripts/tiktok/game.js` 是持久化启动入口，`prepare-tiktok.cjs` 每次导出后复制它。兼容 `TTMinis.game` / `tt` / `wx`，补充缺少的全局对象，不再等待宿主首帧回调才启动。移除独立首屏 GL 初始化，关闭抗锯齿，增加启动阶段日志和 60 秒超时提示。
- `settings/v2/packages/engine.json` 的 `tiktokCompatibility` 配置只供 `build-tiktok.json` 使用。裁掉未使用的骨骼、物理、视频等模块以及 WebGL2，当前 TikTok 包无 Wasm 文件。其他平台的默认引擎配置保留。
- `assets/scripts/ColorCrush.ts` 只等待必要图片加载，显示首页后异步加载可选音效；音频解码失败或不返回不再阻塞游戏。

验证：TypeScript 检查、Web/TikTok 构建、最终包的 `ttmg-pack 0.4.8` 原生编译均通过。启动测试 7 组、音频异常测试 2 组、玩法回归 12 组、回访奖励逻辑 7 组通过。报告见 `validation/android-startup-results.json`、`validation/android-audio-results.json`、`validation/verification.json` 和 `validation/revisit-rewards-results.json`。启动测试执行真实 Cocos web-adapter，但模拟引擎和宿主；音频/玩法测试使用 Chromium，不等同于旧安卓 TikTok 真机验收。

2026-12-08 尝试上传修复包：CLI 读取游戏信息及 ZIP 打包成功（约 3.23 MiB），平台上传接口返回 `RESTRICTION_UNAVAILABLE`，未返回新资源 ID。记录见 `validation/tiktok-upload-android-fix.json`。本地可上传包为 `build/start-crush-android-fix.zip`。原资源 `7716745488037267477` 是旧版本，不包含本次修复；本次未提交审核或发布。

下一步需在开发者后台核实上传限制；公开文档未查到上述返回值的精确定义，不能据此判断为审核员账号权限或设备问题。成功上传新包后，请审核员用同一旧安卓设备复测。若仍不能进入，请收集手机型号、Android / TikTok 版本和 `[ColorCrush boot]` 最后一个阶段及首条错误；如果游戏入口从未执行，需继续检查平台下载、解压和容器启动日志。`running` 仅表示引擎启动完成，不代表首屏资源加载或真机渲染已验收。

## 6.00 MiB 主包超限修复（2026-12-08）

用户报告平台 `Main package size check failed: 6.00MB`。现场 `build/tiktok` 已变为新导出的字节小游戏包，`game.json` 没有分包配置，resources 全在主包；实测 6,289,746 字节，和平台的 6.00 MiB 相符。原包及哈希已保存在 `build/tiktok-before-size-fix.zip`、`validation/tiktok-before-size-fix.json`。

修复后：资源移至 `subpackages/resources`，保留 Cocos 启动预加载；精简引擎并关闭内置启动画面。源文件主包 1,896,305 字节，资源分包 2,923,995 字节；ttmg-pack 0.4.8 编译后的主包 2,876,943 字节。25 个原图片和音频文件哈希一致，无未使用的 Wasm 文件。最终 ZIP 为 `build/start-crush-size-fix.zip`，完整性记录为 `validation/tiktok-size-fix-integrity.json`。本轮检查为构建、分包配置、资源完整性和本地原生编译，不包含字节导出在 TikTok 真机上的渲染验收。此前微信兼容入口的启动测试不适用于当前字节原生入口。

此次已通过 `npm run tiktok:upload` 重试，预检通过，但平台上传接口仍返回 `RESTRICTION_UNAVAILABLE`；未生成新资源 ID、未提交审核或发布，记录见 `validation/tiktok-upload-size-fix.json`。不能把当前上传限制与已修复的主包超限视为同一个已确认原因。重新在 Creator 导出后，应使用上述检查/上传命令，避免直接上传尚未分包的目录。
