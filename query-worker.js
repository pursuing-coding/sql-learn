/**
 * query-worker.js — 基于 sql.js (SQLite WASM) 的隔离查询与判题 Web Worker。
 * 负责只读查询、双数据集判题、隔离可写沙箱（DML/DDL/事务）、EXPLAIN QUERY PLAN 分析与自由演练场（__playground）。
 */
"use strict";

const assetVersion = self.location.search;
importScripts("./vendor/sql.js-1.17.0/sql-wasm.js", "./data.js" + assetVersion, "./lessons.js" + assetVersion);

let sqlModule;

function database(SQL, alternate, options = {}) {
  const db = new SQL.Database();
  if (options.writable) db.run("PRAGMA foreign_keys = ON");
  for (const [name, table] of Object.entries(tables)) {
    db.run("CREATE TABLE " + name + " (" + table.schema + ")");
    const insert = db.prepare("INSERT INTO " + name + " VALUES (" + table.columns.map(() => "?").join(", ") + ")");
    try {
      for (const row of alternate ? alternateRows[name] : table.rows) insert.run(row);
    } finally {
      insert.free();
    }
  }
  if (Array.isArray(options.customTables)) {
    for (const tbl of options.customTables) {
      if (!tbl || !tbl.name || !tbl.schema || !Array.isArray(tbl.columns)) continue;
      const qName = '"' + String(tbl.name).replace(/"/g, '""') + '"';
      db.run("CREATE TABLE " + qName + " (" + tbl.schema + ")");
      if (Array.isArray(tbl.rows) && tbl.rows.length > 0) {
        const insert = db.prepare("INSERT INTO " + qName + " VALUES (" + tbl.columns.map(() => "?").join(", ") + ")");
        try {
          for (const row of tbl.rows) insert.run(row);
        } finally {
          insert.free();
        }
      }
    }
  }
  if (options.setupSql) db.run(options.setupSql);
  if (!options.writable) db.run("PRAGMA query_only = ON");
  return db;
}

let databasePair;
const queued = [];
const databases = initSqlJs({ locateFile: name => new URL("./vendor/sql.js-1.17.0/" + name, self.location.href).href })
  .then(SQL => {
    sqlModule = SQL;
    return [database(SQL, false), database(SQL, true)];
  });

function stripSqlComments(sql) {
  return sql.replace(/(?:--[^\n]*(?:\n|$)|\/\*[\s\S]*?\*\/)/g, " ").trim();
}

function readStatementResult(statement) {
  const columns = statement.getColumnNames();
  const rows = [];
  let limited = false;
  while (statement.step()) {
    if (rows.length === 100) { limited = true; break; }
    rows.push(statement.get());
  }
  return { columns, rows, limited };
}

function query(db, sql) {
  const statements = db.iterateStatements(sql);
  try {
    const statement = statements.next().value;
    if (!statement) throw new Error("请先写一条查询。");
    const firstToken = statement.getSQL().replace(/^(?:\s|;|--[^\n]*(?:\n|$)|\/\*[\s\S]*?\*\/)+/, "");
    if (!/^(SELECT|WITH|VALUES)\b/i.test(firstToken)) throw new Error("练习数据只供查询，请用 SELECT 读取。");
    const result = readStatementResult(statement);
    if (!statements.next().done) throw new Error("每次运行一条查询。");
    return result;
  } finally {
    statements.return();
  }
}

function runStatements(db, sql) {
  const statements = db.iterateStatements(sql);
  let executed = 0;
  let lastResult = null;
  try {
    for (const statement of statements) {
      executed++;
      const res = readStatementResult(statement);
      if (res.columns.length > 0) lastResult = res;
    }
  } finally {
    statements.return();
  }
  if (executed === 0) throw new Error("请先写一条 SQL 语句。");
  return { executed, lastResult };
}

function explainPlan(db, sql) {
  const statements = db.iterateStatements(sql);
  let targetSql;
  try {
    const statement = statements.next().value;
    if (!statement) throw new Error("请先写一条查询。");
    targetSql = statement.getSQL();
    if (!statements.next().done) throw new Error("每次运行一条查询。");
  } finally {
    statements.return();
  }
  const planStatements = db.iterateStatements("EXPLAIN QUERY PLAN " + targetSql);
  try {
    const stmt = planStatements.next().value;
    return readStatementResult(stmt);
  } finally {
    planStatements.return();
  }
}

function checkPlanUsesIndex(plan, tableName, lesson) {
  const detailIdx = plan.columns.indexOf("detail");
  const details = plan.rows.map(row => String(row[detailIdx >= 0 ? detailIdx : row.length - 1] || ""));
  const scanPattern = new RegExp("\\bSCAN\\s+" + tableName + "\\b", "i");
  const searchPattern = new RegExp("\\bSEARCH\\s+" + tableName + "\\s+USING\\s+(?:COVERING\\s+)?INDEX\\b", "i");
  if (details.some(text => scanPattern.test(text))) {
    return "执行计划仍是全表扫描（SCAN " + tableName + "），尚未命中索引。";
  }
  if (!details.some(text => searchPattern.test(text))) {
    return "执行计划未命中 " + tableName + " 的索引（未出现 SEARCH ... USING INDEX）。";
  }
  if (lesson?.planRequirePattern && !details.some(text => lesson.planRequirePattern.test(text))) {
    return lesson.planRequireMessage || "索引尚未覆盖全部查询条件。";
  }
  return "";
}

function rowText(row) {
  const values = row.map(value => {
    if (value === null) return "NULL";
    if (typeof value !== "string") return String(value);
    return "「" + (value.length > 40 ? value.slice(0, 40) + "…" : value) + "」";
  });
  return "（" + values.join("，") + "）";
}

function difference(actual, expected, ordered) {
  if (actual.columns.length !== expected.columns.length) {
    return "需要 " + expected.columns.length + " 列，当前返回 " + actual.columns.length + " 列。按题目顺序应返回 " + expected.columns.join("、") + "。";
  }
  if (actual.limited) return "需要 " + expected.rows.length + " 行，当前返回超过 100 行。";

  const key = row => JSON.stringify(row);
  const remaining = new Map();
  for (const row of expected.rows) {
    const id = key(row);
    remaining.set(id, (remaining.get(id) || 0) + 1);
  }
  let extra;
  let extraCount = 0;
  for (const row of actual.rows) {
    const id = key(row);
    const count = remaining.get(id);
    if (count) remaining.set(id, count - 1);
    else {
      extraCount++;
      if (!extra) extra = row;
    }
  }
  const missing = expected.rows.find(row => remaining.get(key(row)) > 0);
  if (missing || extra) {
    const positions = expected.columns.map(name => actual.columns.indexOf(name));
    const reordered = positions.some((position, index) => position !== index) &&
      positions.every(index => index >= 0) && new Set(positions).size === positions.length;
    if (missing && reordered &&
        actual.rows.some(row => key(positions.map(index => row[index])) === key(missing))) {
      return "请先核对列顺序。题目要求 " + expected.columns.join("、") + "，当前是 " + actual.columns.join("、") + "。";
    }
    const feedback = [];
    if (actual.rows.length !== expected.rows.length) {
      feedback.push("需要 " + expected.rows.length + " 行，当前返回 " + actual.rows.length + " 行。");
    }
    const missingCount = expected.rows.length - actual.rows.length + extraCount;
    if (missing) {
      const label = missingCount === 1 ? "少了一行" : "少了 " + missingCount + " 行，例如";
      feedback.push(label + rowText(missing) + "。");
    }
    if (extra) {
      const label = extraCount === 1 ? "多了一行" : "多了 " + extraCount + " 行，例如";
      feedback.push(label + rowText(extra) + "。");
    }
    return feedback.join("");
  }
  if (ordered) {
    const i = actual.rows.findIndex((row, index) => key(row) !== key(expected.rows[index]));
    if (i >= 0) return "请检查排序。第 " + (i + 1) + " 行应为" + rowText(expected.rows[i]) + "。";
  }
  return "";
}

function hasOpenTransaction(db) {
  try {
    db.run("BEGIN;");
    db.run("ROLLBACK;");
    return false;
  } catch (error) {
    return /within a transaction/i.test(error.message);
  }
}

function evaluateMutateCase(lesson, sql, alternate) {
  const db = database(sqlModule, alternate, { writable: true, setupSql: lesson.setupSql });
  try {
    const { executed, lastResult } = runStatements(db, sql);
    const openTransaction = hasOpenTransaction(db);
    const state = query(db, lesson.verifySql);
    let constraintFeedback = openTransaction ? "检测到未结束的事务，请补充 COMMIT 提交或 ROLLBACK 回滚。" : "";
    if (!constraintFeedback && lesson.constraintChecks) {
      for (const item of lesson.constraintChecks) {
        let rejected = false;
        try { db.run(item.sql); }
        catch { rejected = true; }
        if (!rejected) { constraintFeedback = item.message; break; }
      }
    }
    return { executed, lastResult, state, constraintFeedback, openTransaction };
  } finally {
    db.close();
  }
}

function evaluateMutate(lesson, sql, check, example, useAlternate) {
  if (example) {
    const afterCase = evaluateMutateCase(lesson, lesson.example, useAlternate);
    const beforeCase = evaluateMutateCase(lesson, lesson.comparison.sql, useAlternate);
    return { result: afterCase.state, before: beforeCase.state };
  }
  if (!check) {
    const res = evaluateMutateCase(lesson, sql, useAlternate);
    return {
      result: res.lastResult || res.state,
      note: res.openTransaction
        ? "注意：事务尚未提交或回滚（仍处于 BEGIN 状态），请补充 COMMIT 或 ROLLBACK。"
        : res.lastResult
          ? undefined
          : "已在隔离沙箱执行 " + res.executed + " 条语句，以下为验证表当前状态。"
    };
  }
  let first;
  try { first = evaluateMutateCase(lesson, sql, false); }
  catch (error) { return { error: error.message, alternate: false }; }
  const firstExpected = evaluateMutateCase(lesson, lesson.solution, false).state;
  if (first.openTransaction) {
    return { result: first.state, passed: false, feedback: first.constraintFeedback, expected: firstExpected };
  }
  if (lesson.requirePattern && !lesson.requirePattern.test(stripSqlComments(sql))) {
    return { result: first.state, passed: false, feedback: lesson.requireMessage, expected: firstExpected };
  }
  let feedback = difference(first.state, firstExpected, lesson.ordered) || first.constraintFeedback;
  if (feedback) return { result: first.state, passed: false, feedback, expected: firstExpected };

  const secondExpected = evaluateMutateCase(lesson, lesson.solution, true).state;
  let second;
  try { second = evaluateMutateCase(lesson, sql, true); }
  catch (error) { return { error: error.message, alternate: true }; }
  feedback = difference(second.state, secondExpected, lesson.ordered) || second.constraintFeedback;
  if (feedback) {
    return { result: first.state, passed: false, alternate: true, feedback, expected: secondExpected, alternateResult: second.state };
  }
  return { result: useAlternate ? second.state : first.state, passed: true };
}

function runIndexStatements(db, sql, allowEmpty = false) {
  const statements = db.iterateStatements(sql);
  let count = 0;
  try {
    for (const statement of statements) {
      count++;
      const firstToken = statement.getSQL().replace(/^(?:\s|;|--[^\n]*(?:\n|$)|\/\*[\s\S]*?\*\/)+/, "");
      if (!/^CREATE\s+(?:UNIQUE\s+)?INDEX\b/i.test(firstToken)) {
        throw new Error("本课请使用 CREATE INDEX 创建索引，不要修改表结构或数据。");
      }
      statement.step();
    }
  } finally {
    statements.return();
  }
  if (count === 0 && !allowEmpty) throw new Error("请先编写 CREATE INDEX 语句。");
}

function evaluatePlanCase(lesson, sql, alternate, allowEmpty = false) {
  const db = database(sqlModule, alternate, { writable: true, setupSql: lesson.setupSql });
  try {
    runIndexStatements(db, sql, allowEmpty);
    return explainPlan(db, lesson.planQuery);
  } finally {
    db.close();
  }
}

function evaluatePlan(lesson, sql, check, example, useAlternate) {
  if (example) {
    const afterPlan = evaluatePlanCase(lesson, lesson.example, useAlternate, false);
    const beforePlan = evaluatePlanCase(lesson, lesson.comparison.sql, useAlternate, true);
    return { result: afterPlan, before: beforePlan };
  }
  if (!check) {
    const plan = evaluatePlanCase(lesson, sql, useAlternate, true);
    return { result: plan, note: "以下是目标查询在当前索引下的执行计划（EXPLAIN QUERY PLAN）。" };
  }
  let firstPlan;
  try { firstPlan = evaluatePlanCase(lesson, sql, false, true); }
  catch (error) { return { error: error.message, alternate: false }; }
  const firstExpected = evaluatePlanCase(lesson, lesson.solution, false, false);
  let feedback = checkPlanUsesIndex(firstPlan, lesson.planTargetTable, lesson);
  if (feedback) return { result: firstPlan, passed: false, feedback, expected: firstExpected };

  const secondExpected = evaluatePlanCase(lesson, lesson.solution, true, false);
  let secondPlan;
  try { secondPlan = evaluatePlanCase(lesson, sql, true, true); }
  catch (error) { return { error: error.message, alternate: true }; }
  feedback = checkPlanUsesIndex(secondPlan, lesson.planTargetTable, lesson);
  if (feedback) {
    return { result: firstPlan, passed: false, alternate: true, feedback, expected: secondExpected, alternateResult: secondPlan };
  }
  return { result: useAlternate ? secondPlan : firstPlan, passed: true };
}

function evaluatePlanQueryCase(lesson, sql, alternate) {
  const db = database(sqlModule, alternate, { writable: false, setupSql: lesson.setupSql });
  try {
    const result = query(db, sql);
    const plan = explainPlan(db, sql);
    return { result, plan };
  } finally {
    db.close();
  }
}

function evaluatePlanQuery(lesson, sql, check, example, useAlternate) {
  if (example) {
    const after = evaluatePlanQueryCase(lesson, lesson.example, useAlternate);
    const before = evaluatePlanQueryCase(lesson, lesson.comparison.sql, useAlternate);
    return { result: after.result, plan: after.plan, before: before.result, beforePlan: before.plan };
  }
  if (!check) {
    return evaluatePlanQueryCase(lesson, sql, useAlternate);
  }
  let first;
  try { first = evaluatePlanQueryCase(lesson, sql, false); }
  catch (error) { return { error: error.message, alternate: false }; }
  const firstExpected = evaluatePlanQueryCase(lesson, lesson.solution, false);
  let feedback = difference(first.result, firstExpected.result, lesson.ordered);
  if (!feedback) {
    const planMsg = checkPlanUsesIndex(first.plan, lesson.planTargetTable, lesson);
    if (planMsg) feedback = "查询结果正确，但" + planMsg + "请改写 WHERE 条件以命中索引。";
  }
  if (feedback) {
    return { result: first.result, plan: first.plan, passed: false, feedback, expected: firstExpected.result };
  }
  const secondExpected = evaluatePlanQueryCase(lesson, lesson.solution, true);
  let second;
  try { second = evaluatePlanQueryCase(lesson, sql, true); }
  catch (error) { return { error: error.message, alternate: true }; }
  feedback = difference(second.result, secondExpected.result, lesson.ordered);
  if (!feedback) {
    const planMsg = checkPlanUsesIndex(second.plan, lesson.planTargetTable, lesson);
    if (planMsg) feedback = "查询结果正确，但" + planMsg + "请改写 WHERE 条件以命中索引。";
  }
  if (feedback) {
    return {
      result: first.result, plan: first.plan, passed: false, alternate: true,
      feedback, expected: secondExpected.result, alternateResult: second.result, alternatePlan: second.plan
    };
  }
  const chosen = useAlternate ? second : first;
  return { result: chosen.result, plan: chosen.plan, passed: true };
}

function evaluatePlayground(sql, withPlan, useAlternate, customTables = []) {
  const db = database(sqlModule, useAlternate, { writable: true, customTables });
  try {
    if (!withPlan) {
      const { executed, lastResult } = runStatements(db, sql);
      const openTx = hasOpenTransaction(db);
      const note = openTx
        ? "注意：事务尚未提交或回滚（仍处于 BEGIN 状态），请补充 COMMIT 或 ROLLBACK。"
        : !lastResult
          ? "已在隔离沙箱执行 " + executed + " 条语句（仅当前沙箱有效）。"
          : executed > 1
            ? "已依次执行 " + executed + " 条语句，下表为最后一条查询结果（" + lastResult.rows.length + " 行）。"
            : undefined;
      return {
        result: lastResult || { columns: ["已执行语句数", "沙箱状态"], rows: [[executed, "执行成功（每次独立重置）"]], limited: false },
        note
      };
    }

    const statements = db.iterateStatements(sql);
    const sqlList = [];
    try {
      for (const statement of statements) sqlList.push(statement.getSQL());
    } finally {
      statements.return();
    }
    if (!sqlList.length) throw new Error("请先写一条 SQL 语句。");
    if (sqlList.length > 1) {
      runStatements(db, sqlList.slice(0, -1).join(";\n"));
    }
    let lastSql = sqlList[sqlList.length - 1];
    const leadMatch = lastSql.match(/^((?:\s|;|--[^\n]*(?:\n|$)|\/\*[\s\S]*?\*\/)*)(.*)$/s);
    const cleanedTail = (leadMatch ? leadMatch[2] : lastSql).replace(/^EXPLAIN\s+(?:QUERY\s+PLAN\s+)?/i, "");
    lastSql = (leadMatch ? leadMatch[1] : "") + cleanedTail;
    const firstToken = lastSql.replace(/^(?:\s|;|--[^\n]*(?:\n|$)|\/\*[\s\S]*?\*\/)+/, "");
    if (!/^(SELECT|WITH|VALUES)\b/i.test(firstToken)) {
      throw new Error("最后一条请编写 SELECT / WITH 查询语句，以便查看执行计划。");
    }
    const result = query(db, lastSql);
    const plan = explainPlan(db, lastSql);
    const note = sqlList.length > 1
      ? "已执行前置 " + (sqlList.length - 1) + " 条语句，以下为最后一条查询的结果与执行计划。"
      : "以下为当前查询的结果与执行计划（EXPLAIN QUERY PLAN）。";
    return { result, plan, note };
  } finally {
    db.close();
  }
}

function evaluate({ sql, lessonId, check, example, useAlternate, customTables }) {
  if (lessonId === "__playground") return evaluatePlayground(sql, check, useAlternate, customTables);
  const [db, alternate] = databasePair;
  const selected = useAlternate ? alternate : db;
  const lesson = lessons.find(item => item.id === lessonId);
  if (lesson.mode === "mutate") return evaluateMutate(lesson, sql, check, example, useAlternate);
  if (lesson.mode === "plan") return evaluatePlan(lesson, sql, check, example, useAlternate);
  if (lesson.mode === "plan-query") return evaluatePlanQuery(lesson, sql, check, example, useAlternate);

  if (example) {
    return { result: query(selected, lesson.example), before: query(selected, lesson.comparison.sql) };
  }
  if (!check) return { result: query(selected, sql) };
  let result;
  try { result = query(db, sql); }
  catch (error) { return { error: error.message, alternate: false }; }
  const expected = query(db, lesson.solution);
  let feedback = difference(result, expected, lesson.ordered);
  if (feedback) return { result, passed: false, feedback, expected };
  const secondExpected = query(alternate, lesson.solution);
  let secondResult;
  try { secondResult = query(alternate, sql); }
  catch (error) { return { error: error.message, alternate: true }; }
  feedback = difference(secondResult, secondExpected, lesson.ordered);
  if (feedback) return { result, passed: false, alternate: true, feedback, expected: secondExpected, alternateResult: secondResult };
  return { result: useAlternate ? secondResult : result, passed: true };
}

function lessonTarget(lesson, index) {
  if (lesson.mode === "mutate") return evaluateMutateCase(lesson, lesson.solution, index === 1).state;
  if (lesson.mode === "plan") return evaluatePlanCase(lesson, lesson.solution, index === 1, false);
  if (lesson.mode === "plan-query") return evaluatePlanQueryCase(lesson, lesson.solution, index === 1).result;
  return query(databasePair[index], lesson.solution);
}

function handle(data) {
  try {
    if (data.type === "lesson-targets") {
      const targets = {};
      for (const lesson of lessons) {
        targets[lesson.id] = [0, 1].map(index => lessonTarget(lesson, index));
      }
      postMessage({ targets });
      return;
    }
    postMessage(evaluate(data));
  }
  catch (error) { postMessage({ error: error.message }); }
}
self.onmessage = ({ data }) => {
  if (!databasePair) queued.push(data);
  else handle(data);
};
databases.then(pair => {
  databasePair = pair;
  postMessage({ ready: true });
  queued.splice(0).forEach(handle);
}, () => postMessage({ initError: true }));
