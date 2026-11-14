#!/usr/bin/env node
// Отправка письма от nanda@chetmedia.com через SMTP.
//
// Использование (из apps/web):
//   node scripts/send-mail.mjs --to user@example.com --subject "Тема" --text "Текст"
//   node scripts/send-mail.mjs --to a@x.com,b@y.com --subject "Тема" --html-file letter.html
//   node scripts/send-mail.mjs --to a@x.com --subject "Тема" --text-file letter.txt --attach file.pdf
//   добавьте --dry-run, чтобы только проверить параметры и SMTP-соединение, не отправляя.
//
// Переменные окружения (можно положить в apps/web/.env.local или .env):
//   SMTP_HOST   (по умолчанию smtp.yandex.ru)
//   SMTP_PORT   (по умолчанию 465)
//   SMTP_SECURE (по умолчанию true для 465)
//   SMTP_USER   — логин ящика nanda@chetmedia.com
//   SMTP_PASS   — пароль приложения (не основной пароль)
//   MAIL_FROM   (по умолчанию "Nanda <nanda@chetmedia.com>")

import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import nodemailer from "nodemailer";

function loadEnvFile(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!m || line.trim().startsWith("#")) continue;
    const val = m[2].replace(/^(['"])(.*)\1$/, "$2");
    if (process.env[m[1]] === undefined) process.env[m[1]] = val;
  }
}
loadEnvFile(path.resolve(".env.local"));
loadEnvFile(path.resolve(".env"));

const { values: a } = parseArgs({
  options: {
    to: { type: "string" },
    cc: { type: "string" },
    bcc: { type: "string" },
    subject: { type: "string" },
    text: { type: "string" },
    "text-file": { type: "string" },
    html: { type: "string" },
    "html-file": { type: "string" },
    attach: { type: "string", multiple: true },
    "reply-to": { type: "string" },
    "dry-run": { type: "boolean", default: false },
  },
});

function fail(msg) {
  console.error(`Ошибка: ${msg}`);
  process.exit(1);
}

if (!a.to) fail("укажите --to");
if (!a.subject) fail("укажите --subject");

const text = a.text ?? (a["text-file"] ? fs.readFileSync(a["text-file"], "utf8") : undefined);
const html = a.html ?? (a["html-file"] ? fs.readFileSync(a["html-file"], "utf8") : undefined);
if (!text && !html) fail("укажите --text/--text-file или --html/--html-file");

const user = process.env.SMTP_USER;
const pass = process.env.SMTP_PASS;
if (!user || !pass) fail("не заданы SMTP_USER / SMTP_PASS");

const port = Number(process.env.SMTP_PORT || 465);
const secure = process.env.SMTP_SECURE
  ? process.env.SMTP_SECURE === "true"
  : port === 465;

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || "smtp.yandex.ru",
  port,
  secure,
  auth: { user, pass },
});

const message = {
  from: process.env.MAIL_FROM || "Nanda <nanda@chetmedia.com>",
  to: a.to,
  cc: a.cc,
  bcc: a.bcc,
  replyTo: a["reply-to"],
  subject: a.subject,
  text,
  html,
  attachments: (a.attach ?? []).map((p) => ({ path: p })),
};

try {
  await transporter.verify();
  console.log("SMTP-соединение OK");
  if (a["dry-run"]) {
    console.log("dry-run: письмо не отправлено", { from: message.from, to: message.to, subject: message.subject });
    process.exit(0);
  }
  const info = await transporter.sendMail(message);
  console.log("Отправлено:", info.messageId, "accepted:", info.accepted, "rejected:", info.rejected);
} catch (err) {
  fail(err?.message || String(err));
}
