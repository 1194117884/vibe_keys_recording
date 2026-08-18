# Moleboard 竞品分析与产品定位

调研日期：2026-08-16。功能与平台信息以当日公开官网、官方文档和商店页面为准；价格与功能可能随后变化。

## 结论

Moleboard 不应成为另一个覆盖应用、网站、网络和鼠标的综合监控面板。更清晰的位置是：

> 给长期使用键盘的人，一只完全本地、会回应敲击的桌面地鼠；它像计步器一样记录键盘负荷，但不观察用户在做什么。

首要差异化不是“统计更多”，而是同时做到：

1. **更低敏感度**：不保存输入顺序、文本、窗口标题、应用名称、网址或剪贴板，普通键最细只到小时聚合。
2. **更有角色感**：键盘拍地鼠 Logo、托盘即时回应、鼠王与冬眠地鼠，把后台计数变成轻量陪伴。
3. **更可解释的负荷**：从键位频率延伸到左右手、手指负荷和快捷键搭档，但不声称医疗诊断。
4. **跨 macOS / Windows 一致**：同一套隐私承诺、战报与趣味反馈，而不是只服务单一平台。

## 竞品矩阵

| 产品 | 平台与形态 | 主要能力 | 数据与隐私边界 | Moleboard 应学习 | Moleboard 不跟进 |
| --- | --- | --- | --- | --- | --- |
| WhatPulse | macOS、Windows、Linux；桌面端与在线账户 | 单键/鼠标热力图、应用与网站、网络、跨设备、分享与长期历史 | 普通键按小时聚合、不保存输入顺序；同时可采集应用、网站、设备资料，统计可 Pulse 到服务器 | 成熟热力图、托盘摘要、长期趋势表达 | 应用/窗口/网站/网络追踪、默认云账户、扩大敏感数据面 |
| KeyAura | macOS 菜单栏应用 | 单键热力图、排行、历史、主题、图片/JSON 导出，可选 AI 洞察 | 商店声明键位统计留在本机且不收集数据 | 菜单栏一步查看、视觉主题、清楚的键位排行 | Beta 阶段引入 AI 订阅或把历史/导出过早付费化 |
| KeystrokeCounter | 官网主打 macOS；下载页另列 Windows 10/11，公开说明存在不一致 | 总按键数、小时曲线、周比较、30 天历史、应用分布、跨设备同步 | 不记录具体键码或字符；记录总数、活动应用与小时聚合，可登录同步 | “键盘计步器”的低理解成本、快速安装 | 应用归因、只记录总数而放弃键位人格与负荷洞察 |
| Mousotron | Windows 托盘工具 | 总按键数、鼠标距离/点击/滚轮、历史、启动项、在线排行榜 | 声明不保存输入内容；可选择上传匿名计数 | 低资源常驻、开机启动、可选排行榜带来的趣味 | 扩张到完整鼠标里程表；Beta 不做公开排行榜 |
| Clicks Per Lifetime | Windows / Steam | 键盘热力图、图表、桌面浮层、分享卡、成就、连续纪录与主题 | 商店页强调后台统计，但隐私技术边界说明少 | 成就、挑战、分享与主题证明趣味化有需求 | 先堆大量成就、积分或 Steam 依赖，再补隐私解释 |
| ActivityWatch | macOS、Windows、Linux；开源本地活动追踪平台 | 窗口、AFK、浏览器与可扩展 watcher；输入计数 watcher 非核心 | 默认数据本地，但设计目标允许保存高粒度窗口/网址等活动数据 | 本地所有权、导出删除、透明可检查 | 变成通用时间追踪平台或保存高粒度生活日志 |

## 机会判断

### 现在值得做

1. **托盘快速面板**：竞争产品都把“无需打开主窗口即可看到数字”作为常驻价值；Moleboard 应在一次点击内显示今日次数、鼠王、左右手负荷和暂停按钮。
2. **开机启动与静默常驻**：统计产品只有长期运行才有价值，应在 Beta 前补齐，并保持默认选择透明。
3. **少而有记忆点的成就**：先做 8–12 个与键位、手指和连续使用相关的地鼠成就，不做复杂积分经济。
4. **每周本地战报通知**：复用现有周报和分享图，不引入服务器。
5. **隐私型诊断包**：内测需要定位权限、Hook 与资源问题，但导出必须排除键位计数、输入顺序和窗口信息。

### 暂不做

- 应用名称、窗口标题、网站、鼠标坐标和网络流量追踪。
- 账户、跨设备同步、在线排行榜和云端个人档案。
- 把用户统计发送给第三方模型的 AI 洞察。
- 用按键量推断工作效率、健康状况或员工绩效。
- 在 Beta 前实现大量主题、插件或复杂键盘编辑器。

这些功能会扩大权限、隐私解释和维护面，也会稀释“键盘负荷的趣味计步器”定位。除非 Beta 反馈证明需求强烈，否则不进入近期路线。

## 近期路线与验收信号

| 顺序 | Task | 交付结果 | Beta 验收信号 |
| --- | --- | --- | --- |
| 1 | TASK-012 托盘快速面板 | 一次点击查看今日摘要、暂停/恢复、打开主窗口 | 5 秒内能从托盘回答“今天敲了多少” |
| 2 | TASK-013 开机启动与后台生命周期 | 可选开机启动、静默常驻、关闭/退出语义一致 | 重启后行为符合用户选择，不重复启动或漏采集 |
| 3 | TASK-014 地鼠成就 | 8–12 个本地成就与连续纪录 | 成就只由聚合数据计算，清除数据后同步重置 |
| 4 | TASK-015 每周战报通知 | 本地生成通知并跳转现有周报 | 不联网；关闭通知后不再调度 |
| 5 | TASK-016 Beta 诊断包 | 一键导出脱敏环境与错误摘要 | 人工检查无法看到键位统计、原文、顺序、窗口或网址 |

## 来源

- [WhatPulse 产品能力](https://whatpulse.org/)
- [WhatPulse 隐私与数据范围](https://hub.whatpulse.org/help/docs/faq/privacy-and-data-collected)
- [WhatPulse 下载与平台支持](https://whatpulse.org/downloads/)
- [WhatPulse Premium 功能](https://whatpulse.org/premium)
- [KeyAura App Store 页面](https://apps.apple.com/us/app/keyaura/id6757978127?mt=12)
- [KeystrokeCounter 产品说明](https://keystrokecounter.com/en)
- [KeystrokeCounter 下载页](https://keystrokecounter.com/en/download)
- [Mousotron 官方页面](https://www.blacksunsoftware.com/mousotron.html)
- [Clicks Per Lifetime Steam 页面](https://store.steampowered.com/app/4592370/Clicks_Per_Lifetime/)
- [ActivityWatch 介绍](https://docs.activitywatch.net/en/latest/introduction.html)
- [ActivityWatch watcher 说明](https://docs.activitywatch.net/en/latest/watchers.html)
- [ActivityWatch FAQ](https://docs.activitywatch.net/en/latest/faq.html)
