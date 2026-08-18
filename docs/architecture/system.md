# System architecture

## Data flow

平台监听器 → 内存隐私过滤 → 小时聚合器 → SQLite → 查询服务 → React UI。

原始按键事件不得跨越内存聚合边界。macOS 使用 CGEventTap，Windows 使用 Low-Level Keyboard Hook；实现分别放在带 `cfg` 的平台文件中。

## Current milestone

系统级全局监听已进入 review：macOS 使用只读 CGEventTap，Windows 使用 Low-Level Keyboard Hook。平台事件只进入 Rust 内存聚合器，自动连发被过滤，前端最多每 250ms 收到一次无序计数快照。

SQLite 持久化已接入。Schema v2 有两个独立聚合表：普通键表以 `(hour_start, key)` 为主键，快捷键表以 `(hour_start, shortcut)` 为主键；内存批次每 30 秒使用同一事务刷盘，写入失败会整体合并回待写批次。查询支持今天、7 天、30 天和全部时间，边界使用系统本地时区。

快捷键必须在原生输入回调中同步通过十项白名单并转成语义 ID。未命中或带额外修饰键的组合立即丢弃；存储层再次校验 ID。系统不保存通用组合、按键顺序、窗口或应用信息。

剩余验收是 Windows 真机运行、睡眠唤醒和八小时稳定性测试；完成前不得将 TASK-002 标记为 done。

## Local share image boundary

主窗口只有 Tauri dialog 的 `allow-save` 权限，没有通用文件系统插件权限。用户在原生对话框选择路径后，自有命令只写入扩展名为 `.png`、带正确 PNG 文件头且不超过 10 MB 的字节。分享内容由前端 Canvas 本地生成，不经过网络或统计存储层。

JSON/CSV 导出同样使用原生保存对话框和自有写入命令。写入端要求扩展名与格式一致、JSON 是数组或 CSV 使用固定聚合表头，并限制为 50 MB；前端没有通用文件系统写权限。

原生 Collector 在每次进程启动时先处于暂停状态。前端只有在本地采集同意为真时自动恢复；首次用户点击“稍后再说”不会启动监听计数。macOS 授权成功或 Windows 用户明确开始后才解除暂停。

## Desktop lifecycle

主窗口在 Tauri 配置中初始不可见，由启动流程明确决定是否显示，避免登录启动时窗口闪现。普通启动显示并聚焦主窗口；登录启动固定携带 `--hidden`，仅保留状态栏／托盘入口。关闭主窗口只隐藏窗口，托盘“退出”才结束进程，并沿用退出事件中的聚合刷盘。

登录启动由用户在“隐私与数据”中明确开启，默认关闭。Rust 端通过 Tauri autostart 插件读写系统启动项：macOS 使用 LaunchAgent，Windows 使用对应系统登录启动机制。隐藏启动仍保持 Collector 默认暂停，不绕过首次采集同意，也不新增服务、联网或遥测。

## Local notifications

官方 Tauri notification 插件只负责本机系统通知，不使用服务器。前端在常驻进程内决定每周发送时机并读取既有 7 天聚合；Rust 注册插件与 capability，不保存排程或统计副本。macOS `RunEvent::Reopen` 在应用没有可见窗口时调用与托盘相同的恢复／聚焦函数。

桌面插件当前只保证基础通知，不提供文档中移动端 action listener 的桌面命令，因此 Moleboard 不注册自定义通知按钮。发送前把主页面预置为 7 天键报；系统重新打开应用后即可查看。Windows 激活语义需真机确认。

## Privacy-safe diagnostics

Beta 诊断包由 Rust 根据固定白名单生成，只包含日期级生成时间、应用版本、操作系统、架构，以及输入权限、采集暂停、SQLite 健康、登录启动和通知状态。异常摘要是编译期固定枚举，不收集或转发 `eprintln!`、SQLite 原始错误等自由文本。

诊断读取 Collector 的独立 `(permission, paused)` 状态接口，不构造含普通键、快捷键或总次数的统计快照。SQLite 仅执行 `PRAGMA quick_check(1)` 并折叠为 `ok/error`；不导出数据库路径、大小、表名、行数或内容。

保存命令限制为 64 KB 的 `.json`。内容必须通过顶层与嵌套层均 `deny_unknown_fields` 的 Rust schema，版本、环境和五个隐私排除布尔值还会再次校验；最终写入的是 Rust 重新序列化的规范内容。此流程不新增网络、通用文件系统权限或设备标识。

## International keyboard keys

原生键码继续映射为稳定的实体位置／功能 ID，不调用字符翻译 API。macOS 按 SDK `Events.h` 支持 `kVK_ISO_Section` 与 JIS Yen、Underscore、Eisu、Kana；Windows 按 Win32 Virtual-Key 定义支持 `VK_OEM_102`、Kana、Convert 与 NonConvert。OEM 102 无法可靠说明当前键帽字符，因此统一存为中性的 `IntlKey`。

这些 ID 与普通键一样只进入小时聚合，不保存当前输入源、字符、IME 状态或键盘设备。国际键的负荷只按实体位置分配：ISO 额外键归左小指，JIS Yen／Ro 归右小指，JIS／IME 空格行功能键归拇指；Rust 托盘与前端使用同一左右手语义。

## Opt-in Beta metrics

Beta 指标没有网络传输层。用户明确开启后，前端只在 localStorage 保存加入日、最后活跃日、累计活跃天数、7 日留存布尔值和四种键报范围查看计数；默认关闭，关闭或“清除全部数据”会删除状态并退出加入。

对外 JSON 不包含两个本机日期，只输出 `daysSinceOptIn`、`activeDays`、`retainedAfterDay7`、固定权限结果与四个查看计数。Rust 保存端限制为 16 KB `.json`，使用顶层与嵌套层 `deny_unknown_fields` schema，并验证相对天数、活跃日、留存一致性、计数上限与五个隐私排除位。未知字段、按键统计、日期列表或被改为 `true` 的隐私字段不能写入。

这份报告只能在完整预览后由用户主动保存；当前版本没有接收端、自动上传、安装 ID、设备 ID、数据库表或新增 capability。离线汇总多位明确提供的报告即可计算权限授权率、7 日留存与键报查看率。
