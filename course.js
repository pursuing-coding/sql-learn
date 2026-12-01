/**
 * course.js — 学习工作台主控制器。
 * 串联课节路由与状态持久化、Worker 调度与预热、三栏工作台/演练场切换、结果行/列级差异高亮与速查弹窗交互。
 */
"use strict";

const assetVersion = new URL(document.currentScript.src).search;
const get = id => document.getElementById(id);
const make = (tag, text) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
};
const storagePrefix = "pursuing-coding.sql-basics.v1.";
const memory = new Map();
const read = key => {
  if (memory.has(key)) return memory.get(key);
  try { return localStorage.getItem(storagePrefix + key); } catch { return null; }
};
const save = (key, value) => {
  memory.set(key, value);
  try { localStorage.setItem(storagePrefix + key, value); }
  catch { get("storage-status").textContent = "浏览器无法保存进度。本次打开页面期间仍可继续练习。"; }
};
const removeSaved = key => {
  memory.delete(key);
  try { localStorage.removeItem(storagePrefix + key); } catch {}
};

let lesson;
let worker;
let standbyWorker;
let pending;
let ready = false;
let standbyReady = false;
let initTimeoutId;
let standbyInitTimeoutId;
let queryTimeoutId;
let editorApi;
let exampleResults;
let targets;
let activeResultTab = "result";
const tabSizes = { result: "", target: "", example: "" };
let resultSql = null;
let sourceName;
let alternateSource = false;
const collapsedChapters = new Set();
const isMac = /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent || "");
const playgroundTemplates = {
  join: "SELECT s.name AS 学生, c.title AS 班级,\n  co.name AS 课程, e.grade AS 成绩\nFROM enrollments AS e\nJOIN students AS s ON s.id = e.student_id\nJOIN classes AS c ON c.id = s.class_id\nJOIN courses AS co ON co.id = e.course_id\nORDER BY e.grade DESC, s.id;",
  window: "WITH ranked AS (\n  SELECT c.title AS 班级, s.name AS 姓名, s.score AS 成绩,\n    ROW_NUMBER() OVER (\n      PARTITION BY s.class_id ORDER BY s.score DESC\n    ) AS 排名\n  FROM students AS s\n  JOIN classes AS c ON c.id = s.class_id\n  WHERE s.score IS NOT NULL\n)\nSELECT * FROM ranked WHERE 排名 <= 2;",
  index: "CREATE INDEX idx_e_student_grade\n  ON enrollments(student_id, grade);\n\nSELECT student_id, course_id, grade\nFROM enrollments\nWHERE student_id = 1\nORDER BY grade DESC;"
};
const playgroundMode = {
  id: "__playground",
  title: "自由演练场",
  heading: "SQL 自由演练场",
  task: "自由组合全部 5 张表（students、classes、courses、enrollments、teachers），或导入本地 CSV 建表，测试建表、写入、事务与 EXPLAIN QUERY PLAN。",
  starter: "SELECT s.name, c.title AS class_name, s.score\nFROM students AS s\nJOIN classes AS c ON c.id = s.class_id\nORDER BY s.score DESC;",
  tables: Object.keys(tables),
  mode: "playground"
};
const isPlayground = () => lesson === playgroundMode;
let lastCourseLesson = lessons[0];
const customTables = new Map();
const allTables = () => isPlayground() && customTables.size > 0
  ? { ...tables, ...Object.fromEntries(customTables) }
  : tables;
const customTablePayload = () => isPlayground() ? Array.from(customTables.values()) : [];

function renderPlaygroundSchemas() {
  const list = get("pg-schema-list");
  list.replaceChildren(...Object.entries(allTables()).map(([name, tbl]) => {
    const item = make("div");
    item.className = "pg-schema-item" + (tbl.custom ? " is-custom" : "");
    const head = make("div");
    head.className = "pg-schema-head";
    const left = make("span");
    left.className = "pg-schema-title";
    left.append(make("code", name));
    if (tbl.custom) {
      const badge = make("small", "CSV");
      badge.className = "pg-csv-badge";
      left.append(badge);
    }
    const right = make("span");
    right.className = "pg-schema-meta";
    right.append(make("span", tbl.label + (tbl.custom ? " · " + tbl.rows.length + " 行" : "")));
    if (tbl.custom) {
      const rm = make("button", "×");
      rm.type = "button";
      rm.className = "pg-remove-btn";
      rm.setAttribute("aria-label", "移除表 " + name);
      rm.addEventListener("click", () => {
        customTables.delete(name);
        renderPlaygroundSchemas();
        updateModeUI(lesson);
        updateSourceOptions();
        if (sourceName === name) sourceData("students", alternateSource);
        else renderSourceTabs();
      });
      right.append(rm);
    }
    head.append(left, right);
    const cols = make("div", tbl.columns.join(", "));
    cols.className = "pg-schema-cols";
    item.append(head, cols);
    return item;
  }));
}
renderPlaygroundSchemas();

function tableView(columns, rows, caption, labels = [], options = {}) {
  const region = make("div");
  region.className = "table-scroll";
  region.tabIndex = 0;
  region.setAttribute("role", "region");
  region.setAttribute("aria-label", caption);
  const table = make("table");
  if (options.highlightPlan) table.className = "plan-table";
  table.setAttribute("aria-label", caption);
  const numericCols = columns.map((_, index) =>
    rows.length > 0 &&
    rows.every(row => row[index] === null || typeof row[index] === "number") &&
    rows.some(row => typeof row[index] === "number")
  );
  const head = table.createTHead().insertRow();
  columns.forEach((column, index) => {
    const th = make("th");
    th.scope = "col";
    if (numericCols[index]) th.className = "numeric";
    if (options.diffCols?.has(index)) th.classList.add("col-diff");
    if (options.onColumnClick) {
      th.classList.add("clickable-col");
      const btn = make("button", column);
      btn.type = "button";
      btn.className = "col-insert-btn";
      btn.title = "点击插入列名 " + column;
      btn.addEventListener("click", () => options.onColumnClick(column));
      th.append(btn);
    } else {
      th.textContent = column;
    }
    if (labels[index]) th.append(make("small", labels[index]));
    head.append(th);
  });
  const detailCol = options.highlightPlan ? columns.indexOf("detail") : -1;
  const body = table.createTBody();
  rows.forEach((values, rowIndex) => {
    const row = body.insertRow();
    if (options.highlightPlan) {
      const detail = String(values[detailCol >= 0 ? detailCol : values.length - 1] || "");
      if (/\bSCAN\b/i.test(detail)) row.classList.add("plan-scan");
      else if (/\bSEARCH\b[\s\S]*\bUSING\s+(?:COVERING\s+)?INDEX\b/i.test(detail)) row.classList.add("plan-search");
    }
    if (options.diffRows?.has(rowIndex)) row.classList.add("row-diff-extra");
    values.forEach((value, index) => {
      const cell = row.insertCell();
      if (typeof value === "number" || numericCols[index]) cell.classList.add("numeric");
      if (value === null) {
        cell.classList.add("null");
        cell.textContent = "NULL";
      } else {
        cell.textContent = String(value);
      }
    });
  });
  region.append(table);
  return region;
}

function updateSourceOptions() {
  const tblMap = allTables();
  const select = get("source-name");
  select.replaceChildren();
  const related = isPlayground() ? Object.keys(tblMap) : (lesson.tables || ["students", "classes"]);
  const allNames = Object.keys(tblMap);
  const otherNames = allNames.filter(name => !related.includes(name));
  const addOption = (parent, name) => {
    const option = make("option", name + " · " + tblMap[name].label);
    option.value = name;
    parent.append(option);
  };
  if (otherNames.length === 0) {
    allNames.forEach(name => addOption(select, name));
    return;
  }
  const primaryGroup = make("optgroup");
  primaryGroup.label = "本课数据表";
  related.filter(name => tblMap[name]).forEach(name => addOption(primaryGroup, name));
  const otherGroup = make("optgroup");
  otherGroup.label = "其他数据表";
  otherNames.forEach(name => addOption(otherGroup, name));
  select.append(primaryGroup, otherGroup);
}

