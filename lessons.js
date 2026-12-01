/**
 * lessons.js — 32 节从零到精通 SQL 课节定义（7 个章节：基础查询、函数、聚合、联表、CTE/窗口、写入/事务、索引优化）。
 * 每课声明 mode、关联表 tables、教学讲解、正反对照、常见误区、标准答案与约束/计划校验规则。
 */
"use strict";

const lessons = [
  // 第一章：基础查询
  {
    id: "select", title: "选择列", tables: ["students", "classes"],
    concept: "SELECT 选择要显示的列，FROM 指定数据表。用英文逗号分隔列名，结果按列名的书写顺序显示。",
    heading: "取出学生的姓名和城市",
    startNote: "起始查询只选了姓名。试着在 name 后用英文逗号接上城市的列名。",
    example: "SELECT name, score\nFROM students;",
    comparison: {
      label: "全部列", sql: "SELECT * FROM students;",
      note: "每名学生有五个字段，先看看姓名和成绩各在哪一列。", exampleLabel: "选择两列"
    },
    exampleNote: "学生仍有八人，结果只保留姓名和成绩两列。",
    pitfall: "SELECT 后面各列的顺序就是结果表的列顺序。",
    task: "从 students 表中依次返回 name 和 city，保留全部学生。",
    hint: "students 表中的 city 保存城市名。把它放到 name 后面，两列之间用英文逗号隔开。",
    starter: "SELECT name\nFROM students;", solution: "SELECT name, city\nFROM students;"
  },
  {
    id: "where", title: "筛选行", tables: ["students"],
    concept: "WHERE 让满足条件的行进入结果。数字可用 =、>、>= 等运算符比较。文本需要放在英文单引号里。",
    heading: "找出成绩达标的学生",
    startNote: "这段查询会列出所有学生。试着在表名后加一个筛选条件。",
    example: "SELECT name, city FROM students\nWHERE city = '杭州';",
    comparison: {
      label: "全部学生", sql: "SELECT name, city FROM students;",
      note: "八名学生来自四座城市。找出城市为杭州的三行。", exampleLabel: "只看杭州"
    },
    exampleNote: "只留下了杭州的三名学生。切换两种写法时，结果的列保持一致。",
    pitfall: "如果写成 score > 80，恰好 80 分的学生会被漏掉，即使当前表里没有这个分数。",
    question: "先想一想：把 `WHERE city = '杭州'` 写成 `WHERE city = 杭州`（不加单引号）会发生什么？",
    answer: "数据库会把 `杭州` 当成列名去表里找，立刻报错 `no such column`。只要是文本字面量，就必须放进英文单引号里。",
    task: "查询成绩达到 80 分的学生，依次返回 name、score。成绩恰好为 80 分也应计入。",
    hint: "达到 80 分可以写成 score >= 80。",
    starter: "SELECT name, score\nFROM students;",
    solution: "SELECT name, score FROM students\nWHERE score >= 80;"
  },
  {
    id: "conditions", title: "组合条件", tables: ["students"],
    concept: "AND 要求两边的条件同时成立。OR 只要求其中一个成立。组合使用时，可以用括号明确哪些条件放在一起判断。",
    heading: "同时限定城市和成绩",
    startNote: "先扩充城市条件，再给这两座城市一起加上分数要求。",
    example: "SELECT name, score FROM students\nWHERE city = '苏州' AND score >= 90;",
    comparison: {
      label: "只看城市", sql: "SELECT name, score FROM students WHERE city = '苏州';",
      note: "两名学生都来自苏州，其中一人的成绩低于 90 分。", exampleLabel: "再筛成绩"
    },
    exampleNote: "苏州的两人中，只有李可同时达到 90 分。",
    pitfall: "AND 会先于 OR 计算。用括号把两个城市放在同一个条件里。",
    question: "先想一想：如果不写括号，直接写成 `city = '杭州' OR city = '苏州' AND score >= 80`，结果会怎样？",
    answer: "因为 AND 优先级更高，它等价于 `city = '杭州' OR (city = '苏州' AND score >= 80)`。杭州成绩低于 80 分的陈悦也会被错误选出来。",
    task: "查询来自杭州或苏州、且成绩达到 80 分的学生。只返回 name。",
    hint: "先用括号把两个城市的 OR 条件合在一起，再用 AND 连接成绩条件。",
    starter: "SELECT name\nFROM students\nWHERE city = '杭州';",
    solution: "SELECT name FROM students\nWHERE (city = '杭州' OR city = '苏州')\n  AND score >= 80;"
  },
  {
    id: "distinct", title: "去除重复值", tables: ["students"],
    concept: "SELECT DISTINCT 合并所选列完全相同的结果行。选一列时，每种值只出现一次。",
    heading: "列出学生来自哪些城市",
    startNote: "先观察 city 这一列，再让相同的城市只出现一次。",
    example: "SELECT DISTINCT class_id FROM students;",
    comparison: {
      label: "保留重复", sql: "SELECT class_id FROM students;",
      note: "班级编号会重复，同班每名学生各占一行。", exampleLabel: "去重"
    },
    exampleNote: "八名学生分布在三个班里，所以示例只返回三行。",
    pitfall: "DISTINCT 作用于整行。多选一列 name，同一座城市可能再次出现。",
    task: "查询学生来自哪些城市。只返回 city，每座城市出现一次。",
    hint: "在 SELECT 与 city 之间加 DISTINCT。",
    starter: "SELECT city\nFROM students;",
    solution: "SELECT DISTINCT city FROM students;"
  },
  {
    id: "sort", title: "排序与限量", tables: ["students"],
    concept: "ORDER BY 决定结果顺序。ASC 是升序，DESC 是降序。第一列相同时，按下一列继续比较。LIMIT 限制返回的行数。",
    heading: "找出成绩最高的三名学生",
    startNote: "先决定同分时谁排在前面，最后限制结果行数。",
    starter: "SELECT name, score\nFROM students\nORDER BY score DESC;",
    example: "SELECT id, name FROM students\nORDER BY id ASC LIMIT 2;",
    comparison: {
      label: "全部名次", sql: "SELECT id, name FROM students ORDER BY id ASC;",
      note: "学号从小到大排列，八名学生都在结果里。", exampleLabel: "只取前两名"
    },
    exampleNote: "排序方式相同，LIMIT 2 只保留排在最前的两人。",
    pitfall: "多人同分时，第二个排序字段决定谁排在前面。LIMIT 应放在排序之后。",
    dialect: "SQLite 降序时 NULL 默认排在最后；PostgreSQL 降序时 NULL 默认排在最前（可用 NULLS LAST 显式指定）。",
    task: "取成绩最高的三名学生，依次返回 name、score。按成绩降序，同分时学号小的在前。",
    hint: "排序写成 `ORDER BY score DESC, id ASC`，然后用 `LIMIT 3`。",
    ordered: true, solution: "SELECT name, score FROM students\nORDER BY score DESC, id ASC\nLIMIT 3;"
  },
  {
    id: "null", title: "查找空值", tables: ["students"],
    concept: "NULL 表示尚无记录的值，例如还未录入的成绩。用 IS NULL 找出空值，用 IS NOT NULL 找出已有值。",
    heading: "找出还没有成绩的学生",
    startNote: "从已有的学号和姓名出发，用成绩这一列筛选。",
    starter: "SELECT id, name\nFROM students;",
    example: "SELECT name, score FROM students\nWHERE score IS NOT NULL;",
    comparison: {
      label: "含空成绩", sql: "SELECT name, score FROM students;",
      note: "王林的成绩是 NULL。观察加上条件以后，这一行是否还在。", exampleLabel: "排除空值"
    },
    exampleNote: "示例只显示已录入成绩的七名学生。对照原表，看看谁被排除了。",
    pitfall: "空值和零分是两种情况。用 score = 0 找不到尚未录入成绩的学生。",
    question: "先想一想：在第一组数据里执行 `WHERE score != 80`，成绩为 NULL 的王林会被查出来吗？",
    answer: "不会。NULL 表示未知，NULL != 80 的比较结果是 UNKNOWN，在 WHERE 中既不算真也不算假，所以 NULL 行同样会被过滤掉。",
    dialect: "各主流数据库均使用 `IS NULL` / `IS NOT NULL`；标准 SQL 中 NULL 与任何值做 = 或 != 比较都会得到 UNKNOWN（在 WHERE 中视为不匹配）。",
    task: "找出还未录入成绩的学生，依次返回 id、name。",
    hint: "在 WHERE 后写 `score IS NULL`。写成 `score = NULL` 不会匹配任何行。",
    solution: "SELECT id, name FROM students\nWHERE score IS NULL;"
  },

  // 第二章：表达式与函数
  {
    id: "in-like", title: "范围与模糊匹配", tables: ["students", "courses"],
    concept: "IN 判断值是否落在给定集合中，`BETWEEN a AND b` 匹配闭区间（含两端 `a` 与 `b`）。LIKE 配合 %（任意多字符）和 _（单个字符）做文本模糊匹配。",
    heading: "用集合与区间筛选学生",
    startNote: "起始查询列出了姓名、城市和成绩。用 IN 限定城市，用 BETWEEN 限定分数区间。",
    starter: "SELECT name, city, score\nFROM students;",
    example: "SELECT id, name FROM courses\nWHERE name LIKE '%数据%';",
    comparison: {
      label: "全部课程", sql: "SELECT id, name FROM courses;",
      note: "课程表里有五门课，看看名称里带「数据」二字的有哪些。", exampleLabel: "模糊匹配"
    },
    exampleNote: "LIKE '%数据%' 匹配名称中任意位置包含「数据」的课程。",
    pitfall: "BETWEEN 80 AND 90 包含 80 和 90 两端。此外，若 NOT IN 右侧集合含 NULL，整条条件会返回空结果。",
    question: "先想一想：为什么 `WHERE score NOT IN (80, NULL)` 会返回 0 行？",
    answer: "因为 `NOT IN (80, NULL)` 等价于 `score != 80 AND score != NULL`。由于 `score != NULL` 结果永远是 UNKNOWN，整条 AND 条件无法为真，因此一行都匹配不到。",
    dialect: "SQLite 的 LIKE 对 ASCII 字母默认不区分大小写；PostgreSQL 区分大小写，不区分大小写时使用 ILIKE。",
    task: "从 students 表查询来自杭州或苏州，且成绩在 80 到 90 分之间（含 80 与 90）的学生。依次返回 name、city、score。",
    hint: "WHERE 条件可写成 `city IN ('杭州', '苏州') AND score BETWEEN 80 AND 90`。",
    solution: "SELECT name, city, score FROM students\nWHERE city IN ('杭州', '苏州')\n  AND score BETWEEN 80 AND 90;"
  },
  {
    id: "case-when", title: "条件分支", tables: ["students"],
    concept: "`CASE WHEN ... THEN ... ELSE ... END` 可根据条件生成新列，或放进 SUM() 里实现按条件计数。",
    heading: "按成绩划分评价等级",
    startNote: "先排除了空成绩，现在在 SELECT 中补上一列等级判断。",
    starter: "SELECT name, score\nFROM students\nWHERE score IS NOT NULL;",
    example: "SELECT SUM(CASE WHEN score >= 90 THEN 1 ELSE 0 END) AS 高分人数\nFROM students;",
    comparison: {
      label: "逐人成绩", sql: "SELECT name, score FROM students;",
      note: "先看每位学生的原始成绩，再数一数 90 分以上有多少人。", exampleLabel: "条件计数"
    },
    exampleNote: "CASE WHEN 给 90 分以上的行记 1、其余记 0，再用 SUM 相加就得到高分人数。",
    pitfall: "CASE 会按从上到下的顺序匹配第一个满足的 WHEN 分支，因此应把更严格的阈值 >= 90 写在 >= 80 前面。",
    question: "先想一想：如果把 `WHEN score >= 80 THEN '良好'` 写在 `>= 90` 前面，96 分的学生会得到什么等级？",
    answer: "会得到 '良好'。CASE 在遇到第一个为真的分支后就会立刻停止并返回值，不再继续往下检查 >= 90。",
    task: "查询所有已录入成绩（`score IS NOT NULL`）的学生，依次返回 name、score 和等级。等级规则：>= 90 为 '优秀'，>= 80 为 '良好'，其余为 '待提升'。",
    hint: "使用 `CASE WHEN score >= 90 THEN '优秀' WHEN score >= 80 THEN '良好' ELSE '待提升' END`。",
    solution: "SELECT name, score,\n  CASE\n    WHEN score >= 90 THEN '优秀'\n    WHEN score >= 80 THEN '良好'\n    ELSE '待提升'\n  END AS 等级\nFROM students\nWHERE score IS NOT NULL;"
  },
  {
    id: "coalesce", title: "空值兜底", tables: ["students"],
    concept: "COALESCE(a, b, ...) 返回参数中第一个非 NULL 的值，常用于在展示或运算前给空值补上默认值。",
    heading: "把未录入成绩显示为 0",
    startNote: "当前查询直接返回原成绩，其中会有 NULL。试着用 COALESCE 处理空值。",
    starter: "SELECT name, score\nFROM students;",
    example: "SELECT name, COALESCE(score, 0) + 5 AS 加分后\nFROM students;",
    comparison: {
      label: "直接相加", sql: "SELECT name, score + 5 AS 加分后 FROM students;",
      note: "NULL 加上任何数字结果仍然是 NULL，观察空成绩学生那一行的变化。", exampleLabel: "先兜底再加"
    },
    exampleNote: "先用 COALESCE 把 NULL 转为 0，再加 5 就得到了确定的数值 5。",
    pitfall: "展示时可以用 COALESCE(score, 0)，但计算全班真实平均分时切勿随意补 0，否则会拉低均值。",
    dialect: "COALESCE 是 SQL 标准写法，MySQL、PostgreSQL、SQLite 通用；MySQL/SQLite 也支持两参数的 IFNULL(a, b)。",
    task: "查询全部学生，依次返回 name 和展示成绩。若 score 为 NULL 则返回 0。",
    hint: "第二列写成 COALESCE(score, 0)。",
    solution: "SELECT name, COALESCE(score, 0) AS 展示成绩\nFROM students;"
  },
  {
    id: "string-date", title: "文本与日期处理", tables: ["enrollments"],
    concept: "在 SQLite 中，可用 strftime('%Y-%m', 日期列) 提取年月，用 substr、length、|| 拼接或截取文本。",
    heading: "按月份统计考试人次",
    startNote: "先观察每条选课记录的考试日期和成绩，再按月份分组统计已录入成绩的人次。",
    starter: "SELECT exam_date, grade\nFROM enrollments;",
    example: "SELECT id, strftime('%Y-%m', exam_date) AS 月份\nFROM enrollments;",
    comparison: {
      label: "原始日期", sql: "SELECT id, exam_date FROM enrollments;",
      note: "原始日期精确到天，提取年月后同一个月的记录就可以合并统计。", exampleLabel: "提取年月"
    },
    exampleNote: "strftime('%Y-%m', exam_date) 把 YYYY-MM-DD 规整为 YYYY-MM。",
    pitfall: "统计有成绩人次时要用 COUNT(grade) 跳过缺考或未出分的 NULL，不能用 COUNT(*)。",
    dialect: "日期函数方言差异很大：SQLite 用 strftime('%Y-%m', d)；MySQL 用 DATE_FORMAT(d, '%Y-%m')；PostgreSQL 用 TO_CHAR(d::date, 'YYYY-MM')。",
    ordered: true,
    task: "按考试月份（YYYY-MM）统计 enrollments 表中已录入单科成绩（grade 非空）的人次。依次返回月份、人次，按月份升序排列。",
    hint: "先在 SELECT 和 GROUP BY 中都写 strftime('%Y-%m', exam_date)，再用 COUNT(grade) 统计，最后 ORDER BY 1 ASC。",
    solution: "SELECT strftime('%Y-%m', exam_date) AS 月份,\n  COUNT(grade) AS 人次\nFROM enrollments\nGROUP BY strftime('%Y-%m', exam_date)\nORDER BY 月份 ASC;"
  },

  // 第三章：统计与分组
  {
    id: "aggregate", title: "统计与平均值", tables: ["students"],
    concept: "COUNT(*) 统计行数。COUNT(列) 和 AVG(列) 会跳过 NULL。用 ROUND(数值, 1) 把计算结果四舍五入到一位小数。",
    heading: "计算有成绩的人数和平均分",
    startNote: "先运行看看总人数，再让计数和平均值都只考虑已录入的成绩。",
    starter: "SELECT COUNT(*), AVG(score)\nFROM students;",
    example: "SELECT COUNT(*), ROUND(AVG(score), 1)\nFROM students;",
    comparison: {
      label: "逐人成绩", sql: "SELECT score FROM students;",
      note: "八行里有七个分数和一个空值。数一数参与平均的分数。", exampleLabel: "汇总成绩"
    },
    exampleNote: "示例的第一列统计八条学生记录，平均分只根据七个已录入的成绩计算。",
    pitfall: "把空成绩补成 0 再求平均，会改变分母，算出偏低的平均分。",
    task: "统计已经录入成绩的人数，以及这些学生的平均分。按此顺序返回两个数，平均分四舍五入到一位小数。",
    hint: "用 COUNT(score) 统计有成绩的人数。平均分可以沿用示例中的写法。",
    solution: "SELECT COUNT(score) AS 已录入人数, ROUND(AVG(score), 1) AS 平均分\nFROM students;"
  },
  {
    id: "group", title: "分组统计", tables: ["students"],
    concept: "GROUP BY 把分组列取值相同的行放在一起。配上 COUNT 或 AVG，每一组就能得到自己的统计值。",
    heading: "数一数每个班有多少人",
    startNote: "起始查询列出了每个人的班级编号。试着把同班的行合并统计。",
    starter: "SELECT class_id\nFROM students;",
    example: "SELECT city, COUNT(*) FROM students\nGROUP BY city;",
    comparison: {
      label: "逐人查看", sql: "SELECT city FROM students ORDER BY city;",
      note: "同一座城市的学生排在一起，此时每人仍然占一行。", exampleLabel: "按城市分组"
    },
    exampleNote: "示例每座城市占一行。每组的人数相加，应等于学生总数。",
    pitfall: "COUNT(score) 会漏掉成绩为空的学生。统计班级人数时应数行。",
    question: "先想一想：在第一组数据中，三班的王林成绩为 NULL。按班级分组时，COUNT(*) 和 COUNT(score) 在三班分别返回几？",
    answer: "COUNT(*) 返回 2（包含王林和叶明两个人），而 COUNT(score) 只返回 1（跳过了成绩为 NULL 的王林）。",
    dialect: "SQLite 允许在 SELECT 中写出未参与 GROUP BY 的普通列，但 PostgreSQL 与 MySQL 严格模式（ONLY_FULL_GROUP_BY）会直接报错。",
    task: "按班级统计学生人数。每个有学生的班级返回一行，依次显示 class_id、人数。未录入成绩的学生也算在内。",
    hint: "把示例中的分组列换成 class_id。使用 COUNT(*) 保留所有学生。",
    solution: "SELECT class_id, COUNT(*) AS 人数 FROM students\nGROUP BY class_id;"
  },
  {
    id: "having", title: "筛选分组", tables: ["students"],
    concept: "WHERE 在分组前筛选单条记录，HAVING 在分组后筛选统计结果。",
    heading: "找出至少有两名学生的城市",
    startNote: "先得到各城市的人数，再根据每组的人数做筛选。",
    starter: "SELECT city, COUNT(*)\nFROM students\nGROUP BY city;",
    example: "SELECT class_id, COUNT(*) FROM students\nGROUP BY class_id HAVING COUNT(*) >= 3;",
    comparison: {
      label: "全部分组", sql: "SELECT class_id, COUNT(*) FROM students GROUP BY class_id;",
      note: "三个班的人数依次是 3、3、2。观察加上人数条件后留下哪些班。", exampleLabel: "筛选分组"
    },
    exampleNote: "三班有两人。加上 HAVING 后，只剩人数至少为三的班级。",
    pitfall: "在 WHERE 中写 COUNT(*) 会出错，要等分组完成后才能筛选人数。",
    task: "统计每座城市有几名学生，只列出人数至少为 2 的城市。依次返回 city、人数。",
    hint: "按 city 分组，再写 `HAVING COUNT(*) >= 2`。",
    solution: "SELECT city, COUNT(*) AS 人数 FROM students\nGROUP BY city\nHAVING COUNT(*) >= 2;"
  },

  // 第四章：多表与集合
  {
    id: "join", title: "连接两张表", tables: ["students", "classes"],
    concept: "JOIN 根据 ON 后面的条件匹配两张表的行。表名后可取短名，s.class_id 表示学生表的班级编号。",
    heading: "把学生姓名和班名放在一起",
    startNote: "学生表只有班级编号。查看班级表，找到编号对应的班名。",
    starter: "SELECT name, class_id\nFROM students;",
    example: "SELECT s.id, c.title\nFROM students AS s\nJOIN classes AS c ON s.class_id = c.id;",
    comparison: {
      label: "连接前", sql: "SELECT id, class_id FROM students;",
      note: "这里的 class_id 是班级编号，班名要到 classes 表里查。", exampleLabel: "连接班级"
    },
    exampleNote: "对照两张表，方宁的 class_id 是 1，匹配到的班名是一班。",
    pitfall: "students.id 是学号。连接班级时，要用 students.class_id 对应 classes.id。",
    question: "先想一想：如果在 JOIN 时误写成 `s.id = c.id`，结果会出现什么问题？",
    answer: "会把学号当成班级编号去匹配（例如 1 号学生对应一班、2 号学生对应二班），5 号以后的学生还会因为找不到 5 班而被整个漏掉。",
    task: "列出所有学生的姓名和所在班名。依次返回 students.name、classes.title，每名学生一行。",
    hint: "班级表里存着班名。沿用示例的连接条件，把学号 s.id 换成姓名 s.name。",
    solution: "SELECT s.name, c.title\nFROM students AS s\nJOIN classes AS c ON s.class_id = c.id;"
  },
  {
    id: "left-join", title: "保留未匹配的行", tables: ["classes", "students"],
    concept: "LEFT JOIN 保留左表的每一行。右表没有匹配时，其字段为 NULL。对右表的学号用 COUNT(s.id)，空班的人数就会是 0。",
    heading: "让空班也出现在统计里",
    startNote: "从完整的班级名单出发，再关联学生并计数。",
    starter: "SELECT id, title\nFROM classes;",
    example: "SELECT c.title, s.name\nFROM classes AS c\nLEFT JOIN students AS s ON s.class_id = c.id\nORDER BY c.id DESC, s.id;",
    comparison: {
      label: "JOIN", sql: "SELECT c.title, s.name\nFROM classes AS c\nJOIN students AS s ON s.class_id = c.id\nORDER BY c.id DESC, s.id;",
      note: "四班没有学生，两张表中能匹配的行只涉及前三个班。", exampleLabel: "LEFT JOIN"
    },
    exampleNote: "四班也出现在结果里。它没有匹配的学生，姓名显示为 NULL。",
    pitfall: "外连接为空班保留了一行。COUNT(*) 会把它计为一人，COUNT(s.id) 才会得到 0。",
    question: "先想一想：LEFT JOIN 后，四班对应的那一行里 c.title 是「四班」，s.id 是什么值？",
    answer: "s.id 是 NULL。COUNT(*) 数的是整行所以会算出 1，而 COUNT(s.id) 会自动跳过 NULL，因此准确得到 0。",
    task: "统计每个班的人数，空班也要列出。依次返回班名、人数。",
    hint: "从 classes 开始做 LEFT JOIN，按 c.id、c.title 分组，再数右表的 s.id。",
    solution: "SELECT c.title, COUNT(s.id) AS 人数\nFROM classes AS c\nLEFT JOIN students AS s ON s.class_id = c.id\nGROUP BY c.id, c.title;"
  },
  {
    id: "left-join-filter", title: "ON 与 WHERE 的陷阱", tables: ["students", "enrollments"],
    concept: "LEFT JOIN 中，右表的筛选条件写在 ON 里会先筛选再连接（保留左表无匹配行）；写在 WHERE 里则会过滤掉右表为 NULL 的行，使 LEFT JOIN 退化为内连接。",
    heading: "统计四月以来的考试次数",
    startNote: "先用 LEFT JOIN 保留所有学生，再思考 2026-04-01 及之后的日期条件该写在哪里。",
    starter: "SELECT s.name, COUNT(e.id) AS 次数\nFROM students AS s\nLEFT JOIN enrollments AS e ON e.student_id = s.id\nGROUP BY s.id, s.name;",
    example: "SELECT s.name, COUNT(e.id) AS 三月次数\nFROM students AS s\nLEFT JOIN enrollments AS e\n  ON e.student_id = s.id AND e.exam_date < '2026-04-01'\nGROUP BY s.id, s.name;",
    comparison: {
      label: "写在 WHERE（退化）", sql: "SELECT s.name, COUNT(e.id) AS 三月次数\nFROM students AS s\nLEFT JOIN enrollments AS e ON e.student_id = s.id\nWHERE e.exam_date < '2026-04-01'\nGROUP BY s.id, s.name;",
      note: "条件写在 WHERE 里时，三月没有考过试的学生整行都被过滤掉了。", exampleLabel: "写在 ON"
    },
    exampleNote: "把日期条件挪进 ON 后，所有学生都保留了下来，三月没考试的显示为 0。",
    pitfall: "外连接中只要在 WHERE 里对右表普通列做比较，右表为 NULL 的行就会被淘汰。",
    question: "先想一想：如果只把条件留在 WHERE，什么时候左表无匹配的行才不会丢失？",
    answer: "除非你显式加上 `OR e.id IS NULL`；但把右表过滤条件直接放进 ON 子句更简洁、语义也更不容易出错。",
    task: "统计每位学生在 '2026-04-01' 及之后（`exam_date >= '2026-04-01'`）参加的选课考试次数。所有学生都必须出现，无记录显示 0。依次返回 s.name、次数。",
    hint: "把 `AND e.exam_date >= '2026-04-01'` 写进 LEFT JOIN 的 ON 子句，并用 `COUNT(e.id)` 计数。",
    solution: "SELECT s.name, COUNT(e.id) AS 次数\nFROM students AS s\nLEFT JOIN enrollments AS e\n  ON e.student_id = s.id AND e.exam_date >= '2026-04-01'\nGROUP BY s.id, s.name;"
  },
  {
    id: "multi-join", title: "多表联查与防膨胀", tables: ["classes", "students", "enrollments", "courses"],
    concept: "连表层级增多时，一对多关联会让左表一行被展开成多行。用 COUNT(DISTINCT 列) 可避免同一个实体的重复统计。",
    heading: "统计各班选修的不同课程数",
    startNote: "先联接班级与学生，再继续接上 enrollments 表，并考虑同一门课被同班多人选修时怎么去重。",
    starter: "SELECT c.title, s.name\nFROM classes AS c\nJOIN students AS s ON s.class_id = c.id;",
    example: "SELECT s.city, COUNT(DISTINCT e.course_id) AS 课程数\nFROM students AS s\nJOIN enrollments AS e ON e.student_id = s.id\nGROUP BY s.city;",
    comparison: {
      label: "直接计数（重复）", sql: "SELECT s.city, COUNT(e.course_id) AS 选课人次\nFROM students AS s\nJOIN enrollments AS e ON e.student_id = s.id\nGROUP BY s.city;",
      note: "同一座城市的多个学生如果都选了同一门课，COUNT(e.course_id) 会把这门课数多次。", exampleLabel: "DISTINCT 去重"
    },
    exampleNote: "加上 DISTINCT 后，每个城市只统计选修过的不同课程种类数。",
    pitfall: "多表关联后 COUNT(*) 或 SUM(主表金额) 往往会因为一对多联表被成倍放大，聚合前先确认粒度。",
    question: "先想一想：若对 `classes JOIN students JOIN enrollments` 直接写 `SUM(s.score)`，方宁的 85 分会被加几次？",
    answer: "会被加 3 次！因为方宁在 enrollments 中有 3 条选课记录，联表后方宁这一行被展开成了 3 行，直接 SUM 主表字段会导致严重膨胀。",
    task: "关联 classes、students 和 enrollments 三张表，统计每个有选课记录的班级共选修过多少门不同的课程。依次返回 classes.title、不同课程数。",
    hint: "两次 JOIN 后按 `c.id, c.title` 分组，对课程编号写 `COUNT(DISTINCT e.course_id)`。",
    solution: "SELECT c.title, COUNT(DISTINCT e.course_id) AS 课程数\nFROM classes AS c\nJOIN students AS s ON s.class_id = c.id\nJOIN enrollments AS e ON e.student_id = s.id\nGROUP BY c.id, c.title;"
  },
  {
    id: "self-join", title: "自连接查上下级", tables: ["teachers"],
    concept: "同一张表可以通过起两个不同的别名与自己连接，常用于处理员工与直属上级、分类与父分类等层级数据。",
    heading: "列出教师和他们的直属主管",
    startNote: "teachers 表的 manager_id 指向同一张表的 id。给表起 `t` 和 `m` 两个别名再做左连接。",
    starter: "SELECT id, name, manager_id\nFROM teachers;",
    example: "SELECT t.id, t.name, m.name AS 主管\nFROM teachers AS t\nLEFT JOIN teachers AS m ON t.manager_id = m.id;",
    comparison: {
      label: "用 JOIN", sql: "SELECT t.id, t.name, m.name AS 主管\nFROM teachers AS t\nJOIN teachers AS m ON t.manager_id = m.id;",
      note: "顶层负责人的 manager_id 是 NULL，用普通 JOIN 会把他漏掉。", exampleLabel: "用 LEFT JOIN"
    },
    exampleNote: "改用 LEFT JOIN 后，顶层负责人也会完整出现在名单中，其主管列显示为 NULL。",
    pitfall: "自连接必须为左右两侧的同一张表分别指定不同别名，否则数据库无法分辨列名属于哪一侧。",
    task: "查询所有教师的姓名及其直属主管姓名，没有主管的顶层教师也要列出（主管姓名为 NULL）。依次返回教师姓名、主管姓名。",
    hint: "把 `teachers AS t` 左连接 `teachers AS m`，条件为 `t.manager_id = m.id`。",
    solution: "SELECT t.name AS 教师, m.name AS 主管\nFROM teachers AS t\nLEFT JOIN teachers AS m ON t.manager_id = m.id;"
  },
  {
    id: "subquery", title: "使用子查询", tables: ["students"],
    concept: "把查询放在括号里，就能在外层查询中使用它的结果。子查询只返回一个数时，可以直接把这个数放进比较条件。",
    heading: "找出高于平均分的学生",
    startNote: "先求出全体学生的平均分，再把这个数用作筛选条件。",
    starter: "SELECT AVG(score)\nFROM students;",
    example: "SELECT name FROM students\nWHERE score = (SELECT MAX(score) FROM students);",
    comparison: {
      label: "内层查询", sql: "SELECT MAX(score) FROM students;",
      note: "内层查询得到最高分。外层查询用这个值查找对应的学生。", exampleLabel: "完整查询"
    },
    exampleNote: "先单独运行括号内的查询，再看外层查询怎样用得到的最高分选出学生。",
    pitfall: "比较平均值时保留原有精度。提前四舍五入可能改变临界分数的判断。",
    task: "查询成绩高于全体已录入成绩平均分的学生。依次返回 name、score，比较时使用未经四舍五入的平均分。",
    hint: "内层查询用 AVG(score) 算平均分，外层用 score > (...) 筛选。",
    solution: "SELECT name, score FROM students\nWHERE score > (SELECT AVG(score) FROM students);"
  },
  {
    id: "not-exists", title: "存在性判断 EXISTS", tables: ["students", "enrollments"],
    concept: "EXISTS 与 NOT EXISTS 检查相关子查询是否能找到至少一行匹配记录。它只关心「有没有」，找到一行即可提前停止。",
    heading: "找出还没有选修任何课程的学生",
    startNote: "从 students 出发，检查 enrollments 里是否存在 student_id 等于 s.id 的记录。",
    starter: "SELECT s.id, s.name\nFROM students AS s;",
    example: "SELECT c.id, c.name\nFROM courses AS c\nWHERE NOT EXISTS (\n  SELECT 1 FROM enrollments AS e WHERE e.course_id = c.id\n);",
    comparison: {
      label: "已有选课", sql: "SELECT c.id, c.name FROM courses AS c\nWHERE EXISTS (\n  SELECT 1 FROM enrollments AS e WHERE e.course_id = c.id\n);",
      note: "EXISTS 筛出了已经有人选的课程；NOT EXISTS 则找出无人选修的课程。", exampleLabel: "无人选修"
    },
    exampleNote: "NOT EXISTS 把没有任何选课记录的那门课程准确找了出来。",
    pitfall: "在排查「不存在」时，NOT EXISTS 比 NOT IN 更稳妥：只要子查询列可能包含 NULL，NOT IN 就会整句返回 0 行。",
    question: "先想一想：为什么子查询里哪怕只写 `SELECT 1 FROM enrollments ...`，EXISTS 也能正常工作？",
    answer: "EXISTS 只检查子查询是否能匹配到至少一行记录，并不关心 SELECT 后面写的是什么字段，因此习惯写成 `SELECT 1`。",
    task: "找出在 enrollments 表中没有任何选课记录的学生，依次返回 id、name。",
    hint: "用 `WHERE NOT EXISTS (SELECT 1 FROM enrollments AS e WHERE e.student_id = s.id)`。",
    solution: "SELECT s.id, s.name\nFROM students AS s\nWHERE NOT EXISTS (\n  SELECT 1 FROM enrollments AS e WHERE e.student_id = s.id\n);"
  },
  {
    id: "union", title: "合并结果集 UNION", tables: ["students", "teachers"],
    concept: "UNION 和 UNION ALL 把上下两段列数相同的查询结果纵向合并。UNION 会自动去重，UNION ALL 保留所有行且性能更好。",
    heading: "合并学生与教师名单",
    startNote: "先分别写出学生和教师的查询，再用 UNION ALL 把两份结果拼在一起。",
    starter: "SELECT name, '学生' AS 身份\nFROM students;",
    example: "SELECT city AS 地点 FROM students\nUNION ALL\nSELECT department AS 地点 FROM teachers;",
    comparison: {
      label: "UNION 去重", sql: "SELECT city AS 地点 FROM students\nUNION\nSELECT department AS 地点 FROM teachers;",
      note: "UNION 会合并重复的地点名称，只留下不同的值。", exampleLabel: "UNION ALL 保留全部"
    },
    exampleNote: "UNION ALL 不做去重开销，完整保留来自两张表的全部 14 行。",
    pitfall: "上下两段查询的列数必须相等，且最终结果表的列名由第一段 SELECT 决定。",
    task: "合并 students 与 teachers 两张表的全部人员，依次返回 name 和身份（学生记为 '学生'，教师记为 '教师'），使用 UNION ALL 保留所有行。",
    hint: "第一段写 `SELECT name, '学生' AS 身份 FROM students`，第二段用 UNION ALL 连接教师表并标注 `'教师'`。",
    solution: "SELECT name, '学生' AS 身份 FROM students\nUNION ALL\nSELECT name, '教师' AS 身份 FROM teachers;"
  },

  // 第五章：CTE 与窗口函数
  {
    id: "cte", title: "公用表表达式 CTE", tables: ["students", "enrollments", "classes"],
    concept: "WITH 名称 AS (...) 先把中间统计结果命名成一张临时表，让多步查询像流水线一样自上而下阅读，避免层层嵌套子查询。",
    heading: "找出单科均分优秀的学员及班级",
    startNote: "先用 CTE 按 student_id 算好单科平均分，再把结果和学生表、班级表连起来。",
    starter: "SELECT student_id, ROUND(AVG(grade), 1) AS 平均分\nFROM enrollments\nGROUP BY student_id;",
    example: "WITH course_stats AS (\n  SELECT course_id, COUNT(grade) AS 人次\n  FROM enrollments\n  GROUP BY course_id\n)\nSELECT c.name, cs.人次\nFROM courses AS c\nJOIN course_stats AS cs ON cs.course_id = c.id;",
    comparison: {
      label: "无 CTE（先分组）", sql: "SELECT course_id, COUNT(grade) AS 人次\nFROM enrollments\nGROUP BY course_id;",
      note: "直接分组只能看到课程编号，把这段包装成 CTE 后就能轻松接回课程名。", exampleLabel: "CTE 接回名称"
    },
    exampleNote: "CTE 把复杂的分组步骤隔离开来，外层只负责清晰地关联和展示。",
    pitfall: "当一个字段有 NULL 时，HAVING 或外层筛选的均分依赖 AVG(grade) 自动跳过空值。",
    question: "先想一想：在 `WITH avg_scores AS (...)` 中定义好单科均分后，同一个查询里还能再被下游多个 JOIN 复用吗？",
    answer: "可以。在一次查询语句里，CTE 定义的临时结果集可以被后续主查询和其他后面的 CTE 像普通表一样多次引用。",
    task: "先在 CTE 中按 student_id 统计 enrollments 表已录入成绩的平均值（ROUND(AVG(grade), 1)），再关联 students 和 classes，筛选单科平均分 >= 88 的学生。依次返回学生姓名、班名、单科平均分。",
    hint: "在 `WITH avg_scores AS (...)` 中计算 `ROUND(AVG(grade), 1) AS avg_grade`，外层 `JOIN students` 与 `classes` 并加 `WHERE a.avg_grade >= 88`。",
    solution: "WITH avg_scores AS (\n  SELECT student_id, ROUND(AVG(grade), 1) AS 单科均分\n  FROM enrollments\n  GROUP BY student_id\n)\nSELECT s.name, c.title, a.单科均分\nFROM avg_scores AS a\nJOIN students AS s ON s.id = a.student_id\nJOIN classes AS c ON c.id = s.class_id\nWHERE a.单科均分 >= 88;"
  },
  {
    id: "window-rank", title: "窗口排名与分组前 N", tables: ["students", "classes"],
    concept: "窗口函数用 `OVER (PARTITION BY 分组列 ORDER BY 排序列)` 在保留明细行的同时计算名次。ROW_NUMBER() 生成 1, 2, 3... 连续不重号的名次，包进 CTE 后即可筛选每组前 N 名。",
    heading: "取出每个班成绩前两名",
    startNote: "先在 CTE 里按 class_id 分组计算班内名次，外层再筛选名次 <= 2。",
    starter: "SELECT class_id, name, score,\n  ROW_NUMBER() OVER (\n    PARTITION BY class_id ORDER BY score DESC, id ASC\n  ) AS 名次\nFROM students\nWHERE score IS NOT NULL;",
    example: "SELECT name, score,\n  ROW_NUMBER() OVER (ORDER BY score DESC, id ASC) AS 总名次\nFROM students\nWHERE score IS NOT NULL;",
    comparison: {
      label: "RANK 并列跳号", sql: "SELECT name, score,\n  RANK() OVER (ORDER BY score DESC) AS 总名次\nFROM students\nWHERE score IS NOT NULL;",
      note: "RANK 遇到相同分数会给出相同名次并跳过下一名；ROW_NUMBER 则严格排出唯一顺位。", exampleLabel: "ROW_NUMBER 唯一顺位"
    },
    exampleNote: "用 ROW_NUMBER() 并加上 id ASC 打破同分，可以确保每组前 N 名行数可控。",
    pitfall: "窗口函数不能直接写在 WHERE 里，必须先在子查询或 CTE 中算出名次，再在外层用 WHERE 筛选。",
    question: "先想一想：SQL 中为什么不能写 `WHERE ROW_NUMBER() OVER (...) <= 2`？",
    answer: "因为 SQL 的执行顺序是先执行 FROM、WHERE、GROUP BY，之后才计算 SELECT 里的窗口函数；WHERE 执行时名次还没有算出来。",
    ordered: true,
    task: "过滤掉 `score IS NULL` 的学生后，使用 ROW_NUMBER() 按 class_id 分区（同分按 `s.id ASC`）选出每个班成绩前 2 名的学生。依次返回 classes.title、students.name、students.score、班内名次，按班级编号 `c.id ASC`、名次 ASC 排序。",
    hint: "把起始查询加上 classes 联表放进 CTE，外层写 `WHERE 名次 <= 2 ORDER BY class_id ASC, 名次 ASC`。",
    solution: "WITH ranked AS (\n  SELECT c.id AS class_id, c.title, s.name, s.score,\n    ROW_NUMBER() OVER (\n      PARTITION BY s.class_id ORDER BY s.score DESC, s.id ASC\n    ) AS 名次\n  FROM students AS s\n  JOIN classes AS c ON c.id = s.class_id\n  WHERE s.score IS NOT NULL\n)\nSELECT title, name, score, 名次\nFROM ranked\nWHERE 名次 <= 2\nORDER BY class_id ASC, 名次 ASC;"
  },
  {
    id: "window-running", title: "累计汇总窗口", tables: ["enrollments"],
    concept: "`SUM(指标) OVER (ORDER BY 时间列)` 默认从第一行累加到当前行，不需要先把明细折叠成一行，常用于计算时间序列的累计总和。",
    heading: "统计每日考试人次与累计人次",
    startNote: "先按 exam_date 分组算出每日有成绩的人次，再对这个汇总结果做累计求和。",
    starter: "SELECT exam_date, COUNT(grade) AS 当日人次\nFROM enrollments\nGROUP BY exam_date\nHAVING COUNT(grade) > 0\nORDER BY exam_date ASC;",
    example: "SELECT id, exam_date, grade,\n  SUM(grade) OVER (ORDER BY exam_date ASC, id ASC) AS 累计总分\nFROM enrollments\nWHERE grade IS NOT NULL;",
    comparison: {
      label: "普通总分", sql: "SELECT SUM(grade) AS 全部总分\nFROM enrollments\nWHERE grade IS NOT NULL;",
      note: "普通 SUM 把所有行压成唯一一个总数，无法看到随时间增长的过程。", exampleLabel: "滚动累计"
    },
    exampleNote: "加上 OVER (ORDER BY ...) 后，每一行都会保留并附带截止到当前行的累计总和。",
    pitfall: "若同一天有多条记录，ORDER BY 只写日期时相同日期的行会被当作同一组同时累加；先按日分组汇总后再累计最稳妥。",
    ordered: true,
    task: "统计每个有已录入成绩的考试日期（`HAVING COUNT(grade) > 0`）的当日有成绩人次，以及按日期升序的累计人次。依次返回 exam_date、当日人次、累计人次，按 exam_date 升序排列。",
    hint: "把起始查询放进 daily CTE，外层写 `SELECT exam_date, 当日人次, SUM(当日人次) OVER (ORDER BY exam_date ASC) AS 累计人次 FROM daily ORDER BY exam_date ASC`。",
    solution: "WITH daily AS (\n  SELECT exam_date, COUNT(grade) AS 当日人次\n  FROM enrollments\n  GROUP BY exam_date\n  HAVING COUNT(grade) > 0\n)\nSELECT exam_date, 当日人次,\n  SUM(当日人次) OVER (ORDER BY exam_date ASC) AS 累计人次\nFROM daily\nORDER BY exam_date ASC;"
  },
  {
    id: "window-lag", title: "跨行对比 LAG / LEAD", tables: ["students", "enrollments"],
    concept: "`LAG(列) OVER (PARTITION BY ... ORDER BY ...)` 读取同一组内的上一行数值，LEAD 读取下一行，非常适合计算成绩变化、环比和留存。",
    heading: "计算学生每次考试的进步幅度",
    startNote: "按 student_id 分区并按考试日期排序，用当前 grade 减去上一次的 grade。",
    starter: "SELECT s.name, e.exam_date, e.grade\nFROM enrollments AS e\nJOIN students AS s ON s.id = e.student_id\nWHERE e.grade IS NOT NULL\nORDER BY e.student_id ASC, e.exam_date ASC, e.id ASC;",
    example: "SELECT e.student_id, e.exam_date, e.grade,\n  LAG(e.grade) OVER (\n    PARTITION BY e.student_id ORDER BY e.exam_date ASC, e.id ASC\n  ) AS 上次成绩\nFROM enrollments AS e\nWHERE e.grade IS NOT NULL\nORDER BY e.student_id ASC, e.exam_date ASC, e.id ASC;",
    comparison: {
      label: "仅看当次", sql: "SELECT e.student_id, e.exam_date, e.grade\nFROM enrollments AS e\nWHERE e.grade IS NOT NULL\nORDER BY e.student_id ASC, e.exam_date ASC, e.id ASC;",
      note: "每条成绩孤立存在，无法直接看出比上一次涨了还是跌了。", exampleLabel: "取上一行"
    },
    exampleNote: "LAG 把同一位学生的上一次成绩拉到了同一行，第一场考试没有上一次所以自然为 NULL。",
    pitfall: "别漏掉 `PARTITION BY e.student_id`，否则第一位同学的最后一次成绩会串到下一位同学身上。",
    ordered: true,
    task: "对 enrollments 中 `grade IS NOT NULL` 的记录，按学生分区并按 `exam_date ASC, e.id ASC` 排序，计算本次成绩减去上次成绩的差值（首次考试差值为 NULL）。依次返回 s.name、e.exam_date、e.grade、分差，按 `e.student_id ASC, e.exam_date ASC, e.id ASC` 排序。",
    hint: "把示例中的 `LAG(...)` 写成 `e.grade - LAG(e.grade) OVER (PARTITION BY e.student_id ORDER BY e.exam_date ASC, e.id ASC) AS 分差`，并连表 students 取 s.name。",
    solution: "SELECT s.name, e.exam_date, e.grade,\n  e.grade - LAG(e.grade) OVER (\n    PARTITION BY e.student_id ORDER BY e.exam_date ASC, e.id ASC\n  ) AS 分差\nFROM enrollments AS e\nJOIN students AS s ON s.id = e.student_id\nWHERE e.grade IS NOT NULL\nORDER BY e.student_id ASC, e.exam_date ASC, e.id ASC;"
  },
  {
    id: "recursive-cte", title: "递归层级查询", tables: ["teachers"],
    concept: "WITH RECURSIVE 允许 CTE 引用自身，结构分为「起点（锚点成员）」UNION ALL「递推步骤（递归成员）」，专门用于展开无限层级的组织树或分类树。",
    heading: "计算每位教师的组织层级",
    startNote: "起点是 `manager_id IS NULL` 的最高负责人（层级 1），递归部分每次让下属的层级 = 上级层级 + 1。",
    starter: "SELECT id, name, 1 AS level\nFROM teachers\nWHERE manager_id IS NULL;",
    example: "WITH RECURSIVE tree AS (\n  SELECT id, name, name AS 汇报链\n  FROM teachers\n  WHERE manager_id IS NULL\n  UNION ALL\n  SELECT t.id, t.name, tree.汇报链 || ' > ' || t.name\n  FROM teachers AS t\n  JOIN tree ON t.manager_id = tree.id\n)\nSELECT id, name, 汇报链 FROM tree ORDER BY id ASC;",
    comparison: {
      label: "仅顶层", sql: "SELECT id, name, name AS 汇报链\nFROM teachers\nWHERE manager_id IS NULL;",
      note: "没有递归部分时，查询只拿得到根节点的这一人。", exampleLabel: "逐层展开"
    },
    exampleNote: "递归成员不断顺着 manager_id 向下关联，一直展开到最基层的每位教师。",
    pitfall: "递归成员必须能逐步收敛或有明确终止条件；如果数据里出现环且未做深度限制，递归会一直跑下去直到超时。",
    ordered: true,
    task: "使用 WITH RECURSIVE 从 `manager_id IS NULL`（level = 1）开始逐级展开 teachers 表，计算每位教师的层级（下属比直属上级大 1）。依次返回 id、name、level，按 `level ASC, id ASC` 排序。",
    hint: "递归部分写 `SELECT t.id, t.name, tree.level + 1 FROM teachers AS t JOIN tree ON t.manager_id = tree.id`。",
    solution: "WITH RECURSIVE tree AS (\n  SELECT id, name, 1 AS level\n  FROM teachers\n  WHERE manager_id IS NULL\n  UNION ALL\n  SELECT t.id, t.name, tree.level + 1\n  FROM teachers AS t\n  JOIN tree ON t.manager_id = tree.id\n)\nSELECT id, name, level\nFROM tree\nORDER BY level ASC, id ASC;"
  },

  // 第六章：写入、建表与事务
  {
    id: "dml-write", title: "新增与更新数据", mode: "mutate", tables: ["courses"],
    concept: "INSERT INTO 表名 (列...) VALUES (值...) 插入新行；UPDATE 表名 SET 列 = 新值 WHERE 条件 修改已有行。本课起进入隔离可写沙箱，每次运行或检查都会基于初始数据重新执行你的语句。",
    heading: "新增课程并调整设计课学分",
    startNote: "在沙箱里写出 INSERT 和 UPDATE 语句；注意 UPDATE 必须带 WHERE 条件，否则整张表都会被改写。",
    starter: "-- 请分别写出 INSERT 与 UPDATE 语句\nSELECT id, name, category, credits\nFROM courses\nORDER BY id ASC;",
    example: "INSERT INTO courses (id, name, category, credits)\nVALUES (106, '数据库优化', '数据', 4);",
    comparison: {
      label: "修改前", sql: "SELECT id, name, category, credits\nFROM courses\nORDER BY id ASC;",
      note: "原本的课程列表里还没有 106 号课程。", exampleLabel: "插入新课"
    },
    exampleNote: "沙箱执行 INSERT 后，验证表里多出了第 106 号课程，而真实练习库并未被污染。",
    pitfall: "执行 UPDATE 前建议先用相同的 WHERE 条件 SELECT 一遍，确认只命中了目标行再动手修改。",
    question: "先想一想：如果在 `UPDATE courses SET credits = credits + 1` 时漏写了 WHERE 条件，会发生什么？",
    answer: "整张 courses 表所有课程的学分都会被加 1，而不只是设计类课程。",
    dialect: "需要「存在即更新、否则插入」时，SQLite 与 PostgreSQL 支持 `INSERT ... ON CONFLICT DO UPDATE`；MySQL 对应写法是 ON DUPLICATE KEY UPDATE。",
    verifySql: "SELECT id, name, category, credits FROM courses ORDER BY id ASC;",
    ordered: true,
    task: "在沙箱中完成两项数据变更：1) 向 courses 插入一条新记录 (106, '数据库优化', '数据', 4)；2) 将 category = '设计' 的课程学分（credits）增加 1。",
    hint: "第二条语句写成 `UPDATE courses SET credits = credits + 1 WHERE category = '设计';`。",
    solution: "INSERT INTO courses (id, name, category, credits)\nVALUES (106, '数据库优化', '数据', 4);\nUPDATE courses\nSET credits = credits + 1\nWHERE category = '设计';"
  },
  {
    id: "dml-delete", title: "安全删除数据", mode: "mutate", tables: ["courses", "enrollments"],
    concept: "DELETE FROM 表名 WHERE 条件 删除符合条件的行。若删除条件依赖另一张表，结合 NOT EXISTS 可以精准且通用地筛出未被引用的记录。",
    heading: "清理无人选修的课程",
    startNote: "不要写死某一个课程编号，因为两组数据里无人选修的课程编号并不相同。",
    starter: "SELECT id, name FROM courses ORDER BY id ASC;",
    example: "INSERT INTO courses VALUES (106, '临时测试课', '测试', 1);\nDELETE FROM courses\nWHERE id = 106;",
    comparison: {
      label: "删除前", sql: "INSERT INTO courses VALUES (106, '临时测试课', '测试', 1);",
      note: "先在沙箱加入一条 106 号临时课程，观察删除前共有多少门课。", exampleLabel: "按条件删除"
    },
    exampleNote: "带着 WHERE id = 106 的 DELETE 只精准移除了 106 号测试课，其他课程不受影响。",
    pitfall: "忘了写 WHERE 会清空整张表；把 id = 105 写死在语句里，换到第二组数据就会删错或漏删。",
    task: "从 courses 表中删除在 enrollments 里没有任何选课记录的课程。",
    hint: "使用 `DELETE FROM courses WHERE NOT EXISTS (SELECT 1 FROM enrollments AS e WHERE e.course_id = courses.id);`。",
    verifySql: "SELECT id, name FROM courses ORDER BY id ASC;",
    ordered: true,
    solution: "DELETE FROM courses\nWHERE NOT EXISTS (\n  SELECT 1 FROM enrollments AS e\n  WHERE e.course_id = courses.id\n);"
  },
  {
    id: "ddl-schema", title: "建表与约束", mode: "mutate", tables: ["students"],
    concept: "CREATE TABLE 定义表结构与数据防线：PRIMARY KEY 唯一标识行，NOT NULL 禁止空值，UNIQUE 防止重复，CHECK 限定合法取值范围，REFERENCES 建立外键关联。",
    heading: "创建奖学金表并加上约束",
    startNote: "把下方的建表语句补充完整（含外键、唯一、非空和金额大于 0 约束），保留末尾的测试插入语句一起运行。",
    starter: "CREATE TABLE scholarships (\n  id INTEGER PRIMARY KEY,\n  student_id INTEGER,\n  amount INTEGER\n);\nINSERT INTO scholarships (id, student_id, amount)\nSELECT 1, MIN(id), 1000 FROM students;",
    example: "CREATE TABLE scholarships (\n  id INTEGER PRIMARY KEY,\n  student_id INTEGER NOT NULL UNIQUE\n    REFERENCES students(id),\n  amount INTEGER NOT NULL CHECK (amount > 0)\n);\nINSERT INTO scholarships (id, student_id, amount)\nSELECT 1, MIN(id), 500 FROM students;",
    comparison: {
      label: "仅建表", sql: "CREATE TABLE scholarships (\n  id INTEGER PRIMARY KEY,\n  student_id INTEGER NOT NULL UNIQUE\n    REFERENCES students(id),\n  amount INTEGER NOT NULL CHECK (amount > 0)\n);",
      note: "表刚建好时里面还没有数据行。", exampleLabel: "建表并试插"
    },
    exampleNote: "建表定义好防线后，合法记录可以顺利写入，非法数据则会被数据库直接拦截。",
    pitfall: "SQLite 默认可能关闭外键检查（需 `PRAGMA foreign_keys = ON`，本沙箱已为你自动开启）；设计金额列时也要注意避免使用浮点误差类型。",
    dialect: "MySQL 与 PostgreSQL 通常用 AUTO_INCREMENT 或 `SERIAL` / `IDENTITY` 实现自增主键；表示精确金额在生产库中常用 `DECIMAL(10, 2)` / `NUMERIC(10, 2)`。",
    verifySql: "SELECT id, student_id, amount FROM scholarships ORDER BY id ASC;",
    ordered: true,
    constraintChecks: [
      { sql: "INSERT INTO scholarships (id, student_id, amount) VALUES (2, 9999, 500);", message: "student_id 缺少 REFERENCES students(id) 外键约束，不存在的学号仍被写入。" },
      { sql: "INSERT INTO scholarships (id, student_id, amount) SELECT 3, MAX(id), 0 FROM students;", message: "amount 缺少 CHECK (amount > 0) 约束，金额 0 或负数仍被写入。" },
      { sql: "INSERT INTO scholarships (id, student_id, amount) SELECT 4, MIN(id), 500 FROM students;", message: "student_id 缺少 UNIQUE 约束，同一名学生被重复发放了奖学金。" },
      { sql: "INSERT INTO scholarships (id, student_id, amount) SELECT 5, MAX(id), NULL FROM students;", message: "amount 缺少 NOT NULL 约束，空金额仍被写入。" }
    ],
    task: "创建表 scholarships，包含：id（`INTEGER PRIMARY KEY`）、student_id（`INTEGER NOT NULL UNIQUE REFERENCES students(id)`）和 amount（`INTEGER NOT NULL CHECK (amount > 0)`），并保留起始代码中的 INSERT 语句写入一条 1000 元记录。",
    hint: "直接在起始代码的两列定义后补上 `NOT NULL UNIQUE REFERENCES students(id)` 与 `NOT NULL CHECK (amount > 0)`。",
    solution: "CREATE TABLE scholarships (\n  id INTEGER PRIMARY KEY,\n  student_id INTEGER NOT NULL UNIQUE\n    REFERENCES students(id),\n  amount INTEGER NOT NULL CHECK (amount > 0)\n);\nINSERT INTO scholarships (id, student_id, amount)\nSELECT 1, MIN(id), 1000 FROM students;"
  },
  {
    id: "transaction", title: "事务与回滚", mode: "mutate", tables: ["students"],
    concept: "事务（`BEGIN ... COMMIT` / ROLLBACK）把多条修改绑成一个原子操作：要么全部成功提交，要么发现异常时整组撤销，保证数据不会停留在改了一半的错乱状态。",
    heading: "回滚误操作并提交正确的加分",
    startNote: "起始代码开了一个事务却把所有人成绩都误改成了 0。先用 ROLLBACK 撤销它，再重开事务只给一班有成绩的学生加 2 分并 COMMIT。",
    starter: "BEGIN;\nUPDATE students SET score = 0 WHERE score IS NOT NULL;\n-- 发现误操作了！请先回滚，再开启新事务给 class_id = 1 的已录入成绩加 2 分并提交",
    example: "BEGIN;\nUPDATE students SET score = 0;\nROLLBACK;",
    comparison: {
      label: "误改未提交", sql: "BEGIN;\nUPDATE students SET score = 0;",
      note: "未提交的修改在沙箱校验时不会保存，或者污染后续流程。", exampleLabel: "ROLLBACK 撤销"
    },
    exampleNote: "执行 ROLLBACK 后，全表成绩立刻回到修改前的原始状态。",
    pitfall: "一旦执行了 COMMIT，改动就正式生效，之后再执行 ROLLBACK 也无法挽回；因此关键修改先检查再提交。",
    question: "先想一想：如果只写了 BEGIN 和 UPDATE，忘记写 COMMIT 或 ROLLBACK，数据变更会生效吗？",
    answer: "在事务未提交前，变更只停留在未闭合的挂起事务里，其它连接看不到，连接断开后还会自动回滚；养成成对闭合事务的习惯非常关键。",
    dialect: "MySQL 可写 START TRANSACTION，PostgreSQL 与 SQLite 常用 BEGIN；DDL 语句在 MySQL 会隐式提交事务，而在 PostgreSQL/SQLite 中可被回滚。",
    verifySql: "SELECT id, name, score FROM students ORDER BY id ASC;",
    ordered: true,
    requirePattern: /\bBEGIN\b[\s\S]*\bROLLBACK\b[\s\S]*\bCOMMIT\b/i,
    requireMessage: "请按事务流程先使用 BEGIN 与 ROLLBACK 撤销误操作，再开启新事务用 COMMIT 提交正确的加分修改。",
    task: "先用 ROLLBACK 撤销起始代码中的误操作（清零成绩），然后开启一个新事务（BEGIN），将 class_id = 1 且 `score IS NOT NULL` 的学生成绩各加 2 分，最后 COMMIT 提交。",
    hint: "结构为：`BEGIN; UPDATE ...; ROLLBACK; BEGIN; UPDATE students SET score = score + 2 WHERE class_id = 1 AND score IS NOT NULL; COMMIT;`。",
    solution: "BEGIN;\nUPDATE students SET score = 0 WHERE score IS NOT NULL;\nROLLBACK;\nBEGIN;\nUPDATE students SET score = score + 2\nWHERE class_id = 1 AND score IS NOT NULL;\nCOMMIT;"
  },

  // 第七章：索引与查询优化
  {
    id: "index-explain", title: "索引与执行计划", mode: "plan", tables: ["enrollments"],
    concept: "EXPLAIN QUERY PLAN 可以查看数据库如何查找数据。没有合适索引时只能逐行全表扫描（SCAN）；为条件列建立联合索引后，就能通过 B-Tree 直接定位（SEARCH USING INDEX）。",
    heading: "为高频查询建立联合索引",
    startNote: "下方要优化的查询是按 student_id 和 exam_date 筛选选课记录。先运行看看无索引时的执行计划，再写出 CREATE INDEX 语句。",
    starter: "-- 目标查询：WHERE student_id = 1\n--   AND exam_date >= '2026-04-01'\n-- 在下方编写 CREATE INDEX 语句",
    example: "CREATE INDEX idx_enroll_student\nON enrollments(student_id);",
    comparison: {
      label: "无索引", sql: "-- 尚未建立索引",
      note: "没有索引时，执行计划显示 SCAN enrollments，代表全表扫描。", exampleLabel: "建立单列索引"
    },
    exampleNote: "单列索引让执行计划从 SCAN 变成了 SEARCH (student_id=?)；在本题中，进一步加上 exam_date 组成联合索引还能在索引中继续过滤日期。",
    pitfall: "联合索引遵循最左前缀原则：查询条件只有 exam_date 时无法利用 `(student_id, exam_date)` 的首列定位；索引也会占空间并略微降低写入速度。",
    dialect: "查看执行计划时，MySQL 使用 `EXPLAIN SELECT ...`；PostgreSQL 常用 `EXPLAIN ANALYZE SELECT ...` 查看真实耗时与行数。",
    planQuery: "SELECT id, exam_date, grade FROM enrollments WHERE student_id = 1 AND exam_date >= '2026-04-01'",
    planTargetTable: "enrollments",
    planRequirePattern: /student_id\s*=\s*\?.*exam_date\s*>/i,
    planRequireMessage: "当前索引尚未同时覆盖 student_id 与 exam_date，请创建联合索引 (student_id, exam_date)。",
    task: "为 enrollments 表创建合适的索引，使查询 `SELECT id, exam_date, grade FROM enrollments WHERE student_id = 1 AND exam_date >= '2026-04-01'` 的执行计划从 SCAN 优化为 `SEARCH ... USING INDEX`。",
    hint: "把等值条件列放在前面、范围条件列放在后面：`CREATE INDEX idx_enroll_student_date ON enrollments(student_id, exam_date);`。",
    solution: "CREATE INDEX idx_enroll_student_date\nON enrollments(student_id, exam_date);"
  },
  {
    id: "index-sargable", title: "避免索引失效", mode: "plan-query", tables: ["enrollments"],
    setupSql: "CREATE INDEX idx_enroll_date ON enrollments(exam_date);",
    planTargetTable: "enrollments",
    concept: "即使列上已经建好索引，如果在 WHERE 里对索引列套用函数（如 strftime(..., exam_date)），数据库也无法直接用索引树定位，必须退化为扫描全部索引或全表。",
    heading: "改写日期条件让索引生效",
    startNote: "enrollments(exam_date) 上已有索引 idx_enroll_date。把起始查询里的 strftime 函数条件改写成闭开区间范围比较。",
    starter: "SELECT id, student_id, exam_date, grade\nFROM enrollments\nWHERE strftime('%Y-%m', exam_date) = '2026-04';",
    example: "SELECT id, student_id, exam_date, grade\nFROM enrollments\nWHERE exam_date >= '2026-03-01'\n  AND exam_date < '2026-04-01';",
    comparison: {
      label: "套用函数（SCAN）", sql: "SELECT id, student_id, exam_date, grade\nFROM enrollments\nWHERE strftime('%Y-%m', exam_date) = '2026-03';",
      note: "对列套函数导致执行计划出现 SCAN，无法利用 B-Tree 范围定位。", exampleLabel: "范围改写（SEARCH）"
    },
    exampleNote: "改写为半开区间后，执行计划成功变为 SEARCH enrollments USING INDEX idx_enroll_date。",
    pitfall: "除了对索引列套用函数，对索引列做四则运算（score + 10 >= 90）、以通配符开头的 LIKE '%关键字'、或隐式类型转换同样会导致索引失效。",
    question: "先想一想：把 LIKE '2026-04%' 改成 LIKE '%2026-04%'，哪个还能走文本索引范围定位？",
    answer: "只有前缀匹配 `'2026-04%'` 可以利用 B-Tree 顺序范围定位；一旦通配符 `%` 放在开头（`'%2026-04%'`），索引就无法按前缀定位而退化为扫描。",
    dialect: "这一优化原则（SARGable：可利用索引搜索的谓词）在 SQLite、MySQL、PostgreSQL 中完全相通。",
    task: "改写起始查询的 WHERE 条件，查出 2026 年 4 月的全部选课记录（依次返回 id、student_id、exam_date、grade），并确保执行计划命中索引 SEARCH 而非 SCAN。",
    hint: "把 `strftime('%Y-%m', exam_date) = '2026-04'` 替换为 `exam_date >= '2026-04-01' AND exam_date < '2026-05-01'`。",
    solution: "SELECT id, student_id, exam_date, grade\nFROM enrollments\nWHERE exam_date >= '2026-04-01'\n  AND exam_date < '2026-05-01';"
  }
];
