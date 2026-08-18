# TASK-009

状态：2026-08-16 实现完成，等待签名凭据与 Windows 真机验收。

目标：
建立 macOS 与 Windows 可重复的 Beta 发布构建，让同一版本能生成可安装、可核对来源的本地安装包。

完成：

- 启用 Tauri bundle，补齐统一产品名、Bundle ID、发布者、类别、说明、版权和跨平台图标。
- macOS 固定生成 `.app` 与 `.dmg`，提供 Intel、Apple Silicon 和 Universal 的开发/正式六个构建入口。
- Windows 固定生成当前用户 NSIS `.exe` 与 WiX `.msi`，关闭降级安装并锁定 upgrade code。
- 发布预检确保 `package.json`、`package-lock.json`、`Cargo.toml` 与 Tauri 配置版本一致。
- `:dev` 命令明确生成 ad-hoc/未签名测试包；正式命令缺少签名或 macOS 公证变量时立即失败。
- 产物复制到忽略版本控制的 `release/<version>/<platform>-<arch>/`，生成 JSON 工具链清单与 `SHA256SUMS.txt`。
- macOS 校验 DMG 文件系统、应用代码签名；正式包额外检查 Gatekeeper 与公证 stapling。
- Windows 正式包配置 SHA-256 签名和时间戳，并在生成后通过 PowerShell 校验 Authenticode 状态。
- 发布清单记录完整命令、签名变量和 Intel/Apple Silicon/Windows 人工验收步骤；不上传任何产物或秘密。

本机验证：

- Intel macOS ad-hoc DMG `Moleboard_0.1.0_x64.dmg` 构建成功，大小 4,606,365 bytes。
- DMG checksum、应用深度签名、hardened runtime、x86_64 架构、Bundle ID `com.moleboard.desktop` 和版本 `0.1.0` 均通过检查。
- 从 DMG 挂载后的 `Moleboard.app` 已实际启动，系统确认进程运行，验收后正常退出并卸载映像。
- SHA-256 清单生成并复核成功。
- 无 Apple 身份时正式构建按预期拒绝；缺少 Apple Silicon target 时返回精确安装指令。
- 21 个前端测试、20 个 Rust 测试、lint、typecheck、生产构建、Rust check/格式检查、Windows Hook 交叉编译和 WiX upgrade code 检查全部通过。

待验收：

- 安装 `aarch64-apple-darwin` target 后，在 Apple Silicon 真机验证 arm/Universal 包。
- 提供 Apple Developer 与公证凭据后生成可分发的签名 DMG。
- 在 Windows 10/11 真机生成、签名、安装、升级和卸载 NSIS/MSI；完成前不得称 Windows Beta 已验收。
