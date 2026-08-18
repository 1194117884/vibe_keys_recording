# Frontend rules

- React + TypeScript 负责聚合数据展示，不读取系统级原始事件。
- 样式保持温暖、克制的“键盘拍地鼠”视觉；趣味不能损害图表可读性。
- 动画遵守 `prefers-reduced-motion`，状态栏动画刷新上限目标为 12 FPS。
- 键盘布局必须由声明式数据渲染，为 ANSI/ISO 扩展保留清晰入口。
- 无障碍名称不能依赖颜色或动画表达唯一信息。
