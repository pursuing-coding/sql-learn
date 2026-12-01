/**
 * sql-editor.js — 零依赖 SQL 编辑器引擎与纯逻辑辅助库。
 * 提供 4 级语义着色、当前行与成对括号高亮、紧凑蓝光标、上下文智能补全、IDE 快捷键、SQL 格式化与原生撤销栈桥接。
 */
"use strict";

const SQL_FN_SET = new Set([
  "COUNT", "AVG", "ROUND", "MAX", "MIN", "SUM",
  "COALESCE", "IFNULL", "NULLIF", "STRFTIME", "SUBSTR",
  "LENGTH", "TRIM", "CAST", "ROW_NUMBER", "RANK", "DENSE_RANK",
  "LAG", "LEAD", "ABS", "LOWER", "UPPER"
]);

const SQL_KEYWORDS = [
  "SELECT", "FROM", "WHERE", "AND", "OR", "IS", "NOT", "NULL", "AS",
  "ORDER", "BY", "ASC", "DESC", "LIMIT", "DISTINCT", "GROUP", "HAVING",
  "JOIN", "ON", "LEFT", "INNER", "OUTER", "WITH", "RECURSIVE", "UNION",
  "ALL", "IN", "BETWEEN", "LIKE", "CASE", "WHEN", "THEN", "ELSE", "END",
  "EXISTS", "OVER", "PARTITION", "ROWS", "RANGE", "UNBOUNDED", "PRECEDING",
  "FOLLOWING", "CURRENT", "ROW", "FILTER", "INSERT", "INTO", "VALUES",
  "UPDATE", "SET", "DELETE", "CREATE", "TABLE", "INDEX", "DROP", "ALTER",
  "PRIMARY", "KEY", "FOREIGN", "REFERENCES", "UNIQUE", "CHECK", "DEFAULT",
  "CONFLICT", "DO", "NOTHING", "BEGIN", "TRANSACTION", "COMMIT", "ROLLBACK",
  "SAVEPOINT", "EXPLAIN", "QUERY", "PLAN", "INTEGER", "TEXT", "REAL", "NUMERIC"
];

const SQL_RESERVED_ALIAS = new Set([
  "WHERE", "ON", "USING", "JOIN", "INNER", "LEFT", "RIGHT", "OUTER", "CROSS",
  "NATURAL", "GROUP", "ORDER", "HAVING", "LIMIT", "UNION", "EXCEPT", "INTERSECT",
  "SET", "VALUES", "SELECT", "WITH", "AND", "OR", "AS", "WHEN", "THEN", "ELSE", "END"
]);

const SQL_WORD_SET = new Set([
  ...SQL_KEYWORDS,
  ...SQL_FN_SET
]);

