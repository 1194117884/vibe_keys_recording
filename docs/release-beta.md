# Moleboard Beta 发布检查清单

## 发布边界

- 构建脚本只在本机生成产物，不上传、不创建 Release，也不读取统计数据库。
- `:dev` 命令生成本机测试包：macOS 使用 ad-hoc 签名，Windows 明确不签名。这些产物不得对外分发。
- 不带 `:dev` 的命令是 Beta 发布入口。缺少代码签名或 macOS 公证变量时会立即失败。
- `release/` 只保存生成的安装包、SHA-256 和清单，并已从版本控制排除。

## 构建命令

先执行通用配置检查：

```sh
npm run release:check
```

macOS 开发测试包：

```sh
npm run release:macos:intel:dev
npm run release:macos:arm:dev
npm run release:macos:universal:dev
```

macOS 已签名并公证的 Beta 包使用对应的不带 `:dev` 命令。Apple Silicon target 未安装时，先执行 `rustup target add aarch64-apple-darwin`。

Windows 10/11 x64 必须在 Windows 主机执行：

```powershell
npm run release:windows:dev
npm run release:windows
```

Windows 会同时生成当前用户安装的 NSIS `.exe` 与具有固定 upgrade code 的 WiX `.msi`。MSI 构建依赖 Windows 的 VBSCRIPT 可选功能。

## 签名环境变量

macOS 代码签名使用 `APPLE_SIGNING_IDENTITY`，或 CI 中成对提供 `APPLE_CERTIFICATE` 与 `APPLE_CERTIFICATE_PASSWORD`。公证必须二选一：

- `APPLE_API_ISSUER`、`APPLE_API_KEY`、`APPLE_API_KEY_PATH`
- `APPLE_ID`、`APPLE_PASSWORD`、`APPLE_TEAM_ID`

Windows 使用：

- `MOLEBOARD_WINDOWS_CERTIFICATE_THUMBPRINT`：证书 SHA-1 thumbprint，40 位十六进制。
- `MOLEBOARD_WINDOWS_TIMESTAMP_URL`：证书服务商提供的时间戳 URL。
- `MOLEBOARD_WINDOWS_TIMESTAMP_TSP=true`：仅当服务商要求 RFC 3161 时设置。

密钥、证书内容和密码只能放在本机环境或 CI secret store，禁止写入配置、脚本、日志和发布清单。配置依据为 [Tauri macOS 签名与公证](https://v2.tauri.app/distribute/sign/macos/)、[Windows 签名](https://v2.tauri.app/distribute/sign/windows/) 与 [Windows Installer](https://v2.tauri.app/distribute/windows-installer/) 官方文档。

## 每个 Beta 的人工验收

1. 确认 `package.json`、`package-lock.json`、`Cargo.toml`、`tauri.conf.json` 版本一致。
2. 执行对应的非 `:dev` 构建命令，确认完整质量门禁通过。
3. 检查 `release/<version>/<platform>-<arch>/release-manifest.json` 的版本、target、签名模式和工具版本。
4. 使用 `SHA256SUMS.txt` 复核安装包哈希。
5. macOS 在对应 Intel/Apple Silicon 机器挂载 DMG、拖入 Applications、启动、授权、统计、退出并卸载。
6. Windows 10 与 Windows 11 分别测试 NSIS/MSI 安装、启动、输入监听、睡眠恢复、升级覆盖和卸载。
7. Windows 真机未完成前，只能标记“构建配置通过”，不能标记“Windows Beta 已验收”。

## 回滚

发布配置不修改 SQLite schema 或用户数据。回滚时恢复三个 Tauri 配置与 `package.json` 脚本即可；已生成的 `release/` 产物可以直接丢弃，不影响开发构建和现有本地统计。
