# TASK-017 macOS 验收记录

日期：2026-08-17。机器：macOS 15.7.7，x86_64。

## 键码依据

- 本机 macOS SDK `HIToolbox.framework/Headers/Events.h` 确认 ISO Section 为 `0x0A`，JIS Yen／Underscore／Eisu／Kana 分别为 `0x5D`／`0x5E`／`0x66`／`0x68`。
- Microsoft Learn 的 Win32 Virtual-Key 定义确认 Kana、Convert、NonConvert 以及 OEM 102；OEM 102 的字符随键盘而变，因此实现使用中性 `IntlKey`，不猜测 `<`、`>` 或反斜线。

## 自动验证

状态：通过。

- `npm run verify`：ESLint、TypeScript strict、Vite production build、release config、前端 37/37 与 Rust 33/33 全通过。
- Clippy 与 Rust fmt：通过。
- `npm run soak:ci`：250,000 次合成按键、72 个逻辑小时通过。
- 布局专项 4 个测试覆盖 ISO／JIS 固定 ID、自定义标签、未知 ID／超长标签拒绝、无效偏好回退与默认布局往返。
- 原生键码测试覆盖 5 个 macOS ISO／JIS 键和 4 个 Windows 国际／IME 键；洞察与托盘测试覆盖国际键实体位置分配。

## 本机与页面验证

状态：通过。

- `npm run tauri -- dev` 原生启动成功；ANSI 选择器、数字行新增的反引号键和既有计数热力均正常显示。
- 同一 Vite 页面语义切换 ISO 后出现 `IntlKey` 键帽；键盘 `clientWidth = scrollWidth = 1040px`。
- 切换 JIS 后出现 `¥`、`ろ`、`英数`、`かな`、`変換`、`無変換`；键盘同样为 `1040px`，无横向溢出。
- 自定义布局输入未知 `MysteryKey` 时显示拒绝文案且不覆盖布局；合法配置成功把固定 `Q/W/E/IntlKey` 显示为 `'`、`,`、`.`、`§`。
- 刷新后选择器仍为 `custom`，自定义行与标签完整恢复。

## 隐私与兼容性

- 没有字符翻译、输入源查询、IME 内容读取、设备识别、新数据库字段、网络请求或新依赖。
- 布局切换只改变显示；既有 ANSI 聚合继续可读，国际 ID 使用相同 SQLite schema。
- 自定义标签由用户主动编辑并只存 localStorage；不进入分享、统计导出或诊断包。
