const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");

const dir = join(__dirname, "..");
const initSqlJs = require(join(dir, "vendor/sql.js-1.17.0/sql-wasm.js"));
let course, dbs, workerReply;
before(async () => {
  const scope = vm.createContext({
    self: { location: { search: "" } },
    importScripts() {},
    postMessage(message) { workerReply = message; },
    initSqlJs: () => initSqlJs()
  });
  for (const file of ["data.js", "lessons.js", "query-worker.js"]) {
    vm.runInContext(readFileSync(join(dir, file), "utf8"), scope, { filename: file });
  }
  course = vm.runInContext("({tables, alternateRows, tableRelations, lessons, databases, query, evaluate, difference, handle, explainPlan, checkPlanUsesIndex})", scope);
  dbs = await course.databases;
});
after(() => dbs.forEach(db => db.close()));

test("the course page requests one current version of its styles and scripts", () => {
  const html = readFileSync(join(dir, "index.html"), "utf8");
  const assets = [...html.matchAll(/(?:src|href)="\.\/([\w.-]+\.(?:css|js))([^"]*)"/g)];
  assert.ok(assets.some(([, file]) => file === "course.js"));
  const files = [...assets.map(([, file]) => file), "query-worker.js"].sort();
  const hash = createHash("sha256");
  for (const file of files) hash.update(readFileSync(join(dir, file)));
  const version = "?v=" + hash.digest("hex").slice(0, 12);
  for (const [, file, query] of assets) {
    assert.equal(query, version, "Update the asset URLs in index.html to " + version + " (" + file + ")");
  }
});

