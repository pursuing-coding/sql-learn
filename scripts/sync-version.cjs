#!/usr/bin/env node
/**
 * 同步或校验 index.html 中静态资源（*.css / *.js + query-worker.js）的 SHA-256 ?v= 指纹。
 * 用法：
 *   node scripts/sync-version.cjs         # 更新 index.html 中的 ?v= 版本号
 *   node scripts/sync-version.cjs --check # 仅校验是否一致，不一致则非零退出
 */
"use strict";

const { createHash } = require("node:crypto");
const { readFileSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");

const root = join(__dirname, "..");
const htmlPath = join(root, "index.html");
const html = readFileSync(htmlPath, "utf8");
const assets = [...html.matchAll(/(?:src|href)="\.\/([\w.-]+\.(?:css|js))([^"]*)"/g)];
if (assets.length === 0) {
  console.error("No static assets found in index.html");
  process.exit(1);
}

const files = [...assets.map(([, file]) => file), "query-worker.js"].sort();
const hash = createHash("sha256");
for (const file of files) {
  hash.update(readFileSync(join(root, file)));
}
const expected = "?v=" + hash.digest("hex").slice(0, 12);

if (process.argv.includes("--check")) {
  const stale = assets.filter(([, , query]) => query !== expected);
  if (stale.length > 0) {
    console.error("Stale asset version in index.html; expected", expected);
    process.exit(1);
  }
  console.log("Asset versions match:", expected);
} else {
  const updated = html.replace(/(\.(?:css|js))(\?v=[0-9a-f]+)?(?=")/g, "$1" + expected);
  if (updated !== html) {
    writeFileSync(htmlPath, updated);
    console.log("Updated index.html asset versions to:", expected);
  } else {
    console.log("index.html asset versions already up to date:", expected);
  }
}
