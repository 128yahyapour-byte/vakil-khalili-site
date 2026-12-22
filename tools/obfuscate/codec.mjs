/**
 * رمزگذاری و رمزگشایی متن صفحه‌ها (کلید مشترک با مرورگر: assets/js/main.js).
 * متن هر گره با XOR و base64 به رشته‌ی نامفهوم تبدیل می‌شود تا در کد HTML
 * برای مخاطب و رقیب ناخوانا باشد؛ مرورگر گوشی آن را روشن نشان می‌دهد.
 */

export const VK_XOR_KEY = [
  23, 71, 12, 44, 95, 8, 133, 61, 17, 202, 54, 9, 76, 180, 33, 6,
  141, 88, 25, 194, 3, 167, 59, 14, 112, 204, 47, 82, 19, 129, 66, 35
];

export function encodeText(text) {
  const bytes = Buffer.from(String(text), "utf8");
  const out = Buffer.alloc(bytes.length);
  for (let i = 0; i < bytes.length; i += 1) {
    out[i] = bytes[i] ^ VK_XOR_KEY[i % VK_XOR_KEY.length];
  }
  return out.toString("base64");
}

export function decodeText(encoded) {
  try {
    const bytes = Buffer.from(String(encoded || ""), "base64");
    const out = Buffer.alloc(bytes.length);
    for (let i = 0; i < bytes.length; i += 1) {
      out[i] = bytes[i] ^ VK_XOR_KEY[i % VK_XOR_KEY.length];
    }
    return out.toString("utf8");
  } catch {
    return "";
  }
}

/** متن‌های کدشده‌ی یک صفحه را با متن روشن جایگزین می‌کند (برای ابزارهایی که متن صفحه را می‌خوانند). */
export function decodeHtml(html) {
  return String(html || "").replace(
    /<span\b[^>]*class=["'][^"']*\bvk-x\b[^"']*["'][^>]*data-x=["']([^"']*)["'][^>]*>\s*<\/span>/gi,
    (match, data) => decodeText(data)
  );
}

/** متن خوانای یک تکه HTML را برمی‌گرداند (بدون تگ، با رمزگشایی متن‌های کدشده). */
export function stripVkHtml(html) {
  return decodeHtml(html)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#?\w+;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
