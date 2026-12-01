/**
 * sql-kit.js — 零依赖离线实战包生成模块（纯 JS CRC32 + Store 模式 ZIP 打包器）。
 * 支持一键导出单课 .sql 与含建表/初始化/挑战/参考答案/个人草稿的 sql-practice-kit.zip。
 */
"use strict";

const SqlPracticeKit = (() => {
  const encoder = new TextEncoder();

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (const byte of bytes) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) {
        crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
      }
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function buildZipBytes(files) {
    const local = [];
    const directory = [];
    let offset = 0;
    let directorySize = 0;

    for (const [name, content] of Object.entries(files)) {
      const filename = encoder.encode(name);
      const data = encoder.encode(content);
      const checksum = crc32(data);

      const header = new DataView(new ArrayBuffer(30));
      header.setUint32(0, 0x04034b50, true);
      header.setUint16(4, 20, true);
      header.setUint16(6, 0x0800, true);
      header.setUint16(12, 33, true);
      header.setUint32(14, checksum, true);
      header.setUint32(18, data.length, true);
      header.setUint32(22, data.length, true);
      header.setUint16(26, filename.length, true);

      const entry = new DataView(new ArrayBuffer(46));
      entry.setUint32(0, 0x02014b50, true);
      entry.setUint16(4, 20, true);
      entry.setUint16(6, 20, true);
      entry.setUint16(8, 0x0800, true);
      entry.setUint16(14, 33, true);
      entry.setUint32(16, checksum, true);
      entry.setUint32(20, data.length, true);
      entry.setUint32(24, data.length, true);
      entry.setUint16(28, filename.length, true);
      entry.setUint32(42, offset, true);

      local.push(new Uint8Array(header.buffer), filename, data);
      directory.push(new Uint8Array(entry.buffer), filename);
      offset += header.byteLength + filename.length + data.length;
      directorySize += entry.byteLength + filename.length;
    }

    const end = new DataView(new ArrayBuffer(22));
    const entryCount = directory.length / 2;
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, entryCount, true);
    end.setUint16(10, entryCount, true);
    end.setUint32(12, directorySize, true);
    end.setUint32(16, offset, true);

    const parts = [...local, ...directory, new Uint8Array(end.buffer)];
    const total = parts.reduce((sum, part) => sum + part.byteLength, 0);
    const out = new Uint8Array(total);
    let cursor = 0;
    for (const part of parts) {
      out.set(part, cursor);
      cursor += part.byteLength;
    }
    return out;
  }

  function createZipBlob(files) {
    return new Blob([buildZipBytes(files)], { type: "application/zip" });
  }

  function sqlLiteral(value) {
    if (value === null || value === undefined) return "NULL";
    if (typeof value === "number") return String(value);
    return "'" + String(value).replace(/'/g, "''") + "'";
  }

  function buildSchemaAndSeedSql(tablesData) {
    const names = Object.keys(tablesData);
    const lines = [
      "-- sql-learn 本机实战数据库初始化脚本 (SQLite 3)",
      "PRAGMA foreign_keys = ON;",
      ""
    ];
    for (const name of [...names].reverse()) {
      lines.push("DROP TABLE IF EXISTS " + name + ";");
    }
    lines.push("");
    for (const name of names) {
      const table = tablesData[name];
      lines.push("CREATE TABLE " + name + " (" + table.schema + ");");
      if (table.rows.length) {
        lines.push("INSERT INTO " + name + " (" + table.columns.join(", ") + ") VALUES");
        lines.push(
          table.rows
            .map((row, idx) => "  (" + row.map(sqlLiteral).join(", ") + ")" + (idx === table.rows.length - 1 ? ";" : ","))
            .join("\n")
        );
      }
      lines.push("");
    }
    return lines.join("\n");
  }

  const challengesSql = `-- sql-learn 离线综合实战挑战题
-- 先用 01_schema_and_seed.sql 建库，再逐题编写 SQL 并核对 03_solutions.sql。

-- 挑战 1：多表联查与防膨胀
-- 统计每个班级（含空班）的「学生人数」「选课总人次」「选修过的不同课程门数」。
-- 依次返回：班级名、学生人数、选课总人次、不同课程数，按班级 id 升序。

-- 挑战 2：窗口排名与分数段（CTE + ROW_NUMBER）
-- 找出各学科方向（courses.category）单科成绩最高的前 2 名选课记录（跳过 grade 为 NULL）。
-- 依次返回：学科方向、课程名、学生姓名、单科成绩、方向内名次。

-- 挑战 3：跨期成长分析（LAG + 聚合）
-- 列出至少参加过 2 次有效考试（grade 非空）的学生，计算他们最近一次考试与第一次考试的分差。
-- 依次返回：学生姓名、考试次数、首次成绩、末次成绩、总进步分差。

-- 挑战 4：事务演练（BEGIN / SAVEPOINT / ROLLBACK / COMMIT）
-- 开启事务，先将 105 号课程 credits 改为 99，设置保存点 sp1，再误删 105 号课程，
-- 回滚到 sp1 挽回误删，再将 105 号课程 credits 调整为 3 并提交事务，最后查询 courses 验证。

-- 挑战 5：复合索引与执行计划（EXPLAIN QUERY PLAN）
-- 为 enrollments 建立覆盖 (course_id, grade) 的复合索引，
-- 然后运行 EXPLAIN QUERY PLAN 查询 course_id = 101 AND grade >= 85 的记录，观察 COVERING INDEX 命中。
`;

  const solutionsSql = `-- sql-learn 离线综合实战参考解答 (SQLite 3)

-- 挑战 1
SELECT
  c.title AS 班级名,
  COUNT(DISTINCT s.id) AS 学生人数,
  COUNT(e.id) AS 选课总人次,
  COUNT(DISTINCT e.course_id) AS 不同课程数
FROM classes AS c
LEFT JOIN students AS s ON s.class_id = c.id
LEFT JOIN enrollments AS e ON e.student_id = s.id
GROUP BY c.id, c.title
ORDER BY c.id ASC;

-- 挑战 2
WITH ranked AS (
  SELECT
    co.category,
    co.name AS course_name,
    s.name AS student_name,
    e.grade,
    ROW_NUMBER() OVER (PARTITION BY co.category ORDER BY e.grade DESC, e.id ASC) AS 名次
  FROM enrollments AS e
  JOIN courses AS co ON co.id = e.course_id
  JOIN students AS s ON s.id = e.student_id
  WHERE e.grade IS NOT NULL
)
SELECT category, course_name, student_name, grade, 名次
FROM ranked
WHERE 名次 <= 2
ORDER BY category ASC, 名次 ASC;

-- 挑战 3
WITH ordered_exams AS (
  SELECT
    e.student_id,
    s.name,
    e.grade,
    ROW_NUMBER() OVER (PARTITION BY e.student_id ORDER BY e.exam_date ASC, e.id ASC) AS rn_asc,
    ROW_NUMBER() OVER (PARTITION BY e.student_id ORDER BY e.exam_date DESC, e.id DESC) AS rn_desc,
    COUNT(*) OVER (PARTITION BY e.student_id) AS exam_count
  FROM enrollments AS e
  JOIN students AS s ON s.id = e.student_id
  WHERE e.grade IS NOT NULL
)
SELECT
  name,
  MAX(exam_count) AS 考试次数,
  MAX(CASE WHEN rn_asc = 1 THEN grade END) AS 首次成绩,
  MAX(CASE WHEN rn_desc = 1 THEN grade END) AS 末次成绩,
  MAX(CASE WHEN rn_desc = 1 THEN grade END) - MAX(CASE WHEN rn_asc = 1 THEN grade END) AS 总进步分差
FROM ordered_exams
WHERE exam_count >= 2
GROUP BY student_id, name
ORDER BY student_id ASC;

-- 挑战 4
BEGIN;
UPDATE courses SET credits = 99 WHERE id = 105;
SAVEPOINT sp1;
DELETE FROM courses WHERE id = 105;
ROLLBACK TO sp1;
UPDATE courses SET credits = 3 WHERE id = 105;
COMMIT;
SELECT id, name, category, credits FROM courses ORDER BY id ASC;

-- 挑战 5
CREATE INDEX IF NOT EXISTS idx_enroll_course_grade ON enrollments(course_id, grade);
EXPLAIN QUERY PLAN
SELECT id, student_id, grade
FROM enrollments
WHERE course_id = 101 AND grade >= 85;
`;

  const readmeMd = `# SQL 本机实战练习包 (sql-learn)

这个练习包把浏览器实验室的 5 张教务表导出为标准 SQL，方便你在本机真实数据库（SQLite / PostgreSQL / DBeaver）中继续进阶实战。

## 文件说明

- \`01_schema_and_seed.sql\`：建表语句（含外键约束）与全部初始数据
- \`02_challenges.sql\`：5 道综合实战挑战题（多表防膨胀、窗口 Top N、跨期分析、保存点事务、覆盖索引）
- \`03_solutions.sql\`：对应的参考解答
- \`my_drafts.sql\`（如有）：你在浏览器里保存过的各课草稿汇总

## 用本机 SQLite 3 运行（macOS 自带 sqlite3）

\`\`\`sh
cd sql-practice-kit
sqlite3 practice.db < 01_schema_and_seed.sql
sqlite3 -header -column practice.db
\`\`\`

进入交互终端后，可执行 \`.read 03_solutions.sql\` 或逐题试验自己的查询，随时用 \`EXPLAIN QUERY PLAN\` 观察索引变化。

## 迁移到 PostgreSQL 提示

1. 将 \`01_schema_and_seed.sql\` 顶部的 \`PRAGMA foreign_keys = ON;\` 去掉即可在 PostgreSQL 直接导入。
2. 用 \`EXPLAIN ANALYZE SELECT ...\` 查看真实执行耗时与扫描行数。
`;

  function buildPracticeKitFiles(tablesData, drafts = []) {
    const files = {
      "sql-practice-kit/README.md": readmeMd,
      "sql-practice-kit/01_schema_and_seed.sql": buildSchemaAndSeedSql(tablesData),
      "sql-practice-kit/02_challenges.sql": challengesSql,
      "sql-practice-kit/03_solutions.sql": solutionsSql
    };
    if (drafts.length > 0) {
      files["sql-practice-kit/my_drafts.sql"] = drafts
        .map(item => "-- 第 " + String(item.index).padStart(2, "0") + " 课 · " + item.title + " (" + item.id + ")\n" + item.sql.trimEnd() + "\n")
        .join("\n");
    }
    return files;
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function downloadPracticeKit(tablesData, drafts = []) {
    const blob = createZipBlob(buildPracticeKitFiles(tablesData, drafts));
    triggerDownload(blob, "sql-practice-kit.zip");
  }

  function downloadSqlFile(filename, sql) {
    const blob = new Blob([sql], { type: "text/sql;charset=utf-8" });
    triggerDownload(blob, filename);
  }

  function parseCsvRows(text, delimiter) {
    const rows = [];
    let row = [];
    let cell = "";
    let inQuotes = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (inQuotes) {
        if (ch === "\"") {
          if (text[i + 1] === "\"") { cell += "\""; i++; }
          else inQuotes = false;
        } else {
          cell += ch;
        }
        continue;
      }
      if (ch === "\"") {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(cell);
        cell = "";
      } else if (ch === "\r" || ch === "\n") {
        if (ch === "\r" && text[i + 1] === "\n") i++;
        row.push(cell);
        rows.push(row);
        row = [];
        cell = "";
      } else {
        cell += ch;
      }
    }
    if (cell.length > 0 || row.length > 0) {
      row.push(cell);
      rows.push(row);
    }
    return rows.filter(r => r.some(v => v.trim() !== ""));
  }

  const SQLITE_RESERVED = new Set([
    "abort", "action", "add", "after", "all", "alter", "always", "analyze", "and", "as", "asc",
    "attach", "autoincrement", "before", "begin", "between", "by", "cascade", "case", "cast",
    "check", "collate", "column", "commit", "conflict", "constraint", "create", "cross",
    "current", "current_date", "current_time", "current_timestamp", "database", "default",
    "deferrable", "deferred", "delete", "desc", "detach", "distinct", "do", "drop", "each",
    "else", "end", "escape", "except", "exclude", "exclusive", "exists", "explain", "fail",
    "filter", "first", "following", "for", "foreign", "from", "full", "generated", "glob",
    "group", "groups", "having", "if", "ignore", "immediate", "in", "index", "indexed",
    "initially", "inner", "insert", "instead", "intersect", "into", "is", "isnull", "join",
    "key", "last", "left", "like", "limit", "match", "materialized", "natural", "no", "not",
    "nothing", "notnull", "null", "nulls", "of", "offset", "on", "or", "order", "others",
    "outer", "over", "partition", "plan", "pragma", "preceding", "primary", "query", "raise",
    "range", "recursive", "references", "regexp", "reindex", "release", "rename", "replace",
    "restrict", "returning", "right", "rollback", "row", "rows", "savepoint", "select", "set",
    "table", "temp", "temporary", "then", "ties", "to", "transaction", "trigger", "unbounded",
    "union", "unique", "update", "using", "vacuum", "values", "view", "virtual", "when",
    "where", "window", "with", "without"
  ]);

  function uniqueIdentifier(raw, used, fallbackPrefix, reservedSuffix = "col") {
    let base = String(raw || "").trim().replace(/[^a-zA-Z0-9_]+/g, "_").replace(/^_+|_+$/g, "").toLowerCase();
    if (!base || /^\d/.test(base)) base = fallbackPrefix + (base ? "_" + base : "");
    if (SQLITE_RESERVED.has(base)) base = base + "_" + reservedSuffix;
    let name = base;
    let suffix = 2;
    while (used.has(name)) { name = base + "_" + suffix++; }
    used.add(name);
    return name;
  }

  function parseCsvToTable(csvText, fileName = "custom_data.csv", existingNames = []) {
    const cleaned = String(csvText || "").replace(/^\uFEFF/, "");
    if (!cleaned.trim()) throw new Error("CSV 文件内容为空。");
    const firstLine = cleaned.split(/\r?\n/, 1)[0] || "";
    const delimiter = (firstLine.match(/\t/g) || []).length > (firstLine.match(/,/g) || []).length ? "\t" : ",";
    const matrix = parseCsvRows(cleaned, delimiter);
    if (matrix.length < 2) throw new Error("CSV 至少需要 1 行表头和 1 行数据。");

    const headers = matrix[0].map((h, idx) => h.trim() || "col_" + (idx + 1));
    const width = headers.length;
    const rawRows = matrix.slice(1);
    const MAX_ROWS = 5000;
    const truncated = rawRows.length > MAX_ROWS;
    const slicedRows = truncated ? rawRows.slice(0, MAX_ROWS) : rawRows;

    const usedCols = new Set();
    const columns = headers.map((h, idx) => uniqueIdentifier(h, usedCols, "col_" + (idx + 1), "col"));
    const usedTables = new Set(existingNames.map(n => String(n).toLowerCase()));
    const stem = String(fileName || "csv_data").replace(/\.[^.]+$/, "");
    const tableName = uniqueIdentifier(stem, usedTables, "csv", "tbl");

    const colTypes = columns.map((_, colIdx) => {
      let hasNonEmpty = false;
      let allInt = true;
      let allNum = true;
      for (const r of slicedRows) {
        const raw = (r[colIdx] ?? "").trim();
        if (raw === "" || /^null$/i.test(raw)) continue;
        hasNonEmpty = true;
        if (!/^-?\d+$/.test(raw)) allInt = false;
        if (!/^-?(?:\d+\.?\d*|\.\d+)$/.test(raw)) allNum = false;
      }
      if (!hasNonEmpty || !allNum) return "TEXT";
      return allInt ? "INTEGER" : "REAL";
    });

    const rows = slicedRows.map(r => columns.map((_, colIdx) => {
      const raw = (colIdx < r.length ? r[colIdx] : "").trim();
      if (raw === "" || /^null$/i.test(raw)) return null;
      if (colTypes[colIdx] !== "TEXT") {
        const num = Number(raw);
        if (Number.isFinite(num)) return num;
      }
      return raw;
    }));

    const schema = columns.map((col, idx) => `"${col}" ${colTypes[idx]}`).join(", ");
    return {
      name: tableName,
      label: stem || tableName,
      schema,
      columns,
      labels: headers,
      rows,
      truncated,
      custom: true
    };
  }

  return {
    buildZipBytes,
    createZipBlob,
    buildSchemaAndSeedSql,
    buildPracticeKitFiles,
    downloadPracticeKit,
    downloadSqlFile,
    parseCsvToTable
  };
})();