function renderSourceTabs() {
  const tblMap = allTables();
  const container = get("source-tabs");
  const related = (isPlayground() ? Object.keys(tblMap) : (lesson.tables || ["students", "classes"])).filter(name => tblMap[name]);
  container.replaceChildren();
  if (related.length <= 1 && sourceName === related[0]) {
    container.hidden = true;
    return;
  }
  container.hidden = false;
  related.forEach(name => {
    const tbl = tblMap[name];
    const rows = tbl.custom ? tbl.rows : (alternateSource ? alternateRows[name] : tbl.rows);
    const btn = make("button");
    btn.type = "button";
    btn.className = "source-tab";
    btn.setAttribute("role", "tab");
    const active = name === sourceName;
    btn.setAttribute("aria-selected", String(active));
    btn.append(make("code", name), make("span", tbl.label), make("small", String(rows.length)));
    btn.addEventListener("click", () => sourceData(name));
    container.append(btn);
  });
}

function updateSchemaKey() {
  const el = get("schema-key");
  const related = new Set(lesson.tables || ["students", "classes"]);
  const sourceInLesson = related.has(sourceName);
  const activeRels = tableRelations.filter(rel => {
    if (sourceInLesson) return related.has(rel.from) && related.has(rel.to);
    return rel.from === sourceName || rel.to === sourceName;
  });
  const items = [];
  activeRels.forEach((rel, index) => {
    if (index > 0) items.push(" · ");
    items.push(make("code", rel.from + "." + rel.fromCol));
    const arrow = make("span", " → ");
    arrow.setAttribute("aria-label", "关联");
    items.push(arrow, make("code", rel.to + "." + rel.toCol));
  });
  if (lesson.setupSql) {
    if (items.length) items.push(" · ");
    items.push("预设索引：", make("code", "enrollments(exam_date)"));
  }
  el.replaceChildren(...items);
  el.hidden = items.length === 0;
}

function sourceData(name, alternate = alternateSource) {
  const tblMap = allTables();
  sourceName = tblMap[name] ? name : "students";
  alternateSource = alternate;
  const table = tblMap[sourceName];
  const rows = table.custom ? table.rows : (alternate ? alternateRows[sourceName] : table.rows);
  const previewRows = table.custom && rows.length > 50 ? rows.slice(0, 50) : rows;
  get("sample-set").value = alternate ? "second" : "first";
  get("result-group").textContent = alternate ? "第二组数据" : "第一组数据";
  get("source-size").textContent = (previewRows.length < rows.length ? "前 " + previewRows.length + " / " : "") + rows.length + " 行 · " + table.columns.length + " 列";
  get("source-table").replaceChildren(tableView(table.columns, previewRows, table.label, table.labels, {
    onColumnClick: column => {
      if (editorApi) editorApi.insertText(column);
    }
  }));
  get("source-name").value = sourceName;
  renderSourceTabs();
  updateSchemaKey();
}

function appendSqlTextNodes(nodes, text) {
  if (!text) return;
  const sqlTokenRe = /\b(?:IS\s+NOT\s+NULL|IS\s+NULL|SELECT\s+DISTINCT|GROUP\s+BY|ORDER\s+BY|PARTITION\s+BY|LEFT\s+JOIN|INNER\s+JOIN|RIGHT\s+JOIN|FULL\s+OUTER\s+JOIN|UNION\s+ALL|NOT\s+EXISTS|NOT\s+IN|CASE\s+WHEN|WITH\s+RECURSIVE|INSERT\s+INTO|DELETE\s+FROM|CREATE\s+TABLE|CREATE\s+INDEX|EXPLAIN\s+QUERY\s+PLAN|EXPLAIN\s+ANALYZE|SEARCH\s+USING\s+INDEX|USING\s+INDEX|PRIMARY\s+KEY|FOREIGN\s+KEY|NOT\s+NULL|NULLS\s+LAST|START\s+TRANSACTION|ON\s+CONFLICT\s+DO\s+UPDATE|ON\s+DUPLICATE\s+KEY\s+UPDATE)\b|[a-zA-Z_][a-zA-Z_0-9]*\((?:[^()]+|\([^()]*\))*\)|[a-zA-Z_][a-zA-Z_0-9]*(?:-[a-zA-Z_0-9]+|\.[a-zA-Z_][a-zA-Z_0-9]*)?/g;
  let last = 0;
  for (const match of text.matchAll(sqlTokenRe)) {
    const token = match[0];
    if (/^(?:SQL|SQLite|MySQL|PostgreSQL|B-Tree|CTE|DML|DDL|SARGable|YYYY-MM)$/i.test(token)) continue;
    if (match.index > last) nodes.push(text.slice(last, match.index));
    nodes.push(make("code", token));
    last = match.index + token.length;
  }
  if (last < text.length) nodes.push(text.slice(last));
}

