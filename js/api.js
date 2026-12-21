/* ============================================================================
   Aplikasi Kesehatan — api.js
   Klien HTTP untuk backend autentikasi mandiri. Menangani cookie sesi
   (credentials: same-origin), token CSRF, dan pemetaan error ke pesan ramah.
   ============================================================================ */

(function () {
  "use strict";

  var CFG = window.APP_CONFIG || {};
  var BASE = (CFG.API && CFG.API.BASE) || "/api";

  var csrfToken = null;
  var sessionPromise = null;
  var listeners = [];
  var eventSource = null;
  var subscriptions = [];

  function csrfHeader() {
    return csrfToken;
  }

  function setCsrf(token) {
    csrfToken = token || null;
  }

  function networkError() {
    var err = new Error("Tidak dapat terhubung ke server. Periksa koneksi Anda lalu coba lagi.");
    err.status = 0;
    err.code = "network";
    return err;
  }

  function defaultMessage(status) {
    if (status === 401) return "Sesi Anda berakhir. Silakan masuk kembali.";
    if (status === 403) return "Akses ditolak.";
    if (status === 404) return "Data tidak ditemukan.";
    if (status === 429) return "Terlalu banyak permintaan. Coba lagi nanti.";
    if (status >= 500) return "Terjadi kesalahan pada server.";
    return "Permintaan tidak dapat diproses.";
  }

  async function rawRequest(path, options) {
    var opts = options || {};
    var method = (opts.method || "GET").toUpperCase();
    var headers = {};
    if (opts.body !== undefined && opts.body !== null) headers["Content-Type"] = "application/json";

    var mutating = method !== "GET" && method !== "HEAD";
    if (mutating && !opts.skipCsrf) {
      if (!csrfToken && !opts.skipBootstrap) {
        try {
          await session();
        } catch (_) {
          /* biarkan permintaan berjalan; server akan menolak bila perlu */
        }
      }
      if (csrfToken) headers["X-CSRF-Token"] = csrfToken;
    }

    var response;
    try {
      response = await fetch(BASE + path, {
        method: method,
        headers: headers,
        credentials: "same-origin",
        cache: "no-store",
        body: opts.body === undefined || opts.body === null ? undefined : JSON.stringify(opts.body),
      });
    } catch (_) {
      throw networkError();
    }

    var data = null;
    try {
      data = await response.json();
    } catch (_) {
      data = null;
    }

    if (!response.ok) {
      var err = new Error((data && data.error) || defaultMessage(response.status));
      err.status = response.status;
      err.code = data && data.code;
      if (response.status === 401) {
        sessionPromise = null;
        emit("SIGNED_OUT", null);
      }
      throw err;
    }

    return data;
  }

  function get(path, options) {
    return rawRequest(path, Object.assign({ method: "GET" }, options));
  }

  function post(path, body, options) {
    return rawRequest(path, Object.assign({ method: "POST", body: body }, options));
  }

  function patch(path, body, options) {
    return rawRequest(path, Object.assign({ method: "PATCH", body: body }, options));
  }

  function put(path, body, options) {
    return rawRequest(path, Object.assign({ method: "PUT", body: body }, options));
  }

  function del(path, body, options) {
    return rawRequest(path, Object.assign({ method: "DELETE", body: body }, options));
  }

  function session(force) {
    if (!force && sessionPromise) return sessionPromise;
    sessionPromise = rawRequest("/auth/session", { method: "GET", skipCsrf: true })
      .then(function (data) {
        if (data && data.csrfToken) setCsrf(data.csrfToken);
        return data && data.user ? data : null;
      })
      .catch(function () {
        sessionPromise = null;
        return null;
      });
    return sessionPromise;
  }

  function clearSessionCache() {
    sessionPromise = null;
    setCsrf(null);
  }

  function refreshSession() {
    return session(true);
  }

  function onEvent(callback) {
    listeners.push(callback);
    return function () {
      listeners = listeners.filter(function (cb) {
        return cb !== callback;
      });
    };
  }

  function emit(event, payload) {
    listeners.slice().forEach(function (cb) {
      try {
        cb(event, payload);
      } catch (err) {
        console.warn("[api] listener error:", err.message);
      }
    });
  }

  /* ------------------------------------------------------------------ events */

  function ensureEventSource() {
    if (eventSource || typeof EventSource === "undefined") return eventSource;
    eventSource = new EventSource(BASE + "/events");
    eventSource.addEventListener("change", function (event) {
      var payload;
      try {
        payload = JSON.parse(event.data);
      } catch (_) {
        return;
      }
      subscriptions.slice().forEach(function (sub) {
        var match = true;
        try {
          match = sub.match(payload);
        } catch (_) {
          match = false;
        }
        if (match) {
          try {
            sub.handler(payload);
          } catch (err) {
            console.warn("[api] handler realtime error:", err.message);
          }
        }
      });
    });
    return eventSource;
  }

  function subscribe(match, handler) {
    ensureEventSource();
    var sub = { match: match, handler: handler };
    subscriptions.push(sub);
    return sub;
  }

  function unsubscribe(sub) {
    if (!sub) return;
    subscriptions = subscriptions.filter(function (item) {
      return item !== sub;
    });
  }

  window.API = {
    base: BASE,
    get: get,
    post: post,
    patch: patch,
    put: put,
    del: del,
    session: session,
    refreshSession: refreshSession,
    clearSessionCache: clearSessionCache,
    setCsrf: setCsrf,
    csrfHeader: csrfHeader,
    onEvent: onEvent,
    subscribe: subscribe,
    unsubscribe: unsubscribe,
  };
})();
