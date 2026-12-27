#!/usr/bin/env node
/**
 * جایگزینی یک‌باره‌ی ایمیل تماس سایت در همه‌ی فایل‌های متنی مخزن.
 * متن‌های کدشده‌ی data-x هم رمزگشایی، جایگزین و دوباره با همان codec رمزگذاری می‌شوند
 * تا متن دیده‌شدنی صفحه با نشانی تازه یکی بماند.
 *
 * اجرا: node tools/agent/replace-email.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { decodeText, encodeText } from "../obfuscate/codec.mjs";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, "..", "..");

const OLD = "office@khalili-law.ir";
const NEW = "info@vakilkhalili.ir";

const EXT = new Set([
  ".html", ".htm", ".md", ".txt", ".xml", ".json", ".mjs", ".js", ".php", ".css", ".yml", ".yaml",
]);
const SKIP = new Set([".git", ".github", "node_modules", "assets/img", "assets/data"]);

const changed = [];
let encodedCount = 0;
let plainCount = 0;

function processFile(full, rel) {
  let text = fs.readFileSync(full, "utf8");
  const before = text;

  if (text.includes("data-x")) {
    text = text.replace(/data-x(?:-[a-zA-Z-]+)?="([^"]*)"/g, (match, value) => {
      if (!value) return match;
      const decoded = decodeText(value);
      if (!decoded || !decoded.includes(OLD)) return match;
      encodedCount += 1;
      return match.split(value).join(encodeText(decoded.split(OLD).join(NEW)));
    });
  }

  if (text.includes(OLD)) {
    plainCount += text.split(OLD).length - 1;
    text = text.split(OLD).join(NEW);
  }

  if (text !== before) {
    fs.writeFileSync(full, text);
    changed.push(rel);
  }
}

function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full);
      continue;
    }
    if (!EXT.has(path.extname(entry.name).toLowerCase())) continue;
    processFile(full, path.relative(ROOT, full).split(path.sep).join("/"));
  }
}

walk(ROOT);

console.log(`فایل‌های تغییرکرده: ${changed.length}`);
console.log(`متن‌های کدشده (data-x): ${encodedCount}`);
console.log(`جایگزینی ساده: ${plainCount}`);
for (const file of changed.slice(0, 30)) console.log(`- ${file}`);
