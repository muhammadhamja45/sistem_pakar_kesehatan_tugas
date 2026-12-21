/* ============================================================================
   Aplikasi Kesehatan — auth.js
   Supabase Auth: register, login, logout, lupa/reset password, update profil,
   guard halaman (require session / require admin) dan cache profil.
   ============================================================================ */

(function () {
  "use strict";

  if (!window.SB) return;

  var profilePromise = null;
  var sessionPromise = null;

  function currentPage() {
    return location.pathname.split("/").pop() || "index.html";
  }

  function nextTarget(fallback) {
    var next = new URLSearchParams(location.search).get("next");
    if (next && !/^https?:|^\/\//i.test(next)) return next;
    return fallback || "dashboard.html";
  }

  function getSession() {
    if (!sessionPromise) {
      sessionPromise = SB.client.auth.getSession().then(function (res) {
        return res.data.session || null;
      });
    }
    return sessionPromise;
  }

  function refreshSessionCache() {
    sessionPromise = null;
  }

  async function requireSession() {
    var session = await getSession();
    if (!session) {
      location.replace("login.html?next=" + encodeURIComponent(currentPage()));
      return null;
    }
    return session;
  }

  async function redirectIfAuthed() {
    var session = await getSession();
    if (session) location.replace(nextTarget("dashboard.html"));
    return session;
  }

  async function getProfile(force) {
    if (!force && window.__profile) return window.__profile;
    if (!profilePromise || force) {
      profilePromise = (async function () {
        var session = await getSession();
        if (!session) return null;
        var res = await SB.client.from("profiles").select("*").eq("id", session.user.id).maybeSingle();
        if (res.error) console.warn("[Aplikasi Kesehatan] profil:", res.error.message);
        var profile =
          res.data ||
          {
            id: session.user.id,
            email: session.user.email,
            full_name: (session.user.user_metadata && session.user.user_metadata.full_name) || "",
            role: "user",
          };
        window.__profile = profile;
        return profile;
      })();
    }
    return profilePromise;
  }

  async function requireAdmin() {
    var profile = await getProfile(true);
    if (!profile || profile.role !== "admin") {
      UI.toast("Halaman ini hanya untuk admin.", "error", "Akses ditolak");
      setTimeout(function () {
        location.replace("dashboard.html");
      }, 900);
      return null;
    }
    return profile;
  }

  function friendlyAuthError(error) {
    var msg = (error && (error.message || error.error_description)) || "Terjadi kesalahan autentikasi.";
    var map = [
      [/invalid login credentials/i, "Email atau password salah."],
      [/email not confirmed/i, "Email belum diverifikasi. Cek inbox Anda terlebih dahulu."],
      [/user already registered/i, "Email sudah terdaftar. Silakan masuk."],
      [/password should be at least (\d+)/i, "Password minimal 6 karakter."],
      [/unable to validate email address|invalid email/i, "Format email tidak valid."],
      [/for security purposes.*(\d+) seconds/i, "Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi."],
      [/rate limit|over_email_send_rate_limit/i, "Terlalu banyak permintaan email. Coba lagi nanti."],
      [/failed to fetch|network/i, "Tidak dapat terhubung ke server. Periksa koneksi Anda."],
      [/signups not allowed|signup.*disabled/i, "Pendaftaran sedang dinonaktifkan."],
    ];
    for (var i = 0; i < map.length; i++) {
      if (map[i][0].test(msg)) return new Error(map[i][1]);
    }
    return new Error(msg);
  }

  async function login(email, password) {
    var res = await SB.client.auth.signInWithPassword({ email: email, password: password });
    if (res.error) throw friendlyAuthError(res.error);
    refreshSessionCache();
    window.__profile = null;
    return res.data;
  }

  async function register(fullName, email, password) {
    var res = await SB.client.auth.signUp({
      email: email,
      password: password,
      options: {
        data: { full_name: fullName },
        emailRedirectTo: location.origin + location.pathname.replace(/[^/]*$/, "") + "login.html",
      },
    });
    if (res.error) throw friendlyAuthError(res.error);
    refreshSessionCache();
    return res.data;
  }

  async function logout() {
    var ok = await UI.confirm({
      title: "Keluar dari akun?",
      message: "Anda akan keluar dari perangkat ini. Percakapan dan riwayat tetap tersimpan dan dapat diakses kembali setelah masuk.",
      confirmText: "Ya, keluar",
      danger: true,
    });
    if (!ok) return;
    try {
      await SB.client.auth.signOut();
    } catch (e) {}
    window.__profile = null;
    refreshSessionCache();
    location.replace("login.html");
  }

  async function sendPasswordReset(email) {
    var res = await SB.client.auth.resetPasswordForEmail(email, {
      redirectTo: location.origin + location.pathname.replace(/[^/]*$/, "") + "reset-password.html",
    });
    if (res.error) throw friendlyAuthError(res.error);
    return true;
  }

  async function updatePassword(newPassword) {
    var res = await SB.client.auth.updateUser({ password: newPassword });
    if (res.error) throw friendlyAuthError(res.error);
    return res.data;
  }

  async function updateProfile(patch) {
    var res = await SB.client.from("profiles").update(patch).eq("id", (await getSession()).user.id).select().single();
    if (res.error) throw new Error(res.error.message);
    window.__profile = res.data;
    profilePromise = Promise.resolve(res.data);
    if (patch.full_name) {
      await SB.client.auth.updateUser({ data: { full_name: patch.full_name } }).catch(function () {});
    }
    return res.data;
  }

  function onAuthStateChange(callback) {
    return SB.client.auth.onAuthStateChange(function (event, session) {
      refreshSessionCache();
      if (event === "SIGNED_OUT") {
        window.__profile = null;
        profilePromise = null;
      }
      callback(event, session);
    });
  }

  window.Auth = {
    getSession: getSession,
    requireSession: requireSession,
    redirectIfAuthed: redirectIfAuthed,
    requireAdmin: requireAdmin,
    getProfile: getProfile,
    login: login,
    register: register,
    logout: logout,
    sendPasswordReset: sendPasswordReset,
    updatePassword: updatePassword,
    updateProfile: updateProfile,
    onAuthStateChange: onAuthStateChange,
    friendlyAuthError: friendlyAuthError,
  };
})();
