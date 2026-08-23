# Moleboard TODO

## Milestone 0 — 可运行品牌原型

- [x] 建立 Harness Engineering 项目规范
- [x] 搭建 Tauri 2 + React + TypeScript 工程
- [x] 完成“键盘拍地鼠”SVG 图标和跨平台图标资产
- [x] 接入用户定制应用图标、高清主视觉与状态栏 idle／hit 动画帧
- [x] 完成窗口内按键计数、热力图和地鼠动画
- [x] 完成 macOS/Windows 系统托盘动画代码原型
- [x] 增加隐私聚合单元测试和本地验证脚本

## Milestone 1 — 原生采集 MVP

- [x] macOS CGEventTap 全局监听
- [x] macOS Input Monitoring 权限引导
- [x] Windows Low-Level Keyboard Hook
- [x] 标准化 ANSI/Mac 与 Windows 虚拟键码
- [x] 暂停统计与长按重复策略
- [x] 睡眠唤醒处理（Windows 真机验收待确认）
- [ ] 连续运行与漏计测试
  - [x] 72 小时加速聚合与故障恢复
  - [x] macOS 一分钟真实墙钟 smoke
  - [x] macOS 八小时资源趋势
  - [ ] Windows 八小时真机验收

## Milestone 2 — 本地数据

- [x] SQLite migration 与小时级计数桶
- [x] 内存批量刷盘和异常恢复
- [x] 今日、7 天、30 天、全部时间查询
- [x] 数据清除和 JSON/CSV 导出接口
- [x] 验证持久层无法还原输入顺序

## Milestone 3 — 有趣且有用

- [x] 左右手与手指负荷模型
- [x] 今日鼠王与冬眠地鼠
- [x] 快捷键搭档（仅白名单小时聚合，不反推历史输入）
- [x] 今日战报与每周战报
- [x] 分享图片隐私过滤
- [x] 动画开关与减少动态效果

## Milestone 4 — Beta

- [x] 可重复出包、签名预检与 SHA-256 产物清单
- [ ] macOS Intel/Apple Silicon 安装包签名
- [ ] Windows 10/11 安装包签名
- [x] 首次启动和隐私说明
- [ ] 20–50 人小范围测试
  - [x] 分批招募、知情同意、反馈分级与离线指标汇总准备
  - [ ] 签名与四平台真机门禁通过后启动 Wave 1（20 人）
- [x] 权限授权率、7 日留存、键报查看率统计（明确加入、本机聚合、主动导出）

## Milestone 5 — Beta 体验与趣味增长

- [x] 竞品分析与 Moleboard 差异化定位
- [x] 状态栏／托盘快速面板
- [x] 开机启动、静默常驻与后台生命周期（macOS／Windows 启动项实机验收待补）
- [x] 地鼠成就与连续纪录
- [x] 每周本地战报通知（Windows toast 可见性待真机）
- [x] 隐私型 Beta 诊断包
- [x] ISO、JIS 与自定义键盘布局扩展
- [x] 明确选择加入的隐私型 Beta 指标

TASK-020 已把用户定制设计接入应用图标、窗口主视觉和状态栏 idle／hit 动画，并完成当前 macOS 机器视觉验收；TASK-021 已补齐 macOS 圆角应用图标（烘焙 185/1024 圆角）与 macOS／Windows 暗黑模式下托盘图标变白（macOS 保持 Template 原子设置，Windows 读注册表每 5 秒轮询并切换白色变体），真机视觉待用户确认。Windows 八小时稳定性记录在 [`TASK-010-soak-stability`](tasks/review/TASK-010-soak-stability.md)，签名和 Windows 真机验收继续记录在 [`TASK-009-beta-packaging`](tasks/review/TASK-009-beta-packaging.md)。

下一执行门槛：完成 TASK-009 的 macOS 签名／公证与 Windows 签名安装，再补齐 TASK-010 的 Windows 八小时真机验收；通过后按 [`TASK-019 Beta 执行包`](tasks/done/TASK-019-beta-pilot-kit.md)启动 Wave 1。隐私型指标实现记录在 [`TASK-018`](tasks/done/TASK-018-opt-in-beta-metrics.md)。

## Milestone 6 — Linux 兼容（评估中，未立项）

可行性结论：应用壳（托盘／图标／窗口／统计）可兼容；全局键盘监听 X11 可行（XRecord）、Wayland 基本不可行（安全模型禁止被动监听），现代 Ubuntu/Fedora/Arch 默认 Wayland 会话会令核心功能失效。

- [ ] 立项决策：是否支持 Linux（预期 X11-only + Wayland 禁用提示）
- [ ] `input/linux.rs`：XRecord 全局键盘录制 + 键位映射（复用 keymap，新增 `linux_key`）
- [ ] Linux 打包：deb（Ubuntu/Debian）、rpm（RedHat/Fedora）、AppImage/tar.gz（通用）、AUR 说明
- [ ] 深色托盘适配：按 DE 检测（GNOME `gsettings org.gnome.desktop.interface color-scheme`、KDE `kwinrc/plasmarc`、GTK `settings.ini`），复用白色变体资产
- [ ] Wayland 会话检测与"不支持"提示文案
- [ ] 键盘记录类功能的权限/安全说明文档
