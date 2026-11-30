<div align="center">

# sql-learn

**零构建浏览器端 SQL 交互式学习实验室 · 从零基础到窗口函数、事务与索引优化**

[![Live Demo](https://img.shields.io/badge/Live_Demo-GitHub_Pages-0071E3?style=flat-square)](https://pursuing-coding.github.io/sql-learn/)
[![SQLite Engine](https://img.shields.io/badge/SQLite-3.54.1_WASM_(sql.js_1.17.0)-0F62FE?style=flat-square)](vendor/sql.js-1.17.0/)
[![Lessons](https://img.shields.io/badge/Curriculum-32_Lessons_%2B_Playground-16A34A?style=flat-square)](lessons.js)
[![Architecture](https://img.shields.io/badge/Architecture-Zero_Build_·_Vanilla_JS-475569?style=flat-square)](index.html)
[![Tests](https://img.shields.io/badge/Tests-19%2F19_Passing-16A34A?style=flat-square)](tests/sql-course.test.cjs)

[**在线体验实验室**](https://pursuing-coding.github.io/sql-learn/) · [**自由演练场**](https://pursuing-coding.github.io/sql-learn/#playground) · [**Pursuing Coding 课程大厅**](https://pursuing-coding.github.io/)

</div>

---

`sql-learn` 是一个纯前端、零构建依赖的交互式 SQLite 学习工作台。全部 SQL 解析、隔离执行与判题都在浏览器本地 Web Worker + WebAssembly 沙箱中完成，无需安装数据库、无需后端服务器，打开网页即可系统掌握从基础查询到 CTE、窗口函数、DML/DDL 事务及执行计划优化的完整实战技能。

## 核心特性

- **Apple 极简三栏工作台**：左栏章节目录支持平滑折叠与键盘跳转，中栏聚焦题目讲解、正反对照与实时数据表浏览，右栏为编辑器与结果对照区；原生支持浅/深色主题切换、全屏专注模式、4×2 对称语法速查弹窗与本地进度自动保存。
- **IDE 手感零依赖 SQL 编辑器**：自研轻量编辑器内核，支持 4 级语义着色（关键字、函数、字面量/标识符、注释）、当前行高亮、括号匹配、上下文智能补全（`Ctrl+Space` 及 `alias.` 触发，覆盖表名/别名/字段/CTE/函数）、选中文本片段执行、`formatSql` 自动格式化、自动配对与浏览器原生撤销栈（`⌘Z` / `Ctrl+Z`）。
- **双数据集严谨判题与差异高亮**：每道查询题内置两组独立数据集（Group 1 / Group 2）交叉校验，从机制上防止硬编码蒙混过关；未通过时在结果表中精确高亮多余行与差异列，同时提供「对照两种写法」、常见误区提示、思考问答以及 MySQL / PostgreSQL 方言差异说明。
- **隔离可写沙箱与执行计划分析**：后半程课程支持真正的 `INSERT`、`UPDATE`、`DELETE`、`CREATE TABLE` 约束校验与 `BEGIN / ROLLBACK / COMMIT` 事务沙箱（含未关闭事务自动检测），并在索引专题内集成 `EXPLAIN QUERY PLAN` 扫描路径可视化与 SARGable 索引命中验证。
- **自由演练场与离线实战包**：`#playground` 演练场开放全部 5 张关联表与即用型联查/计划模板；顶栏 `···` 工具菜单支持一键导出当前 `.sql` 脚本，以及打包导出零依赖的本机练习包 `sql-practice-kit.zip`（含完整建表与初始化数据）。

## 内置数据模型（ER 关系图）

工作台围绕贴近真实教务业务的 5 张关联表展开教学，所有数据表均提供 **第一组 / 第二组（Group 1 / Group 2）** 两套数据用于交叉验证：

```mermaid
erDiagram
    classes ||--o{ students : "class_id"
    students ||--o{ enrollments : "student_id"
    courses ||--o{ enrollments : "course_id"
    teachers |o--o{ teachers : "manager_id"

    classes {
        int id PK "班级编号"
        text title "班名"
    }

    students {
        int id PK "学号"
        text name "姓名"
        text city "城市"
        int score "成绩（可为空）"
        int class_id FK "班级编号"
    }

    courses {
        int id PK "课程编号"
        text name "课程名"
        text category "学科方向"
        int credits "学分"
    }

    enrollments {
        int id PK "记录编号"
        int student_id FK "学号"
        int course_id FK "课程编号"
        text exam_date "考试日期"
        int grade "单科成绩（可为空）"
    }

    teachers {
        int id PK "教师编号"
        text name "姓名"
        text department "院系"
        int manager_id FK "直属主管编号"
        text hired_on "入职日期"
    }
```

## 完整课程体系（7 大章节 · 32 课 + 自由演练场）

| 章节 | 课数 | 核心 SQL 知识点 |
| --- | :---: | --- |
| **第一章 · 基础查询** | 6 | `SELECT`、`WHERE`、`AND / OR`、`DISTINCT`、`ORDER BY / LIMIT`、`IS NULL` |
| **第二章 · 表达式与函数** | 4 | `IN / BETWEEN / LIKE`、`CASE WHEN`、`COALESCE`、文本切片与日期函数 |
| **第三章 · 统计与分组** | 3 | 聚合函数 `COUNT / AVG`、`GROUP BY`、`HAVING` 分组过滤 |
| **第四章 · 多表与集合** | 8 | `INNER JOIN`、`LEFT JOIN`、`ON` 与 `WHERE` 陷阱、多表防膨胀、自连接、子查询、`EXISTS / NOT EXISTS`、`UNION ALL` |
| **第五章 · CTE 与窗口函数** | 5 | `WITH` CTE、`ROW_NUMBER` 分组 Top N、滚动累计窗口、`LAG / LEAD` 跨行对比、`WITH RECURSIVE` 递归查询 |
| **第六章 · 写入、建表与事务** | 4 | `INSERT / UPDATE`、`DELETE`、`CREATE TABLE` 主外键/唯一/检查约束、`BEGIN / ROLLBACK / COMMIT` |
| **第七章 · 索引与查询优化** | 2 | 联合索引设计与 `EXPLAIN QUERY PLAN`、SARGable 条件改写命中索引 |
| **自由演练场（`#playground`）** | — | 开放全部 5 张关联表自由联查、写库实验与执行计划分析，内置多表/窗口/计划探索模板 |

<details>
<summary>展开查看全部 32 课完整目录与在线直达链接</summary>

| 课次 | 课节标题（点击在线直达） | 学习目标 | 判题模式 |
| :---: | --- | --- | --- |
| 01 | [选择列](https://pursuing-coding.github.io/sql-learn/#select) | 取出学生的姓名和城市 | 查询校验 |
| 02 | [筛选行](https://pursuing-coding.github.io/sql-learn/#where) | 找出成绩达标的学生 | 查询校验 |
| 03 | [组合条件](https://pursuing-coding.github.io/sql-learn/#conditions) | 同时限定城市和成绩 | 查询校验 |
| 04 | [去除重复值](https://pursuing-coding.github.io/sql-learn/#distinct) | 列出学生来自哪些城市 | 查询校验 |
| 05 | [排序与限量](https://pursuing-coding.github.io/sql-learn/#sort) | 找出成绩最高的三名学生 | 查询校验 |
| 06 | [查找空值](https://pursuing-coding.github.io/sql-learn/#null) | 找出还没有成绩的学生 | 查询校验 |
| 07 | [范围与模糊匹配](https://pursuing-coding.github.io/sql-learn/#in-like) | 用集合与区间筛选学生 | 查询校验 |
| 08 | [条件分支](https://pursuing-coding.github.io/sql-learn/#case-when) | 按成绩划分评价等级 | 查询校验 |
| 09 | [空值兜底](https://pursuing-coding.github.io/sql-learn/#coalesce) | 把未录入成绩显示为 0 | 查询校验 |
| 10 | [文本与日期处理](https://pursuing-coding.github.io/sql-learn/#string-date) | 按月份统计考试人次 | 查询校验 |
| 11 | [统计与平均值](https://pursuing-coding.github.io/sql-learn/#aggregate) | 计算有成绩的人数和平均分 | 查询校验 |
| 12 | [分组统计](https://pursuing-coding.github.io/sql-learn/#group) | 数一数每个班有多少人 | 查询校验 |
| 13 | [筛选分组](https://pursuing-coding.github.io/sql-learn/#having) | 找出至少有两名学生的城市 | 查询校验 |
| 14 | [连接两张表](https://pursuing-coding.github.io/sql-learn/#join) | 把学生姓名和班名放在一起 | 查询校验 |
| 15 | [保留未匹配的行](https://pursuing-coding.github.io/sql-learn/#left-join) | 让空班也出现在统计里 | 查询校验 |
| 16 | [ON 与 WHERE 的陷阱](https://pursuing-coding.github.io/sql-learn/#left-join-filter) | 统计四月以来的考试次数 | 查询校验 |
| 17 | [多表联查与防膨胀](https://pursuing-coding.github.io/sql-learn/#multi-join) | 统计各班选修的不同课程数 | 查询校验 |
| 18 | [自连接查上下级](https://pursuing-coding.github.io/sql-learn/#self-join) | 列出教师和他们的直属主管 | 查询校验 |
| 19 | [使用子查询](https://pursuing-coding.github.io/sql-learn/#subquery) | 找出高于平均分的学生 | 查询校验 |
| 20 | [存在性判断 EXISTS](https://pursuing-coding.github.io/sql-learn/#not-exists) | 找出还没有选修任何课程的学生 | 查询校验 |
| 21 | [合并结果集 UNION](https://pursuing-coding.github.io/sql-learn/#union) | 合并学生与教师名单 | 查询校验 |
| 22 | [公用表表达式 CTE](https://pursuing-coding.github.io/sql-learn/#cte) | 找出单科均分优秀的学员及班级 | 查询校验 |
| 23 | [窗口排名与分组前 N](https://pursuing-coding.github.io/sql-learn/#window-rank) | 取出每个班成绩前两名 | 查询校验 |
| 24 | [累计汇总窗口](https://pursuing-coding.github.io/sql-learn/#window-running) | 统计每日考试人次与累计人次 | 查询校验 |
| 25 | [跨行对比 LAG / LEAD](https://pursuing-coding.github.io/sql-learn/#window-lag) | 计算学生每次考试的进步幅度 | 查询校验 |
| 26 | [递归层级查询](https://pursuing-coding.github.io/sql-learn/#recursive-cte) | 计算每位教师的组织层级 | 查询校验 |
| 27 | [新增与更新数据](https://pursuing-coding.github.io/sql-learn/#dml-write) | 新增课程并调整设计课学分 | 写库沙箱 |
| 28 | [安全删除数据](https://pursuing-coding.github.io/sql-learn/#dml-delete) | 清理无人选修的课程 | 写库沙箱 |
| 29 | [建表与约束](https://pursuing-coding.github.io/sql-learn/#ddl-schema) | 创建奖学金表并加上约束 | 写库沙箱 |
| 30 | [事务与回滚](https://pursuing-coding.github.io/sql-learn/#transaction) | 回滚误操作并提交正确的加分 | 写库沙箱 |
| 31 | [索引与执行计划](https://pursuing-coding.github.io/sql-learn/#index-explain) | 为高频查询建立联合索引 | 执行计划 |
| 32 | [避免索引失效](https://pursuing-coding.github.io/sql-learn/#index-sargable) | 改写日期条件让索引生效 | 索引改写 |

</details>

## 编辑器快捷键一览

| 快捷键 / 交互 | 功能说明 |
| --- | --- |
| `⌘↵` / `Ctrl+↵` | 运行查询（若编辑器内选中文本，仅执行当前选中 SQL 片段） |
| `⇧⌘↵` / `Ctrl+⇧+↵` | 检查答案（在自由演练场模式下直接运行 `EXPLAIN QUERY PLAN` 查看计划） |
| `Ctrl+Space` 或输入 `alias.` | 唤起上下文智能补全（结合 `FROM` / `JOIN` 别名、CTE 与 SQL 函数） |
| `⇧⌥F` / `Ctrl+Shift+F` | 规范化排版格式化当前 SQL |
| `⌘/` / `Ctrl+/` | 批量切换当前行或选区注释（`--`） |
| `Tab` / `⇧Tab` | 单行或选区缩进 / 反缩进 |
| `Alt+↑` / `Alt+↓` | 上下移动当前行或选中代码块 |
| `Alt+←` / `Alt+→` | 切换上一课 / 下一课 |
| `Esc` | 关闭补全浮层、工具菜单、速查弹窗或退出专注模式 |
| 点击输入区列名表头 | 在编辑器当前光标位置直接插入对应字段名 |

## 零构建分层架构与目录说明

项目采用「零构建纯静态分层架构」，运行时文件平铺于仓库根目录，同时支持本地直出预览与 `pursuing-coding.github.io/preview.sh` 联合大厅挂载：

| 文件 / 目录 | 职责说明 |
| --- | --- |
| [index.html](index.html) | Apple 风格三栏工作台骨架、课节跳转条、语法速查弹窗与 `···` 工具菜单 |
| [course.css](course.css) | 浅/深色主题令牌、桌面三栏/移动端响应式布局、细滚动条与差异高亮样式 |
| [course.js](course.js) | 工作台控制器：课节路由、进度持久化、Worker 预热轮转、差异对比与演练场模式 |
| [sql-editor.js](sql-editor.js) / [sql-editor.css](sql-editor.css) | 零依赖 SQL 编辑器：4 级语义着色、上下文补全、`formatSql` 与原生撤销栈 |
| [data.js](data.js) | 5 张表结构定义、双数据集（Group 1 / Group 2）与外键元数据 |
| [lessons.js](lessons.js) | 32 节课程定义、讲解、正反写法对照、常见误区、思考问答、方言说明与校验规则 |
| [query-worker.js](query-worker.js) | Web Worker 沙箱执行器：双数据集判题、隔离写库、约束验证与 `EXPLAIN QUERY PLAN` |
| [sql-kit.js](sql-kit.js) | 纯 JS CRC32 + ZIP 打包器，导出 `.sql` 脚本与离线 `sql-practice-kit.zip` 实战包 |
| [vendor/sql.js-1.17.0/](vendor/sql.js-1.17.0/) | 本地 SQLite 3.54.1 WebAssembly 运行时与许可协议文件 |
| [scripts/sync-version.cjs](scripts/sync-version.cjs) | 静态资源 SHA-256 缓存指纹同步与校验脚本 |
| [tests/sql-course.test.cjs](tests/sql-course.test.cjs) | 19 项自动化单元测试（覆盖 32 课正反判题、沙箱隔离、计划校验、ZIP 打包与编辑器引擎） |
| [.github/workflows/pages.yml](.github/workflows/pages.yml) | GitHub Actions 自动校验并打包 `_site/` 发布至 GitHub Pages |

## 本地开发、校验与部署

项目无需任何打包或安装第三方 npm 依赖（仅使用 Node.js 20+ 与 Python 3 内置工具）：

```sh
# 1. 克隆仓库并进入目录
git clone https://github.com/pursuing-coding/sql-learn.git
cd sql-learn

# 2. 启动本地静态预览服务器 (http://127.0.0.1:49385/)
npm run dev

# 3. 修改 CSS/JS 后刷新 index.html 中的 ?v= 静态缓存指纹
npm run sync-version

# 4. 运行完整校验（缓存指纹一致性 + JS 语法检查 + 19 项单元测试）
npm run verify
```

### 新增数据表或课节指南

1. **补充数据模型**：如引入新表，请在 [data.js](data.js) 同时完善 `tables[name].rows`（第一组数据）与 `alternateRows[name]`（第二组数据），并在 `tableRelations` 中补充外键关联。
2. **编写课节配置**：在 [lessons.js](lessons.js) 中新增课节对象，确保示例 `example` 不直接通过判题、标准答案 `solution` 在两组数据集上均可稳定通过，且对照写法 `comparison.sql` 能与 `example` 形成清晰教学对比。
3. **验证与同步**：运行 `npm run sync-version && npm run verify`，19 项自动化测试会自动核对全量课节的示例、答案与版本指纹。

### 自动部署说明

每次推送至 `main` 分支后，[GitHub Actions 工作流](.github/workflows/pages.yml)会自动运行 `npm run verify` 与样式回归检查，并将根目录纯静态运行时文件及 `vendor/` 打包上传发布至 [GitHub Pages](https://pursuing-coding.github.io/sql-learn/)。

## 致谢

- SQLite 引擎基于开源项目 [sql.js](https://github.com/sql-js/sql.js)（`v1.17.0`，内置 SQLite `3.54.1` WebAssembly），相关许可声明保留在 `vendor/sql.js-1.17.0/` 目录中。
