/* ============================================================================
   Aplikasi Kesehatan — server/router.js
   Router HTTP sederhana tanpa dependensi. Pola mendukung parameter (:id).
   ============================================================================ */

"use strict";

const routes = [];

function add(method, pattern, handler) {
  const segments = pattern.split("/").filter(Boolean);
  routes.push({ method: method.toUpperCase(), segments: segments, handler: handler, pattern: pattern });
}

function get(pattern, handler) {
  add("GET", pattern, handler);
}
function post(pattern, handler) {
  add("POST", pattern, handler);
}
function patch(pattern, handler) {
  add("PATCH", pattern, handler);
}
function put(pattern, handler) {
  add("PUT", pattern, handler);
}
function del(pattern, handler) {
  add("DELETE", pattern, handler);
}

function match(method, pathname) {
  const parts = pathname.split("/").filter(Boolean);
  for (const route of routes) {
    if (route.method !== method) continue;
    if (route.segments.length !== parts.length) continue;
    const params = {};
    let ok = true;
    for (let i = 0; i < route.segments.length; i++) {
      const seg = route.segments[i];
      if (seg.startsWith(":")) {
        params[seg.slice(1)] = decodeURIComponent(parts[i]);
      } else if (seg !== parts[i]) {
        ok = false;
        break;
      }
    }
    if (ok) return { handler: route.handler, params: params };
  }
  return null;
}

module.exports = { add, get, post, patch, put, del, match };
