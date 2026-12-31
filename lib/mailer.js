"use strict";
/**
 * ارسال ایمیل ساده و بدون وابستگی بیرونی.
 *
 * اگر SMTP_HOST تنظیم شده باشد، ایمیل با پروتکل SMTP (STARTTLS/TLS و AUTH LOGIN) ارسال می‌شود.
 * در غیر این صورت پیام در فایل خصوصی DATA_DIR/mail/outbox.jsonl ثبت می‌شود تا در محیط
 * آزمایشی/توسعه قابل بازبینی باشد (در تولید باید SMTP تنظیم شود).
 *
 * متغیرهای محیطی:
 *   SMTP_HOST، SMTP_PORT (پیش‌فرض ۵۸۷)، SMTP_SECURE=1 (TLS مستقیم، مثلاً ۴۶۵)،
 *   SMTP_TLS=0 (خاموش‌کردن STARTTLS)، SMTP_USER، SMTP_PASS،
 *   SMTP_FROM (پیش‌فرض «دفتر وکالت خلیلی <no-reply@vakilkhalili.ir>»)، SMTP_TIMEOUT_MS
 */

const fs = require("node:fs");
const path = require("node:path");
const net = require("node:net");
const tls = require("node:tls");
const crypto = require("node:crypto");

function cleanHeader(value) {
  return String(value == null ? "" : value).replace(/[\r\n]+/g, " ").trim();
}

function encodeHeader(value) {
  const text = cleanHeader(value);
  if (/^[\x20-\x7E]*$/.test(text)) return text;
  return "=?UTF-8?B?" + Buffer.from(text, "utf8").toString("base64") + "?=";
}

function extractAddress(fromValue) {
  const text = cleanHeader(fromValue);
  const match = text.match(/<([^>]+)>/);
  return match ? match[1].trim() : text;
}

function wrapBase64(buffer) {
  const encoded = buffer.toString("base64");
  const lines = [];
  for (let i = 0; i < encoded.length; i += 76) lines.push(encoded.slice(i, i + 76));
  return lines.join("\r\n");
}

function createSmtpExchange(socket) {
  let buffer = "";
  const waiters = [];
  let failure = null;
  let ended = false;

  function flush() {
    while (waiters.length) {
      const waiter = waiters[0];
      const lines = buffer.split("\r\n");
      let complete = null;
      let consumed = 0;
      for (let i = 0; i < lines.length - 1; i += 1) {
        const line = lines[i];
        consumed += line.length + 2;
        if (/^\d{3} /.test(line)) {
          complete = { code: Number(line.slice(0, 3)), text: lines.slice(0, i + 1).join("\n") };
          break;
        }
      }
      if (!complete) break;
      buffer = buffer.slice(consumed);
      waiters.shift();
      waiter.resolve(complete);
    }
  }

  function onData(chunk) {
    buffer += chunk.toString("utf8");
    flush();
  }
  function onError(error) {
    failure = error;
    while (waiters.length) waiters.shift().reject(error);
  }
  function onClose() {
    ended = true;
    if (waiters.length) {
      const error = failure || new Error("اتصال SMTP بسته شد.");
      while (waiters.length) waiters.shift().reject(error);
    }
  }
  socket.on("data", onData);
  socket.on("error", onError);
  socket.on("close", onClose);

  return {
    send(command) {
      if (ended) return Promise.reject(new Error("اتصال SMTP بسته است."));
      /* فقط نوشتن دستور؛ پاسخ با read()/expect() خوانده می‌شود تا هر پاسخ یک بار مصرف شود */
      return new Promise((resolve, reject) => {
        socket.write(command + "\r\n", "utf8", (error) => {
          if (error) reject(error);
          else resolve();
        });
      });
    },
    read() {
      if (ended) return Promise.reject(new Error("اتصال SMTP بسته است."));
      return new Promise((resolve, reject) => {
        waiters.push({ resolve, reject });
        flush();
      });
    },
    detach() {
      socket.removeListener("data", onData);
      socket.removeListener("error", onError);
      socket.removeListener("close", onClose);
      return buffer;
    },
  };
}

function expect(exchange, label, codes) {
  return exchange.read().then((response) => {
    if (!codes.includes(response.code)) {
      const error = new Error("SMTP " + label + ": " + response.text);
      error.code = response.code;
      throw error;
    }
    return response;
  });
}

function openSocket(options) {
  const socket = options.secure
    ? tls.connect({ host: options.host, port: options.port, servername: options.host, rejectUnauthorized: options.rejectUnauthorized })
    : net.connect({ host: options.host, port: options.port });
  socket.setTimeout(options.timeoutMs);
  socket.on("timeout", () => {
    socket.destroy(new Error("زمان انتظار پاسخ SMTP تمام شد."));
  });
  return socket;
}

function awaitConnect(socket, options) {
  return new Promise((resolve, reject) => {
    const event = options.secure ? "secureConnect" : "connect";
    const timer = setTimeout(() => {
      socket.destroy(new Error("زمان اتصال به SMTP تمام شد."));
    }, options.timeoutMs);
    function cleanup() {
      clearTimeout(timer);
      socket.removeListener(event, ready);
      socket.removeListener("error", fail);
    }
    function ready() {
      cleanup();
      resolve(socket);
    }
    function fail(error) {
      cleanup();
      reject(error);
    }
    socket.once(event, ready);
    socket.once("error", fail);
  });
}