test("all get(...) element IDs referenced in course.js exist in index.html", () => {
  const html = readFileSync(join(dir, "index.html"), "utf8");
  const js = readFileSync(join(dir, "course.js"), "utf8");
  const idsInHtml = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(([, id]) => id));
  const idsInJs = new Set([...js.matchAll(/\bget\("([^"]+)"\)/g)].map(([, id]) => id));
  for (const id of idsInJs) {
    assert.ok(idsInHtml.has(id), "Missing HTML element #" + id + " referenced by course.js");
  }
});

const expected = {
  select: [["方宁","杭州"],["李可","苏州"],["陈悦","杭州"],["王林","南京"],["周航","苏州"],["许安","南京"],["叶明","杭州"],["吴晴","宁波"]],
  where: [["方宁",85],["李可",92],["周航",85],["许安",96],["叶明",90]],
  conditions: [["方宁"],["李可"],["周航"],["叶明"]],
  distinct: [["杭州"],["苏州"],["南京"],["宁波"]],
  sort: [["许安",96],["李可",92],["叶明",90]],
  null: [[4,"王林"]],
  "in-like": [["方宁","杭州",85],["周航","苏州",85],["叶明","杭州",90]],
  "case-when": [["方宁",85,"良好"],["李可",92,"优秀"],["陈悦",78,"待提升"],["周航",85,"良好"],["许安",96,"优秀"],["叶明",90,"优秀"],["吴晴",72,"待提升"]],
  coalesce: [["方宁",85],["李可",92],["陈悦",78],["王林",0],["周航",85],["许安",96],["叶明",90],["吴晴",72]],
  "string-date": [["2026-03",5],["2026-04",4],["2026-05",3]],
  aggregate: [[7,85.4]],
  group: [[1,3],[2,3],[3,2]],
  having: [["杭州",3],["苏州",2],["南京",2]],
  join: [["方宁","一班"],["李可","二班"],["陈悦","一班"],["王林","三班"],["周航","二班"],["许安","一班"],["叶明","三班"],["吴晴","二班"]],
  "left-join": [["一班",3],["二班",3],["三班",2],["四班",0]],
  "left-join-filter": [["方宁",2],["李可",1],["陈悦",1],["王林",1],["周航",1],["许安",2],["叶明",0],["吴晴",0]],
  "multi-join": [["一班",4],["二班",3],["三班",2]],
  "self-join": [["林远",null],["宋岚","林远"],["顾铭","林远"],["谢菲","宋岚"],["韩博","顾铭"],["陆晨","宋岚"]],
  subquery: [["李可",92],["许安",96],["叶明",90]],
  "not-exists": [[8,"吴晴"]],
  union: [
    ["方宁","学生"],["李可","学生"],["陈悦","学生"],["王林","学生"],
    ["周航","学生"],["许安","学生"],["叶明","学生"],["吴晴","学生"],
    ["林远","教师"],["宋岚","教师"],["顾铭","教师"],["谢菲","教师"],["韩博","教师"],["陆晨","教师"]
  ],
  cte: [["李可","二班",93],["许安","一班",96],["叶明","三班",88]],
  "window-rank": [["一班","许安",96,1],["一班","方宁",85,2],["二班","李可",92,1],["二班","周航",85,2],["三班","叶明",90,1]],
  "window-running": [["2026-03-10",5,5],["2026-04-12",2,7],["2026-04-15",2,9],["2026-05-08",3,12]],
  "window-lag": [
    ["方宁","2026-03-10",82,null],["方宁","2026-04-12",90,8],["方宁","2026-05-08",88,-2],
    ["李可","2026-03-10",95,null],["李可","2026-04-15",91,-4],
    ["陈悦","2026-03-10",76,null],["陈悦","2026-05-08",84,8],
    ["周航","2026-03-10",85,null],["周航","2026-04-12",89,4],
    ["许安","2026-04-15",98,null],["许安","2026-05-08",94,-4],
    ["叶明","2026-03-10",88,null]
  ],
  "recursive-cte": [[1,"林远",1],[2,"宋岚",2],[3,"顾铭",2],[4,"谢菲",3],[5,"韩博",3],[6,"陆晨",3]],
  "dml-write": [[101,"SQL 基础","数据",3],[102,"数据分析","数据",4],[103,"Python 编程","开发",4],[104,"算法入门","开发",3],[105,"产品设计","设计",3],[106,"数据库优化","数据",4]],
  "dml-delete": [[101,"SQL 基础"],[102,"数据分析"],[103,"Python 编程"],[104,"算法入门"]],
  "ddl-schema": [[1,1,1000]],
  transaction: [[1,"方宁",87],[2,"李可",92],[3,"陈悦",80],[4,"王林",null],[5,"周航",85],[6,"许安",98],[7,"叶明",90],[8,"吴晴",72]],
  "index-sargable": [[2,1,"2026-04-12",90],[5,2,"2026-04-15",91],[8,4,"2026-04-12",null],[10,5,"2026-04-12",89],[11,6,"2026-04-15",98]]
};

test("course contains 32 lessons with unique IDs and valid table references", () => {
  assert.equal(course.lessons.length, 32);
  const ids = new Set(course.lessons.map(item => item.id));
  assert.equal(ids.size, 32);
  for (const lesson of course.lessons) {
    assert.ok(Array.isArray(lesson.tables) && lesson.tables.length > 0, lesson.id);
    for (const tableName of lesson.tables) {
      assert.ok(course.tables[tableName], lesson.id + " references unknown table " + tableName);
    }
  }
});

test("every lesson example fails grading, solution passes both datasets, and matches expected rows", () => {
  for (const item of course.lessons) {
    const practice = input => course.evaluate({ sql: input, lessonId: item.id, check: true });
    const example = practice(item.example);
    assert.equal(example.passed, false, item.id + " example should leave work for the learner");
    const actual = practice(item.solution);
    assert.equal(actual.passed, true, item.id + " solution should pass: " + (actual.feedback || actual.error));
    if (expected[item.id]) {
      const rowsCopy = expected[item.id].map(r => [...r]);
      const values = JSON.parse(JSON.stringify(actual.result.rows));
      if (!item.ordered) { values.sort(); rowsCopy.sort(); }
      assert.deepEqual(values, rowsCopy, item.id);
    } else if (item.id === "index-explain") {
      assert.equal(course.checkPlanUsesIndex(actual.result, "enrollments"), "");
    }
  }
});

test("accept equivalent aliases and order-independent rows, preserve duplicates and column order", () => {
  const check = sql => course.evaluate({ sql, lessonId: "select", check: true });
  assert.equal(check("SELECT name AS 姓名, city AS 城市 FROM students ORDER BY id DESC").passed, true);
  const swapped = check("SELECT city, name FROM students");
  assert.equal(swapped.passed, false);
  assert.match(swapped.feedback, /列顺序。题目要求 name、city，当前是 city、name/);
  assert.equal(check("SELECT name, name FROM students").passed, false);
  assert.equal(check("SELECT name, city FROM students UNION ALL SELECT name, city FROM students").passed, false);
  const shape = rows => ({ columns: ["value"], rows });
  assert.notEqual(course.difference(shape([[1],[2],[2]]),shape([[1],[1],[2]]),false), "");
  assert.notEqual(course.difference(shape([["1"]]),shape([[1]]),false), "");
  assert.notEqual(course.difference(shape([["NULL"]]),shape([[null]]),false), "");
});

test("boundary score, tied ranks and explicit order", () => {
  const wrong = course.evaluate({ sql: "SELECT name, score FROM students WHERE score > 80", lessonId: "where", check: true });
  assert.equal(wrong.alternate, true);
  assert.equal(wrong.passed, false);
  const sort = course.lessons.find(item => item.id === "sort");
  assert.deepEqual(JSON.parse(JSON.stringify(course.query(dbs[1], sort.solution).rows)), [["高云",96],["杨乐",96],["罗欣",80]]);
  const reversed = "SELECT * FROM (" + sort.solution.slice(0,-1) + ") ORDER BY score ASC";
  assert.match(course.evaluate({ sql: reversed, lessonId: "sort", check: true }).feedback, /排序/);
});

test("query-only engine, empty results, comments, row limit and useful errors", () => {
  const run = sql => course.query(dbs[0], sql);
  assert.throws(() => run("DELETE FROM students"), /只供查询/);
  assert.throws(() => run("SELECT 1; SELECT 2"), /一条查询/);
  assert.throws(() => run("SELECT unknown FROM students"), /no such column/);
  assert.equal(run("/* 例 */ SELECT id FROM students WHERE 0;").rows.length,0);
  const large = run("WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<105) SELECT i FROM n;");
  assert.equal(large.rows.length,100);
  assert.equal(large.limited,true);
});

test("paired examples use the same SQLite data and show the intended change across all 32 lessons", () => {
  const legacySizes = {
    select: [8, 8], where: [8, 3], conditions: [2, 1], distinct: [8, 3],
    sort: [8, 2], null: [8, 7], aggregate: [8, 1], group: [8, 4],
    having: [3, 2], join: [8, 8], "left-join": [8, 9], subquery: [1, 1]
  };
  for (const item of course.lessons) {
    for (const useAlternate of [false, true]) {
      const { before, result, beforePlan, plan } = course.evaluate({ lessonId: item.id, example: true, useAlternate });
      assert.ok(before.rows.length >= 0 && result.rows.length >= 0, item.id);
      if (!useAlternate && legacySizes[item.id]) {
        assert.deepEqual([before.rows.length, result.rows.length], legacySizes[item.id], item.id);
      }
      if (item.mode === "plan-query") {
        assert.notDeepEqual(beforePlan, plan, item.id + " plan comparison should differ");
      } else {
        assert.notDeepEqual(before, result, item.id + " comparison should differ on dataset " + (useAlternate ? 2 : 1));
      }
    }
  }
  const join = course.evaluate({ lessonId: "left-join", example: true });
  assert.equal(join.before.rows.some(row => row[0] === "四班"), false);
  assert.ok(join.result.rows.some(row => row[0] === "四班" && row[1] === null));
});

test("feedback identifies missing duplicates, unexpected rows, sort position and boundary values", () => {
  const table = rows => ({ columns: ["v"], rows });
  const compare = (actual, expectedRows, ordered = false) => course.difference(table(actual), table(expectedRows), ordered);
  assert.match(compare([[1], [null]], [[1], [1]]), /少了一行（1）。多了一行（NULL）/);
  assert.match(compare([["1"]], [[1]]), /少了一行（1）。多了一行（「1」）/);
  assert.match(compare([[2], [1]], [[1], [2]], true), /第 1 行应为（1）/);
  const { alternate, feedback } = course.evaluate({ lessonId: "where", sql: "SELECT name, score FROM students WHERE score > 80", check: true });
  assert.equal(alternate, true);
  assert.match(feedback, /少了 2 行，例如（「罗欣」，80）/);
  const retry = course.evaluate({ lessonId: "where", sql: "SELECT name FROM students WHERE score = 80", useAlternate: true });
  assert.deepEqual(Array.from(retry.result.rows, row => row[0]), ["罗欣", "张明"]);
});

test("each lesson starts with a runnable query/statement that leaves the task to the learner", () => {
  for (const lesson of course.lessons) {
    const response = course.evaluate({ sql: lesson.starter, lessonId: lesson.id, check: true });
    assert.equal(response.passed, false, lesson.id);
    assert.ok(response.result.columns.length > 0, lesson.id);
  }
});

test("the full expected output matches SQLite for every lesson and input group", () => {
  course.handle({ type: "lesson-targets" });
  const { targets } = workerReply;
  for (const lesson of course.lessons) {
    assert.ok(targets[lesson.id] && targets[lesson.id].length === 2, lesson.id);
    if (!lesson.mode) {
      dbs.forEach((db, index) => {
        const preview = targets[lesson.id][index];
        const result = course.query(db, lesson.solution);
        assert.deepEqual(preview.columns, result.columns);
        assert.deepEqual(preview.rows, result.rows);
      });
    }
  }
});

test("run, examples and successful grading display the selected input group", () => {
  const item = course.lessons.find(lesson => lesson.id === "where");
  const request = { lessonId: item.id, sql: item.solution, useAlternate: true };
  const expectedRows = course.query(dbs[1], item.solution);
  assert.deepEqual(course.evaluate(request).result, expectedRows);
  const checked = course.evaluate({ ...request, check: true });
  assert.equal(checked.passed, true);
  assert.deepEqual(checked.result, expectedRows);
  const examples = course.evaluate({ ...request, example: true });
  assert.deepEqual(examples.before, course.query(dbs[1], item.comparison.sql));
  assert.deepEqual(examples.result, course.query(dbs[1], item.example));
  const errorOnBoundary = course.evaluate({ ...request, check: true,
    sql: "SELECT name, CASE WHEN score = 80 THEN abs(-9223372036854775808) ELSE score END FROM students WHERE score >= 80" });
  assert.equal(errorOnBoundary.alternate, true);
  assert.match(errorOnBoundary.error, /overflow/);
});

test("intermediate and advanced pitfalls: BETWEEN boundary, LEFT JOIN WHERE trap, multi-join fan-out", () => {
  const inLikeBad = course.evaluate({
    lessonId: "in-like",
    sql: "SELECT name, city, score FROM students WHERE city IN ('杭州', '苏州') AND score > 80 AND score < 90;",
    check: true
  });
  assert.equal(inLikeBad.passed, false);

  const leftJoinWhereTrap = course.evaluate({
    lessonId: "left-join-filter",
    sql: "SELECT s.name, COUNT(e.id) FROM students AS s LEFT JOIN enrollments AS e ON e.student_id = s.id WHERE e.exam_date >= '2026-04-01' GROUP BY s.id, s.name;",
    check: true
  });
  assert.equal(leftJoinWhereTrap.passed, false);

  const multiJoinFanOut = course.evaluate({
    lessonId: "multi-join",
    sql: "SELECT c.title, COUNT(e.course_id) FROM classes AS c JOIN students AS s ON s.class_id = c.id JOIN enrollments AS e ON e.student_id = s.id GROUP BY c.id, c.title;",
    check: true
  });
  assert.equal(multiJoinFanOut.passed, false);
});

test("writable sandbox isolation, hardcoded delete detection, DDL constraints, and transaction flow", () => {
  // Hardcoding id = 105 passes dataset 1 but fails dataset 2
  const hardcodedDelete = course.evaluate({
    lessonId: "dml-delete",
    sql: "DELETE FROM courses WHERE id = 105;",
    check: true
  });
  assert.equal(hardcodedDelete.passed, false);
  assert.equal(hardcodedDelete.alternate, true);

  // Run mode on dml-write does not pollute the shared read-only databases
  const preview = course.evaluate({ lessonId: "dml-write", sql: "INSERT INTO courses VALUES (106, '测试', '数据', 4);", check: false });
  assert.match(preview.note, /隔离沙箱/);
  assert.equal(course.query(dbs[0], "SELECT COUNT(*) FROM courses").rows[0][0], 5);

  // DDL constraints checks
  const noFk = course.evaluate({
    lessonId: "ddl-schema",
    sql: "CREATE TABLE scholarships (id INTEGER PRIMARY KEY, student_id INTEGER NOT NULL UNIQUE, amount INTEGER NOT NULL CHECK (amount > 0)); INSERT INTO scholarships (id, student_id, amount) SELECT 1, MIN(id), 1000 FROM students;",
    check: true
  });
  assert.equal(noFk.passed, false);
  assert.match(noFk.feedback, /外键约束/);

  const noCheck = course.evaluate({
    lessonId: "ddl-schema",
    sql: "CREATE TABLE scholarships (id INTEGER PRIMARY KEY, student_id INTEGER NOT NULL UNIQUE REFERENCES students(id), amount INTEGER NOT NULL); INSERT INTO scholarships (id, student_id, amount) SELECT 1, MIN(id), 1000 FROM students;",
    check: true
  });
  assert.equal(noCheck.passed, false);
  assert.match(noCheck.feedback, /CHECK/);

  const noUnique = course.evaluate({
    lessonId: "ddl-schema",
    sql: "CREATE TABLE scholarships (id INTEGER PRIMARY KEY, student_id INTEGER NOT NULL REFERENCES students(id), amount INTEGER NOT NULL CHECK (amount > 0)); INSERT INTO scholarships (id, student_id, amount) SELECT 1, MIN(id), 1000 FROM students;",
    check: true
  });
  assert.equal(noUnique.passed, false);
  assert.match(noUnique.feedback, /UNIQUE/);

  const noNotNull = course.evaluate({
    lessonId: "ddl-schema",
    sql: "CREATE TABLE scholarships (id INTEGER PRIMARY KEY, student_id INTEGER NOT NULL UNIQUE REFERENCES students(id), amount INTEGER CHECK (amount > 0)); INSERT INTO scholarships (id, student_id, amount) SELECT 1, MIN(id), 1000 FROM students;",
    check: true
  });
  assert.equal(noNotNull.passed, false);
  assert.match(noNotNull.feedback, /NOT NULL/);

  // Transaction requires ROLLBACK flow, not skipping straight to UPDATE
  const shortcutTx = course.evaluate({
    lessonId: "transaction",
    sql: "UPDATE students SET score = score + 2 WHERE class_id = 1 AND score IS NOT NULL;",
    check: true
  });
  assert.equal(shortcutTx.passed, false);
  assert.match(shortcutTx.feedback, /ROLLBACK/);

  // Unclosed transaction (missing COMMIT/ROLLBACK) must fail check and warn in sandbox run
  const unclosedTxCheck = course.evaluate({
    lessonId: "transaction",
    sql: "BEGIN; UPDATE students SET score = score + 2 WHERE class_id = 1 AND score IS NOT NULL;",
    check: true
  });
  assert.equal(unclosedTxCheck.passed, false);
  assert.match(unclosedTxCheck.feedback, /未结束的事务/);

  const unclosedTxRun = course.evaluate({
    lessonId: "transaction",
    sql: "BEGIN; UPDATE students SET score = score + 2 WHERE class_id = 1 AND score IS NOT NULL;",
    check: false
  });
  assert.match(unclosedTxRun.note, /COMMIT/);

  const unclosedDml = course.evaluate({
    lessonId: "dml-write",
    sql: "BEGIN; INSERT INTO courses VALUES (106, '数据库优化', '数据', 4);",
    check: true
  });
  assert.equal(unclosedDml.passed, false);
  assert.match(unclosedDml.feedback, /未结束的事务/);
});

test("index and EXPLAIN QUERY PLAN lessons reject SCAN and block non-index DDL/DML", () => {
  const dropAttempt = course.evaluate({
    lessonId: "index-explain",
    sql: "DROP TABLE enrollments;",
    check: true
  });
  assert.match(dropAttempt.error, /CREATE INDEX/);

  const wrongIndex = course.evaluate({
    lessonId: "index-explain",
    sql: "CREATE INDEX idx_wrong ON enrollments(grade);",
    check: true
  });
  assert.equal(wrongIndex.passed, false);
  assert.match(wrongIndex.feedback, /SCAN enrollments/);

  const singleColIndex = course.evaluate({
    lessonId: "index-explain",
    sql: "CREATE INDEX idx_single ON enrollments(student_id);",
    check: true
  });
  assert.equal(singleColIndex.passed, false);
  assert.match(singleColIndex.feedback, /联合索引/);

  // Query returning exact right rows using strftime still fails because of SCAN
  const nonSargable = course.evaluate({
    lessonId: "index-sargable",
    sql: "SELECT id, student_id, exam_date, grade FROM enrollments WHERE strftime('%Y-%m', exam_date) = '2026-04';",
    check: true
  });
  assert.equal(nonSargable.passed, false);
  assert.match(nonSargable.feedback, /全表扫描/);
});

test("at least 12 core lessons include non-empty prediction questions and answers", () => {
  const withPredictions = course.lessons.filter(item => item.question && item.answer);
  assert.ok(withPredictions.length >= 12, "Expected >= 12 prediction questions, got " + withPredictions.length);
  for (const item of withPredictions) {
    assert.ok(item.question.trim().length > 5 && item.answer.trim().length > 10, item.id);
  }
});

test("sql-kit.js generates valid ZIP bytes and executable SQLite schema/seed/solutions", async () => {
  const kitScope = vm.createContext({ TextEncoder, Blob: class { constructor(parts) { this.parts = parts; } } });
  vm.runInContext(readFileSync(join(dir, "sql-kit.js"), "utf8"), kitScope, { filename: "sql-kit.js" });
  const kit = vm.runInContext("SqlPracticeKit", kitScope);
  const drafts = [{ index: 1, id: "select", title: "选择列", sql: "SELECT name, city FROM students;" }];
  const files = kit.buildPracticeKitFiles(course.tables, drafts);
  assert.ok(files["sql-practice-kit/README.md"]);
  assert.ok(files["sql-practice-kit/01_schema_and_seed.sql"]);
  assert.ok(files["sql-practice-kit/02_challenges.sql"]);
  assert.ok(files["sql-practice-kit/03_solutions.sql"]);
  assert.ok(files["sql-practice-kit/my_drafts.sql"]);

  const zipBytes = kit.buildZipBytes(files);
  assert.equal(zipBytes[0], 0x50);
  assert.equal(zipBytes[1], 0x4b);
  assert.equal(zipBytes[2], 0x03);
  assert.equal(zipBytes[3], 0x04);

  const SQL = await initSqlJs();
  const offlineDb = new SQL.Database();
  try {
    offlineDb.run(files["sql-practice-kit/01_schema_and_seed.sql"]);
    for (const [name, table] of Object.entries(course.tables)) {
      const count = offlineDb.exec("SELECT COUNT(*) FROM " + name)[0].values[0][0];
      assert.equal(count, table.rows.length, "offline table row count mismatch: " + name);
    }
    const solResults = offlineDb.exec(files["sql-practice-kit/03_solutions.sql"]);
    assert.ok(solResults.length >= 5, "all challenge solutions and EXPLAIN should execute cleanly");
  } finally {
    offlineDb.close();
  }
});

test("sql-editor helpers provide context completions, paren matching, comment toggle, indent, line move and formatting", () => {
  const edScope = vm.createContext({});
  vm.runInContext(readFileSync(join(dir, "sql-editor.js"), "utf8"), edScope, { filename: "sql-editor.js" });
  const ed = vm.runInContext("({findMatchingParen, extractSqlContext, getSqlCompletions, toggleLineComment, indentLines, moveLines, formatSql})", edScope);
  const schema = { tables: course.tables, activeTables: ["students", "classes"] };

  // Alias resolution + dot completion
  const aliasSql = "SELECT s. FROM students AS s JOIN classes c ON s.class_id = c.id;";
  const ctx = ed.extractSqlContext(aliasSql);
  assert.deepEqual([...ctx.tables], ["students", "classes"]);
  assert.equal(ctx.aliases.get("s"), "students");
  assert.equal(ctx.aliases.get("c"), "classes");

  const dotComp = ed.getSqlCompletions(aliasSql, "SELECT s.".length, schema, false);
  assert.ok(dotComp && dotComp.items.length === course.tables.students.columns.length);
  assert.deepEqual(Array.from(dotComp.items, i => i.label), Array.from(course.tables.students.columns));

  // Table name completion after FROM & function completion after SELECT
  const fromComp = ed.getSqlCompletions("SELECT name FROM st", "SELECT name FROM st".length, schema, false);
  assert.equal(fromComp.items[0].label, "students");
  assert.equal(fromComp.items[0].kind, "table");

  const fnComp = ed.getSqlCompletions("SELECT ro FROM students;", "SELECT ro".length, schema, false);
  assert.ok(fnComp.items.some(i => i.label === "ROUND()" && i.kind === "fn"));

  // Inside comment or string literal disables autocomplete
  assert.equal(ed.getSqlCompletions("SELECT 'st' FROM students;", "SELECT 'st".length, schema, true), null);
  assert.equal(ed.getSqlCompletions("-- SELECT st", "-- SELECT st".length, schema, true), null);

  // Matching parens ignores strings and comments
  const parenSql = "SELECT COALESCE('(', ')'), COUNT(DISTINCT id) -- )\nFROM students;";
  const countOpen = parenSql.indexOf("COUNT(") + "COUNT".length;
  const countClose = parenSql.indexOf(") --");
  assert.deepEqual([...ed.findMatchingParen(parenSql, countOpen + 1)], [countOpen, countClose]);
  assert.deepEqual([...ed.findMatchingParen(parenSql, countClose + 1)], [countOpen, countClose]);
  assert.equal(ed.findMatchingParen(parenSql, parenSql.indexOf("'('") + 2), null);

  // Comment toggle round-trip (single and multi-line)
  const twoLines = "SELECT name\nFROM students;";
  const commented = ed.toggleLineComment(twoLines, 0, twoLines.length);
  assert.equal(commented.text, "-- SELECT name\n-- FROM students;");
  const uncommented = ed.toggleLineComment(commented.text, commented.selStart, commented.selEnd);
  assert.equal(uncommented.text, twoLines);

  // Indent & outdent multi-line block
  const indented = ed.indentLines(twoLines, 0, twoLines.length, false);
  assert.equal(indented.text, "  SELECT name\n  FROM students;");
  const outdented = ed.indentLines(indented.text, indented.selStart, indented.selEnd, true);
  assert.equal(outdented.text, twoLines);

  // Move line up/down
  const movedDown = ed.moveLines(twoLines, 0, 5, 1);
  assert.equal(movedDown.text, "FROM students;\nSELECT name");
  const movedUp = ed.moveLines(movedDown.text, movedDown.selStart, movedDown.selEnd, -1);
  assert.equal(movedUp.text, twoLines);

  // formatSql formats clauses cleanly while preserving strings, comments and BETWEEN...AND
  const messy = "select name, count(id) as n from students where score between 80 and 95 and city = '杭州' /* keep */ group by name order by n desc;";
  const formatted = ed.formatSql(messy);
  assert.equal(
    formatted,
    "SELECT name, COUNT(id) AS n\nFROM students\nWHERE score BETWEEN 80 AND 95\n  AND city = '杭州' /* keep */\nGROUP BY name\nORDER BY n DESC;"
  );
});

test("playground mode supports isolated 5-table queries, writes and EXPLAIN QUERY PLAN", () => {
  const freeRun = course.evaluate({
    lessonId: "__playground",
    sql: "SELECT s.name, c.title, co.name AS course_name, e.grade FROM enrollments AS e JOIN students AS s ON s.id = e.student_id JOIN classes AS c ON c.id = s.class_id JOIN courses AS co ON co.id = e.course_id ORDER BY e.id;",
    check: false
  });
  assert.equal(freeRun.result.rows.length, 13);
  assert.equal(freeRun.result.columns[2], "course_name");

  const planRun = course.evaluate({
    lessonId: "__playground",
    sql: "CREATE INDEX idx_pg_sc ON enrollments(student_id, course_id);\nSELECT student_id, course_id FROM enrollments WHERE student_id = 1;",
    check: true
  });
  assert.ok(planRun.result.rows.length > 0);
  assert.equal(course.checkPlanUsesIndex(planRun.plan, "enrollments"), "");

  // Ensure playground DDL does not leak into course databases
  assert.equal(
    course.query(dbs[0], "SELECT COUNT(*) FROM sqlite_master WHERE name = 'idx_pg_sc'").rows[0][0],
    0
  );
});

test("diagnoseSqlError translates common SQLite errors into actionable Chinese tips", () => {
  const scope = vm.createContext({
    document: { createElement: () => ({}), body: { classList: { contains: () => false } } },
    matchMedia: () => ({ matches: false }),
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: () => {},
    performance: { now: () => 0 }
  });
  vm.runInContext(readFileSync(join(dir, "sql-editor.js"), "utf8"), scope, { filename: "sql-editor.js" });
  const diagnose = vm.runInContext("diagnoseSqlError", scope);

  assert.match(diagnose("no such column: 杭州", "SELECT * FROM students WHERE city = 杭州"), /英文单引号/);
  assert.match(diagnose("ambiguous column name: id", "SELECT id FROM students JOIN classes"), /别名前缀/);
  assert.match(diagnose("misuse of aggregate: COUNT()", "SELECT * FROM students WHERE COUNT(*) > 1"), /HAVING/);
  assert.match(diagnose('near "，": syntax error', "SELECT name，city FROM students"), /英文半角符号/);
  assert.match(diagnose('near "FROM": syntax error', "SELECT name, FROM students"), /多余|多写了一个英文逗号/);
  assert.equal(diagnose("练习数据只供查询，请用 SELECT 读取。"), "练习数据只供查询，请用 SELECT 读取。");
});

test("extractStatementAtCursor splits multi-statement scripts and ignores comments/semicolons in strings", () => {
  const scope = vm.createContext({
    document: { createElement: () => ({}), body: { classList: { contains: () => false } } },
    matchMedia: () => ({ matches: false }),
    requestAnimationFrame: () => 0,
    cancelAnimationFrame: () => {},
    performance: { now: () => 0 }
  });
  vm.runInContext(readFileSync(join(dir, "sql-editor.js"), "utf8"), scope, { filename: "sql-editor.js" });
  const extract = vm.runInContext("extractStatementAtCursor", scope);

  const script = "SELECT ';';\n-- mid\nSELECT name, city FROM students WHERE city = '杭州';\nSELECT COUNT(*) FROM classes;";
  const secondIdx = script.indexOf("city = '杭州'");
  const hit2 = extract(script, secondIdx);
  assert.equal(hit2.index, 2);
  assert.equal(hit2.total, 3);
  assert.equal(hit2.text, "-- mid\nSELECT name, city FROM students WHERE city = '杭州'");

  const hit3 = extract(script, script.length);
  assert.equal(hit3.index, 3);
  assert.equal(hit3.text, "SELECT COUNT(*) FROM classes");
});

test("parseCsvToTable infers schema types, handles quoted cells and avoids name collisions", () => {
  const scope = vm.createContext({
    Blob: class { constructor(parts) { this.parts = parts; } },
    URL: { createObjectURL: () => "", revokeObjectURL() {} },
    TextEncoder,
    document: { createElement: () => ({ click() {}, remove() {} }), body: { append() {} } }
  });
  vm.runInContext(readFileSync(join(dir, "sql-kit.js"), "utf8"), scope, { filename: "sql-kit.js" });
  const kit = vm.runInContext("SqlPracticeKit", scope);

  const csv = '\uFEFFid,订单 金额,备注\r\n1,99.5,"含逗号, 描述"\r\n2,120,"双""引号"""\r\n3,,\r\n';
  const tbl = kit.parseCsvToTable(csv, "students.csv", Object.keys(course.tables));
  assert.equal(tbl.name, "students_2");
  assert.deepEqual(Array.from(tbl.columns), ["id", "col_2", "col_3"]);
  assert.match(tbl.schema, /"id" INTEGER/);
  assert.match(tbl.schema, /"col_2" REAL/);
  assert.match(tbl.schema, /"col_3" TEXT/);
  assert.equal(tbl.rows.length, 3);
  assert.equal(tbl.rows[0][2], "含逗号, 描述");
  assert.equal(tbl.rows[1][2], '双"引号"');
  assert.equal(tbl.rows[2][1], null);
});

test("playground evaluates queries against imported custom CSV tables in isolated DB", () => {
  const scope = vm.createContext({
    Blob: class { constructor(parts) { this.parts = parts; } },
    URL: { createObjectURL: () => "", revokeObjectURL() {} },
    TextEncoder,
    document: { createElement: () => ({ click() {}, remove() {} }), body: { append() {} } }
  });
  vm.runInContext(readFileSync(join(dir, "sql-kit.js"), "utf8"), scope, { filename: "sql-kit.js" });
  const kit = vm.runInContext("SqlPracticeKit", scope);
  const tbl = kit.parseCsvToTable("item,qty,price\n笔记本,2,35\n机械键盘,1,299\n", "orders.csv", Object.keys(course.tables));

  const res = course.evaluate({
    lessonId: "__playground",
    sql: "SELECT item, qty * price AS total FROM orders ORDER BY total DESC;",
    check: false,
    customTables: [tbl]
  });
  assert.equal(res.result.rows.length, 2);
  assert.deepEqual(res.result.rows[0], ["机械键盘", 299]);
});

test("scroll architecture prevents nested vertical scrollbars and underline regressions", () => {
  const courseCss = readFileSync(join(dir, "course.css"), "utf8");
  const editorCss = readFileSync(join(dir, "sql-editor.css"), "utf8");
  assert.equal(/underline/i.test(courseCss + "\n" + editorCss), false);
  assert.match(courseCss, /@media\s*\(min-width:\s*761px\)[\s\S]*?\.training-app\s*\{[^}]*height:\s*100dvh;[^}]*overflow:\s*hidden;/);
  assert.match(courseCss, /\.lesson-layout\s*\{[\s\S]*@media\s*\(min-width:\s*761px\)[\s\S]*?\.lesson-layout\s*\{[^}]*flex:\s*1\s+1\s+0;[^}]*height:\s*auto;/);
  assert.match(courseCss, /\.practice-pane\s*\{[^}]*overflow:\s*hidden;/);
  assert.match(courseCss, /\.output-panel\s*\{[^}]*flex:\s*1\s+1\s+0;/);
  assert.match(courseCss, /\.result-body\s*\{[^}]*overflow-y:\s*auto;[^}]*overscroll-behavior:\s*contain;/);
  assert.match(courseCss, /\.table-scroll\s*\{[^}]*overflow-y:\s*hidden;/);
  assert.match(courseCss, /\.editor-panel\s*\{[^}]*max-height:\s*calc\(100%\s*-\s*170px\);/);
  assert.doesNotMatch(courseCss, /\.history-item pre\s*\{[^}]*overflow-y:\s*auto;/);
  assert.match(courseCss, /\.result-summary:has\(#status\.error:not\(\[hidden\]\)\)/);
  assert.match(courseCss, /\.result-summary:has\(#status\.good:not\(\[hidden\]\)\)/);

  const html = readFileSync(join(dir, "index.html"), "utf8");
  const courseJs = readFileSync(join(dir, "course.js"), "utf8");
  assert.match(html, /#111317/);
  assert.match(courseJs, /#111317/);
});

test("formatSql preserves Chinese identifiers, quoted names, % modulo, is idempotent, and keeps all 32 lessons passing", () => {
  const edScope = vm.createContext({});
  vm.runInContext(readFileSync(join(dir, "sql-editor.js"), "utf8"), edScope, { filename: "sql-editor.js" });
  const ed = vm.runInContext("({formatSql, extractSqlContext, getSqlCompletions, diagnoseSqlError, extractStatementAtCursor})", edScope);

  // Modulo & Chinese identifiers + quoted names + dot completion
  const sample = "select a.编号, a.姓名, id % 2 as mod2, `字段名` from students a where a.成绩 >= 80;";
  const fmt = ed.formatSql(sample);
  assert.match(fmt, /a\.编号/);
  assert.match(fmt, /a\.姓名/);
  assert.match(fmt, /id % 2 AS mod2/);
  assert.match(fmt, /`字段名`/);
  assert.match(fmt, /WHERE a\.成绩 >= 80;/);
  assert.equal(ed.formatSql(fmt), fmt);

  // Exhaustive stress test across ALL 32 lesson solutions, starters & examples
  for (const lesson of course.lessons) {
    const fSol = ed.formatSql(lesson.solution);
    assert.equal(ed.formatSql(fSol), fSol, lesson.id + " solution formatSql must be idempotent");
    const check = course.evaluate({ sql: fSol, lessonId: lesson.id, check: true });
    assert.equal(check.passed, true, lesson.id + " formatted solution must pass grading: " + (check.feedback || check.error));

    for (const field of ["starter", "example"]) {
      const fVal = ed.formatSql(lesson[field]);
      assert.equal(ed.formatSql(fVal), fVal, lesson.id + " " + field + " formatSql must be idempotent");
      if (!lesson.mode && !/^--/.test(fVal.trim())) {
        const res = course.evaluate({ sql: fVal, lessonId: lesson.id, check: false });
        assert.equal(Boolean(res.error), false, lesson.id + " formatted " + field + " errored: " + res.error);
      }
    }
  }
});

test("CSV import guards SQLite reserved keywords for table and column names and executes cleanly", () => {
  const scope = vm.createContext({
    Blob: class { constructor(parts) { this.parts = parts; } },
    URL: { createObjectURL: () => "", revokeObjectURL() {} },
    TextEncoder,
    document: { createElement: () => ({ click() {}, remove() {} }), body: { append() {} } }
  });
  vm.runInContext(readFileSync(join(dir, "sql-kit.js"), "utf8"), scope, { filename: "sql-kit.js" });
  const kit = vm.runInContext("SqlPracticeKit", scope);

  const tbl = kit.parseCsvToTable("select,group,where,limit,values\n1,a,b,10,99\n2,c,d,20,88\n", "order.csv", Object.keys(course.tables));
  assert.equal(tbl.name, "order_tbl");
  assert.deepEqual(Array.from(tbl.columns), ["select_col", "group_col", "where_col", "limit_col", "values_col"]);

  const res = course.evaluate({
    lessonId: "__playground",
    sql: "SELECT select_col, group_col, values_col FROM order_tbl WHERE limit_col > 10;",
    check: false,
    customTables: [tbl]
  });
  assert.equal(res.result.rows.length, 1);
  assert.deepEqual(res.result.rows[0], [2, "c", 88]);
});

test("diagnoseSqlError masks comments/strings before full-width check and extractStatementAtCursor handles leading gaps", () => {
  const edScope = vm.createContext({});
  vm.runInContext(readFileSync(join(dir, "sql-editor.js"), "utf8"), edScope, { filename: "sql-editor.js" });
  const ed = vm.runInContext("({diagnoseSqlError, extractStatementAtCursor})", edScope);

  // Comment containing Chinese punctuation must NOT trigger false full-width error
  const tip = ed.diagnoseSqlError('near "SELEC": syntax error', "-- 请在这里写，分号；别漏\nSELEC * FROM students;");
  assert.doesNotMatch(tip, /全角符号/);
  assert.match(ed.diagnoseSqlError("table x has 2 columns but 3 values were supplied", ""), /2.*3|3.*2/);
  assert.match(ed.diagnoseSqlError("wrong number of arguments to function ROUND()", ""), /ROUND/);

  // Cursor on blank line before stmt 2 selects stmt 2
  const multi = "SELECT 1;\n\nSELECT 2;";
  const gapPos = multi.indexOf("\n\n") + 2;
  const hit = ed.extractStatementAtCursor(multi, gapPos);
  assert.equal(hit.index, 2);
  assert.equal(hit.text, "SELECT 2");

  // Playground "查看计划" handles explicit EXPLAIN QUERY PLAN prefix cleanly
  const pgExplain = course.evaluate({
    lessonId: "__playground",
    sql: "EXPLAIN QUERY PLAN SELECT * FROM students WHERE id = 1;",
    check: true
  });
  assert.ok(pgExplain.plan && pgExplain.plan.rows.length > 0);
});
