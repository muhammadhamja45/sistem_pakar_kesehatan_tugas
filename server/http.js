/* ============================================================================
   Aplikasi Kesehatan — server/http.js
   Utilitas HTTP: error terstruktur, pembacaan body JSON, cookie, IP/user-agent,
   dan proteksi same-origin untuk permintaan yang mengubah data.
   ============================================================================ */

"use strict";

const config = require("./config");

const MAX_BODY_BYTES = 8 * 1024 * 1024;

class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code || null;
  }
}

function badRequest(message) {
  return new HttpError(400, message, "bad_request");
}

function unauthorized(message) {
  return new HttpError(401, message || "Sesi Anda berakhir. Silakan masuk kembali.", "unauthorized");
}

function forbidden(message) {
  return new HttpError(403, message || "Akses ditolak.", "forbidden");
}

function notFound(message) {
  return new HttpError(404, message || "Data tidak ditemukan.", "not_found");
}

function conflict(message) {
  return new HttpError(409, message || "Data sudah ada.", "conflict");
}

function sendJson(res, status, payload) {
  if (res.headersSent) return;
  const body = JSON.stringify(payload === undefined ? null : payload);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new HttpError(413, "Data permintaan terlalu besar.", "payload_too_large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (!chunks.length) {
        resolve({});
        return;
      }
      const raw = Buffer.concat(chunks).toString("utf8").trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch (_) {
        reject(badRequest("Body permintaan bukan JSON yang valid."));
      }
    });
    req.on("error", (err) => reject(err));
  });
}

function parseCookies(req) {
  const header = req.headers.cookie || "";
  const out = {};
  header.split(";").forEach((part) => {
    const eq = part.indexOf("=");
    if (eq === -1) return;
    const name = part.slice(0, eq).trim();
    if (!name) return;
    try {
      out[name] = decodeURIComponent(part.slice(eq + 1).trim());
    } catch (_) {
      out[name] = part.slice(eq + 1).trim();
    }
  });
  return out;
}

function isSecureRequest(req) {
  if (req.socket && req.socket.encrypted) return true;
  if (config.SESSION_COOKIE_SECURE !== undefined && config.SESSION_COOKIE_SECURE !== "") {
    return /^(1|true|yes|on)$/i.test(config.SESSION_COOKIE_SECURE);
  }
  if (config.TRUST_PROXY) {
    const proto = req.headers["x-forwarded-proto"];
    if (proto) return String(proto).split(",")[0].trim() === "https";
  }
  return false;
}

function serializeCookie(name, value, options) {
  const opts = options || {};
  const parts = [name + "=" + encodeURIComponent(value)];
  parts.push("Path=" + (opts.path || "/"));
  if (opts.maxAge !== undefined) parts.push("Max-Age=" + Math.floor(opts.maxAge));
  if (opts.httpOnly !== false) parts.push("HttpOnly");
  if (opts.secure) parts.push("Secure");
  parts.push("SameSite=" + (opts.sameSite || "Lax"));
  if (opts.expires) parts.push("Expires=" + opts.expires.toUTCString());
  return parts.join("; ");
}

function setCookie(res, name, value, options) {
  const cookie = serializeCookie(name, value, options);
  const existing = res.getHeader("Set-Cookie");
  if (!existing) {
    res.setHeader("Set-Cookie", [cookie]);
  } else if (Array.isArray(existing)) {
    res.setHeader("Set-Cookie", existing.concat(cookie));
  } else {
    res.setHeader("Set-Cookie", [existing, cookie]);
  }
}

function clearCookie(res, name, options) {
  const opts = Object.assign({}, options, { maxAge: 0, expires: new Date(0) });
  setCookie(res, name, "", opts);
}

function clientIp(req) {
  if (config.TRUST_PROXY) {
    const forwarded = req.headers["x-forwarded-for"];
    if (forwarded) {
      const first = String(forwarded).split(",")[0].trim();
      if (first) return first.slice(0, 64);
    }
    const realIp = req.headers["x-real-ip"];
    if (realIp) return String(realIp).slice(0, 64);
  }
  return (req.socket && req.socket.remoteAddress) || "";
}

function userAgent(req) {
  return String(req.headers["user-agent"] || "").slice(0, 400);
}

function pageUrlFromRequest(req) {
  const referer = req.headers.referer || req.headers.referrer;
  if (referer) return String(referer).slice(0, 500);
  return "";
}

function assertSameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin || origin === "null") return;
  const host = req.headers["x-forwarded-host"] || req.headers.host;
  if (!host) return;
  try {
    const originHost = new URL(origin).host;
    if (originHost !== host) {
      throw forbidden("Permintaan lintas situs ditolak (origin tidak cocok).");
    }
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw forbidden("Origin permintaan tidak valid.");
  }
}

function absoluteUrl(req, pathname) {
  if (config.PUBLIC_BASE_URL) return config.PUBLIC_BASE_URL + pathname;
  const host = req.headers["x-forwarded-host"] || req.headers.host || "localhost";
  const proto = config.TRUST_PROXY && req.headers["x-forwarded-proto"]
    ? String(req.headers["x-forwarded-proto"]).split(",")[0].trim()
    : req.socket && req.socket.encrypted
      ? "https"
      : "http";
  return proto + "://" + host + pathname;
}

module.exports = {
  HttpError,
  badRequest,
  unauthorized,
  forbidden,
  notFound,
  conflict,
  sendJson,
  readJson,
  parseCookies,
  isSecureRequest,
  setCookie,
  clearCookie,
  clientIp,
  userAgent,
  pageUrlFromRequest,
  assertSameOrigin,
  absoluteUrl,
};
