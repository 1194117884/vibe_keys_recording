# TASK-016 macOS 验收记录

日期：2026-08-17。机器：macOS 15.7.7，x86_64。

## 自动验证

状态：通过。

- `npm run verify`：ESLint、TypeScript strict、Vite production build、release config、前端 32/32 与 Rust 31/31 全通过。
- `cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings`：通过。
- `cargo fmt --manifest-path src-tauri/Cargo.toml -- --check`：通过。
- `npm run soak:ci`：250,000 次合成按键、72 个逻辑小时通过。

诊断专项测试覆盖：健康报告不含统计／快捷键／小时桶／窗口／网址／主机名／路径或样例按键；异常只输出固定问题码；未知字段不能反序列化；应用环境和隐私排除位不可篡改；错误扩展名与夹带统计字段的保存请求会被拒绝。

## 本机页面验证

状态：通过。

- `npm run tauri -- dev` 成功启动原生应用，数据管理区显示“导出诊断包”。
- 1180px 主窗口中，隐私说明、JSON、CSV、诊断包与清除按钮均完整可见；操作区允许换行，没有横向溢出。
- 浏览器运行时按钮禁用，避免生成缺少原生权限与数据库检查的伪诊断。
- 原生生成与保存链由编译通过的 Tauri command 接通；保存端单元测试使用完整生成报告走同一严格验证函数。

## 人工内容检查

报告白名单仅为：`schemaVersion`、日期级 `generatedDate`、`appVersion`、`operatingSystem`、`architecture`、固定 `checks`、固定 `issues` 和全为 `false` 的 `privacyOmissions`。

未新增网络请求、账号、设备 ID、通用文件系统 capability 或自由文本日志。普通键、快捷键、次数、小时桶、原始文字、事件顺序、窗口／应用／网址、文件路径、用户名和主机名均没有可进入 schema 的字段。