function upgradeToTls(socket, host, timeoutMs) {
  return new Promise((resolve, reject) => {
    const secured = tls.connect({ socket: socket, servername: host }, () => {
      clearTimeout(timer);
      secured.setTimeout(timeoutMs);
      secured.on("timeout", () => {
        secured.destroy(new Error("زمان انتظار پاسخ SMTP تمام شد."));
      });
      resolve(secured);
    });
    const timer = setTimeout(() => {
      secured.destroy(new Error("زمان STARTTLS تمام شد."));
    }, timeoutMs);
    secured.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
}

async function sendViaSmtp(env, message) {
  const host = String(env.SMTP_HOST || "").trim();
  const port = Number(env.SMTP_PORT || (String(env.SMTP_SECURE) === "1" ? 465 : 587));
  const secure = env.SMTP_SECURE === "1" || env.SMTP_SECURE === "true" || port === 465;
  const timeoutMs = Number(env.SMTP_TIMEOUT_MS) > 0 ? Number(env.SMTP_TIMEOUT_MS) : 15000;
  const fromHeader = cleanHeader(env.SMTP_FROM || "دفتر وکالت خلیلی <no-reply@vakilkhalili.ir>");
  const fromAddress = extractAddress(fromHeader);
  const user = String(env.SMTP_USER || "");
  const pass = String(env.SMTP_PASS || "");
  const rejectUnauthorized = !(env.SMTP_INSECURE === "1" || env.SMTP_INSECURE === "true");
  const ehloName = cleanHeader(env.SMTP_EHLO || "vakilkhalili.ir");

  const socketOptions = { host, port, secure, timeoutMs, rejectUnauthorized };
  let socket = openSocket(socketOptions);
  let exchange = createSmtpExchange(socket);
  try {
    await awaitConnect(socket, socketOptions);
    await expect(exchange, "greeting", [220]);
    await exchange.send("EHLO " + ehloName);
    let ehlo = await expect(exchange, "ehlo", [250]);
    if (!secure && env.SMTP_TLS !== "0" && env.SMTP_TLS !== "false" && /STARTTLS/i.test(ehlo.text)) {
      await exchange.send("STARTTLS");
      await expect(exchange, "starttls", [220]);
      const leftover = exchange.detach();
      if (leftover.trim()) throw new Error("پاسخ نامنتظره پیش از STARTTLS");
      socket = await upgradeToTls(socket, host, timeoutMs);
      exchange = createSmtpExchange(socket);
      await exchange.send("EHLO " + ehloName);
      ehlo = await expect(exchange, "ehlo-tls", [250]);
    }
    if (user || pass) {
      await exchange.send("AUTH LOGIN");
      await expect(exchange, "auth-login", [334]);
      await exchange.send(Buffer.from(user, "utf8").toString("base64"));
      await expect(exchange, "auth-user", [334]);
      await exchange.send(Buffer.from(pass, "utf8").toString("base64"));
      await expect(exchange, "auth-pass", [235]);
    }
    await exchange.send("MAIL FROM:<" + fromAddress + ">");
    await expect(exchange, "mail-from", [250]);
    await exchange.send("RCPT TO:<" + cleanHeader(message.to) + ">");
    await expect(exchange, "rcpt-to", [250, 251]);
    await exchange.send("DATA");
    await expect(exchange, "data", [354]);

    const messageId = "<" + crypto.randomBytes(12).toString("hex") + "@" + fromAddress.split("@")[1] + ">";
    const headers = [
      "From: " + encodeHeader(fromHeader),
      "To: " + encodeHeader(message.to),
      "Subject: " + encodeHeader(message.subject),
      "Date: " + new Date().toUTCString(),
      "Message-ID: " + messageId,
      "MIME-Version: 1.0",
      "Content-Type: text/plain; charset=UTF-8",
      "Content-Transfer-Encoding: base64",
      "",
      wrapBase64(Buffer.from(String(message.text || ""), "utf8")),
      "",
    ].join("\r\n");
    const dotStuffed = headers.split("\r\n").map((line) => (line.startsWith(".") ? "." + line : line)).join("\r\n");
    socket.write(dotStuffed + "\r\n.\r\n");
    await expect(exchange, "data-end", [250]);
    exchange.send("QUIT").catch(() => {});
    socket.end();
    return { ok: true, transport: "smtp", messageId };
  } catch (error) {
    try { socket.destroy(); } catch (destroyError) { /* ignore */ }
    throw error;
  }
}

function createMailer(options) {
  const env = (options && options.env) || process.env;
  const dataDir = options && options.dataDir;
  const outboxFile = dataDir ? path.join(dataDir, "mail", "outbox.jsonl") : null;

  function configured() {
    return Boolean(String(env.SMTP_HOST || "").trim());
  }

  async function sendMail(message) {
    const to = cleanHeader(message && message.to);
    const subject = cleanHeader(message && message.subject);
    const text = String((message && message.text) || "");
    if (!to || !subject) throw new Error("گیرنده و موضوع ایمیل لازم است.");
    if (!configured()) {
      if (!outboxFile) {
        return { ok: true, transport: "none" };
      }
      fs.mkdirSync(path.dirname(outboxFile), { recursive: true });
      const record = JSON.stringify({ at: new Date().toISOString(), to, subject, text }) + "\n";
      fs.appendFileSync(outboxFile, record, { mode: 0o600 });
      return { ok: true, transport: "outbox" };
    }
    return sendViaSmtp(env, { to, subject, text });
  }

  return { configured, sendMail };
}

module.exports = { createMailer, sendViaSmtp };
