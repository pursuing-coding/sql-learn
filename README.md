# sql-learn · SQL 从零到精通交互式学习实验室

32 节浏览器端 SQL 练习（7 个章节）+ 自由演练场（5 张关联表），基于 `sql.js 1.17.0`（SQLite 3.54.1 WebAssembly）运行，零构建依赖、零后端部署，支持双数据集判题、行/列级差异高亮、隔离可写沙箱、执行计划（`EXPLAIN QUERY PLAN`）分析与本机实战包导出。

## 课程体系

1. **基础查询**（6 课）：`SELECT`、`WHERE`、`AND/OR`、`DISTINCT`、`ORDER BY / LIMIT`、`IS NULL`
2. **表达式与函数**（4 课）：`IN / BETWEEN / LIKE`、`CASE WHEN`、`COALESCE`、文本与日期处理
3. **统计与分组**（3 课）：聚合函数、`GROUP BY`、`HAVING`
4. **多表与集合**（8 课）：`JOIN`、`LEFT JOIN`、`ON` 与 `WHERE` 差异、多表防膨胀、自连接、子查询、`EXISTS / NOT EXISTS`、`UNION ALL`
5. **CTE 与窗口函数**（5 课）：`WITH`、`ROW_NUMBER` 分组 Top N、滚动累计、跨行对比 `LAG`、`WITH RECURSIVE`
6. **写入、建表与事务**（4 课）：`INSERT / UPDATE`、`DELETE`、`CREATE TABLE` 约束设计、`BEGIN / ROLLBACK / COMMIT`
7. **索引与查询优化**（2 课）：联合索引与 `EXPLAIN QUERY PLAN`、SARGable 索引命中改写
8. **自由演练场（`#playground`）**：开放全部 5 张表自由联查与执行计划实验，提供一键探索模板

## 架构与目录说明

项目采用「零构建纯静态分层架构」，同时兼容根目录直出预览与 `pursuing-coding.github.io/preview.sh` 联合大厅挂载：

| 文件 / 目录 | 职责说明 |
| --- | --- |
| [index.html](index.html) | Apple 风格三栏工作台骨架、速查弹窗与 `···` 工具菜单 |
| [course.css](course.css) | 浅/深色主题令牌、桌面三栏/移动端响应式布局、细滚动条与差异高亮样式 |
| [course.js](course.js) | 工作台控制器：课节路由、进度保存、Worker 预热轮转、差异高亮与演练场模式 |
| [sql-editor.js](sql-editor.js) / [sql-editor.css](sql-editor.css) | 零依赖 SQL 编辑器：4 级语义着色、上下文补全、`formatSql` 与原生撤销栈 |
| [data.js](data.js) | 5 张表结构定义、双数据集（Group 1 / Group 2）与外键关系 |
| [lessons.js](lessons.js) | 32 节课程数据、讲解、对照示例、常见误区、思考问答与校验规则 |
| [query-worker.js](query-worker.js) | Web Worker 沙箱执行器：双数据集判题、隔离写库、约束验证与 `EXPLAIN QUERY PLAN` |
| [sql-kit.js](sql-kit.js) | 纯 JS CRC32 + ZIP 打包器，生成 `.sql` 与离线 `sql-practice-kit.zip` |
| `vendor/sql.js-1.17.0/` | 本地 SQLite WebAssembly 运行时与协议文件 |
| [scripts/sync-version.cjs](scripts/sync-version.cjs) | 静态资源 SHA-256 指纹同步与校验脚本 |
| [tests/sql-course.test.cjs](tests/sql-course.test.cjs) | 19 项自动化测试（覆盖 32 课正反判题、沙箱、计划分析、打包器与编辑器引擎） |
| `.github/workflows/pages.yml` | GitHub Actions 自动校验并打包 `_site/` 发布至 GitHub Pages |

## 常用维护命令

```sh
# 1. 启动本地预览服务器 (http://127.0.0.1:49385/)
npm run dev

# 2. 修改 CSS/JS 后刷新 index.html 中的 ?v= 缓存指纹
npm run sync-version

# 3. 完整校验（静态资源指纹 + JS 语法检查 + 19 项单元测试）
npm run verify
```

### 扩展新课节指南
1. 如需新增数据表，在 `data.js` 同时补齐 `tables[name].rows` 与 `alternateRows[name]`，并按需登记到 `tableRelations`。
2. 在 `lessons.js` 新增课节对象，确保 `example` 不通过判题、`solution` 在两组数据均通过，且 `comparison.sql` 与 `example` 能拉开对比差异。
3. 运行 `npm run sync-version && npm run verify`，19 项自动化测试会自动校验上述全部规则。