const SQL_COMMENT_STRING_RE = /--[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|'(?:''|[^'])*(?:'|$)|"(?:[^"]|"")*(?:"|$)/g;

const SQL_HIGHLIGHT_TOKENS = new RegExp(
  "--[^\\n]*|/\\*[\\s\\S]*?(?:\\*/|$)|'(?:''|[^'])*(?:'|$)|\"(?:[^\"]|\"\")*(?:\"|$)" +
  "|\\b(?:" + Array.from(SQL_WORD_SET).join("|") + ")\\b" +
  "|\\b\\d+(?:\\.\\d+)?\\b",
  "gi"
);

function findMatchingParen(sql, cursor) {
  if (!sql || cursor < 0 || cursor > sql.length) return null;
  const pairs = new Map();
  const stack = [];
  const tokenRe = new RegExp(SQL_COMMENT_STRING_RE.source + "|[()]", "g");
  for (const match of sql.matchAll(tokenRe)) {
    const ch = match[0];
    if (ch === "(") {
      stack.push(match.index);
    } else if (ch === ")") {
      if (stack.length > 0) {
        const openIdx = stack.pop();
        pairs.set(openIdx, match.index);
        pairs.set(match.index, openIdx);
      }
    }
  }
  const candidates = [cursor - 1, cursor];
  for (const idx of candidates) {
    if (idx >= 0 && idx < sql.length && pairs.has(idx)) {
      const partner = pairs.get(idx);
      return idx < partner ? [idx, partner] : [partner, idx];
    }
  }
  return null;
}

function isInsideCommentOrString(sql, cursor) {
  const tokenRe = new RegExp(SQL_COMMENT_STRING_RE.source, "g");
  for (const match of sql.matchAll(tokenRe)) {
    const start = match.index;
    const end = start + match[0].length;
    if (start < cursor && cursor < end) return true;
    // Unclosed comment or quote extending to cursor
    if (cursor === end) {
      const text = match[0];
      if (text.startsWith("--") && !text.endsWith("\n")) return true;
      if (text.startsWith("/*") && !text.endsWith("*/")) return true;
      if (text.startsWith("'") && (text.length === 1 || !text.endsWith("'"))) return true;
      if (text.startsWith('"') && (text.length === 1 || !text.endsWith('"'))) return true;
    }
  }
  return false;
}

function maskSqlCommentsAndStrings(sql) {
  return sql.replace(SQL_COMMENT_STRING_RE, match => " ".repeat(match.length));
}

function extractSqlContext(sql) {
  const masked = maskSqlCommentsAndStrings(sql || "");
  const tables = new Set();
  const aliases = new Map();
  const ctes = new Set();

  const cteRe = /(?:WITH(?:\s+RECURSIVE)?|,)\s*([\p{L}_][\p{L}\p{N}_]*)\s+AS\s*\(/giu;
  for (const match of masked.matchAll(cteRe)) {
    const name = match[1];
    if (!SQL_WORD_SET.has(name.toUpperCase())) ctes.add(name);
  }

  const refRe = /\b(?:FROM|JOIN|UPDATE|INTO)\s+([\p{L}_][\p{L}\p{N}_]*)(?:\s+(?:AS\s+)?([\p{L}_][\p{L}\p{N}_]*))?/giu;
  for (const match of masked.matchAll(refRe)) {
    const tableName = match[1];
    if (!tableName || SQL_WORD_SET.has(tableName.toUpperCase())) continue;
    tables.add(tableName);
    const maybeAlias = match[2];
    if (maybeAlias && !SQL_RESERVED_ALIAS.has(maybeAlias.toUpperCase()) && !SQL_WORD_SET.has(maybeAlias.toUpperCase())) {
      aliases.set(maybeAlias.toLowerCase(), tableName);
    }
  }

  return {
    tables: Array.from(tables),
    aliases,
    ctes: Array.from(ctes)
  };
}

function getSqlCompletions(sql, cursor, schema = null, manual = false) {
  if (!schema || !schema.tables) return null;
  if (isInsideCommentOrString(sql, cursor)) return null;

  const before = sql.slice(0, cursor);
  const ctx = extractSqlContext(sql);
  const allTableEntries = Object.entries(schema.tables);
  const tableLookup = new Map(allTableEntries.map(([name, tbl]) => [name.toLowerCase(), { name, tbl }]));
  const activeSet = new Set(schema.activeTables || allTableEntries.map(([name]) => name));

  // Case A: qualified dot completion (alias.col or table.col)
  const dotMatch = before.match(/([\p{L}_][\p{L}\p{N}_]*)\.([\p{L}\p{N}_]*)$/iu);
  if (dotMatch) {
    const qualifier = dotMatch[1].toLowerCase();
    const prefix = dotMatch[2].toLowerCase();
    const replaceStart = cursor - dotMatch[2].length;
    const resolvedName = ctx.aliases.get(qualifier) || qualifier;
    const target = tableLookup.get(resolvedName.toLowerCase());
    if (!target) return null;

    const items = [];
    target.tbl.columns.forEach((col, index) => {
      const low = col.toLowerCase();
      if (prefix && !low.includes(prefix)) return;
      const zh = target.tbl.labels?.[index] || "";
      items.push({
        label: col,
        insertText: col,
        kind: "column",
        detail: zh ? `${target.name} · ${zh}` : target.name,
        _rank: (low.startsWith(prefix) ? 0 : 100) + index
      });
    });
    if (!items.length) return null;
    items.sort((a, b) => a._rank - b._rank);
    return { replaceStart, replaceEnd: cursor, items: items.slice(0, 12) };
  }

  // Case B: general word completion
  const wordMatch = before.match(/([\p{L}_][\p{L}\p{N}_]*)$/iu);
  const prefixRaw = wordMatch ? wordMatch[1] : "";
  if (!manual && prefixRaw.length < 2) return null;
  const prefix = prefixRaw.toLowerCase();
  const replaceStart = cursor - prefixRaw.length;

  const prevSnippet = maskSqlCommentsAndStrings(before.slice(0, replaceStart)).trimEnd();
  const prevWordMatch = prevSnippet.match(/([a-z_]+)\s*$/i);
  const prevWord = prevWordMatch ? prevWordMatch[1].toUpperCase() : "";
  const expectsTable = prevWord === "FROM" || prevWord === "JOIN" || prevWord === "INTO" || prevWord === "UPDATE";

  const referencedTables = ctx.tables
    .map(name => tableLookup.get(name.toLowerCase()))
    .filter(Boolean);
  const preferredTables = referencedTables.length
    ? referencedTables
    : allTableEntries.filter(([name]) => activeSet.has(name)).map(([name, tbl]) => ({ name, tbl }));
  const preferredTableNames = new Set(preferredTables.map(item => item.name));

  const candidates = [];
  const seen = new Set();
  const pushCandidate = (item, tier) => {
    const low = item.label.toLowerCase();
    if (prefix) {
      if (!low.includes(prefix)) return;
      if (!manual && low === prefix && item.insertText === prefixRaw) return;
    }
    const key = item.kind + ":" + low;
    if (seen.has(key)) return;
    seen.add(key);
    const matchPenalty = !prefix ? 0 : low.startsWith(prefix) ? 0 : 100;
    candidates.push({
      ...item,
      _score: matchPenalty * 10 + tier * 10 + Math.min(item.label.length, 25) * 0.01
    });
  };

  if (expectsTable) {
    ctx.ctes.forEach(name => pushCandidate({ label: name, insertText: name, kind: "cte", detail: "CTE 临时表" }, 0));
    allTableEntries.forEach(([name, tbl]) => {
      pushCandidate({ label: name, insertText: name, kind: "table", detail: tbl.label || "数据表" }, activeSet.has(name) ? 1 : 2);
    });
    SQL_KEYWORDS.forEach(kw => pushCandidate({ label: kw, insertText: kw, kind: "keyword", detail: "关键词" }, 5));
  } else {
    // Columns from tables in query (or active lesson tables) first
    preferredTables.forEach(({ name, tbl }) => {
      tbl.columns.forEach((col, index) => {
        const zh = tbl.labels?.[index] || "";
        pushCandidate({
          label: col,
          insertText: col,
          kind: "column",
          detail: zh ? `${name} · ${zh}` : name
        }, 0);
      });
    });
    // Remaining active or schema columns
    allTableEntries.forEach(([name, tbl]) => {
      if (preferredTableNames.has(name)) return;
      const tier = activeSet.has(name) ? 1 : 3;
      tbl.columns.forEach((col, index) => {
        const zh = tbl.labels?.[index] || "";
        pushCandidate({
          label: col,
          insertText: col,
          kind: "column",
          detail: zh ? `${name} · ${zh}` : name
        }, tier);
      });
    });
    ctx.ctes.forEach(name => pushCandidate({ label: name, insertText: name, kind: "cte", detail: "CTE" }, 2));
    allTableEntries.forEach(([name, tbl]) => {
      pushCandidate({ label: name, insertText: name, kind: "table", detail: tbl.label || "数据表" }, activeSet.has(name) ? 2 : 4);
    });
    for (const fn of SQL_FN_SET) {
      pushCandidate({
        label: fn + "()",
        insertText: fn + "()",
        cursorOffset: fn.length + 1,
        kind: "fn",
        detail: "函数"
      }, 2);
    }
    SQL_KEYWORDS.forEach(kw => pushCandidate({ label: kw, insertText: kw, kind: "keyword", detail: "关键词" }, 3));
  }

  if (!candidates.length) return null;
  candidates.sort((a, b) => a._score - b._score || a.label.localeCompare(b.label));
  return { replaceStart, replaceEnd: cursor, items: candidates.slice(0, 8) };
}

function toggleLineComment(value, start, end) {
  const effectiveEnd = end > start && value[end - 1] === "\n" ? end - 1 : end;
  const blockStart = value.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
  let blockEnd = value.indexOf("\n", effectiveEnd);
  if (blockEnd === -1) blockEnd = value.length;

  const lines = value.slice(blockStart, blockEnd).split("\n");
  const nonEmpty = lines.filter(line => line.trim().length > 0);
  const allCommented = nonEmpty.length > 0 && nonEmpty.every(line => /^\s*--/.test(line));

  let firstDelta = 0;
  let totalDelta = 0;
  let nextLines;

  if (allCommented) {
    nextLines = lines.map((line, index) => {
      const updated = line.replace(/^(\s*)--\s?/, "$1");
      const delta = updated.length - line.length;
      if (index === 0) firstDelta = delta;
      totalDelta += delta;
      return updated;
    });
  } else if (nonEmpty.length === 0) {
    const line = lines[0];
    if (/^\s*--/.test(line)) {
      const updated = line.replace(/^(\s*)--\s?/, "$1");
      firstDelta = totalDelta = updated.length - line.length;
      nextLines = [updated];
    } else {
      const updated = line + "-- ";
      firstDelta = totalDelta = 3;
      nextLines = [updated];
    }
  } else {
    const minIndent = Math.min(...nonEmpty.map(line => line.match(/^\s*/)[0].length));
    nextLines = lines.map((line, index) => {
      if (line.trim().length === 0) return line;
      const updated = line.slice(0, minIndent) + "-- " + line.slice(minIndent);
      if (index === 0) firstDelta = 3;
      totalDelta += 3;
      return updated;
    });
  }

  const replaced = nextLines.join("\n");
  const text = value.slice(0, blockStart) + replaced + value.slice(blockEnd);
  let selStart;
  let selEnd;
  if (start === end) {
    selStart = selEnd = Math.max(blockStart, Math.min(text.length, start + firstDelta));
  } else {
    selStart = Math.max(blockStart, start + (start > blockStart ? firstDelta : 0));
    selEnd = Math.max(selStart, end + totalDelta);
  }
  return { text, selStart, selEnd, blockStart, blockEnd, replaced };
}

function indentLines(value, start, end, outdent = false) {
  if (!outdent && start === end) {
    const text = value.slice(0, start) + "  " + value.slice(end);
    return { text, selStart: start + 2, selEnd: start + 2, blockStart: start, blockEnd: end, replaced: "  " };
  }
  const effectiveEnd = end > start && value[end - 1] === "\n" ? end - 1 : end;
  const blockStart = value.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
  let blockEnd = value.indexOf("\n", effectiveEnd);
  if (blockEnd === -1) blockEnd = value.length;

  const lines = value.slice(blockStart, blockEnd).split("\n");
  let firstDelta = 0;
  let totalDelta = 0;
  const nextLines = lines.map((line, index) => {
    let updated = line;
    if (outdent) {
      if (line.startsWith("  ")) updated = line.slice(2);
      else if (line.startsWith(" ") || line.startsWith("\t")) updated = line.slice(1);
    } else {
      updated = "  " + line;
    }
    const delta = updated.length - line.length;
    if (index === 0) firstDelta = delta;
    totalDelta += delta;
    return updated;
  });

  const replaced = nextLines.join("\n");
  const text = value.slice(0, blockStart) + replaced + value.slice(blockEnd);
  const selStart = start === end
    ? Math.max(blockStart, start + firstDelta)
    : Math.max(blockStart, start + (start > blockStart ? firstDelta : 0));
  const selEnd = start === end ? selStart : Math.max(selStart, end + totalDelta);
  return { text, selStart, selEnd, blockStart, blockEnd, replaced };
}

function moveLines(value, start, end, direction) {
  const effectiveEnd = end > start && value[end - 1] === "\n" ? end - 1 : end;
  const lines = value.split("\n");
  const starts = [];
  let pos = 0;
  for (const line of lines) {
    starts.push(pos);
    pos += line.length + 1;
  }

  let firstLine = 0;
  let lastLine = 0;
  for (let i = 0; i < lines.length; i++) {
    const lineStart = starts[i];
    const lineEnd = lineStart + lines[i].length;
    if (start >= lineStart && start <= lineEnd) firstLine = i;
    if (effectiveEnd >= lineStart && effectiveEnd <= lineEnd) lastLine = i;
  }

  if (direction < 0 && firstLine === 0) return null;
  if (direction > 0 && lastLine >= lines.length - 1) return null;

  const nextLines = lines.slice();
  const block = nextLines.splice(firstLine, lastLine - firstLine + 1);
  let shift;
  if (direction < 0) {
    const aboveLen = lines[firstLine - 1].length + 1;
    nextLines.splice(firstLine - 1, 0, ...block);
    shift = -aboveLen;
  } else {
    const belowLen = lines[lastLine + 1].length + 1;
    nextLines.splice(firstLine + 1, 0, ...block);
    shift = belowLen;
  }

  const text = nextLines.join("\n");
  return {
    text,
    selStart: Math.max(0, start + shift),
    selEnd: Math.max(0, end + shift),
    blockStart: 0,
    blockEnd: value.length,
    replaced: text
  };
}

function appendGapWithMatches(fragment, sql, from, to, matchedSet) {
  if (from >= to) return;
  if (!matchedSet) {
    fragment.append(sql.slice(from, to));
    return;
  }
  let cursor = from;
  for (let i = from; i < to; i++) {
    if (matchedSet.has(i)) {
      if (i > cursor) fragment.append(sql.slice(cursor, i));
      const span = document.createElement("span");
      span.className = "sql-paren-match";
      span.textContent = sql[i];
      fragment.append(span);
      cursor = i + 1;
    }
  }
  if (cursor < to) fragment.append(sql.slice(cursor, to));
}

function renderSql(code, sql, matchedParens = null) {
  const fragment = document.createDocumentFragment();
  const matchedSet = Array.isArray(matchedParens) && matchedParens.length === 2
    ? new Set(matchedParens)
    : null;
  let start = 0;
  for (const match of sql.matchAll(SQL_HIGHLIGHT_TOKENS)) {
    appendGapWithMatches(fragment, sql, start, match.index, matchedSet);
    const token = document.createElement("span");
    const value = match[0];
    const upper = value.toUpperCase();
    if (/^--|^\/\*/.test(value)) {
      token.className = "sql-comment";
    } else if (/^[a-z]/i.test(value)) {
      if (SQL_FN_SET.has(upper) && /^\s*\(/.test(sql.slice(match.index + value.length))) {
        token.className = "sql-fn";
      } else {
        token.className = "sql-key";
      }
    } else {
      token.className = "sql-value";
    }
    token.textContent = value;
    fragment.append(token);
    start = match.index + value.length;
  }
  appendGapWithMatches(fragment, sql, start, sql.length, matchedSet);
  code.replaceChildren(fragment);
}

const FORMAT_COMPOUND = new Set([
  "GROUP BY", "ORDER BY", "PARTITION BY",
  "LEFT JOIN", "LEFT OUTER JOIN", "INNER JOIN", "RIGHT JOIN", "CROSS JOIN",
  "UNION ALL", "INSERT INTO", "DELETE FROM",
  "CREATE TABLE", "CREATE INDEX", "CREATE UNIQUE INDEX",
  "EXPLAIN QUERY PLAN", "WITH RECURSIVE", "ROWS BETWEEN",
  "UNBOUNDED PRECEDING", "CURRENT ROW", "ON CONFLICT", "DO NOTHING",
  "PRIMARY KEY", "FOREIGN KEY", "NOT NULL", "IS NOT"
]);

const FORMAT_NEWLINE_CLAUSES = new Set([
  "SELECT", "FROM", "WHERE", "JOIN", "LEFT JOIN", "LEFT OUTER JOIN",
  "INNER JOIN", "RIGHT JOIN", "CROSS JOIN", "GROUP BY", "HAVING",
  "ORDER BY", "LIMIT", "UNION", "UNION ALL", "WITH", "WITH RECURSIVE",
  "INSERT INTO", "VALUES", "UPDATE", "SET", "DELETE FROM",
  "BEGIN", "COMMIT", "ROLLBACK", "EXPLAIN QUERY PLAN", "CREATE TABLE",
  "CREATE INDEX", "CREATE UNIQUE INDEX"
]);

const FORMAT_INDENT_CLAUSES = new Set(["AND", "OR"]);

function formatSql(sql) {
  if (!sql || !sql.trim()) return sql;
  const rawTokens = [];
  const tokenRe = /--[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|'(?:''|[^'])*(?:'|$)|"(?:[^"]|"")*(?:"|$)|`(?:``|[^`])*(?:`|$)|\[[^\]]*(?:\]|$)|<=|>=|<>|!=|\|\||[(),.;=<>+\-*/%]|[\p{L}_][\p{L}\p{N}_]*|\d+(?:\.\d+)?/gu;
  for (const match of sql.matchAll(tokenRe)) {
    const text = match[0];
    let type = "sym";
    if (text.startsWith("--")) type = "line_comment";
    else if (text.startsWith("/*")) type = "block_comment";
    else if (text.startsWith("'") || text.startsWith('"') || text.startsWith("`") || text.startsWith("[")) type = "string";
    else if (/^[\p{L}_]/u.test(text)) type = "word";
    else if (/^\d/.test(text)) type = "number";
    rawTokens.push({ type, text });
  }
  if (!rawTokens.length) return sql;

  // Normalize keyword casing and coalesce multi-word SQL clauses
  const tokens = [];
  for (let i = 0; i < rawTokens.length; i++) {
    const cur = rawTokens[i];
    if (cur.type === "word") {
      const nextIsDot = rawTokens[i + 1]?.text === ".";
      const u1 = cur.text.toUpperCase();
      const u2 = rawTokens[i + 1]?.type === "word" ? u1 + " " + rawTokens[i + 1].text.toUpperCase() : "";
      const u3 = u2 && rawTokens[i + 2]?.type === "word" ? u2 + " " + rawTokens[i + 2].text.toUpperCase() : "";
      if (!nextIsDot && u3 && FORMAT_COMPOUND.has(u3)) {
        tokens.push({ type: "clause", text: u3 });
        i += 2;
        continue;
      }
      if (!nextIsDot && u2 && FORMAT_COMPOUND.has(u2)) {
        tokens.push({ type: "clause", text: u2 });
        i += 1;
        continue;
      }
      if (!nextIsDot && SQL_WORD_SET.has(u1)) {
        tokens.push({ type: SQL_FN_SET.has(u1) && rawTokens[i + 1]?.text === "(" ? "fn" : "keyword", text: u1 });
        continue;
      }
    }
    tokens.push(cur);
  }

  let out = "";
  let lineStart = true;
  let subDepth = 0;
  let parenDepth = 0;
  const subParenMarks = [];
  const betweenStack = [];
  let prev = null;

  const pushNewline = (indentUnits) => {
    out = out.replace(/[ \t]+$/, "") + "\n" + "  ".repeat(Math.max(0, indentUnits));
    lineStart = true;
  };

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const next = tokens[i + 1] || null;
    const prevText = prev?.text || "";
    const curClause = (tok.type === "clause" || tok.type === "keyword") ? tok.text : "";

    if (tok.type === "line_comment") {
      if (!lineStart) out += " ";
      out += tok.text;
      if (next) pushNewline(subDepth);
      prev = tok;
      continue;
    }
    if (tok.type === "block_comment") {
      if (!lineStart) out += " ";
      out += tok.text;
      if (next && next.text !== "," && next.text !== ";") out += " ";
      lineStart = false;
      prev = tok;
      continue;
    }
    if (tok.text === ";") {
      out = out.replace(/[ \t]+$/, "") + ";";
      lineStart = false;
      if (next) pushNewline(0);
      betweenStack.length = 0;
      prev = tok;
      continue;
    }
    if (tok.text === ",") {
      out = out.replace(/[ \t]+$/, "") + ",";
      lineStart = false;
      if (next && next.type !== "line_comment") out += " ";
      prev = tok;
      continue;
    }
    if (tok.text === ".") {
      out = out.replace(/[ \t]+$/, "") + ".";
      lineStart = false;
      prev = tok;
      continue;
    }
    if (tok.text === "(") {
      const noSpaceBefore = !lineStart && prev && (
        prev.type === "fn" ||
        prevText === "(" ||
        prevText === "VALUES" ||
        (prev.type === "word" && next?.type !== "keyword")
      );
      if (!lineStart && !noSpaceBefore && prevText !== ".") out += " ";
      out += "(";
      parenDepth++;
      const startsQuery = next && (next.text === "SELECT" || next.text === "WITH" || next.text === "WITH RECURSIVE");
      if (startsQuery) {
        subDepth++;
        subParenMarks.push(parenDepth);
        pushNewline(subDepth);
      } else {
        lineStart = false;
      }
      prev = tok;
      continue;
    }
    if (tok.text === ")") {
      if (subParenMarks.length && subParenMarks[subParenMarks.length - 1] === parenDepth) {
        subParenMarks.pop();
        subDepth = Math.max(0, subDepth - 1);
        pushNewline(subDepth);
      }
      out = out.replace(/[ \t]+$/, "") + ")";
      parenDepth = Math.max(0, parenDepth - 1);
      lineStart = false;
      prev = tok;
      continue;
    }

    // Track BETWEEN ... AND ... at current paren depth so BETWEEN's AND stays inline
    if (curClause === "BETWEEN") betweenStack.push(parenDepth);
    const consumesBetween = curClause === "AND" && betweenStack.length && betweenStack[betweenStack.length - 1] === parenDepth;
    if (consumesBetween) betweenStack.pop();

    const insideInlineParens = parenDepth > (subParenMarks.length ? subParenMarks[subParenMarks.length - 1] : 0);
    if (!insideInlineParens && FORMAT_NEWLINE_CLAUSES.has(curClause) && out.trim().length > 0 && prevText !== "(") {
      pushNewline(subDepth);
    } else if (!insideInlineParens && !consumesBetween && FORMAT_INDENT_CLAUSES.has(curClause) && out.trim().length > 0) {
      pushNewline(subDepth + 1);
    } else if (!lineStart && prev && prevText !== "(" && prevText !== "." && prevText !== ",") {
      out += " ";
    } else if (prevText === "," && !out.endsWith(" ") && !lineStart) {
      out += " ";
    }

    out += tok.text;
    lineStart = false;
    prev = tok;
  }
  return out.trimEnd();
}

function diagnoseSqlError(rawError, sql = "") {
  const msg = String(rawError || "").trim();
  if (!msg) return "";
  if (/^[\u4e00-\u9fa5]/.test(msg)) return msg;

  const colMatch = msg.match(/no such column:\s*([^\s,;)]+)/i);
  if (colMatch) {
    const col = colMatch[1].replace(/^["'`]|["'`]$/g, "");
    if (/[^\x00-\x7f]/.test(col)) {
      return "未找到列「" + col + "」。如果它是文本条件值，请放到英文单引号里（例如 '" + col + "'）；如果是字段名，请核对「输入数据」中的列名。";
    }
    return "未找到列「" + col + "」，请核对「输入数据」中的字段名，以及联表时是否使用了正确的表别名。";
  }

  const tblMatch = msg.match(/no such table:\s*([^\s,;)]+)/i);
  if (tblMatch) {
    const tbl = tblMatch[1].replace(/^["'`]|["'`]$/g, "");
    return "未找到数据表「" + tbl + "」，请核对「输入数据」标签栏中当前可用的表名。";
  }

  const ambMatch = msg.match(/ambiguous column name:\s*([^\s,;)]+)/i);
  if (ambMatch) {
    const col = ambMatch[1];
    return "列名「" + col + "」在多张联表中同时存在而产生歧义，请加上表名或别名前缀（例如 s." + col + "）。";
  }

  if (/misuse of aggregate/i.test(msg)) {
    return "聚合函数（COUNT / AVG / SUM 等）不能直接写在 WHERE 里；分组后筛选请改用 HAVING，或在 CTE / 子查询外层过滤。";
  }
  if (/misuse of window function/i.test(msg)) {
    return "窗口函数（OVER ...）不能直接写在 WHERE 里，请先放进 CTE（WITH ...）或子查询再外层筛选。";
  }

  const nearMatch = msg.match(/near\s+"([^"]+)":\s*syntax error/i);
  if (nearMatch || /syntax error/i.test(msg)) {
    const tok = nearMatch ? nearMatch[1] : "";
    const maskedSql = maskSqlCommentsAndStrings(sql || "");
    if (/[，；（）‘’“”]/.test(tok) || /[，；（）‘’“”]/.test(maskedSql)) {
      return "语法错误（在 \"" + (tok || "全角符号") + "\" 附近）：SQL 逗号、分号、括号和单引号必须使用英文半角符号。";
    }
    if (/^FROM$/i.test(tok) && /,\s*FROM\b/i.test(maskedSql)) {
      return "语法错误（在 \"FROM\" 附近）：SELECT 列表末尾多写了一个英文逗号，请删除 FROM 前的逗号。";
    }
    return tok
      ? "语法错误（在 \"" + tok + "\" 附近），请检查关键字拼写、逗号分隔、引号和括号配对。"
      : "SQL 语法有误，请检查关键字拼写、逗号分隔与括号配对。";
  }

  const valuesColsMatch = msg.match(/(\d+)\s+values?\s+for\s+(\d+)\s+columns?/i);
  if (valuesColsMatch) {
    return "INSERT 提供的值数量（" + valuesColsMatch[1] + "）与目标列数（" + valuesColsMatch[2] + "）不一致，请逐一核对列与值的顺序。";
  }
  const wrongArgsMatch = msg.match(/wrong number of arguments to function\s+([^\s(]+)/i);
  if (wrongArgsMatch) {
    return "函数「" + wrongArgsMatch[1] + "」的参数个数不正确，请核对语法速查中的函数用法。";
  }
  const indexMatch = msg.match(/no such index:\s*([^\s,;)]+)/i);
  if (indexMatch) {
    return "未找到索引「" + indexMatch[1] + "」。";
  }

  if (/incomplete input|unrecognized token/i.test(msg)) {
    return "SQL 语句未闭合或包含非法字符，请检查是否漏写了结束英文单引号 '、右括号 ) 或误用了中文符号。";
  }
  if (/UNION.*same number of result columns/i.test(msg)) {
    return "UNION / UNION ALL 上下两段查询返回的列数必须完全一致。";
  }
  const fnMatch = msg.match(/no such function:\s*([^\s,;)]+)/i);
  if (fnMatch) {
    return "SQLite 不支持函数「" + fnMatch[1] + "」，请核对函数拼写（常用日期处理可用 strftime）。";
  }
  const uniqueMatch = msg.match(/(?:UNIQUE|PRIMARY KEY) constraint failed(?::\s*(.+))?/i);
  if (uniqueMatch) {
    return "写入违反唯一性（UNIQUE / 主键）约束" + (uniqueMatch[1] ? "（" + uniqueMatch[1] + "）" : "") + "，该键值已存在。";
  }
  const notNullMatch = msg.match(/NOT NULL constraint failed(?::\s*(.+))?/i);
  if (notNullMatch) {
    return "写入违反非空（NOT NULL）约束" + (notNullMatch[1] ? "（" + notNullMatch[1] + "）" : "") + "，必填字段不能为空。";
  }
  if (/FOREIGN KEY constraint failed/i.test(msg)) {
    return "违反外键（REFERENCES）约束：引用的主表编号不存在，或该记录仍被其他表引用。";
  }
  if (/CHECK constraint failed/i.test(msg)) {
    return "写入违反 CHECK 检查约束，请确认字段值满足建表时的条件。";
  }
  const existsMatch = msg.match(/(?:table|index)\s+([^\s]+)\s+already exists/i);
  if (existsMatch) {
    return "对象「" + existsMatch[1] + "」已存在，请换一个名称或检查重复的 CREATE 语句。";
  }
  if (/within a transaction/i.test(msg)) {
    return "当前已有未结束的事务，请先执行 COMMIT 或 ROLLBACK 再开启新事务。";
  }
  if (/no transaction is active/i.test(msg)) {
    return "当前没有进行中的事务，请先用 BEGIN 开启事务后再提交或回滚。";
  }
  const subColMatch = msg.match(/sub-select returns (\d+) columns - expected (\d+)/i);
  if (subColMatch) {
    return "子查询返回了 " + subColMatch[1] + " 列，但外层仅允许 " + subColMatch[2] + " 列。";
  }
  if (/ORDER BY term out of range/i.test(msg)) {
    return "ORDER BY 使用的列序号超出了当前 SELECT 的结果列数。";
  }
  if (/readonly database/i.test(msg)) {
    return "练习数据为只读模式，本课仅支持 SELECT / WITH 查询读取。";
  }
  return msg;
}

function extractStatementAtCursor(sql, caretPos = 0) {
  if (!sql || !sql.trim()) return null;
  const splitRe = new RegExp(SQL_COMMENT_STRING_RE.source + "|;", "g");
  const rawChunks = [];
  let chunkStart = 0;
  for (const match of sql.matchAll(splitRe)) {
    if (match[0] === ";") {
      rawChunks.push({ rawStart: chunkStart, rawEnd: match.index + 1, endNoSemi: match.index });
      chunkStart = match.index + 1;
    }
  }
  if (chunkStart <= sql.length) {
    rawChunks.push({ rawStart: chunkStart, rawEnd: sql.length, endNoSemi: sql.length });
  }

  const stmts = [];
  for (const chunk of rawChunks) {
    const body = sql.slice(chunk.rawStart, chunk.endNoSemi);
    const cleaned = body.replace(/(?:--[^\n]*(?:\n|$)|\/\*[\s\S]*?\*\/)/g, " ").trim();
    if (!cleaned) continue;
    const leadWs = body.search(/\S/);
    const trailMatch = body.match(/\s*$/);
    const start = chunk.rawStart + (leadWs >= 0 ? leadWs : 0);
    const end = chunk.endNoSemi - (trailMatch ? trailMatch[0].length : 0);
    stmts.push({ rawStart: chunk.rawStart, rawEnd: chunk.rawEnd, start, end, text: sql.slice(start, end) });
  }
  if (stmts.length === 0) return null;

  const pos = Math.max(0, Math.min(sql.length, Number.isInteger(caretPos) ? caretPos : 0));
  let chosenIdx = stmts.findIndex(s => pos >= s.start && pos <= s.rawEnd);
  if (chosenIdx < 0) {
    const nextIdx = stmts.findIndex(s => s.start > pos);
    if (nextIdx > 0 && sql.slice(stmts[nextIdx - 1].rawEnd, pos).includes("\n")) {
      chosenIdx = nextIdx;
    }
  }
  if (chosenIdx < 0) {
    for (let i = stmts.length - 1; i >= 0; i--) {
      if (stmts[i].start <= pos) { chosenIdx = i; break; }
    }
  }
  if (chosenIdx < 0) chosenIdx = 0;
  const chosen = stmts[chosenIdx];
  return { start: chosen.start, end: chosen.end, text: chosen.text, index: chosenIdx + 1, total: stmts.length };
}


function initializeSqlEditor(textarea, options = {}) {
  const getSchema = typeof options.getSchema === "function" ? options.getSchema : () => null;
  const shell = document.createElement("div");
  shell.className = "sql-editor-shell";

  const gutter = document.createElement("div");
  gutter.className = "sql-gutter-wrap";
  gutter.setAttribute("aria-hidden", "true");
  const gutterActive = document.createElement("div");
  gutterActive.className = "sql-gutter-active";
  gutterActive.hidden = true;
  const lines = document.createElement("pre");
  lines.className = "sql-editor-lines";
  gutter.append(gutterActive, lines);

  textarea.parentNode.insertBefore(shell, textarea);

  const surface = document.createElement("div");
  surface.className = "sql-surface";
  const activeLine = document.createElement("div");
  activeLine.className = "sql-active-line";
  activeLine.hidden = true;
  activeLine.setAttribute("aria-hidden", "true");
  const ink = document.createElement("pre");
  ink.className = "sql-ink";
  ink.setAttribute("aria-hidden", "true");
  const caret = document.createElement("span");
  caret.className = "sql-caret";
  caret.hidden = true;
  caret.setAttribute("aria-hidden", "true");
  surface.append(activeLine, ink, textarea, caret);
  shell.append(gutter, surface);
  textarea.classList.add("sql-editor-input");

  const popup = document.createElement("div");
  popup.className = "sql-ac-popup";
  popup.setAttribute("role", "listbox");
  popup.hidden = true;
  document.body.append(popup);

  const finePointer = matchMedia("(pointer: fine)");
  const forcedColors = matchMedia("(forced-colors: active)");
  const range = document.createRange();
  let previousCount = 0;
  let releaseTab = false;
  let composing = false;
  let runs = null;
  let caretFrame = 0;
  let lastMatchedKey = "";
  let acState = null;
  let suppressAutocomplete = false;
  let blockBeforeInput = null;
  let blockAutoEnterUntil = 0;
  let lastAutoPair = { char: "", time: 0 };

  function hideCaret() {
    caret.hidden = true;
    textarea.classList.remove("has-compact-caret");
  }

  function hideActiveLines() {
    activeLine.hidden = true;
    gutterActive.hidden = true;
  }

  function closeAutocomplete() {
    acState = null;
    popup.hidden = true;
    popup.replaceChildren();
  }

  function positionAt(offset) {
    if (!runs) {
      runs = [];
      let length = 0;
      const walker = document.createTreeWalker(ink, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        runs.push({ node, start: length });
        length += node.length;
      }
    }
    if (!runs.length) return null;
    let first = 0;
    let last = runs.length - 1;
    while (first < last) {
      const middle = Math.ceil((first + last) / 2);
      if (runs[middle].start <= offset) first = middle;
      else last = middle - 1;
    }
    const { node, start } = runs[first];
    if (offset - start > node.length) return null;
    range.setStart(node, offset - start);
    range.collapse(true);
    return range.getBoundingClientRect();
  }

  function measureCursorGeometry(offset) {
    const value = textarea.value;
    const origin = surface.getBoundingClientRect();
    if (!origin.width || !origin.height) return null;
    const style = getComputedStyle(ink);
    const padLeft = parseFloat(style.paddingLeft) || 12;
    const padTop = parseFloat(style.paddingTop) || 12;
    const lineHeight = parseFloat(style.lineHeight) || 23;
    const lineIndex = value.slice(0, offset).split("\n").length - 1;
    const isBlankLineStart =
      (offset === 0 || value[offset - 1] === "\n") &&
      (offset === value.length || value[offset] === "\n");
    const bounds = isBlankLineStart || surface.classList.contains("plain") ? null : positionAt(offset);
    let x;
    let y;
    let height = lineHeight;
    if (bounds && bounds.height) {
      x = bounds.left - origin.left;
      y = bounds.top - origin.top;
      height = bounds.height;
    } else {
      x = padLeft - textarea.scrollLeft;
      y = padTop + lineIndex * lineHeight - textarea.scrollTop;
    }
    return { x, y, height, lineHeight, lineIndex, padTop, origin };
  }

  function positionAutocomplete() {
    if (!acState || popup.hidden) return;
    const geom = measureCursorGeometry(textarea.selectionStart);
    if (!geom) {
      closeAutocomplete();
      return;
    }
    const anchorX = geom.origin.left + Math.max(8, Math.min(geom.x, textarea.clientWidth - 20));
    const anchorTop = geom.origin.top + geom.y;
    const anchorBottom = anchorTop + geom.height;
    const popRect = popup.getBoundingClientRect();
    const popW = popRect.width || 240;
    const popH = popRect.height || 180;
    let left = Math.max(8, Math.min(anchorX, window.innerWidth - popW - 10));
    let top = anchorBottom + 4;
    if (top + popH > window.innerHeight - 10 && anchorTop - popH - 4 >= 8) {
      top = anchorTop - popH - 4;
    }
    popup.style.left = `${Math.round(left)}px`;
    popup.style.top = `${Math.round(top)}px`;
  }

  function updateParenHighlight() {
    if (surface.classList.contains("plain")) return;
    const focused = document.activeElement === textarea && document.hasFocus();
    const match = focused && textarea.selectionStart === textarea.selectionEnd
      ? findMatchingParen(textarea.value, textarea.selectionStart)
      : null;
    const key = match ? match[0] + ":" + match[1] : "";
    if (key === lastMatchedKey) return;
    lastMatchedKey = key;
    renderSql(ink, textarea.value + "\n", match);
    runs = null;
  }

  function drawCaret() {
    caretFrame = 0;
    const { value, selectionStart, selectionEnd, clientWidth, clientHeight } = textarea;
    const focused = document.activeElement === textarea && document.hasFocus() && !forcedColors.matches;
    if (!focused || !clientWidth || !clientHeight) {
      hideCaret();
      hideActiveLines();
      updateParenHighlight();
      return;
    }

    updateParenHighlight();

    const style = getComputedStyle(ink);
    const padTop = parseFloat(style.paddingTop) || 12;
    const lineHeight = parseFloat(style.lineHeight) || 23;
    const lineIndex = value.slice(0, selectionStart).split("\n").length - 1;
    const lineTop = padTop + lineIndex * lineHeight - textarea.scrollTop;
    if (lineTop + lineHeight > 0 && lineTop < clientHeight) {
      activeLine.style.height = `${lineHeight}px`;
      activeLine.style.transform = `translateY(${lineTop}px)`;
      activeLine.hidden = false;
      gutterActive.style.height = `${lineHeight}px`;
      gutterActive.style.transform = `translateY(${lineTop}px)`;
      gutterActive.hidden = false;
    } else {
      hideActiveLines();
    }

    if (composing || selectionStart !== selectionEnd || !finePointer.matches || surface.classList.contains("plain")) {
      hideCaret();
      return;
    }

    const geom = measureCursorGeometry(selectionStart);
    if (!geom) {
      hideCaret();
      return;
    }
    const caretHeight = 17;
    const x = geom.x;
    const y = geom.y + (geom.height - caretHeight) / 2;
    if (!Number.isFinite(x) || !Number.isFinite(y) || x < 4 || y < 2 || x >= clientWidth - 2 || y + caretHeight > clientHeight) {
      hideCaret();
      return;
    }
    caret.style.transform = `translate(${x}px, ${y}px)`;
    caret.hidden = false;
    caret.classList.remove("blink");
    void caret.offsetWidth;
    caret.classList.add("blink");
    textarea.classList.add("has-compact-caret");
    if (!popup.hidden) positionAutocomplete();
  }

  function scheduleCaret() {
    if (caretFrame) return;
    caretFrame = requestAnimationFrame(drawCaret);
  }

  function syncScroll() {
    lines.scrollTop = textarea.scrollTop;
    ink.scrollTop = textarea.scrollTop;
    ink.scrollLeft = textarea.scrollLeft;
    scheduleCaret();
  }

  function refresh() {
    const count = Math.max(1, textarea.value.split("\n").length);
    if (count !== previousCount) {
      lines.textContent = Array.from({ length: count }, (_, index) => String(index + 1)).join("\n");
      previousCount = count;
    }
    const plain = textarea.value.length > 20000;
    surface.classList.toggle("plain", plain);
    if (!plain) {
      const focused = document.activeElement === textarea && document.hasFocus();
      const match = focused && textarea.selectionStart === textarea.selectionEnd
        ? findMatchingParen(textarea.value, textarea.selectionStart)
        : null;
      lastMatchedKey = match ? match[0] + ":" + match[1] : "";
      renderSql(ink, textarea.value + "\n", match);
      runs = null;
    }
    syncScroll();
  }

  function applyEdit(replaceStart, replaceEnd, replacement, nextSelStart, nextSelEnd) {
    const before = textarea.value;
    const expected = before.slice(0, replaceStart) + replacement + before.slice(replaceEnd);
    if (document.activeElement !== textarea) textarea.focus();
    textarea.setSelectionRange(replaceStart, replaceEnd);
    suppressAutocomplete = true;
    let applied = false;
    try {
      const ok = replacement === ""
        ? document.execCommand("delete", false)
        : document.execCommand("insertText", false, replacement);
      applied = ok && textarea.value === expected;
    } catch {
      applied = false;
    }
    if (!applied) {
      textarea.setRangeText(replacement, replaceStart, replaceEnd, "end");
      textarea.dispatchEvent(new Event("input", { bubbles: true }));
    }
    suppressAutocomplete = false;
    const safeStart = Math.max(0, Math.min(nextSelStart, textarea.value.length));
    const safeEnd = Math.max(safeStart, Math.min(nextSelEnd, textarea.value.length));
    textarea.setSelectionRange(safeStart, safeEnd);
    scheduleCaret();
  }

  const KIND_BADGE = {
    table: "T",
    column: "C",
    cte: "Q",
    fn: "ƒ",
    keyword: "K"
  };

  function renderAutocompletePopup() {
    if (!acState || !acState.items.length) {
      closeAutocomplete();
      return;
    }
    const fragment = document.createDocumentFragment();
    acState.items.forEach((item, index) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "sql-ac-item" + (index === acState.activeIndex ? " is-active" : "");
      btn.setAttribute("role", "option");
      btn.setAttribute("aria-selected", String(index === acState.activeIndex));

      const badge = document.createElement("span");
      badge.className = "sql-ac-badge kind-" + item.kind;
      badge.textContent = KIND_BADGE[item.kind] || "·";

      const label = document.createElement("code");
      label.className = "sql-ac-label";
      label.textContent = item.label;

      const detail = document.createElement("span");
      detail.className = "sql-ac-detail";
      detail.textContent = item.detail || "";

      btn.append(badge, label, detail);
      btn.addEventListener("mousedown", event => {
        event.preventDefault();
        acceptAutocomplete(index);
      });
      fragment.append(btn);
    });
    popup.replaceChildren(fragment);
    popup.hidden = false;
    positionAutocomplete();
  }

  function updateAutocomplete(manual = false) {
    if (composing || document.activeElement !== textarea || textarea.selectionStart !== textarea.selectionEnd) {
      closeAutocomplete();
      return;
    }
    const result = getSqlCompletions(textarea.value, textarea.selectionStart, getSchema(), manual);
    if (!result) {
      closeAutocomplete();
      return;
    }
    acState = { ...result, activeIndex: 0 };
    renderAutocompletePopup();
  }

  function acceptAutocomplete(index = acState?.activeIndex ?? 0) {
    if (!acState || !acState.items[index]) return false;
    const item = acState.items[index];
    const start = acState.replaceStart;
    const end = acState.replaceEnd;
    const cursorPos = start + (typeof item.cursorOffset === "number" ? item.cursorOffset : item.insertText.length);
    closeAutocomplete();
    applyEdit(start, end, item.insertText, cursorPos, cursorPos);
    return true;
  }

  function insertText(text) {
    closeAutocomplete();
    const value = textarea.value;
    const start = Number.isInteger(textarea.selectionStart) ? textarea.selectionStart : value.length;
    const end = Number.isInteger(textarea.selectionEnd) ? textarea.selectionEnd : value.length;
    const before = value.slice(0, start);
    const after = value.slice(end);
    const needLeadingSpace = before.length > 0 && !/[\s,(.\n]$/.test(before);
    const needTrailingSpace = after.length > 0 && !/^[\s,).\n;]/.test(after);
    const insertion = (needLeadingSpace ? " " : "") + text + (needTrailingSpace ? " " : "");
    const cursor = start + insertion.length;
    applyEdit(start, end, insertion, cursor, cursor);
  }

  function selectRange(start, end) {
    closeAutocomplete();
    textarea.focus();
    const safeStart = Math.max(0, Math.min(start, textarea.value.length));
    const safeEnd = Math.max(safeStart, Math.min(end, textarea.value.length));
    textarea.setSelectionRange(safeStart, safeEnd);
    const lineIndex = textarea.value.slice(0, safeStart).split("\n").length - 1;
    const lineHeight = parseFloat(getComputedStyle(textarea).lineHeight) || 23;
    textarea.scrollTop = Math.max(0, lineIndex * lineHeight - textarea.clientHeight * 0.35);
    syncScroll();
  }

  const PAIRS = { "(": ")", "'": "'", '"': '"' };
  const CLOSERS = new Set([")", "'", '"']);

  textarea.addEventListener("beforeinput", event => {
    if (!blockBeforeInput) return;
    const now = performance.now();
    if (now > blockBeforeInput.until) {
      blockBeforeInput = null;
      return;
    }
    if (event.inputType === blockBeforeInput.type ||
        (blockBeforeInput.char && event.data === blockBeforeInput.char)) {
      event.preventDefault();
      blockBeforeInput = null;
    }
  });

  textarea.addEventListener("input", event => {
    refresh();
    if (suppressAutocomplete || composing || event?.isComposing) return;
    if (event && event.inputType && (event.inputType.startsWith("delete") || event.inputType === "historyUndo" || event.inputType === "historyRedo")) {
      closeAutocomplete();
      return;
    }
    updateAutocomplete(false);
  });
  textarea.addEventListener("scroll", () => {
    syncScroll();
    if (!popup.hidden) positionAutocomplete();
  });
  textarea.addEventListener("focus", scheduleCaret);
  textarea.addEventListener("blur", () => {
    hideCaret();
    hideActiveLines();
    updateParenHighlight();
    closeAutocomplete();
  });
  textarea.addEventListener("click", () => {
    closeAutocomplete();
    scheduleCaret();
  });
  textarea.addEventListener("keyup", event => {
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      if (popup.hidden) scheduleCaret();
      return;
    }
    if (event.key === "ArrowLeft" || event.key === "ArrowRight" || event.key === "Home" || event.key === "End") {
      closeAutocomplete();
    }
    scheduleCaret();
  });
  textarea.addEventListener("select", scheduleCaret);
  textarea.addEventListener("compositionstart", () => {
    composing = true;
    closeAutocomplete();
    hideCaret();
  });
  textarea.addEventListener("compositionend", () => {
    composing = false;
    scheduleCaret();
    updateAutocomplete(false);
  });
  document.addEventListener("selectionchange", () => {
    if (document.activeElement === textarea) scheduleCaret();
  });
  window.addEventListener("blur", () => {
    hideCaret();
    hideActiveLines();
    closeAutocomplete();
  });
  window.addEventListener("focus", scheduleCaret);
  window.addEventListener("resize", closeAutocomplete);
  window.addEventListener("scroll", closeAutocomplete, true);
  if (typeof ResizeObserver === "function") new ResizeObserver(scheduleCaret).observe(surface);

  textarea.addEventListener("keydown", event => {
    if (event.isComposing || composing) return;

    // 1. Ctrl+Space -> manual autocomplete trigger
    if (event.ctrlKey && !event.metaKey && !event.altKey && (event.code === "Space" || event.key === " ")) {
      event.preventDefault();
      updateAutocomplete(true);
      return;
    }

    // 2. Autocomplete popup navigation when open
    if (acState && !popup.hidden) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        acState.activeIndex = (acState.activeIndex + 1) % acState.items.length;
        renderAutocompletePopup();
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        acState.activeIndex = (acState.activeIndex - 1 + acState.items.length) % acState.items.length;
        renderAutocompletePopup();
        return;
      }
      if (event.key === "Enter" && !event.metaKey && !event.ctrlKey && !event.shiftKey) {
        event.preventDefault();
        event.stopImmediatePropagation();
        blockBeforeInput = { type: "insertLineBreak", until: performance.now() + 80 };
        blockAutoEnterUntil = performance.now() + 40;
        acceptAutocomplete();
        return;
      }
      if (event.key === "Tab" && !event.shiftKey && !releaseTab) {
        event.preventDefault();
        acceptAutocomplete();
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        closeAutocomplete();
        return;
      }
    }

    // 3. Accessibility Escape to release Tab focus trap (unless exiting Focus Mode)
    if (event.key === "Escape") {
      if (!document.body.classList.contains("is-focused")) releaseTab = true;
      return;
    }

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const value = textarea.value;

    // 4. Cmd+/ or Ctrl+/ -> toggle SQL line comments
    if ((event.metaKey || event.ctrlKey) && !event.altKey && (event.key === "/" || event.code === "Slash")) {
      event.preventDefault();
      closeAutocomplete();
      const res = toggleLineComment(value, start, end);
      applyEdit(res.blockStart, res.blockEnd, res.replaced, res.selStart, res.selEnd);
      return;
    }

    // 5. Alt+ArrowUp / Alt+ArrowDown -> move line(s)
    if (event.altKey && !event.ctrlKey && !event.metaKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      event.preventDefault();
      closeAutocomplete();
      const res = moveLines(value, start, end, event.key === "ArrowUp" ? -1 : 1);
      if (res) applyEdit(0, value.length, res.text, res.selStart, res.selEnd);
      return;
    }

    // 5b. Alt+Shift+F / Ctrl+Shift+F -> format SQL (preserving native Undo)
    if (event.shiftKey && !event.metaKey && (event.altKey || event.ctrlKey) && (event.code === "KeyF" || event.key.toUpperCase() === "F")) {
      event.preventDefault();
      closeAutocomplete();
      const formatted = formatSql(value);
      if (formatted !== value) {
        applyEdit(0, value.length, formatted, formatted.length, formatted.length);
      }
      return;
    }

    // 6. Tab / Shift+Tab -> indent / outdent
    if (event.key === "Tab" && !event.metaKey && !event.ctrlKey && !event.altKey && !releaseTab) {
      event.preventDefault();
      closeAutocomplete();
      const res = indentLines(value, start, end, event.shiftKey);
      applyEdit(res.blockStart, res.blockEnd, res.replaced, res.selStart, res.selEnd);
      return;
    }
    releaseTab = false;

    if (event.metaKey || event.ctrlKey || event.altKey) return;

    // 7. Auto-indent on plain Enter (not Cmd/Ctrl+Enter)
    if (event.key === "Enter" && !event.shiftKey) {
      if (performance.now() < blockAutoEnterUntil) {
        event.preventDefault();
        return;
      }
      const lineStart = value.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
      const lineBefore = value.slice(lineStart, start);
      const indent = lineBefore.match(/^\s*/)[0];
      const prevChar = value[start - 1] || "";
      const nextChar = value[end] || "";
      if (start === end && prevChar === "(" && nextChar === ")") {
        event.preventDefault();
        const insertion = "\n" + indent + "  \n" + indent;
        const caretPos = start + 1 + indent.length + 2;
        applyEdit(start, end, insertion, caretPos, caretPos);
        return;
      }
      const extra = prevChar === "(" ? "  " : "";
      if (indent.length > 0 || extra.length > 0) {
        event.preventDefault();
        const insertion = "\n" + indent + extra;
        const caretPos = start + insertion.length;
        applyEdit(start, end, insertion, caretPos, caretPos);
        return;
      }
    }

    // 8. Overtype closing paren / quote when already next char
    if (start === end && CLOSERS.has(event.key) && value[start] === event.key && !isInsideCommentOrString(value, start)) {
      if (event.key === ")" || value[start] === event.key) {
        event.preventDefault();
        textarea.setSelectionRange(start + 1, start + 1);
        scheduleCaret();
        return;
      }
    }

    // 9. Auto-pair or wrap selection for (, ', "
    if (PAIRS[event.key]) {
      const open = event.key;
      const close = PAIRS[open];
      const now = performance.now();
      if (lastAutoPair.char === open && now - lastAutoPair.time < 25) {
        event.preventDefault();
        return;
      }
      if (start !== end) {
        event.preventDefault();
        lastAutoPair = { char: open, time: now };
        blockBeforeInput = { type: "insertText", char: open, until: now + 35 };
        const selected = value.slice(start, end);
        applyEdit(start, end, open + selected + close, start + 1, end + 1);
        return;
      }
      if (!isInsideCommentOrString(value, start)) {
        const prev = value[start - 1] || "";
        const next = value[start] || "";
        const allowQuote = open !== "'" || !/[a-zA-Z0-9_]/.test(prev);
        const allowNext = next === "" || /^[\s,).\n;]$/.test(next);
        if (allowQuote && allowNext) {
          event.preventDefault();
          lastAutoPair = { char: open, time: now };
          blockBeforeInput = { type: "insertText", char: open, until: now + 35 };
          applyEdit(start, end, open + close, start + 1, start + 1);
          return;
        }
      }
    }

    // 10. Pair delete on Backspace for empty (), '', ""
    if (event.key === "Backspace" && start === end && start > 0) {
      const prev = value[start - 1];
      const next = value[start];
      if (PAIRS[prev] && PAIRS[prev] === next) {
        event.preventDefault();
        applyEdit(start - 1, start + 1, "", start - 1, start - 1);
      }
    }
  });

  refresh();
  return { refresh, insertText, selectRange, closeAutocomplete };
}