function setInstruction(target, instruction) {
  const el = typeof target === "string" ? get(target) : target;
  if (!el) return;
  if (!instruction) {
    el.textContent = "";
    return;
  }
  const nodes = [];
  let last = 0;
  for (const match of instruction.matchAll(/`([^`]+)`/g)) {
    if (match.index > last) appendSqlTextNodes(nodes, instruction.slice(last, match.index));
    nodes.push(make("code", match[1]));
    last = match.index + match[0].length;
  }
  if (last < instruction.length) appendSqlTextNodes(nodes, instruction.slice(last));
  el.replaceChildren(...nodes);
}

function scrollRailToActive(activeLink) {
  const rail = get("chapters");
  if (!activeLink || !rail || matchMedia("(max-width: 1060px)").matches) return;
  const railRect = rail.getBoundingClientRect();
  const linkRect = activeLink.getBoundingClientRect();
  const pad = 28;
  if (linkRect.top < railRect.top + pad) {
    rail.scrollTop -= railRect.top + pad - linkRect.top;
  } else if (linkRect.bottom > railRect.bottom - pad) {
    rail.scrollTop += linkRect.bottom - (railRect.bottom - pad);
  }
}

function navigation() {
  const select = get("lesson-select");
  select.replaceChildren();
  const chapters = get("chapters");
  chapters.replaceChildren();
  let details;
  let list;
  let group;
  let summary;
  let chapterTitle = "";
  let chapterHasActive = false;
  let chapterTotal = 0;
  let chapterPassed = 0;
  let completed = 0;
  const sections = {
    select: "基础查询",
    "in-like": "表达式与函数",
    aggregate: "统计与分组",
    join: "多表与集合",
    cte: "CTE 与窗口函数",
    "dml-write": "写入、建表与事务",
    "index-explain": "索引与查询优化"
  };
  const flushChapter = () => {
    if (!summary) return;
    summary.append(make("span", chapterPassed + "/" + chapterTotal));
    if (chapterHasActive) {
      collapsedChapters.delete(chapterTitle);
      details.open = true;
    } else {
      details.open = !collapsedChapters.has(chapterTitle);
    }
  };
  lessons.forEach((item, index) => {
    if (sections[item.id]) {
      flushChapter();
      chapterTitle = sections[item.id];
      chapterTotal = 0;
      chapterPassed = 0;
      chapterHasActive = false;
      details = make("details");
      details.className = "chapter";
      summary = make("summary");
      summary.append(make("span", chapterTitle));
      details.append(summary);
      list = make("ul");
      details.append(list);
      const currentChapter = chapterTitle;
      const currentDetails = details;
      details.addEventListener("toggle", () => {
        if (currentDetails.open) collapsedChapters.delete(currentChapter);
        else collapsedChapters.add(currentChapter);
      });
      chapters.append(details);
      group = make("optgroup");
      group.label = chapterTitle;
      select.append(group);
    }
    const passed = read("passed." + item.id) === "1";
    chapterTotal++;
    if (passed) {
      completed++;
      chapterPassed++;
    }
    if (item === lesson) chapterHasActive = true;
    const option = make("option", (index + 1) + ". " + item.title + (passed ? "（已通过）" : ""));
    option.value = item.id;
    group.append(option);
    const link = make("a");
    link.href = "#" + item.id;
    link.append(make("span", String(index + 1).padStart(2, "0")), make("strong", item.title));
    if (item === lesson) link.setAttribute("aria-current", "page");
    if (passed) {
      const mark = make("span", "✓");
      mark.setAttribute("aria-label", "已通过");
      link.append(mark);
    }
    const row = make("li");
    row.append(link);
    list.append(row);
  });
  flushChapter();
  const pgGroup = make("optgroup");
  pgGroup.label = "自由探索";
  const pgOption = make("option", "自由演练场（全部 5 张表）");
  pgOption.value = "playground";
  pgGroup.append(pgOption);
  select.append(pgGroup);

  const pgBox = make("div");
  pgBox.className = "rail-playground";
  const pgLink = make("a");
  pgLink.href = "#playground";
  pgLink.append(make("span", "∞"), make("strong", "自由演练场"), make("small", "5 表"));
  if (isPlayground()) pgLink.setAttribute("aria-current", "page");
  pgBox.append(pgLink);
  chapters.append(pgBox);

  select.value = isPlayground() ? "playground" : lesson.id;
  get("lesson-name").textContent = select.selectedOptions[0].parentElement.label;
  get("progress-bar").max = lessons.length;
  get("progress-bar").value = completed;
  const pct = Math.round((completed / lessons.length) * 100);
  get("progress").textContent = completed + " / " + lessons.length + " · " + pct + "%";

  const prevStep = get("prev-lesson");
  const nextStep = get("next-lesson");
  if (isPlayground()) {
    prevStep.hidden = false;
    prevStep.href = "#" + lastCourseLesson.id;
    prevStep.textContent = "‹ 返回课程";
    prevStep.title = "返回「" + lastCourseLesson.title + "」(Alt+←)";
    nextStep.hidden = true;
    get("next").hidden = true;
    get("completion").textContent = completed === lessons.length ? "已完成全部 " + completed + " 课。" : "";
    return;
  }

  const currentIdx = lessons.indexOf(lesson);
  const prev = lessons[currentIdx - 1];
  const next = lessons[currentIdx + 1];
  prevStep.hidden = !prev;
  if (prev) {
    prevStep.href = "#" + prev.id;
    prevStep.textContent = "‹ 上一课";
    prevStep.title = "上一课：" + prev.title + " (Alt+←)";
  }
  nextStep.hidden = !next;
  if (next) {
    nextStep.href = "#" + next.id;
    nextStep.textContent = "下一课 ›";
    nextStep.title = "下一课：" + next.title + " (Alt+→)";
  }

  const passed = read("passed." + lesson.id) === "1";
  get("next").hidden = !next || !passed;
  if (next) {
    get("next").href = "#" + next.id;
    get("next").textContent = "下一课 · " + next.title;
  }
  get("completion").textContent = completed === lessons.length ? "已完成全部 " + completed + " 课。" : "";
}

function setStatus(text, kind = "") {
  const status = get("status");
  status.className = kind;
  status.textContent = text;
}
function dimensions(result) {
  const rows = result.limited ? "前 " + result.rows.length + " 行" : result.rows.length + " 行";
  return rows + " · " + result.columns.length + " 列";
}
function showPlan(plan) {
  const box = get("plan-box");
  if (!plan) {
    box.hidden = true;
    get("plan-output").replaceChildren();
    return;
  }
  get("plan-output").replaceChildren(tableView(plan.columns, plan.rows, "查询执行计划", [], { highlightPlan: true }));
  box.hidden = false;
}
function targetCaption() {
  return lesson.mode === "plan" ? "预期执行计划" : lesson.mode === "mutate" ? "预期表状态" : "预期输出";
}
function setResultTab(tab) {
  if (tab === "example" && get("tab-example").hidden) tab = "result";
  if (tab === "target" && get("tab-target").hidden) tab = "result";
  if (tab === "history" && get("tab-history").hidden) tab = "result";
  activeResultTab = tab;
  const map = {
    result: ["tab-result", "pane-result"],
    target: ["tab-target", "pane-target"],
    example: ["tab-example", "pane-example"],
    history: ["tab-history", "pane-history"]
  };
  for (const [key, [btnId, paneId]] of Object.entries(map)) {
    const selected = key === tab;
    get(btnId).setAttribute("aria-selected", String(selected));
    get(paneId).hidden = !selected;
  }
  get("result-size").textContent = tab === "history" ? "" : (tabSizes[tab] || "");
  const heading = tab === "target" ? targetCaption() : tab === "example" ? "示例对照" : tab === "history" ? "运行历史" : "查询结果";
  get("result-heading").querySelector("span").textContent = heading;
  const resultBody = get("results")?.querySelector(".result-body");
  if (resultBody) resultBody.scrollTop = 0;
}

function readHistory(id) {
  try {
    const parsed = JSON.parse(read("history." + id) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function renderHistoryPane() {
  if (!lesson) return;
  const items = readHistory(lesson.id);
  const tab = get("tab-history");
  tab.hidden = items.length === 0;
  if (tab.hidden && activeResultTab === "history") setResultTab("result");
  get("history-count").textContent = items.length ? "最近 " + items.length + " 条执行记录（本地保存）" : "";
  const list = get("history-list");
  list.replaceChildren(...items.map(entry => {
    const card = make("div");
    card.className = "history-item";
    const meta = make("div");
    meta.className = "history-meta";
    const left = make("div");
    left.className = "history-summary";
    const dot = make("span");
    dot.className = "history-dot is-" + (entry.kind || "ok");
    left.append(dot, make("span", entry.summary || "已运行"), make("small", entry.time || ""));
    const restoreBtn = make("button", "恢复");
    restoreBtn.type = "button";
    restoreBtn.className = "inline-jump history-restore";
    restoreBtn.addEventListener("click", () => {
      if (pending) stopQuery();
      const ed = get("editor");
      ed.value = entry.sql;
      ed.dispatchEvent(new Event("input", { bubbles: true }));
      flushDraft();
      if (editorApi) editorApi.refresh();
      setResultTab("result");
      ed.focus();
    });
    meta.append(left, restoreBtn);
    const pre = make("pre");
    const code = make("code");
    if (typeof renderSql === "function") renderSql(code, entry.sql);
    else code.textContent = entry.sql;
    pre.append(code);
    card.append(meta, pre);
    return card;
  }));
}

function pushHistory(id, sql, kind, summary) {
  const trimmed = String(sql || "").trim();
  if (!trimmed) return;
  const now = new Date();
  const time = String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0") + ":" + String(now.getSeconds()).padStart(2, "0");
  const list = readHistory(id);
  if (list[0] && list[0].sql === trimmed && list[0].kind === kind) {
    list[0] = { sql: trimmed, kind, summary, time };
  } else {
    list.unshift({ sql: trimmed, kind, summary, time });
    if (list.length > 10) list.length = 10;
  }
  save("history." + id, JSON.stringify(list));
  if (lesson && lesson.id === id) renderHistoryPane();
}
function renderEmptyState() {
  const empty = get("result-empty");
  const hint = get("empty-hint");
  const shape = get("empty-shape");
  const shortcut = isMac ? "⌘↵" : "Ctrl↵";
  if (isPlayground()) {
    hint.textContent = "按 " + shortcut + " 自由执行任意 SQL，或点击「查看计划」分析 EXPLAIN QUERY PLAN。";
    shape.textContent = "支持 5 张表联查、CTE、窗口函数，以及独立沙箱建表、写入与建索引。";
    empty.hidden = false;
    return;
  }
  if (lesson.mode === "mutate") {
    hint.textContent = "点击「沙箱运行」（" + shortcut + "）查看数据变更，或点击「检查答案」在两组数据上核对。";
  } else if (lesson.mode === "plan") {
    hint.textContent = "点击「查看计划」（" + shortcut + "）查看当前索引下的执行计划，或点击「检查答案」核对。";
  } else {
    hint.textContent = "按 " + shortcut + " 运行查询查看结果，或点击「检查答案」在两组数据上核对。";
  }
  const target = targets?.[lesson.id]?.[alternateSource ? 1 : 0];
  if (lesson.mode === "plan") {
    shape.textContent = "预期：执行计划命中 " + lesson.planTargetTable + " 索引（SEARCH ... USING INDEX）";
  } else if (target) {
    const order = target.rows.length > 1 ? (lesson.ordered ? " · 按题目排序" : " · 行序不限") : "";
    shape.textContent = "预期维度：" + dimensions(target) + order;
  } else {
    shape.textContent = "";
  }
  empty.hidden = false;
}
function renderTargetPane(target = targets?.[lesson.id]?.[alternateSource ? 1 : 0], firstPassed) {
  const label = targetCaption();
  get("tab-target").textContent = label;
  const note = get("target-note");
  const output = get("target-output");
  if (!target) {
    note.textContent = "正在读取本课的" + label + "…";
    output.replaceChildren();
    tabSizes.target = "";
    if (activeResultTab === "target") get("result-size").textContent = "";
    return;
  }
  const order = target.rows.length > 1 ? (lesson.ordered ? " · 按题目排序" : " · 行序不限") : "";
  const sizeText = dimensions(target) + order;
  tabSizes.target = sizeText;
  note.textContent = firstPassed ? "以下为第二组数据的" + label + "：" : "";
  output.replaceChildren(tableView(target.columns, target.rows, "本组" + label, [], { highlightPlan: lesson.mode === "plan" }));
  if (firstPassed) {
    output.append(make("strong", "第一组查询结果（已通过）"));
    output.append(tableView(firstPassed.columns, firstPassed.rows, "第一组查询结果", [], { highlightPlan: lesson.mode === "plan" }));
  }
  if (activeResultTab === "target") get("result-size").textContent = sizeText;
  if (resultSql === null && !pending) renderEmptyState();
}

function findErrorSpan(sql, errorMsg) {
  if (!sql || !errorMsg) return null;
  let token = "";
  const nearMatch = errorMsg.match(/near\s+"([^"]+)"/i);
  const missingMatch = errorMsg.match(/(?:no such (?:column|table)|ambiguous column name):\s*([^\s,;)]+)/i);
  if (nearMatch) token = nearMatch[1];
  else if (missingMatch) token = missingMatch[1];
  if (!token) return null;

  const commentOnly = sql.replace(/--[^\n]*|\/\*[\s\S]*?(?:\*\/|$)/g, match => " ".repeat(match.length));
  const codeOnly = sql.replace(/--[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|'(?:''|[^'])*(?:'|$)|"(?:[^"]|"")*(?:"|$)/g, match => " ".repeat(match.length));
  const candidates = token.includes(".") ? [token, token.split(".").pop()] : [token];
  for (const haystack of [codeOnly, commentOnly]) {
    for (const word of candidates) {
      if (!word) continue;
      const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const pattern = /^[a-zA-Z_0-9]+$/.test(word) ? new RegExp("\\b" + escaped + "\\b", "i") : new RegExp(escaped, "i");
      const hit = pattern.exec(haystack);
      if (hit) return { token: word, start: hit.index, end: hit.index + hit[0].length };
    }
  }
  return null;
}

let lastErrorSpan = null;

function clearResult(resetExample = true) {
  resultSql = null;
  lastErrorSpan = null;
  tabSizes.result = "";
  if (resetExample) {
    exampleResults = null;
    tabSizes.example = "";
    get("tab-example").hidden = true;
    get("example-pair").hidden = true;
    get("example-status").textContent = "";
    get("example-output").replaceChildren();
    get("example-plan-box").hidden = true;
    get("example-plan-output").replaceChildren();
  }
  get("pane-result").scrollTop = 0;
  get("output").replaceChildren();
  showPlan(null);
  get("solution").hidden = true;
  get("solution").open = false;
  get("changed-note").hidden = true;
  get("locate-error").hidden = true;
  get("compare-jump").hidden = true;
  get("status").hidden = false;
  get("result-empty").hidden = true;
  setStatus("");
  renderTargetPane();
  renderHistoryPane();
  if (!pending) renderEmptyState();
  setResultTab("result");
}
function setControls() {
  get("run").disabled = Boolean(pending);
  get("run-example").disabled = Boolean(pending);
  get("check").disabled = Boolean(pending);
  get("sample-set").disabled = Boolean(pending);
  get("stop").hidden = !pending;
}
function stopQuery(message) {
  const wasExample = Boolean(pending?.example);
  clearTimeout(initTimeoutId);
  clearTimeout(standbyInitTimeoutId);
  clearTimeout(queryTimeoutId);
  if (worker) worker.terminate();
  if (standbyWorker) standbyWorker.terminate();
  worker = null;
  standbyWorker = null;
  pending = null;
  ready = false;
  standbyReady = false;
  setControls();
  if (message) {
    if (wasExample) get("example-status").textContent = message;
    else setStatus(message, "error");
  }
}
function computeResultDiff(actual, expected, ordered) {
  const diffRows = new Set();
  const diffCols = new Set();
  if (!actual || !expected) return { diffRows, diffCols };
  const rowKey = row => JSON.stringify(row.map(v => [typeof v, v]));
  if (actual.columns.length !== expected.columns.length) {
    for (let i = expected.columns.length; i < actual.columns.length; i++) diffCols.add(i);
    return { diffRows, diffCols };
  }
  const colSwapped = actual.columns.some((c, i) => c !== expected.columns[i]) &&
    new Set(actual.columns).size === expected.columns.length &&
    expected.columns.every(c => actual.columns.includes(c));
  if (colSwapped) {
    actual.columns.forEach((c, i) => {
      if (c !== expected.columns[i]) diffCols.add(i);
    });
    return { diffRows, diffCols };
  }
  if (ordered) {
    actual.rows.forEach((row, i) => {
      if (i >= expected.rows.length || rowKey(row) !== rowKey(expected.rows[i])) diffRows.add(i);
    });
    return { diffRows, diffCols };
  }
  const counts = new Map();
  expected.rows.forEach(row => {
    const k = rowKey(row);
    counts.set(k, (counts.get(k) || 0) + 1);
  });
  actual.rows.forEach((row, i) => {
    const k = rowKey(row);
    const left = counts.get(k) || 0;
    if (left > 0) counts.set(k, left - 1);
    else diffRows.add(i);
  });
  return { diffRows, diffCols };
}
function showResultTable(result, caption, highlightPlan = false, diff = null) {
  tabSizes.result = dimensions(result);
  if (activeResultTab === "result") get("result-size").textContent = tabSizes.result;
  get("output").replaceChildren(tableView(result.columns, result.rows, caption, [], {
    highlightPlan,
    diffRows: diff?.diffRows,
    diffCols: diff?.diffCols
  }));
}
function showExampleVariant(before) {
  const pair = lesson.comparison;
  const title = before ? pair.label : pair.exampleLabel;
  get("variant-before").setAttribute("aria-pressed", String(before));
  get("variant-after").setAttribute("aria-pressed", String(!before));
  renderSql(get("variant-sql"), before ? pair.sql : lesson.example);
  const result = before ? exampleResults.before : exampleResults.result;
  get("example-status").textContent = alternateSource ? "" : before ? pair.note : lesson.exampleNote;
  tabSizes.example = dimensions(result);
  if (activeResultTab === "example") get("result-size").textContent = tabSizes.example;
  get("example-output").replaceChildren(tableView(result.columns, result.rows, title + "的结果", [], { highlightPlan: lesson.mode === "plan" }));
  const exPlan = before ? exampleResults.beforePlan : exampleResults.plan;
  const exPlanBox = get("example-plan-box");
  if (exPlan) {
    get("example-plan-output").replaceChildren(tableView(exPlan.columns, exPlan.rows, "示例执行计划", [], { highlightPlan: true }));
    exPlanBox.hidden = false;
  } else {
    exPlanBox.hidden = true;
    get("example-plan-output").replaceChildren();
  }
}
function renderResult(data, request) {
  clearTimeout(queryTimeoutId);
  pending = null;
  setControls();
  if (request.example) {
    if (data.error) {
      get("example-status").textContent = "示例加载失败：" + data.error;
      return;
    }
    exampleResults = data;
    get("tab-example").hidden = false;
    get("variant-before").textContent = lesson.comparison.label;
    get("variant-after").textContent = lesson.comparison.exampleLabel;
    get("example-pair").hidden = false;
    showExampleVariant(false);
    setResultTab("example");
    return;
  }
  resultSql = request.fullSql ?? request.sql;
  lastErrorSpan = null;
  get("result-empty").hidden = true;
  get("locate-error").hidden = true;
  get("compare-jump").hidden = true;
  if (request.check && !data.passed) {
    sourceData(sourceName, Boolean(data.alternate));
    renderTargetPane(data.expected, data.alternateResult ? data.result : null);
  }
  if (data.error) {
    showPlan(null);
    tabSizes.result = "";
    if (activeResultTab === "result") get("result-size").textContent = "";
    const span = findErrorSpan(request.sql, data.error);
    if (span) {
      const offset = request.partialOffset || 0;
      lastErrorSpan = { token: span.token, start: span.start + offset, end: span.end + offset };
      const locateBtn = get("locate-error");
      locateBtn.textContent = "定位「" + lastErrorSpan.token + "」";
      locateBtn.hidden = false;
    }
    const friendly = typeof diagnoseSqlError === "function" ? diagnoseSqlError(data.error, request.sql) : data.error;
    const msg = (data.alternate ? "第一组已通过，第二组未通过：" : "") + friendly;
    setStatus(msg, "error");
    pushHistory(request.lessonId, request.fullSql ?? request.sql, "error", friendly.slice(0, 34));
    if (request.check && !isPlayground()) get("solution").hidden = false;
    return;
  }
  const activeResult = data.alternateResult || data.result;
  const diff = request.check && !data.passed && data.expected && lesson.mode !== "plan" && !isPlayground()
    ? computeResultDiff(activeResult, data.expected, lesson.ordered)
    : null;
  showResultTable(activeResult, alternateSource ? "第二组查询结果" : "查询结果", lesson.mode === "plan", diff);
  showPlan(data.alternatePlan || data.plan);
  if (!request.check || isPlayground()) {
    const notice = request.notice ? request.notice + " " : "";
    const prefix = notice + (request.cursorStmt
      ? "已运行第 " + request.cursorStmt.index + "/" + request.cursorStmt.total + " 条语句："
      : request.partial ? "已运行选中 SQL：" : "");
    if (data.note) {
      setStatus(prefix + data.note);
      pushHistory(request.lessonId, request.fullSql ?? request.sql, "ok", data.note.slice(0, 34));
      return;
    }
    const count = data.result.rows.length;
    const msg = prefix + (data.result.limited ? "查询已显示前 100 行。" : count ? "查询返回 " + count + " 行。" : "查询完成，没有匹配的行。");
    setStatus(msg);
    pushHistory(request.lessonId, request.fullSql ?? request.sql, "ok", count + " 行");
    return;
  }
  get("solution").hidden = false;
  if (data.passed) {
    save("passed." + lesson.id, "1");
    navigation();
    setStatus("答案正确，两组数据均通过。", "good");
    pushHistory(request.lessonId, request.fullSql ?? request.sql, "pass", "核对通过");
    return;
  }
  const jump = get("compare-jump");
  jump.textContent = "对照" + targetCaption() + " →";
  jump.hidden = false;
  const failMsg = (data.alternate ? "第一组已通过。请对照第二组数据。" : "") + data.feedback;
  setStatus(failMsg, "error");
  pushHistory(request.lessonId, request.fullSql ?? request.sql, "error", data.feedback.slice(0, 34));
}
function rotateWorkers() {
  if (!standbyWorker) return;
  const finished = worker;
  worker = standbyWorker;
  ready = standbyReady;
  initTimeoutId = standbyInitTimeoutId;
  standbyInitTimeoutId = undefined;
  standbyWorker = null;
  standbyReady = false;
  if (finished) finished.terminate();
  standbyWorker = createWorker(true);
}
function dispatch() {
  clearTimeout(queryTimeoutId);
  queryTimeoutId = setTimeout(() => stopQuery("查询用时过长，已停止。请缩小查询范围后重试。"), 4000);
  worker.postMessage(pending);
}
function createWorker(asStandby) {
  try {
    const active = new Worker("./query-worker.js" + assetVersion);
    const failed = () => {
      active.terminate();
      if (worker === active) {
        clearTimeout(initTimeoutId);
        worker = null;
        ready = false;
        if (pending) stopQuery("SQLite 加载失败。请检查连接，再运行一次。");
        else if (activeResultTab === "target" && !targets) get("target-note").textContent = "暂时无法读取目标结果。点击运行可重试。";
      } else if (standbyWorker === active) {
        clearTimeout(standbyInitTimeoutId);
        standbyWorker = null;
        standbyReady = false;
      }
    };
    active.onerror = failed;
    active.onmessage = ({ data }) => {
      const current = worker === active;
      const standby = standbyWorker === active;
      if (!current && !standby) return;
      if (data.targets) {
        targets = data.targets;
        renderTargetPane();
      } else if (data.initError) {
        failed();
      } else if (data.ready) {
        if (current) {
          clearTimeout(initTimeoutId);
          ready = true;
          if (!targets) active.postMessage({ type: "lesson-targets" });
          if (pending) dispatch();
        } else {
          clearTimeout(standbyInitTimeoutId);
          standbyReady = true;
        }
      } else if (current && pending) {
        const fromExample = pending.example;
        renderResult(data, pending);
        if (fromExample) get("results").focus({ preventScroll: true });
        if (matchMedia("(max-width: 760px)").matches) {
          const results = get("results");
          const bounds = results.getBoundingClientRect();
          if (bounds.top < 0 || bounds.top + Math.min(bounds.height, 180) > innerHeight) {
            results.scrollIntoView({ block: "start" });
          }
        }
        rotateWorkers();
      }
    };
    if (asStandby) standbyInitTimeoutId = setTimeout(failed, 15000);
    else initTimeoutId = setTimeout(failed, 15000);
    return active;
  } catch {
    return null;
  }
}
function ensureWorker() {
  if (!worker) {
    worker = createWorker(false);
    if (!worker) {
      stopQuery("无法启动 SQLite。请通过课程网站打开此页后重试。");
      return;
    }
  }
  if (!standbyWorker) standbyWorker = createWorker(true);
}
function runQuery(check, example = false, cursorOnly = false, notice = "") {
  if (pending) return;
  if (editorApi && editorApi.closeAutocomplete) editorApi.closeAutocomplete();
  if (example) {
    pending = { sql: lesson.example, lessonId: lesson.id, check: false, example: true, useAlternate: alternateSource };
    setControls();
    get("tab-example").hidden = false;
    get("example-status").textContent = "正在加载示例对照…";
    setResultTab("example");
    ensureWorker();
    if (ready) dispatch();
    return;
  }
  clearResult(false);
  get("result-empty").hidden = true;
  const editorEl = get("editor");
  const fullSql = editorEl.value;
  if (!fullSql.trim()) {
    setStatus("先在编辑器中写一条语句。");
    editorEl.focus();
    return;
  }
  let sql = fullSql;
  let partial = false;
  let partialOffset = 0;
  let cursorStmt = null;
  if (!check && editorEl.selectionEnd > editorEl.selectionStart) {
    const selectedText = fullSql.slice(editorEl.selectionStart, editorEl.selectionEnd);
    const stripped = selectedText.replace(/^(?:\s|;|--[^\n]*(?:\n|$)|\/\*[\s\S]*?\*\/)+/, "");
    if (selectedText.trim() && /^(?:SELECT|WITH|INSERT|UPDATE|DELETE|CREATE|BEGIN|EXPLAIN|PRAGMA)\b/i.test(stripped)) {
      sql = selectedText;
      partial = true;
      partialOffset = editorEl.selectionStart;
    }
  } else if (!check && typeof extractStatementAtCursor === "function") {
    const stmt = extractStatementAtCursor(fullSql, editorEl.selectionStart);
    const autoCursor = !isPlayground() && lesson.mode !== "mutate" && lesson.mode !== "plan";
    if (stmt && stmt.total > 1 && (cursorOnly || autoCursor)) {
      sql = stmt.text;
      partial = true;
      partialOffset = stmt.start;
      cursorStmt = { index: stmt.index, total: stmt.total };
    }
  }
  pending = {
    sql,
    lessonId: lesson.id,
    check,
    example: false,
    useAlternate: alternateSource,
    partial,
    partialOffset,
    cursorStmt,
    notice,
    fullSql,
    customTables: customTablePayload()
  };
  setControls();
  setStatus(
    check
      ? (isPlayground() ? "正在分析执行计划…" : "正在检查答案…")
      : cursorStmt
        ? "正在运行光标所在第 " + cursorStmt.index + " 条语句…"
        : partial ? "正在运行选中 SQL…" : "正在执行查询…"
  );
  ensureWorker();
  if (ready) dispatch();
}
function updateModeUI(item) {
  const badge = get("mode-badge");
  const runBtn = get("run");
  const checkBtn = get("check");
  const pg = item === playgroundMode;
  document.body.classList.toggle("is-playground", pg);
  const runLabel = item.mode === "mutate" ? "沙箱运行" : item.mode === "plan" ? "查看计划" : "运行查询";
  runBtn.querySelector("span").textContent = runLabel;
  checkBtn.querySelector("span").textContent = pg ? "查看计划" : "检查答案";
  checkBtn.title = pg ? "执行前置语句并分析最后一条查询的执行计划" : "在两组数据上核对答案";
  if (pg) {
    badge.textContent = "自由沙箱 · 全部 " + Object.keys(allTables()).length + " 张表";
    badge.hidden = false;
  } else if (item.mode === "mutate") {
    badge.textContent = "可写沙箱 · 每次重置";
    badge.hidden = false;
  } else if (item.mode === "plan" || item.mode === "plan-query") {
    badge.textContent = "执行计划分析";
    badge.hidden = false;
  } else {
    badge.textContent = "";
    badge.hidden = true;
  }
}
function selectLesson(item, focus) {
  if (pending) stopQuery();
  flushDraft();
  lesson = item;
  const pg = item === playgroundMode;
  if (!pg) lastCourseLesson = item;
  save("lesson", pg ? "playground" : item.id);
  get("lesson-index").hidden = pg;
  get("lesson-number").textContent = pg ? "" : String(lessons.indexOf(item) + 1).padStart(2, "0");
  get("assignment-title").textContent = item.heading;
  setInstruction("task", item.task);
  setInstruction("focus-task-text", item.task);
  get("focus-task").open = false;
  get("title").textContent = item.title;
  get("worked-example").hidden = pg;
  get("pitfall").hidden = pg;
  get("playground-guide").hidden = !pg;
  get("tab-target").hidden = pg;
  get("hint-toggle").hidden = pg;
  setInstruction("start-note", item.startNote || "");
  setInstruction("concept", item.concept || "");
  renderSql(get("example").querySelector("code"), item.example || "");
  setInstruction("lesson-hint", item.hint || "");
  setInstruction(get("pitfall").querySelector("p"), item.pitfall || "");
  const prediction = get("prediction");
  if (!pg && item.question && item.answer) {
    setInstruction("prediction-q", item.question);
    setInstruction("prediction-a", item.answer);
    prediction.hidden = false;
  } else {
    get("prediction-q").textContent = "";
    get("prediction-a").textContent = "";
    prediction.hidden = true;
  }
  prediction.open = false;
  const dialect = get("dialect");
  if (!pg && item.dialect) {
    setInstruction(dialect.querySelector("p"), item.dialect);
    dialect.hidden = false;
  } else {
    dialect.querySelector("p").textContent = "";
    dialect.hidden = true;
  }
  dialect.open = false;
  get("solution").querySelector("code").textContent = item.solution || "";
  get("editor").value = read("draft." + item.id) ?? item.starter ?? "";
  if (editorApi) {
    if (editorApi.closeAutocomplete) editorApi.closeAutocomplete();
    editorApi.refresh();
  }
  updateModeUI(item);
  if (pg) renderPlaygroundSchemas();
  updateSourceOptions();
  const defaultTable = (item.tables && item.tables[0]) || (item.example.includes("FROM classes") ? "classes" : "students");
  sourceData(defaultTable, false);
  navigation();
  scrollRailToActive(get("chapters").querySelector('[aria-current="page"]'));
  if (get("learn-pane")) get("learn-pane").scrollTop = 0;
  if (get("practice-pane")) get("practice-pane").scrollTop = 0;
  clearResult();
  get("hint").hidden = true;
  get("hint-toggle").setAttribute("aria-expanded", "false");
  get("hint-toggle").textContent = "看提示";
  document.title = item.title + " · SQL 基础";
  if (focus) {
    if (matchMedia("(max-width: 760px)").matches) window.scrollTo({ top: 0, behavior: "instant" });
    get("assignment-title").focus({ preventScroll: true });
  }
}
function updateThemeLabel() {
  const dark = document.documentElement.dataset.theme === "dark";
  const label = dark ? "切换浅色模式" : "切换深色模式";
  get("theme").setAttribute("aria-label", label);
  get("theme").title = label;
  const meta = get("theme-color");
  if (meta) meta.content = dark ? "#111317" : "#ffffff";
}
updateThemeLabel();
function toggleTheme() {
  const dark = document.documentElement.dataset.theme !== "dark";
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  save("theme", dark ? "dark" : "light");
  try { localStorage.setItem("pursuing-coding.theme", dark ? "dark" : "light"); } catch {}
  updateThemeLabel();
}
function bindTablistKeys(container) {
  if (!container) return;
  container.addEventListener("keydown", event => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    const tabs = Array.from(container.querySelectorAll('[role="tab"]:not([hidden])'));
    const idx = tabs.indexOf(event.target.closest('[role="tab"]'));
    if (idx < 0 || tabs.length < 2) return;
    event.preventDefault();
    const nextIdx = event.key === "Home"
      ? 0
      : event.key === "End"
        ? tabs.length - 1
        : (idx + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
    tabs[nextIdx].focus();
    tabs[nextIdx].click();
  });
}
get("run-shortcut").textContent = isMac ? "⌘↵" : "Ctrl↵";
get("check-shortcut").textContent = isMac ? "⇧⌘↵" : "Ctrl⇧↵";
get("tab-result").addEventListener("click", () => setResultTab("result"));
get("tab-target").addEventListener("click", () => setResultTab("target"));
get("tab-example").addEventListener("click", () => setResultTab("example"));
get("tab-history").addEventListener("click", () => setResultTab("history"));
bindTablistKeys(get("results")?.querySelector(".segmented"));
bindTablistKeys(get("source-tabs"));
get("clear-history").addEventListener("click", () => {
  removeSaved("history." + lesson.id);
  renderHistoryPane();
  setResultTab("result");
});
get("compare-jump").addEventListener("click", () => setResultTab("target"));
get("locate-error").addEventListener("click", () => {
  if (lastErrorSpan && editorApi) editorApi.selectRange(lastErrorSpan.start, lastErrorSpan.end);
});
get("apply-solution").addEventListener("click", () => {
  if (pending) stopQuery();
  get("editor").value = lesson.solution ?? "";
  get("editor").dispatchEvent(new Event("input", { bubbles: true }));
  flushDraft();
  get("editor").focus();
});
let copyTimer = 0;
get("copy-solution").addEventListener("click", async () => {
  const btn = get("copy-solution");
  const text = lesson.solution ?? "";
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const temp = make("textarea");
    temp.value = text;
    temp.style.position = "fixed";
    temp.style.opacity = "0";
    document.body.append(temp);
    temp.select();
    try { document.execCommand("copy"); } catch {}
    temp.remove();
  }
  btn.textContent = "已复制";
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => { btn.textContent = "复制 SQL"; }, 1500);
});
get("download-sql").addEventListener("click", () => {
  setMoreMenu(false);
  if (typeof SqlPracticeKit === "undefined") return;
  const filename = isPlayground()
    ? "playground.sql"
    : String(lessons.indexOf(lesson) + 1).padStart(2, "0") + "-" + lesson.id + ".sql";
  SqlPracticeKit.downloadSqlFile(filename, get("editor").value);
});
function setMoreMenu(open) {
  const menu = get("more-popover");
  menu.hidden = !open;
  get("more-toggle").setAttribute("aria-expanded", String(open));
}
function handleDownloadKit() {
  setMoreMenu(false);
  if (typeof SqlPracticeKit === "undefined") return;
  flushDraft();
  const drafts = [];
  lessons.forEach((item, index) => {
    const saved = read("draft." + item.id);
    if (saved && saved.trim() && saved !== item.starter) {
      drafts.push({ index: index + 1, id: item.id, title: item.title, sql: saved });
    }
  });
  SqlPracticeKit.downloadPracticeKit(tables, drafts);
}
function handleResetProgress() {
  setMoreMenu(false);
  if (!window.confirm("确定要清空所有已通过记录和草稿，重新从第 1 课开始吗？")) return;
  if (pending) stopQuery();
  clearTimeout(draftTimer);
  draftTimer = 0;
  for (const item of lessons) {
    memory.delete("passed." + item.id);
    memory.delete("draft." + item.id);
    memory.delete("history." + item.id);
    try {
      localStorage.removeItem(storagePrefix + "passed." + item.id);
      localStorage.removeItem(storagePrefix + "draft." + item.id);
      localStorage.removeItem(storagePrefix + "history." + item.id);
    } catch {}
  }
  memory.delete("draft." + playgroundMode.id);
  memory.delete("history." + playgroundMode.id);
  memory.delete("lesson");
  try {
    localStorage.removeItem(storagePrefix + "draft." + playgroundMode.id);
    localStorage.removeItem(storagePrefix + "history." + playgroundMode.id);
    localStorage.removeItem(storagePrefix + "lesson");
  } catch {}
  customTables.clear();
  get("storage-status").textContent = "";
  renderPlaygroundSchemas();
  if (location.hash === "#" + lessons[0].id) selectLesson(lessons[0], true);
  else location.hash = lessons[0].id;
}
document.querySelectorAll("[data-pg-template]").forEach(btn => {
  btn.addEventListener("click", () => {
    const sql = playgroundTemplates[btn.dataset.pgTemplate];
    if (!sql) return;
    if (pending) stopQuery();
    get("editor").value = sql;
    get("editor").dispatchEvent(new Event("input", { bubbles: true }));
    flushDraft();
    get("editor").focus();
  });
});
get("more-toggle").addEventListener("click", () => {
  setMoreMenu(get("more-popover").hidden);
});
document.addEventListener("click", event => {
  if (!get("more-popover").hidden && !event.target.closest(".more-menu")) {
    setMoreMenu(false);
  }
});
get("download-kit").addEventListener("click", handleDownloadKit);
get("reset-progress").addEventListener("click", handleResetProgress);
get("cheatsheet-toggle").addEventListener("click", () => {
  const modal = get("cheatsheet-modal");
  if (typeof modal.showModal === "function") modal.showModal();
  else modal.open = true;
  const body = modal.querySelector(".modal-body");
  if (body) {
    body.scrollTop = 0;
    body.focus({ preventScroll: true });
  }
});
document.querySelectorAll("#cheatsheet-modal .cheat-card pre code").forEach(code => {
  if (typeof renderSql === "function") renderSql(code, code.textContent);
});
get("cheatsheet-close").addEventListener("click", () => {
  const modal = get("cheatsheet-modal");
  if (typeof modal.close === "function") modal.close();
  else modal.open = false;
});
get("cheatsheet-modal").addEventListener("click", event => {
  if (event.target === event.currentTarget) {
    if (typeof event.currentTarget.close === "function") event.currentTarget.close();
    else event.currentTarget.open = false;
  }
});
const narrowLesson = matchMedia("(max-width: 760px)");
function setExampleLayout() {
  get("worked-example").open = !narrowLesson.matches;
}
setExampleLayout();
narrowLesson.addEventListener("change", setExampleLayout);
get("worked-example").querySelector("summary").addEventListener("click", event => {
  if (!narrowLesson.matches) event.preventDefault();
});
get("sample-set").addEventListener("change", event => {
  const keepTarget = activeResultTab === "target";
  sourceData(sourceName, event.target.value === "second");
  clearResult();
  if (keepTarget) setResultTab("target");
});
document.querySelector(".skip").addEventListener("click", event => {
  event.preventDefault();
  get("editor").focus();
});
get("theme").addEventListener("click", toggleTheme);
get("source-name").addEventListener("change", event => sourceData(event.target.value));
get("run").addEventListener("click", () => runQuery(false));
get("check").addEventListener("click", () => runQuery(true));
get("stop").addEventListener("click", () => stopQuery("已停止查询。"));
get("reset").addEventListener("click", () => {
  if (pending) stopQuery();
  clearTimeout(draftTimer);
  draftTimer = 0;
  get("editor").value = lesson.starter ?? "";
  if (editorApi) {
    if (editorApi.closeAutocomplete) editorApi.closeAutocomplete();
    editorApi.refresh();
  }
  save("draft." + lesson.id, get("editor").value);
  clearResult();
  get("editor").focus();
});
get("variant-before").addEventListener("click", () => showExampleVariant(true));
get("variant-after").addEventListener("click", () => showExampleVariant(false));
get("run-example").addEventListener("click", () => runQuery(false, true));
get("hint-toggle").addEventListener("click", () => {
  const open = get("hint").hidden;
  get("hint").hidden = !open;
  get("hint-toggle").setAttribute("aria-expanded", String(open));
  get("hint-toggle").textContent = open ? "收起提示" : "看提示";
});
function setRailCollapsed(collapsed, persist = true) {
  if (collapsed) document.documentElement.dataset.rail = "collapsed";
  else delete document.documentElement.dataset.rail;
  const rail = document.querySelector(".course-rail");
  if (rail) rail.inert = collapsed;
  const btn = get("rail-toggle");
  btn.setAttribute("aria-expanded", String(!collapsed));
  const label = collapsed ? "展开课程目录" : "收起课程目录";
  btn.setAttribute("aria-label", label);
  btn.title = label;
  if (!collapsed) scrollRailToActive(get("chapters").querySelector('[aria-current="page"]'));
  if (persist) save("rail", collapsed ? "collapsed" : "open");
}
setRailCollapsed(read("rail") === "collapsed", false);
get("rail-toggle").addEventListener("click", () => {
  setRailCollapsed(document.documentElement.dataset.rail !== "collapsed");
});
let focusTransitionHandler = null;
function setFocusMode(on) {
  const ed = get("editor");
  const { selectionStart, selectionEnd, selectionDirection, scrollTop, scrollLeft } = ed;
  document.body.classList.toggle("is-focused", on);
  if (typeof syncResizer === "function") syncResizer();
  const focusBtn = get("focus");
  focusBtn.setAttribute("aria-pressed", String(on));
  const label = on ? "退出专注" : "专注";
  focusBtn.setAttribute("aria-label", label);
  focusBtn.querySelector("span").textContent = label;
  if (on) get("focus-task").open = false;

  ed.focus({ preventScroll: true });
  if (typeof selectionStart === "number") {
    ed.setSelectionRange(selectionStart, selectionEnd, selectionDirection || "none");
  }
  ed.scrollTop = scrollTop;
  ed.scrollLeft = scrollLeft;

  const ensureCaretVisible = () => {
    const cs = getComputedStyle(ed);
    const lineHeight = parseFloat(cs.lineHeight) || 23;
    const padTop = parseFloat(cs.paddingTop) || 12;
    const caretIdx = typeof ed.selectionStart === "number" ? ed.selectionStart : 0;
    const lineIndex = ed.value.slice(0, caretIdx).split("\n").length - 1;
    const lineTop = padTop + lineIndex * lineHeight;
    const lineBottom = lineTop + lineHeight;
    if (ed.clientHeight > 0) {
      if (lineBottom > ed.scrollTop + ed.clientHeight - 4) {
        ed.scrollTop = Math.max(0, lineBottom - ed.clientHeight + 8);
      } else if (lineTop < ed.scrollTop) {
        ed.scrollTop = Math.max(0, lineTop - 8);
      }
    }
    if (editorApi) editorApi.refresh();
  };

  ensureCaretVisible();
  requestAnimationFrame(ensureCaretVisible);
  const codePage = ed.closest(".code-page");
  if (codePage) {
    if (focusTransitionHandler) {
      codePage.removeEventListener("transitionend", focusTransitionHandler);
      focusTransitionHandler = null;
    }
    focusTransitionHandler = event => {
      if (event.target !== codePage || event.propertyName !== "height") return;
      codePage.removeEventListener("transitionend", focusTransitionHandler);
      focusTransitionHandler = null;
      ensureCaretVisible();
    };
    codePage.addEventListener("transitionend", focusTransitionHandler);
  }
}
get("focus").addEventListener("click", () => setFocusMode(!document.body.classList.contains("is-focused")));
function initEditorResizer() {
  const resizer = get("editor-resizer");
  const codePage = get("editor").closest(".code-page");
  if (!resizer || !codePage) return () => {};
  const minHeight = 120;
  const maxHeight = () => {
    const pane = get("practice-pane");
    const editorPanel = codePage.closest(".editor-panel");
    if (pane && editorPanel && pane.clientHeight > 0) {
      const chrome = editorPanel.offsetHeight - codePage.offsetHeight;
      return Math.max(160, Math.min(680, Math.floor(pane.clientHeight - chrome - 190)));
    }
    return Math.max(260, Math.min(620, Math.round(window.innerHeight * 0.58)));
  };
  const clampHeight = px => Math.round(Math.min(maxHeight(), Math.max(minHeight, px)));
  const activeKey = () => document.body.classList.contains("is-focused") ? "focus-editor-height" : "editor-height";
  const syncAria = px => {
    resizer.setAttribute("aria-valuemax", String(maxHeight()));
    resizer.setAttribute("aria-valuenow", String(Math.round(px)));
  };
  const applyHeight = (key, px, persist = false) => {
    const clamped = clampHeight(px);
    document.documentElement.style.setProperty("--" + key, clamped + "px");
    if (key === activeKey()) syncAria(clamped);
    if (persist) save(key, String(clamped));
  };
  const syncAll = () => {
    for (const key of ["editor-height", "focus-editor-height"]) {
      const current = parseFloat(document.documentElement.style.getPropertyValue("--" + key));
      if (Number.isFinite(current)) applyHeight(key, current, false);
    }
    syncAria(codePage.getBoundingClientRect().height);
  };
  const resetActiveHeight = () => {
    const key = activeKey();
    document.documentElement.style.removeProperty("--" + key);
    removeSaved(key);
    if (editorApi) editorApi.refresh();
    requestAnimationFrame(() => syncAria(codePage.getBoundingClientRect().height));
  };

  for (const key of ["editor-height", "focus-editor-height"]) {
    const stored = Number(read(key));
    if (Number.isFinite(stored) && stored >= minHeight) applyHeight(key, stored, false);
  }
  syncAria(codePage.getBoundingClientRect().height);

  let dragState = null;
  resizer.addEventListener("pointerdown", event => {
    if (event.button !== 0 || matchMedia("(max-width: 760px)").matches) return;
    event.preventDefault();
    dragState = {
      id: event.pointerId,
      startY: event.clientY,
      startHeight: codePage.getBoundingClientRect().height,
      key: activeKey()
    };
    document.body.classList.add("is-resizing");
    resizer.setPointerCapture(event.pointerId);
  });
  resizer.addEventListener("pointermove", event => {
    if (!dragState || event.pointerId !== dragState.id) return;
    applyHeight(dragState.key, dragState.startHeight + (event.clientY - dragState.startY), false);
    if (editorApi) editorApi.refresh();
  });
  const endDrag = event => {
    if (!dragState || event.pointerId !== dragState.id) return;
    const finalHeight = clampHeight(dragState.startHeight + (event.clientY - dragState.startY));
    applyHeight(dragState.key, finalHeight, true);
    if (resizer.hasPointerCapture && resizer.hasPointerCapture(event.pointerId)) {
      resizer.releasePointerCapture(event.pointerId);
    }
    dragState = null;
    document.body.classList.remove("is-resizing");
    if (editorApi) editorApi.refresh();
  };
  resizer.addEventListener("pointerup", endDrag);
  resizer.addEventListener("pointercancel", endDrag);
  resizer.addEventListener("dblclick", resetActiveHeight);
  resizer.addEventListener("keydown", event => {
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      const delta = (event.shiftKey ? 64 : 24) * (event.key === "ArrowUp" ? -1 : 1);
      applyHeight(activeKey(), codePage.getBoundingClientRect().height + delta, true);
      if (editorApi) editorApi.refresh();
    } else if (event.key === "Home" || event.key === "Enter" || event.key === "0") {
      event.preventDefault();
      resetActiveHeight();
    }
  });
  window.addEventListener("resize", syncAll);
  return syncAll;
}
const syncResizer = initEditorResizer();
document.addEventListener("keydown", event => {
  if (event.isComposing) return;
  if (event.key === "Escape") {
    if (!get("more-popover").hidden) {
      setMoreMenu(false);
      return;
    }
    if (get("cheatsheet-modal").open) return;
    if (document.body.classList.contains("is-focused")) {
      setFocusMode(false);
      return;
    }
  }
  if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
    if (isPlayground()) {
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        location.hash = lastCourseLesson.id;
      }
      return;
    }
    const idx = lessons.indexOf(lesson);
    if (event.key === "ArrowLeft" && idx > 0) {
      event.preventDefault();
      location.hash = lessons[idx - 1].id;
    } else if (event.key === "ArrowRight" && idx < lessons.length - 1) {
      event.preventDefault();
      location.hash = lessons[idx + 1].id;
    }
  }
});
get("lesson-select").addEventListener("change", event => { location.hash = event.target.value; });
const resolveHashTarget = target => target === "#playground"
  ? playgroundMode
  : lessons.find(item => "#" + item.id === target);
window.addEventListener("hashchange", () => {
  const selected = resolveHashTarget(location.hash);
  if (selected && selected !== lesson) selectLesson(selected, true);
});
let draftTimer;
function flushDraft() {
  if (!draftTimer) return;
  clearTimeout(draftTimer);
  draftTimer = 0;
  save("draft." + lesson.id, get("editor").value);
}
get("editor").addEventListener("input", () => {
  if (pending) stopQuery("查询已取消。");
  lastErrorSpan = null;
  get("locate-error").hidden = true;
  if (resultSql !== null) {
    const old = resultSql !== get("editor").value;
    get("changed-note").hidden = !old;
    get("status").hidden = old;
  }
  clearTimeout(draftTimer);
  draftTimer = setTimeout(flushDraft, 250);
});
window.addEventListener("pagehide", flushDraft);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) flushDraft();
});
async function importCsvFile(file) {
  if (!file || typeof SqlPracticeKit === "undefined" || typeof SqlPracticeKit.parseCsvToTable !== "function") return;
  if (file.size > 10 * 1024 * 1024) {
    setStatus("文件超过 10 MB 限制，请先截取部分数据后再导入。", "error");
    return;
  }
  try {
    const text = await file.text();
    if (/\x00/.test(text)) {
      setStatus("检测到非文本内容，请导入 UTF-8 编码的 CSV 或 TSV 文件。", "error");
      return;
    }
    if (!isPlayground()) {
      history.replaceState(null, "", "#playground");
      selectLesson(playgroundMode, false);
    }
    const tbl = SqlPracticeKit.parseCsvToTable(text, file.name, Object.keys(allTables()));
    customTables.set(tbl.name, tbl);
    renderPlaygroundSchemas();
    updateModeUI(lesson);
    updateSourceOptions();
    sourceData(tbl.name, alternateSource);
    const ed = get("editor");
    ed.value = "SELECT * FROM " + tbl.name + " LIMIT 20;";
    ed.dispatchEvent(new Event("input", { bubbles: true }));
    flushDraft();
    if (editorApi) editorApi.refresh();
    const truncNote = tbl.truncated ? "已导入表 " + tbl.name + "（超过 5000 行，已截取前 5000 行）。" : "";
    runQuery(false, false, false, truncNote);
  } catch (err) {
    setStatus(err.message || "CSV 解析失败，请检查文件格式。", "error");
  }
}
get("csv-import-btn").addEventListener("click", () => get("csv-file-input").click());
get("csv-file-input").addEventListener("change", event => {
  const file = event.target.files?.[0];
  event.target.value = "";
  if (file) importCsvFile(file);
});
{
  const appEl = document.querySelector(".training-app");
  let dragDepth = 0;
  const setDropHighlight = on => {
    document.body.classList.toggle("is-drop-target", on);
  };
  appEl.addEventListener("dragenter", event => {
    if (!event.dataTransfer?.types?.includes("Files")) return;
    event.preventDefault();
    dragDepth++;
    setDropHighlight(true);
  });
  appEl.addEventListener("dragover", event => {
    if (!event.dataTransfer?.types?.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  });
  appEl.addEventListener("dragleave", () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) setDropHighlight(false);
  });
  appEl.addEventListener("drop", event => {
    dragDepth = 0;
    setDropHighlight(false);
    const file = Array.from(event.dataTransfer?.files || []).find(f => /\.(?:csv|tsv|txt)$/i.test(f.name));
    if (!file) return;
    event.preventDefault();
    importCsvFile(file);
  });
}
get("editor").addEventListener("keydown", event => {
  if (event.isComposing) return;
  if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
    event.preventDefault();
    runQuery(event.shiftKey);
  } else if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && event.key === "Enter") {
    event.preventDefault();
    runQuery(false, false, true);
  }
});
window.addEventListener("storage", event => {
  if (event.key === "pursuing-coding.theme") {
    document.documentElement.dataset.theme = event.newValue === "dark" ? "dark" : "light";
    save("theme", event.newValue === "dark" ? "dark" : "light");
    updateThemeLabel();
    return;
  }
  if (!event.key?.startsWith(storagePrefix)) return;
  memory.delete(event.key.slice(storagePrefix.length));
  if (event.key.startsWith(storagePrefix + "passed.")) navigation();
});
editorApi = typeof initializeSqlEditor === "function"
  ? initializeSqlEditor(get("editor"), {
      getSchema: () => {
        const tblMap = allTables();
        return {
          tables: tblMap,
          activeTables: isPlayground() ? Object.keys(tblMap) : (lesson?.tables || Object.keys(tables))
        };
      }
    })
  : null;
const initial = resolveHashTarget(location.hash)
  || (read("lesson") === "playground" ? playgroundMode : lessons.find(item => item.id === read("lesson")))
  || lessons[0];
if (!location.hash) history.replaceState(null, "", "#" + (initial === playgroundMode ? "playground" : initial.id));
selectLesson(initial, false);
const warmWorker = () => ensureWorker();
if ("requestIdleCallback" in window) requestIdleCallback(warmWorker, { timeout: 1200 });
else setTimeout(warmWorker, 0);
