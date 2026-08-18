# Moleboard Beta 执行包

本目录把 20–50 人小范围测试拆成可暂停、可复盘的批次。它不包含联系人，也不会自动发送邀请或上传数据。

执行顺序：

1. 按 [`pilot-plan.md`](pilot-plan.md) 完成签名、真机和发布门禁。
2. 使用 [`recruitment-and-consent.md`](recruitment-and-consent.md) 招募并取得明确同意。
3. 用 [`feedback-and-triage.md`](feedback-and-triage.md) 收集反馈、分级和决定是否扩量。
4. 将测试者主动提交的 Beta 指标 JSON 放入一个独立目录，再运行：

   ```sh
   npm run beta:summary -- /absolute/path/to/reports
   ```

   如需保存摘要，使用尚不存在的 `.json` 路径：

   ```sh
   npm run beta:summary -- /absolute/path/to/reports --output /absolute/path/to/summary.json
   ```

汇总命令最多接受 50 份、每份最多 16 KB 的 JSON；只读取目录第一层。未知字段、敏感字段、格式错误或任一隐私排除位被开启的报告都会计入 `rejectedReports`，不会出现在群体摘要中。输出不含文件名和个体记录。原始来信、联系人和报告目录不要提交到仓库。

