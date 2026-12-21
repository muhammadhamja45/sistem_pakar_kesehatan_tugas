/* ============================================================================
   Aplikasi Kesehatan — profile.js
   Profil pengguna: tampilan identitas, ubah nama, ubah password, info akun.
   ============================================================================ */

(function () {
  "use strict";

  async function init() {
    var session = await Auth.requireSession();
    if (!session) return;
    UI.mountShell({ page: "profile", title: "Profil", subtitle: "Identitas & keamanan akun" });
    UI.hydrateIcons(document);

    var profile = await Auth.getProfile(true);

    document.getElementById("avatar").textContent = UI.initials(profile.full_name, profile.email);
    document.getElementById("profile-name").textContent = profile.full_name || "Pengguna";
    document.getElementById("profile-email").textContent = profile.email || session.user.email || "–";
    document.getElementById("profile-badges").innerHTML =
      (profile.role === "admin" ? '<span class="badge primary">Admin</span> ' : '<span class="badge">Pengguna</span> ') +
      '<span class="badge success">Email aktif</span>';

    document.getElementById("user-id").textContent = profile.id;
    document.getElementById("created-at").textContent = UI.formatDate(profile.created_at, { withTime: true, longMonth: true });
    document.getElementById("updated-at").textContent = UI.formatDate(profile.updated_at, { withTime: true, longMonth: true });

    var nameInput = document.getElementById("full-name");
    nameInput.value = profile.full_name || "";
    document.getElementById("email-display").value = profile.email || session.user.email || "";

    var saveProfileBtn = document.getElementById("save-profile");
    document.getElementById("profile-form").addEventListener("submit", function (e) {
      e.preventDefault();
      var name = nameInput.value.trim();
      var ok = name.length >= 2;
      document.getElementById("field-name").classList.toggle("has-error", !ok);
      if (!ok) return;
      UI.buttonLoading(saveProfileBtn, true);
      Auth.updateProfile({ full_name: name })
        .then(function (updated) {
          UI.buttonLoading(saveProfileBtn, false);
          document.getElementById("profile-name").textContent = updated.full_name;
          document.getElementById("avatar").textContent = UI.initials(updated.full_name, updated.email);
          UI.toast("Profil diperbarui.", "success");
        })
        .catch(function (err) {
          UI.buttonLoading(saveProfileBtn, false);
          UI.toast(err.message, "error", "Gagal menyimpan");
        });
    });

    var newPass = document.getElementById("new-password");
    var confirmPass = document.getElementById("confirm-password");
    var toggleNew = document.getElementById("toggle-new");
    function syncToggle() {
      var visible = newPass.type === "text";
      toggleNew.innerHTML = UI.icon(visible ? "eyeOff" : "eye", 17);
    }
    toggleNew.addEventListener("click", function () {
      newPass.type = newPass.type === "password" ? "text" : "password";
      syncToggle();
    });
    syncToggle();

    var savePassBtn = document.getElementById("save-password");
    document.getElementById("password-form").addEventListener("submit", function (e) {
      e.preventDefault();
      var pw = newPass.value;
      var confirm = confirmPass.value;
      var passOk = pw.length >= 6;
      var confirmOk = pw === confirm;
      document.getElementById("field-new-pass").classList.toggle("has-error", !passOk);
      document.getElementById("field-confirm-pass").classList.toggle("has-error", !confirmOk);
      if (!passOk || !confirmOk) return;
      UI.buttonLoading(savePassBtn, true);
      Auth.updatePassword(pw)
        .then(function () {
          UI.buttonLoading(savePassBtn, false);
          newPass.value = "";
          confirmPass.value = "";
          UI.toast("Password berhasil diperbarui.", "success");
        })
        .catch(function (err) {
          UI.buttonLoading(savePassBtn, false);
          UI.toast(err.message, "error", "Gagal memperbarui password");
        });
    });
  }

  init();
})();
