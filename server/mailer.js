/* ============================================================================
   Aplikasi Kesehatan — server/mailer.js
   Pengiriman email reset password melalui SMTP. Nodemailer dimuat secara
   opsional: bila belum diinstal atau SMTP belum dikonfigurasi, email dilewati
   dan tautan reset hanya dapat dibuat oleh admin dari Admin Panel.
   ============================================================================ */

"use strict";

const config = require("./config");

let transporter = null;
let loadFailed = false;

function getTransporter() {
  if (transporter || loadFailed) return transporter;
  if (!config.smtpEnabled) return null;
  try {
    const nodemailer = require("nodemailer");
    transporter = nodemailer.createTransport({
      host: config.SMTP.host,
      port: config.SMTP.port,
      secure: config.SMTP.secure,
      auth: config.SMTP.user ? { user: config.SMTP.user, pass: config.SMTP.pass } : undefined,
    });
  } catch (err) {
    loadFailed = true;
    console.warn("[mailer] nodemailer tidak tersedia:", err.message);
  }
  return transporter;
}

async function sendPasswordResetEmail(to, fullName, resetUrl) {
  const transport = getTransporter();
  if (!transport) return { sent: false, reason: "smtp_not_configured" };

  const name = fullName || "Pengguna Aplikasi Kesehatan";
  const subject = "Reset password akun Aplikasi Kesehatan";
  const text =
    "Halo " + name + ",\n\n" +
    "Kami menerima permintaan untuk mengatur ulang password akun Aplikasi Kesehatan Anda.\n" +
    "Buka tautan berikut untuk membuat password baru (berlaku 60 menit, hanya sekali pakai):\n\n" +
    resetUrl + "\n\n" +
    "Jika Anda tidak meminta perubahan ini, abaikan email ini — password Anda tidak berubah.\n\n" +
    "Aplikasi Kesehatan — sistem pakar diagnosis penyakit (edukatif).";

  const html =
    '<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;line-height:1.6;color:#1f2937">' +
    "<p>Halo <strong>" + escapeHtml(name) + "</strong>,</p>" +
    "<p>Kami menerima permintaan untuk mengatur ulang password akun Aplikasi Kesehatan Anda.</p>" +
    '<p><a href="' + escapeHtml(resetUrl) + '" style="display:inline-block;padding:10px 18px;background:#2f6f5e;color:#fff;border-radius:8px;text-decoration:none">Buat password baru</a></p>' +
    '<p style="font-size:13px;color:#6b7280">Tautan berlaku 60 menit dan hanya dapat digunakan sekali. Jika Anda tidak meminta perubahan ini, abaikan email ini.</p>' +
    "<p style=\"font-size:12px;color:#9ca3af\">Aplikasi Kesehatan — informasi edukatif, bukan pengganti diagnosis medis profesional.</p>" +
    "</div>";

  await transport.sendMail({ from: config.SMTP.from, to: to, subject: subject, text: text, html: html });
  return { sent: true };
}

function escapeHtml(value) {
  return String(value === undefined || value === null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

module.exports = { sendPasswordResetEmail, smtpEnabled: () => Boolean(getTransporter()) };
