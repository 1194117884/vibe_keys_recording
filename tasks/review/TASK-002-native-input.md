# TASK-002

状态：等待平台运行验收。

目标：
实现 macOS 与 Windows 的全局按键监听和权限引导。

已完成：

- macOS 只读 CGEventTap 与 Input Monitoring 权限检查/申请。
- Windows Low-Level Keyboard Hook，过滤注入事件并用 key-up 去重长按。
- Rust 内存聚合、原生暂停入口、250ms 无序快照。
- ANSI/Mac 与 Windows 常见键码映射。
- 前端权限提示、暂停按钮、真实统计快照和托盘动画。
- macOS 编译、4 个 Rust 测试和 Windows Hook 独立交叉编译通过。

禁止：
不得保存事件顺序、原始字符、窗口标题或剪贴板内容。

待验收：

- macOS 授权后跨应用快速输入和漏计实测。
- Windows 10/11 真机启动与 Hook 实测。
- 睡眠/唤醒恢复。
- 两平台连续运行八小时稳定性测试。
