/* خروجی قرارداد — فایل Word سازگار با Microsoft Word و صفحه‌ی آماده‌ی چاپ / PDF
 * هر دو خروجی از نتیجه‌ی renderContract ساخته می‌شوند و هیچ داده‌ی خامی را بدونescape درج نمی‌کنند.
 */

"use strict";

const { EMPTY_VALUE } = require("./schema.js");

function esc(text) {
  return String(text == null ? "" : text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function faDate(iso) {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat("fa-IR", {
      timeZone: "Asia/Tehran",
      dateStyle: "long",
    }).format(new Date(iso));
  } catch (error) {
    return String(iso).slice(0, 10);
  }
}

function paragraphs(text) {
  const blocks = String(text || "")
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean);
  return blocks.map((block) => "<p>" + esc(block).replace(/\n/g, "<br>") + "</p>").join("\n");
}

function rowValueHtml(value) {
  if (value === EMPTY_VALUE) return '<span class="vk-empty">' + esc(value) + "</span>";
  return esc(value);
}

function bodyHtml(doc, meta) {
  const parts = [];
  parts.push("<h1>" + esc(doc.title) + "</h1>");
  parts.push(
    '<p class="vk-meta">شناسه‌ی سند: <span dir="ltr">' +
      esc(meta.code) +
      "</span>" +
      (meta.dateLabel ? " — تاریخ: " + esc(meta.dateLabel) : "") +
      "</p>"
  );
  if (doc.intro) parts.push('<div class="vk-intro">' + paragraphs(doc.intro) + "</div>");
  for (const group of doc.groups) {
    parts.push("<h2>" + esc(group.title) + "</h2>");
    parts.push('<table class="vk-fields"><tbody>');
    for (const row of group.rows) {
      parts.push(
        "<tr>" +
          '<td class="vk-label">' + esc(row.label) + "</td>" +
          "<td>" + rowValueHtml(row.value) + "</td>" +
          "</tr>"
      );
    }
    parts.push("</tbody></table>");
  }
  for (const clause of doc.clauses) {
    parts.push('<div class="vk-clause">');
    parts.push("<h3>" + esc(clause.title) + "</h3>");
    parts.push(paragraphs(clause.text));
    parts.push("</div>");
  }
  parts.push('<table class="vk-sign"><tbody><tr>');
  parts.push('<td>نام و امضای طرفین:<br><br>………………………………</td>');
  parts.push('<td>تاریخ:<br><br>………………………………</td>');
  parts.push("</tr></tbody></table>");
  parts.push('<p class="vk-foot">این سند با قراردادساز سایت vakilkhalili.ir تهیه شده است؛ پیش از امضا، متن آن را با وکیل بازبینی کنید.</p>');
  return parts.join("\n");
}

function renderWordHtml(input) {
  const doc = input.rendered;
  const meta = { code: input.code || "", dateLabel: faDate(input.createdAt) };
  const title = (doc.title || "قرارداد") + " — " + meta.code;
  return (
    "\uFEFF" +
    [
      '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40" lang="fa" dir="rtl">',
      "<head>",
      '<meta charset="utf-8">',
      "<title>" + esc(title) + "</title>",
      "<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom><w:DoNotOptimizeForBrowser/></w:WordDocument></xml><![endif]-->",
      "<style>",
      "@page WordSection1 { size: 21cm 29.7cm; margin: 2.2cm 2cm; mso-page-orientation: portrait; }",
      "div.WordSection1 { page: WordSection1; }",
      'body { font-family: Tahoma, "B Nazanin", "Times New Roman", serif; font-size: 12pt; line-height: 1.9; color: #111; direction: rtl; text-align: justify; }',
      "h1 { font-size: 16pt; text-align: center; margin: 0 0 6pt; }",
      "h2 { font-size: 13pt; margin: 14pt 0 6pt; border-bottom: 1px solid #888; padding-bottom: 2pt; }",
      "h3 { font-size: 12pt; margin: 0 0 3pt; }",
      "p { margin: 0 0 6pt; }",
      ".vk-meta { text-align: center; font-size: 10pt; color: #444; margin-bottom: 14pt; }",
      "table { width: 100%; border-collapse: collapse; margin: 6pt 0; }",
      "td { border: 1px solid #999; padding: 5pt 7pt; vertical-align: top; font-size: 11pt; }",
      "td.vk-label { width: 32%; background: #f3f3f3; font-weight: bold; }",
      ".vk-clause { margin: 8pt 0; }",
      ".vk-sign { margin-top: 28pt; border-collapse: collapse; }",
      ".vk-sign td { border: 0; width: 50%; font-size: 11pt; }",
      ".vk-empty { color: #666; }",
      ".vk-foot { margin-top: 20pt; font-size: 9pt; color: #555; text-align: center; }",
      "</style>",
      "</head>",
      '<body dir="rtl">',
      '<div class="WordSection1">',
      bodyHtml(doc, meta),
      "</div>",
      "</body>",
      "</html>",
    ].join("\n")
  );
}

