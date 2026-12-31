"use strict";
const net = require("node:net");
const path = require("node:path");
const { sendViaSmtp } = require(path.resolve(__dirname, "..", "lib", "mailer.js"));

const server = net.createServer((socket) => {
  console.log("server: connection");
  socket.write("220 fake.local ESMTP\r\n");
  let buffer = "";
  let inData = false;
  let authStep = 0;
  socket.on("data", (chunk) => {
    buffer += chunk.toString("utf8");
    console.log("server raw chunk:", JSON.stringify(chunk.toString("utf8").slice(0, 200)));
    if (inData) {
      const terminator = buffer.indexOf("\r\n.\r\n");
      if (terminator !== -1) {
        buffer = buffer.slice(terminator + 5);
        inData = false;
        console.log("server: message received");
        socket.write("250 OK queued\r\n");
      }
      return;
    }
    let index;
    while ((index = buffer.indexOf("\r\n")) !== -1) {
      const line = buffer.slice(0, index);
      buffer = buffer.slice(index + 2);
      const upper = line.toUpperCase();
      console.log("server line:", JSON.stringify(line));
      if (authStep === 1) {
        authStep = 2;
        socket.write("334 UGFzc3dvcmQ6\r\n");
      } else if (authStep === 2) {
        authStep = 0;
        socket.write("235 2.7.0 Authentication successful\r\n");
      } else if (upper.startsWith("EHLO")) {
        socket.write("250-fake.local\r\n250-AUTH LOGIN\r\n250 SIZE 10485760\r\n");
      } else if (upper === "AUTH LOGIN") {
        authStep = 1;
        socket.write("334 VXNlcm5hbWU6\r\n");
      } else if (upper.startsWith("MAIL FROM") || upper.startsWith("RCPT TO")) {
        socket.write("250 OK\r\n");
      } else if (upper === "DATA") {
        inData = true;
        socket.write("354 End data with <CR><LF>.<CR><LF>\r\n");
      } else if (upper === "QUIT") {
        socket.write("221 Bye\r\n");
        socket.end();
      } else {
        socket.write("250 OK\r\n");
      }
    }
  });
});

server.listen(0, "127.0.0.1", async () => {
  const port = server.address().port;
  console.log("listening", port);
  const env = {
    SMTP_HOST: "127.0.0.1",
    SMTP_PORT: String(port),
    SMTP_TLS: "0",
    SMTP_USER: "mailer-user",
    SMTP_PASS: "mailer-pass",
    SMTP_FROM: "دفتر وکالت خلیلی <no-reply@vakilkhalili.ir>",
    SMTP_TIMEOUT_MS: "5000",
  };
  try {
    const result = await sendViaSmtp(env, { to: "guest@example.com", subject: "تست", text: "سلام" });
    console.log("RESULT:", JSON.stringify(result));
  } catch (error) {
    console.log("ERROR:", error && error.message, error && error.code);
  }
  server.close();
  process.exit(0);
});
