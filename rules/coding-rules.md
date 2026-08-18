# Coding rules

- TypeScript 使用 strict，禁止 `any` 和无理由的类型断言。
- React 组件保持单一职责；业务计算放在 `src/lib/` 并测试。
- Rust 错误不得静默吞掉；仅 UI 动画等明确非关键路径允许忽略，并写出原因。
- 命名表达领域含义：`keyCounts` 优于 `data`，`hourBucket` 优于 `item`。
- 不为单一调用创建通用框架，不提前实现未进入 TODO 的配置项。