function renderPrintHtml(input) {
  const doc = input.rendered;
  const meta = { code: input.code || "", dateLabel: faDate(input.createdAt) };
  const title = (doc.title || "قرارداد") + " — " + meta.code;
  const backUrl = input.backUrl || "/contract.html";
  return [
    "<!DOCTYPE html>",
    '<html lang="fa" dir="rtl">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<meta name="robots" content="noindex, nofollow">',
    "<title>" + esc(title) + "</title>",
    "<style>",
    "@page { size: A4; margin: 2cm 1.8cm; }",
    "* { box-sizing: border-box; }",
    'body { margin: 0; padding: 0; background: #f2efe8; color: #14181f; font-family: "Vazirmatn", Tahoma, "Times New Roman", sans-serif; font-size: 12pt; line-height: 1.95; }',
    ".vk-print-bar { display: flex; gap: 12px; justify-content: center; align-items: center; padding: 14px; background: #0c1b2e; color: #fff; }",
    ".vk-print-bar button, .vk-print-bar a { font: inherit; font-size: 10pt; padding: 8px 18px; border-radius: 8px; border: 1px solid #c2a055; background: transparent; color: #f3ecd9; cursor: pointer; text-decoration: none; }",
    ".vk-print-bar button { background: #c2a055; color: #0c1b2e; font-weight: 700; }",
    ".vk-sheet { width: 21cm; min-height: 29.7cm; margin: 18px auto; padding: 2cm 1.8cm; background: #fff; box-shadow: 0 4px 24px rgba(12, 27, 46, 0.16); }",
    "h1 { font-size: 17pt; text-align: center; margin: 0 0 6pt; }",
    "h2 { font-size: 13pt; margin: 16pt 0 6pt; border-bottom: 1px solid #8a8a8a; padding-bottom: 2pt; }",
    "h3 { font-size: 12pt; margin: 0 0 4pt; }",
    "p { margin: 0 0 7pt; text-align: justify; }",
    ".vk-meta { text-align: center; font-size: 10pt; color: #555; margin-bottom: 16pt; }",
    "table { width: 100%; border-collapse: collapse; margin: 6pt 0; }",
    "td { border: 1px solid #999; padding: 5pt 7pt; vertical-align: top; font-size: 11pt; }",
    "td.vk-label { width: 32%; background: #f5f3ee; font-weight: 700; }",
    ".vk-clause { margin: 10pt 0; }",
    ".vk-sign { margin-top: 32pt; }",
    ".vk-sign td { border: 0; width: 50%; font-size: 11pt; }",
    ".vk-empty { color: #666; }",
    ".vk-foot { margin-top: 22pt; font-size: 9pt; color: #555; text-align: center; }",
    "@media print {",
    "  body { background: #fff; font-size: 11.5pt; }",
    "  .vk-print-bar { display: none; }",
    "  .vk-sheet { width: auto; min-height: 0; margin: 0; padding: 0; box-shadow: none; }",
    "}",
    "@media (max-width: 800px) { .vk-sheet { width: auto; min-height: 0; margin: 10px; padding: 18px; } }",
    "</style>",
    "</head>",
    "<body>",
    '<div class="vk-print-bar">',
    '<button type="button" id="vk-print-btn">چاپ / ذخیره به PDF</button>',
    '<a href="' + esc(backUrl) + '">بازگشت به قراردادساز</a>',
    "</div>",
    '<main class="vk-sheet">',
    bodyHtml(doc, meta),
    "</main>",
    "<script>",
    'var btn = document.getElementById("vk-print-btn");',
    'if (btn) btn.addEventListener("click", function () { window.print(); });',
    "</script>",
    "</body>",
    "</html>",
  ].join("\n");
}

module.exports = { renderWordHtml, renderPrintHtml, esc, faDate };
