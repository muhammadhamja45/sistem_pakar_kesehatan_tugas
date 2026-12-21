/* ============================================================================
   Aplikasi Kesehatan — server/routes/auth.js
   Endpoint autentikasi mandiri. Semua proses kredensial terjadi di server.
   ============================================================================ */

"use strict";

const router = require("../router");
const authService = require("../auth-service");
const { requireAuth, loadSession } = require("../session");

router.post("/api/auth/register", async (ctx) => {
  return authService.register(ctx.body || {}, ctx.req, ctx.res);
});

router.post("/api/auth/login", async (ctx) => {
  return authService.login(ctx.body || {}, ctx.req, ctx.res);
});

router.post("/api/auth/logout", async (ctx) => {
  const session = await requireAuth(ctx.req, ctx.res);
  return authService.logout(session, ctx.req, ctx.res, false);
});

router.post("/api/auth/logout-all", async (ctx) => {
  const session = await requireAuth(ctx.req, ctx.res);
  return authService.logout(session, ctx.req, ctx.res, true);
});

router.get("/api/auth/session", async (ctx) => {
  const session = await loadSession(ctx.req);
  if (!session) return { user: null, csrfToken: null };
  return {
    user: session.user,
    profile: session.user,
    csrfToken: session.csrfToken,
    expiresAt: session.expiresAt,
  };
});

router.post("/api/auth/password", async (ctx) => {
  const session = await requireAuth(ctx.req, ctx.res);
  return authService.changePassword(session, ctx.body || {}, ctx.req);
});

router.post("/api/auth/forgot-password", async (ctx) => {
  return authService.requestPasswordReset(ctx.body || {}, ctx.req);
});

router.post("/api/auth/reset-password", async (ctx) => {
  return authService.resetPassword(ctx.body || {}, ctx.req);
});

module.exports = {};
