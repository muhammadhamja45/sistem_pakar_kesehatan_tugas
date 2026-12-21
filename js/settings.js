/* ============================================================================
   Aplikasi Kesehatan — settings.js
   Pengaturan: tema (tersimpan lokal + preferensi akun), provider AI default,
   kelola sesi perangkat, dan informasi aplikasi.
   ============================================================================ */

(function () {
  "use strict";

  function syncThemeChecks() {
    var current = UI.theme.preference;
    document.querySelectorAll("#theme-options input[name=theme]").forEach(function (input) {
      input.checked = input.value === current;
    });
    document.querySelectorAll("[data-check]").forEach(function (badge) {
      badge.style.visibility = badge.getAttribute("data-check") === current ? "visible" : "hidden";
    });
  }

  async function init() {
    var session = await Auth.requireSession();
    if (!session) return;
    UI.mountShell({ page: "settings", title: "Pengaturan", subtitle: "Tampilan, AI, dan sesi" });
    UI.hydrateIcons(document);

    document.getElementById("engine-version").textContent = APP_CONFIG.ENGINE.VERSION;
    syncThemeChecks();

    document.getElementById("theme-options").addEventListener("change", function (e) {
      if (e.target.name !== "theme") return;
      var pref = e.target.value;
      UI.theme.apply(pref, true);
      syncThemeChecks();
      UI.toast("Tema diterapkan.", "success");
      SB.savePreferences({ theme: pref }).catch(function () {});
    });

    document.getElementById("theme-cycle").addEventListener("click", function () {
      UI.theme.cycle();
      syncThemeChecks();
      SB.savePreferences({ theme: UI.theme.preference }).catch(function () {});
    });

    var select = document.getElementById("default-provider");
    var saveProviderBtn = document.getElementById("save-provider");
    try {
      var prefs = await SB.getPreferences();
      select.value = prefs.default_provider || "both";
      if (prefs.theme) {
        UI.theme.apply(prefs.theme, true);
        syncThemeChecks();
      }
    } catch (err) {
      document.getElementById("page-alert").innerHTML = UI.alert("warning", "Preferensi tidak dimuat", UI.escapeHtml(err.message));
    }

    saveProviderBtn.addEventListener("click", function () {
      UI.buttonLoading(saveProviderBtn, true);
      SB.savePreferences({ default_provider: select.value, theme: UI.theme.preference })
        .then(function () {
          UI.buttonLoading(saveProviderBtn, false);
          UI.toast("Preferensi AI disimpan.", "success");
        })
        .catch(function (err) {
          UI.buttonLoading(saveProviderBtn, false);
          UI.toast(err.message, "error", "Gagal menyimpan");
        });
    });

    document.getElementById("logout-here").addEventListener("click", function () {
      Auth.logout();
    });

    document.getElementById("logout-all").addEventListener("click", async function () {
      var ok = await UI.confirm({
        title: "Keluar dari semua perangkat?",
        message: "Semua sesi akun Anda di perangkat lain akan diakhiri dan harus masuk kembali.",
        confirmText: "Ya, keluar semua",
        danger: true,
      });
      if (!ok) return;
      try {
        await SB.client.auth.signOut({ scope: "global" });
      } catch (e) {}
      window.__profile = null;
      location.replace("login.html");
    });
  }

  init();
})();
