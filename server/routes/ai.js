/* ============================================================================
   Aplikasi Kesehatan — server/routes/ai.js
   Endpoint AI (analisis & chat). Wajib sesi login; provider dipilih di body.
   ============================================================================ */

"use strict";

const router = require("../router");
const ai = require("../ai");
const { requireAuth } = require("../session");
const { logActivity } = require("../activity");

router.post("/api/ai/analyze", async (ctx) => {
  const session = await requireAuth(ctx.req, ctx.res);
  const body = ctx.body || {};

  const result = await ai.handle(body.provider, "analysis", body, session.user.id);

  await logActivity({
    userId: session.user.id,
    type: "ai_analysis",
    description: "Analisis AI: " + body.provider,
    req: ctx.req,
    pageUrl: "/diagnosis.html",
    metadata: { provider: body.provider, model: result.model, latency_ms: result.latency_ms, blocked: Boolean(result.blocked) },
  });

  return result;
});

router.post("/api/ai/chat", async (ctx) => {
  const session = await requireAuth(ctx.req, ctx.res);
  const body = ctx.body || {};

  const result = await ai.handle(body.provider, "chat", body, session.user.id);

  await logActivity({
    userId: session.user.id,
    type: "ai_chat",
    description: "Chat AI: " + body.provider,
    req: ctx.req,
    pageUrl: "/assistant.html",
    metadata: { provider: body.provider, model: result.model, latency_ms: result.latency_ms, blocked: Boolean(result.blocked) },
  });

  return result;
});

module.exports = {};
