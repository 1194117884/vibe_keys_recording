# Frontend architecture

## Stack

React 19、TypeScript strict、Vite 7。首版使用原生 CSS，避免设计系统依赖。

## Responsibilities

`App.tsx` 组合仪表盘；`src/lib/aggregation.ts` 包含无副作用的计数和热力分级；`src/lib/insights.ts` 根据聚合快照生成可解释的趣味洞察。UI 只订阅 Rust 发出的聚合快照，不接收逐键序列。

## Visual model

完整 Logo 是“键盘轻拍地鼠”；托盘使用可辨识的单色简化版。每次按键增加动画能量，视觉刷新节流，连续输入保持忙碌状态而非逐事件强制重绘。

## Insight model

手指负荷使用本地确定性规则：`按键次数 × 键位伸展系数 × 手指系数`。小指、无名指的系数略高，远离主键区的键位伸展系数略高。左右手比例只计算能分配到具体左右手的键；Space、Alt、Meta 等拇指键不进入比例。

采集层会归并左右 Shift、Control、Alt 和 Meta，因此洞察层不能声称知道实际使用侧。Shift、Control 按左右小指各半估算，Alt、Meta 归入双拇指。未知键被忽略。所有负荷文案都必须说明这是趣味估算，不是医疗诊断。

## Share cards and motion

`src/lib/share-card.ts` 使用 Canvas 在本地渲染固定尺寸 PNG。默认模型只有范围、比例与趣味结论，绝对次数为显式选择项；模型没有用户名、设备名、应用名或精确时段字段。图片先预览再由用户主动保存，不调用网络。

动画偏好为 `system | on | off`，存放于 WebView 的 localStorage。`system` 解析 `prefers-reduced-motion`；最终布尔值同时控制 React 动画和 Rust 托盘动画，关闭时托盘立即恢复静止图标。

## Tray quick panel

状态栏／系统托盘使用跨平台原生菜单，不创建第二个 WebView。菜单直接从 Rust 内存聚合快照生成今日总数、鼠王和左右手比例，最多随 250ms 快照节流刷新；展示项不可点击，操作项提供暂停／恢复、打开主窗口和退出。

托盘不能绕过首次说明与采集同意。本次进程尚未收到前端明确恢复指令时，托盘只显示“打开 Moleboard 开始统计”并打开主窗口；macOS 权限尚未完成时也回到主窗口的既有授权流程。左右手分配与前端洞察使用相同键位规则，Space、Alt、Meta 与未知键不进入左右手比例。

## Shortcut sidekicks

前端只接收 `{快捷键语义 ID: 聚合次数}`，不接收修饰键状态或组合事件。`src/lib/shortcuts.ts` 只渲染与原生白名单一致的十个 ID，未知 ID 即使意外出现也不会显示。搭档按次数排序，历史 v1 数据显示为空，不做推断。

## Achievements and streaks

`src/lib/achievements.ts` 从既有单键总量、白名单快捷键总量和小时总量确定性生成 10 个成就。连续纪录先把有敲击的小时桶归并为本机日历日，再分别计算当前与历史最佳连续；今天尚未活跃时允许当前纪录结束于昨天，未来桶不参与。

成就没有独立数据库或解锁时间。原生页面在输入停顿 800ms 后调用既有全部历史查询，因此持续输入不会制造高频刷盘；每次刷新带前端 generation，清除数据会取消定时器并废弃在途旧响应。清除既有聚合后，成就和连续纪录自然同步归零。

## Weekly local notifications

每周通知偏好和最后发送周 ID 分别存放于 `moleboard.weekly-notification-enabled` 与 `moleboard.weekly-notification-last-sent`；两者不含统计数据或通知正文。开关默认关闭，只有用户开启动作才检查／请求系统权限；系统权限被撤销时偏好同步关闭。

常驻 WebView 每 15 分钟检查本机时间。每周一 09:00 后若本周尚未发送，调用既有 7 天历史查询，空数据不发送；成功调用通知后才写入以周一日期表示的 period ID。关闭开关会清理 interval，异步路径在查询与发送之间再次检查 `disposed`，避免关闭后的在途发送。测试通知不更新 period ID。

官方 notification 插件的桌面后端不实现 JavaScript action listener。通知发送前页面会切换并填充现有 7 天报告；macOS 从通知、Dock 或 Finder 重新打开应用时，由 Rust `RunEvent::Reopen` 恢复隐藏窗口。Windows toast 激活仍须真机验收。

## First run and data controls

首次说明状态和采集同意分别保存在 `moleboard.onboarding-complete` 与 `moleboard.collection-consent`，两者都是单个本地布尔值，不含统计数据。“稍后再说”只写前者，不能被解释为同意采集。隐私说明可从页面底部重新打开。

数据区调用 Rust 聚合导出与清除命令。JSON/CSV 必须由用户主动选择保存位置；清除操作使用 `alertdialog` 二次确认，成功后同步清空今天与所有历史范围的前端缓存。

“导出诊断包”仅在 Tauri 桌面运行时可用。前端只补充布尔型每周通知偏好和通知权限的三态结果，再调用 Rust 生成报告；权限查询失败会折叠成固定 `unavailable`，错误原文不会进入文件。用户确认保存后，内容仍须通过原生严格 schema 才能落盘。诊断包与 JSON/CSV 统计导出是两条独立入口，界面明确提示前者不含键位统计、输入内容、窗口信息或设备身份。

## Keyboard layouts

`src/lib/keyboard.ts` 定义 ANSI、ISO、JIS 三个固定布局。每个键由稳定聚合 `id` 与显示 `label` 组成；切换布局只改变热力图几何和键帽，不移动、复制或改写既有统计。ISO／JIS 预设用 `IntlKey`、`IntlYen`、`IntlRo`、`Eisu`、`Kana`、`Convert`、`NonConvert` 接收原生国际键聚合。

布局 ID 与自定义布局文本分别保存在 WebView localStorage。自定义语法每行表示一个键盘行，以空格分隔固定 ID，并允许 `Q='` 形式的短显示标签；解析器限制为 2,000 字符、1–6 行、每行最多 24 键、标签最多 12 字符。未知 ID 或无效配置不会替换上次有效布局。该设置不进入 SQLite、统计导出、分享图或诊断包，也不从按键事件生成。

## Opt-in Beta metrics

`src/lib/beta-metrics.ts` 负责全部指标逻辑。加入当天建立日期级状态；后续只在本机日期严格前进时增加一次活跃日，加入至少 7 天后的再次活跃把留存位设为真。只有用户点击今天、7 天、30 天或全部范围时增加对应查看计数，自动通知预置范围不计入。

指标开关默认关闭。开启文案逐项说明收集范围，预览弹窗展示将导出的完整 JSON；退出会删除 enabled 与 state 两个 localStorage 项并关闭预览。“清除全部数据”也会退出并清除指标。报告只经浏览器下载或 Tauri 原生保存对话框交给用户，不调用网络。
