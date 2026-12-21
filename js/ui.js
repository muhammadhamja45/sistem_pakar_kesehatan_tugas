/* ============================================================================
   Aplikasi Kesehatan — ui.js
   Design tokens helper: ikon SVG, toast, modal, loader, markdown renderer,
   tema terang/gelap, app shell (sidebar + topbar), util format & DOM.
   ============================================================================ */

(function () {
  "use strict";

  var CFG = window.APP_CONFIG;

  /* ------------------------------------------------------------------ utils */

  var HTML_ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

  function escapeHtml(value) {
    if (value === null || value === undefined) return "";
    return String(value).replace(/[&<>"']/g, function (c) {
      return HTML_ESCAPES[c];
    });
  }

  function sanitizeUrl(url) {
    var u = String(url || "").trim();
    if (/^(https?:|mailto:|tel:)/i.test(u)) return u;
    if (/^(#|\/|\.\/|\.\.\/)/.test(u)) return u;
    return "#";
  }

  function debounce(fn, wait) {
    var timer = null;
    return function () {
      var ctx = this;
      var args = arguments;
      clearTimeout(timer);
      timer = setTimeout(function () {
        fn.apply(ctx, args);
      }, wait);
    };
  }

  function el(html) {
    var tpl = document.createElement("template");
    tpl.innerHTML = String(html).trim();
    return tpl.content.firstElementChild;
  }

  function pick(obj, path, fallback) {
    var cur = obj;
    var parts = String(path).split(".");
    for (var i = 0; i < parts.length; i++) {
      if (cur === null || cur === undefined) return fallback;
      cur = cur[parts[i]];
    }
    return cur === undefined || cur === null ? fallback : cur;
  }

  function initials(name, email) {
    var source = String(name || "").trim();
    if (!source && email) source = String(email).split("@")[0];
    if (!source) return "?";
    var parts = source.split(/[\s._-]+/).filter(Boolean);
    var out = parts
      .slice(0, 2)
      .map(function (p) {
        return p.charAt(0);
      })
      .join("");
    return out.toUpperCase() || "?";
  }

  function formatDate(iso, opts) {
    if (!iso) return "-";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "-";
    var o = opts || {};
    var dateStr = d.toLocaleDateString("id-ID", {
      day: "numeric",
      month: o.longMonth ? "long" : "short",
      year: "numeric",
    });
    if (!o.withTime) return dateStr;
    var timeStr = d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
    return dateStr + " · " + timeStr;
  }

  function timeAgo(iso) {
    if (!iso) return "-";
    var d = new Date(iso).getTime();
    if (isNaN(d)) return "-";
    var diff = Date.now() - d;
    var min = Math.round(diff / 60000);
    if (min < 1) return "baru saja";
    if (min < 60) return min + " menit lalu";
    var hours = Math.round(min / 60);
    if (hours < 24) return hours + " jam lalu";
    var days = Math.round(hours / 24);
    if (days < 7) return days + " hari lalu";
    return formatDate(iso);
  }

  function providerLabel(provider) {
    var p = CFG.PROVIDERS[provider];
    return p ? p.short : provider || "-";
  }

  function providerBadge(provider) {
    var p = CFG.PROVIDERS[provider];
    if (!p) return '<span class="badge">' + escapeHtml(provider || "-") + "</span>";
    var cls = provider === "gemini" ? "gemini" : provider === "deepseek" ? "deepseek" : "primary";
    return '<span class="badge ' + cls + '">' + escapeHtml(p.short) + "</span>";
  }

  function percent(value) {
    var n = Number(value);
    if (isNaN(n)) return "0%";
    return (Math.round(n * 10) / 10).toLocaleString("id-ID") + "%";
  }

  /* ------------------------------------------------------------------- icons */

  var ICONS = {
    activity:
      '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>',
    grid:
      '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/>',
    list:
      '<line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/>',
    book:
      '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
    message:
      '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    clock:
      '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
    user:
      '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
    sliders:
      '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>',
    shield:
      '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    logout:
      '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
    search:
      '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
    x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
    check: '<polyline points="20 6 9 17 4 12"/>',
    alertTriangle:
      '<path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
    alertCircle:
      '<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>',
    info: '<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>',
    checkCircle:
      '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>',
    xCircle:
      '<circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/>',
    trash:
      '<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    sun:
      '<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>',
    moon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>',
    monitor:
      '<rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/>',
    smartphone:
      '<rect x="7" y="2" width="10" height="20" rx="2"/><line x1="11" y1="18" x2="13" y2="18"/>',
    refresh:
      '<polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/>',
    send: '<line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/>',
    upload:
      '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
    download:
      '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
    chevronDown: '<polyline points="6 9 12 15 18 9"/>',
    chevronLeft: '<polyline points="15 18 9 12 15 6"/>',
    chevronRight: '<polyline points="9 18 15 12 9 6"/>',
    arrowLeft: '<line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>',
    sparkles:
      '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15z"/>',
    pulse: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
    filter: '<polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/>',
    database:
      '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/>',
    users:
      '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    chart:
      '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>',
    menu: '<line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>',
    eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
    eyeOff:
      '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"/>',
    lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><polyline points="22 6 12 13 2 6"/>',
    zap: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
    thermometer: '<path d="M14 14.76V3.5a2.5 2.5 0 0 0-5 0v11.26a4.5 4.5 0 1 0 5 0z"/>',
    save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/>',
    play: '<polygon points="5 3 19 12 5 21 5 3"/>',
    target:
      '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
    heart: '<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>',
    copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    wifi: '<path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><line x1="12" y1="20" x2="12.01" y2="20"/>',
    wifiOff:
      '<line x1="1" y1="1" x2="23" y2="23"/><path d="M16.72 11.06A10.94 10.94 0 0 1 19 12.55"/><path d="M5 12.55a10.94 10.94 0 0 1 5.17-2.39"/><path d="M10.71 5.05A16 16 0 0 1 22.58 9"/><path d="M1.42 9a15.91 15.91 0 0 1 4.7-2.88"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><line x1="12" y1="20" x2="12.01" y2="20"/>',
  };

  function icon(name, size) {
    var body = ICONS[name];
    if (!body) return "";
    var s = size || 20;
    return (
      '<svg viewBox="0 0 24 24" width="' + s + '" height="' + s + '" fill="none" stroke="currentColor" ' +
      'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + "</svg>"
    );
  }

  /* ---------------------------------------------------------------- markdown */

  function renderMarkdown(source) {
    var codes = [];
    var text = escapeHtml(String(source || "")).replace(/```[ \t]*[\w-]*\n?([\s\S]*?)```/g, function (m, code) {
      codes.push(code.replace(/\n$/, ""));
      return "\u0000C" + (codes.length - 1) + "\u0000";
    });

    function inline(s) {
      return s
        .replace(/\u0000C(\d+)\u0000/g, function (m, i) {
          return "\u0001" + i + "\u0001";
        })
        .replace(/`([^`]+)`/g, "<code>$1</code>")
        .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
        .replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s).,!?:;]|$)/g, "$1<em>$2</em>")
        .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (m, label, url) {
          return '<a href="' + sanitizeUrl(url) + '" rel="noopener">' + label + "</a>";
        })
        .replace(/\u0001(\d+)\u0001/g, function (m, i) {
          return '<span data-code="' + i + '"></span>';
        });
    }

    var lines = text.split(/\r?\n/);
    var html = "";
    var list = null;
    var para = [];
    var quote = [];
    var tableRows = null;

    function flushPara() {
      if (para.length) {
        html += "<p>" + inline(para.join(" ")) + "</p>";
        para = [];
      }
    }
    function flushList() {
      if (list) {
        html += "</" + list + ">";
        list = null;
      }
    }
    function flushQuote() {
      if (quote.length) {
        html += "<blockquote>" + inline(quote.join(" ")) + "</blockquote>";
        quote = [];
      }
    }
    function flushTable() {
      if (!tableRows) return;
      var head = tableRows[0];
      var bodyRows = tableRows.slice(2);
      var out = "<table><thead><tr>";
      head.forEach(function (c) {
        out += "<th>" + inline(c) + "</th>";
      });
      out += "</tr></thead><tbody>";
      bodyRows.forEach(function (r) {
        out += "<tr>";
        r.forEach(function (c) {
          out += "<td>" + inline(c) + "</td>";
        });
        out += "</tr>";
      });
      out += "</tbody></table>";
      html += out;
      tableRows = null;
    }
    function flushAll() {
      flushPara();
      flushList();
      flushQuote();
      flushTable();
    }

    function splitRow(line) {
      return line
        .replace(/^\|/, "")
        .replace(/\|$/, "")
        .split("|")
        .map(function (c) {
          return c.trim();
        });
    }

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].replace(/\s+$/, "");
      var trimmed = line.trim();
      var m;

      if (/^\u0000C\d+\u0000$/.test(trimmed)) {
        flushAll();
        html += trimmed;
        continue;
      }
      if (!trimmed) {
        flushAll();
        continue;
      }
      if (/^\|.*\|$/.test(trimmed)) {
        var isSep = /^\|[\s:|-]+\|$/.test(trimmed);
        if (!tableRows) {
          flushPara();
          flushList();
          flushQuote();
          tableRows = [];
        }
        if (isSep && tableRows.length === 1) {
          tableRows.push(["__sep__"]);
        } else if (isSep && tableRows.length === 2) {
          continue;
        } else {
          tableRows.push(splitRow(trimmed));
        }
        continue;
      }

      if ((m = trimmed.match(/^(#{1,6})\s+(.*)$/))) {
        flushAll();
        var lvl = Math.min(m[1].length, 4);
        html += "<h" + lvl + ">" + inline(m[2]) + "</h" + lvl + ">";
        continue;
      }
      if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
        flushAll();
        html += "<hr>";
        continue;
      }
      if ((m = trimmed.match(/^>\s?(.*)$/))) {
        flushPara();
        flushList();
        quote.push(m[1]);
        continue;
      }
      if ((m = trimmed.match(/^[-*+•]\s+(.*)$/))) {
        flushPara();
        flushQuote();
        if (list !== "ul") {
          flushList();
          html += "<ul>";
          list = "ul";
        }
        html += "<li>" + inline(m[1]) + "</li>";
        continue;
      }
      if ((m = trimmed.match(/^\d+[.)]\s+(.*)$/))) {
        flushPara();
        flushQuote();
        if (list !== "ol") {
          flushList();
          html += "<ol>";
          list = "ol";
        }
        html += "<li>" + inline(m[1]) + "</li>";
        continue;
      }
      flushQuote();
      para.push(trimmed);
    }

    flushAll();

    html = html.replace(/\u0000C(\d+)\u0000/g, function (m, i) {
      return "<pre><code>" + codes[Number(i)].replace(/\u0001(\d+)\u0001/g, function (mm, j) {
        return codes[Number(j)];
      }) + "</code></pre>";
    });

    return html.replace(/<span data-code="(\d+)"><\/span>/g, function (m, i) {
      return "<code>" + codes[Number(i)] + "</code>";
    });
  }

  /* ------------------------------------------------------------------ toast */

  function toastContainer() {
    var c = document.getElementById("toast-container");
    if (!c) {
      c = document.createElement("div");
      c.id = "toast-container";
      c.setAttribute("role", "status");
      c.setAttribute("aria-live", "polite");
      document.body.appendChild(c);
    }
    return c;
  }

  var TOAST_ICONS = {
    success: "checkCircle",
    error: "xCircle",
    warning: "alertTriangle",
    info: "info",
  };

  function toast(message, type, title) {
    type = type || "info";
    var node = el(
      '<div class="toast ' + type + '" role="alert">' +
        '<span class="toast-ico">' + icon(TOAST_ICONS[type] || "info", 18) + "</span>" +
        '<div class="toast-body">' +
        (title ? '<div class="toast-title">' + escapeHtml(title) + "</div>" : "") +
        '<div class="toast-msg">' + escapeHtml(message) + "</div>" +
        "</div>" +
        '<button class="toast-close" aria-label="Tutup">' + icon("x", 15) + "</button>" +
        "</div>"
    );
    toastContainer().appendChild(node);

    var dismissed = false;
    function dismiss() {
      if (dismissed) return;
      dismissed = true;
      node.classList.add("leaving");
      setTimeout(function () {
        if (node.parentNode) node.parentNode.removeChild(node);
      }, 200);
    }
    node.querySelector(".toast-close").addEventListener("click", dismiss);
    setTimeout(dismiss, type === "error" ? 7000 : 4500);
    return dismiss;
  }

  /* ------------------------------------------------------------------ modal */

  var openModals = [];

  function modal(options) {
    var opts = options || {};
    var overlay = el('<div class="modal-overlay"></div>');
    var sizeClass = opts.size === "wide" ? " wide" : opts.size === "narrow" ? " narrow" : "";

    overlay.innerHTML =
      '<div class="modal' + sizeClass + '" role="dialog" aria-modal="true">' +
      (opts.title
        ? '<div class="modal-head"><h3>' + escapeHtml(opts.title) + "</h3>" +
          '<button class="icon-btn modal-close" aria-label="Tutup">' + icon("x", 17) + "</button></div>"
        : "") +
      '<div class="modal-body"></div>' +
      "</div>";

    var box = overlay.querySelector(".modal");
    var body = overlay.querySelector(".modal-body");

    if (opts.body instanceof Node) body.appendChild(opts.body);
    else body.innerHTML = opts.body || "";

    var actions = opts.actions || [];
    if (actions.length) {
      var foot = el('<div class="modal-foot"></div>');
      actions.forEach(function (a) {
        if (a.spacer) {
          foot.appendChild(el('<div class="left"></div>'));
          return;
        }
        var btn = el(
          '<button class="btn ' + (a.class || "btn-secondary") + '">' +
            (a.icon ? icon(a.icon, 16) : "") +
            '<span class="btn-label">' + escapeHtml(a.label) + "</span>" +
            '<span class="btn-spinner"></span></button>'
        );
        btn.addEventListener("click", function () {
          if (a.onClick) a.onClick(handle, btn);
          else handle.close();
        });
        foot.appendChild(btn);
      });
      box.appendChild(foot);
    }

    var closed = false;
    function close(result) {
      if (closed) return;
      closed = true;
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      openModals = openModals.filter(function (m) {
        return m.handle !== handle;
      });
      document.removeEventListener("keydown", onKey);
      if (!openModals.length) document.body.style.overflow = "";
      if (opts.onClose) opts.onClose(result);
      if (previousFocus && previousFocus.focus) previousFocus.focus();
    }

    function onKey(e) {
      if (e.key === "Escape" && opts.escapeClose !== false) close();
    }

    var previousFocus = document.activeElement;
    var handle = { el: overlay, box: box, body: body, close: close };

    overlay.addEventListener("mousedown", function (e) {
      if (e.target === overlay && opts.backdropClose !== false) close();
    });
    var closeBtn = overlay.querySelector(".modal-close");
    if (closeBtn) closeBtn.addEventListener("click", function () { close(); });
    document.addEventListener("keydown", onKey);

    document.body.appendChild(overlay);
    document.body.style.overflow = "hidden";
    openModals.push({ handle: handle });

    var focusTarget = overlay.querySelector(
      ".modal-foot .btn, input, select, textarea, button"
    );
    if (focusTarget) setTimeout(function () { focusTarget.focus(); }, 40);

    return handle;
  }

  function confirm(options) {
    var opts = options || {};
    return new Promise(function (resolve) {
      var settled = false;
      var handle = modal({
        title: opts.title || "Konfirmasi",
        size: "narrow",
        body: "<p>" + escapeHtml(opts.message || "Lanjutkan tindakan ini?") + "</p>",
        onClose: function () {
          if (!settled) resolve(false);
        },
        actions: [
          {
            label: opts.cancelText || "Batal",
            class: "btn-secondary",
            onClick: function (h) {
              settled = true;
              h.close();
              resolve(false);
            },
          },
          {
            label: opts.confirmText || "Ya, lanjutkan",
            class: opts.danger ? "btn-danger" : "btn-primary",
            onClick: function (h) {
              settled = true;
              h.close();
              resolve(true);
            },
          },
        ],
      });
      return handle;
    });
  }

  /* ----------------------------------------------------------------- loader */

  function loaderNode() {
    var n = document.getElementById("global-loader");
    if (!n) {
      n = el(
        '<div id="global-loader" role="alert">' + '<div class="spinner lg"></div>' +
          '<div id="global-loader-text">Memuat…</div></div>'
      );
      document.body.appendChild(n);
    }
    return n;
  }

  var loading = {
    show: function (text) {
      var n = loaderNode();
      n.querySelector("#global-loader-text").textContent = text || "Memuat…";
      n.classList.add("show");
    },
    hide: function () {
      var n = document.getElementById("global-loader");
      if (n) n.classList.remove("show");
    },
  };

  function buttonLoading(btn, isLoading) {
    if (!btn) return;
    btn.classList.toggle("loading", !!isLoading);
    btn.disabled = !!isLoading;
  }

  /* ------------------------------------------------------------------- tema */

  var THEME_KEY = "Aplikasi Kesehatan.theme";
  var PICKS_KEY = "Aplikasi Kesehatan.picks";

  var picks = {
    get: function () {
      try {
        var raw = localStorage.getItem(PICKS_KEY);
        var arr = raw ? JSON.parse(raw) : [];
        return Array.isArray(arr) ? arr.filter(function (id) { return typeof id === "string"; }) : [];
      } catch (e) {
        return [];
      }
    },
    set: function (ids) {
      try {
        localStorage.setItem(PICKS_KEY, JSON.stringify(Array.from(new Set(ids || []))));
      } catch (e) {}
    },
    toggle: function (id) {
      var list = picks.get();
      var idx = list.indexOf(id);
      if (idx >= 0) list.splice(idx, 1);
      else list.push(id);
      picks.set(list);
      return list;
    },
    clear: function () {
      try {
        localStorage.removeItem(PICKS_KEY);
      } catch (e) {}
    },
  };
  var media = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;

  var theme = {
    get preference() {
      try {
        return localStorage.getItem(THEME_KEY) || "system";
      } catch (e) {
        return "system";
      }
    },
    resolved: function (pref) {
      var p = pref || theme.preference;
      if (p === "system") return media && media.matches ? "dark" : "light";
      return p === "dark" ? "dark" : "light";
    },
    apply: function (pref, persist) {
      var p = pref || theme.preference;
      var r = theme.resolved(p);
      document.documentElement.setAttribute("data-theme", r);
      if (persist) {
        try {
          localStorage.setItem(THEME_KEY, p);
        } catch (e) {}
      }
      var meta = document.querySelector('meta[name="theme-color"]');
      if (meta) meta.setAttribute("content", r === "dark" ? "#101512" : "#f4f2ec");
      document.dispatchEvent(new CustomEvent("themechange", { detail: { preference: p, resolved: r } }));
      return r;
    },
    cycle: function () {
      var order = ["light", "dark", "system"];
      var idx = order.indexOf(theme.preference);
      var next = order[(idx + 1) % order.length];
      theme.apply(next, true);
      var labels = { light: "Tema terang", dark: "Tema gelap", system: "Tema mengikuti sistem" };
      toast(labels[next], "info", "Tema diubah");
      return next;
    },
    icon: function () {
      var pref = theme.preference;
      return pref === "dark" ? "moon" : pref === "light" ? "sun" : "monitor";
    },
  };

  if (media && media.addEventListener) {
    media.addEventListener("change", function () {
      if (theme.preference === "system") theme.apply("system", false);
    });
  }

  /* -------------------------------------------------------------- app shell */

  var NAV_SECTIONS = [
    {
      label: "Menu utama",
      items: [
        { id: "dashboard", label: "Dashboard", href: "dashboard.html", icon: "grid" },
        { id: "diagnosis", label: "Diagnosis", href: "diagnosis.html", icon: "activity" },
        { id: "symptoms", label: "Gejala", href: "symptoms.html", icon: "thermometer" },
        { id: "diseases", label: "Penyakit", href: "diseases.html", icon: "book" },
      ],
    },
    {
      label: "AI Assistant",
      items: [
        { id: "assistant", label: "AI Assistant", href: "assistant.html", icon: "message" },
        { id: "history", label: "Riwayat", href: "history.html", icon: "clock" },
      ],
    },
    {
      label: "Akun",
      items: [
        { id: "profile", label: "Profil", href: "profile.html", icon: "user" },
        { id: "settings", label: "Pengaturan", href: "settings.html", icon: "sliders" },
      ],
    },
    {
      label: "Bantuan",
      items: [{ id: "docs", label: "Cara kerja", href: "cara-kerja.html", icon: "file" }],
    },
  ];

  function sidebarMarkup(profile, activePage) {
    var isAdmin = profile && profile.role === "admin";
    var html =
      '<a class="sidebar-brand" href="dashboard.html">' +
      '<span class="brand-mark">' + icon("pulse", 20) + "</span>" +
      '<span class="brand-text">' +
      '<span class="brand-name">' + escapeHtml(CFG.APP_NAME) + "</span>" +
      '<span class="brand-sub">' + escapeHtml(CFG.APP_TAGLINE) + "</span>" +
      "</span></a>" +
      '<nav class="sidebar-nav" aria-label="Navigasi utama">';

    NAV_SECTIONS.forEach(function (section) {
      var visible = section.items.filter(function (item) {
        return !item.adminOnly || isAdmin;
      });
      if (!visible.length) return;
      html += '<div class="nav-label">' + escapeHtml(section.label) + "</div>";
      visible.forEach(function (item) {
        var active = item.id === activePage ? " active" : "";
        html +=
          '<a class="nav-item' + active + '" href="' + item.href + '"' +
          (active ? ' aria-current="page"' : "") + ">" +
          icon(item.icon, 19) + "<span>" + escapeHtml(item.label) + "</span>" +
          (item.badge ? '<span class="nav-badge">' + escapeHtml(item.badge) + "</span>" : "") +
          "</a>";
      });
    });

    if (isAdmin) {
      html += '<div class="nav-label">Administrasi</div>' +
        '<a class="nav-item' + (activePage === "admin" ? " active" : "") + '" href="admin.html">' +
        icon("shield", 19) + "<span>Admin Panel</span></a>";
    }

    html += "</nav>" +
      '<div class="sidebar-footer">' +
      '<div class="sidebar-disclaimer">' + icon("info", 13) + " " + escapeHtml(CFG.DISCLAIMER) + "</div>" +
      "</div>";
    return html;
  }

  function topbarMarkup(pageInfo, profile) {
    var name = pick(profile, "full_name", "") || pick(profile, "email", "Pengguna");
    return (
      '<button class="icon-btn hamburger" id="sidebar-toggle" aria-label="Buka menu">' + icon("menu", 19) + "</button>" +
      '<div class="topbar-title">' + escapeHtml(pageInfo.title || "") +
      (pageInfo.subtitle ? '<span class="topbar-sub">' + escapeHtml(pageInfo.subtitle) + "</span>" : "") +
      "</div>" +
      '<div class="topbar-actions">' +
      '<button class="icon-btn" id="theme-toggle" aria-label="Ganti tema" title="Ganti tema">' +
      icon(theme.icon(), 18) + "</button>" +
      '<div class="dropdown" id="user-menu">' +
      '<button class="avatar sm" aria-label="Menu pengguna" title="' + escapeHtml(name) + '">' +
      escapeHtml(initials(name, pick(profile, "email", ""))) + "</button>" +
      '<div class="dropdown-menu" role="menu">' +
      '<div class="dropdown-header">' +
      '<div class="strong small truncate">' + escapeHtml(name) + "</div>" +
      '<div class="xsmall muted truncate">' + escapeHtml(pick(profile, "email", "")) + "</div>" +
      (profile && profile.role === "admin" ? '<div class="mt-1"><span class="badge primary">Admin</span></div>' : "") +
      "</div>" +
      '<a class="dropdown-item" href="profile.html">' + icon("user", 16) + "Profil saya</a>" +
      '<a class="dropdown-item" href="settings.html">' + icon("sliders", 16) + "Pengaturan</a>" +
      (profile && profile.role === "admin"
        ? '<a class="dropdown-item" href="admin.html">' + icon("shield", 16) + "Admin panel</a>"
        : "") +
      '<button class="dropdown-item danger" id="logout-btn">' + icon("logout", 16) + "Keluar</button>" +
      "</div></div></div>"
    );
  }

  function mountShell(pageInfo) {
    var info = pageInfo || {};
    var active = info.page || document.body.getAttribute("data-page") || "";
    var content = document.getElementById("page-content");

    var layout = document.createElement("div");
    layout.className = "app-layout";
    layout.id = "app-layout";
    layout.innerHTML =
      '<aside class="sidebar" id="sidebar" aria-label="Sidebar"></aside>' +
      '<div class="app-main">' +
      '<header class="topbar" id="topbar"></header>' +
      "</div>" +
      '<div class="sidebar-overlay" id="sidebar-overlay"></div>';

    document.body.appendChild(layout);
    if (content) layout.querySelector(".app-main").appendChild(content);
    document.body.classList.add("shell-ready");

    var sidebar = layout.querySelector("#sidebar");
    var topbar = layout.querySelector("#topbar");

    function paint(profile) {
      sidebar.innerHTML = sidebarMarkup(profile, active);
      topbar.innerHTML = topbarMarkup(info, profile);

      topbar.querySelector("#theme-toggle").addEventListener("click", function () {
        theme.apply(theme.cycle(), true);
        this.innerHTML = icon(theme.icon(), 18);
      });
      var toggle = topbar.querySelector("#sidebar-toggle");
      if (toggle)
        toggle.addEventListener("click", function () {
          layout.classList.toggle("sidebar-open");
        });
      layout.querySelector("#sidebar-overlay").addEventListener("click", function () {
        layout.classList.remove("sidebar-open");
      });
      sidebar.querySelectorAll(".nav-item").forEach(function (a) {
        a.addEventListener("click", function () {
          layout.classList.remove("sidebar-open");
        });
      });

      var menu = topbar.querySelector("#user-menu");
      menu.querySelector(".avatar").addEventListener("click", function (e) {
        e.stopPropagation();
        menu.classList.toggle("open");
      });
      document.addEventListener("click", function () {
        menu.classList.remove("open");
      });
      topbar.querySelector("#logout-btn").addEventListener("click", function () {
        if (window.Auth && Auth.logout) Auth.logout();
      });
    }

    paint(window.__profile || null);
    if (window.Auth && Auth.getProfile) {
      Auth.getProfile()
        .then(function (profile) {
          if (profile) paint(profile);
        })
        .catch(function () {});
    }

    if (info.title) document.title = info.title + " — " + CFG.APP_NAME;
    return layout;
  }

  function setPageTitle(title) {
    document.title = title + " — " + CFG.APP_NAME;
  }

  function hydrateIcons(root) {
    (root || document).querySelectorAll("[data-icon]").forEach(function (node) {
      if (node.querySelector("svg")) return;
      var size = Number(node.getAttribute("data-icon-size")) || 18;
      node.innerHTML = icon(node.getAttribute("data-icon"), size);
    });
  }

  function emptyState(iconName, title, desc, actionHtml) {
    return (
      '<div class="empty">' +
      '<span class="empty-ico">' + icon(iconName || "info", 26) + "</span>" +
      "<h3>" + escapeHtml(title || "Tidak ada data") + "</h3>" +
      (desc ? "<p>" + escapeHtml(desc) + "</p>" : "") +
      (actionHtml ? '<div class="mt-2">' + actionHtml + "</div>" : "") +
      "</div>"
    );
  }

  function alertBox(type, title, message, extraHtml) {
    var icons = { info: "info", success: "checkCircle", warning: "alertTriangle", danger: "alertTriangle" };
    return (
      '<div class="alert ' + type + '">' + icon(icons[type] || "info", 19) +
      "<div>" + (title ? '<div class="alert-title">' + escapeHtml(title) + "</div>" : "") +
      "<div>" + (message || "") + "</div>" + (extraHtml || "") + "</div></div>"
    );
  }

  function avatarHtml(profile, sizeClass) {
    var name = pick(profile, "full_name", "");
    var email = pick(profile, "email", "");
    return '<span class="avatar ' + (sizeClass || "") + '">' + escapeHtml(initials(name, email)) + "</span>";
  }

  if ("serviceWorker" in navigator && location.protocol.indexOf("http") === 0) {
    window.addEventListener("load", function () {
      navigator.serviceWorker
        .register("pwa/service-worker.js", { scope: "./" })
        .catch(function () {
          return navigator.serviceWorker.register("pwa/service-worker.js").catch(function (err) {
            console.warn("[Aplikasi Kesehatan] service worker tidak terdaftar:", err && err.message);
          });
        });
    });
  }

  window.UI = {
    icon: icon,
    escapeHtml: escapeHtml,
    sanitizeUrl: sanitizeUrl,
    renderMarkdown: renderMarkdown,
    debounce: debounce,
    el: el,
    pick: pick,
    initials: initials,
    formatDate: formatDate,
    timeAgo: timeAgo,
    providerLabel: providerLabel,
    providerBadge: providerBadge,
    percent: percent,
    toast: toast,
    modal: modal,
    confirm: confirm,
    loading: loading,
    buttonLoading: buttonLoading,
    theme: theme,
    picks: picks,
    mountShell: mountShell,
    setPageTitle: setPageTitle,
    hydrateIcons: hydrateIcons,
    emptyState: emptyState,
    alert: alertBox,
    avatarHtml: avatarHtml,
  };
})();
