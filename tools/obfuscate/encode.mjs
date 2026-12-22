#!/usr/bin/env node
/**
 * رمزگذاری متن صفحه‌ها برای مخاطب: متن‌های خوانا در <main> همه‌ی صفحه‌های سایت
 * به شکل کد (data-x) در HTML ذخیره می‌شوند تا در «نمایش کد صفحه» نامفهوم باشند،
 * ولی مرورگر (در گوشی) با assets/js/main.js آن‌ها را روشن و به‌روز نشان می‌دهد.
 * عنوان، توضیح متا، پیوندها، ساختار و داده‌های ساختاریافته دست‌نخورده می‌مانند.
 *
 * اجرا:  node tools/obfuscate/encode.mjs
 * (idempotent است: اجرای دوباره متن‌های کدشده را دوباره کد نمی‌کند.)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { encodeText } from "./codec.mjs";

const DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(DIR, "..", "..");
const GHANOON = path.join(ROOT, "ghanoon");

const ATTRS = ["placeholder", "title", "alt", "aria-label"];
const PLAIN = "data-vk-plain";
const SKIP_TAGS = new Set(["script", "style", "noscript", "option", "textarea", "svg", "template"]);
const VOID_TAGS = new Set([
  "area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr",
]);

const TOKEN = /<!--[\s\S]*?-->|<script\b[\s\S]*?<\/script>|<style\b[\s\S]*?<\/style>|<![^>]*>|<\/?[a-zA-Z][^>]*>|[^<]+/gi;

function tagName(token) {
  const match = token.match(/^<\/?\s*([a-zA-Z][a-zA-Z0-9-]*)/);
  return match ? match[1].toLowerCase() : "";
}

function encodeAttrs(token) {
  let out = token;
  for (const attr of ATTRS) {
    const pattern = new RegExp(`(\\s${attr}=)(["'])([\\s\\S]*?)\\2`);
    const found = out.match(pattern);
    if (!found) continue;
    const value = found[3];
    if (!value.trim()) continue;
    const marker = `data-x-${attr}`;
    if (out.includes(marker)) continue;
    out = out.replace(pattern, `$1$2$2 ${marker}="${encodeText(value)}"`);
  }
  return out;
}

function encodeMain(content) {
  const tokens = content.match(TOKEN) || [];
  const stack = [];
  let out = "";

  for (const token of tokens) {
    if (/^<!--/.test(token)) {
      out += token;
      continue;
    }
    if (/^<script\b/i.test(token) || /^<style\b/i.test(token)) {
      out += token;
      continue;
    }
    if (/^<\/\s*[a-zA-Z]/.test(token)) {
      const index = stack.map((frame) => frame.name).lastIndexOf(tagName(token));
      if (index !== -1) stack.splice(index);
      out += token;
      continue;
    }
    if (/^<[a-zA-Z]/.test(token)) {
      const name = tagName(token);
      const plain = new RegExp(`\\s${PLAIN}(?=[\\s>=/])`).test(token);
      const skipping = plain || stack.some((frame) => SKIP_TAGS.has(frame.name) || frame.plain);
      out += skipping ? token : encodeAttrs(token);
      if (!VOID_TAGS.has(name) && !/\/\s*>$/.test(token)) {
        stack.push({ name, plain });
      }
      continue;
    }

    // گره متنی
    if (stack.some((frame) => SKIP_TAGS.has(frame.name) || frame.plain)) {
      out += token;
      continue;
    }
    const match = token.match(/^(\s*)([\s\S]*?)(\s*)$/);
    const lead = match[1];
    const core = match[2];
    const trail = match[3];
    if (!core) {
      out += token;
      continue;
    }
    out += `${lead}<span class="vk-x" data-x="${encodeText(core)}"></span>${trail}`;
  }

  return out;
}

function encodePage(file) {
  const html = fs.readFileSync(file, "utf8");
  const start = html.search(/<main\b/i);
  if (start === -1) return false;
  const openEnd = html.indexOf(">", start);
  const close = openEnd === -1 ? -1 : html.indexOf("</main>", openEnd);
  if (openEnd === -1 || close === -1) return false;

  const inner = html.slice(openEnd + 1, close);
  const encoded = encodeMain(inner);
  if (encoded === inner) return false;

  fs.writeFileSync(file, html.slice(0, openEnd + 1) + encoded + html.slice(close));
  return true;
}

export function obfuscatePages() {
  const files = [];
  for (const name of fs.readdirSync(ROOT).filter((f) => f.endsWith(".html")).sort()) {
    files.push(path.join(ROOT, name));
  }
  if (fs.existsSync(GHANOON)) {
    for (const name of fs.readdirSync(GHANOON).filter((f) => f.endsWith(".html")).sort()) {
      files.push(path.join(GHANOON, name));
    }
  }

  let count = 0;
  for (const file of files) {
    try {
      if (encodePage(file)) count += 1;
    } catch (err) {
      console.error(`✖ ${path.relative(ROOT, file)}: ${err.message}`);
    }
  }
  console.log(`✔ رمزگذاری متن صفحه‌ها: ${count} صفحه به‌روز شد`);
  return count;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  obfuscatePages();
}
