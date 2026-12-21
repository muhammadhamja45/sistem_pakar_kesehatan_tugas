/* ============================================================================
   Aplikasi Kesehatan — activity.js
   Pencatatan aktivitas pengguna (halaman & fitur) ke backend.
   Dipanggil dari UI.mountShell untuk semua halaman aplikasi.
   ============================================================================ */

(function () {
  "use strict";

  var sent = {};
  var lastPage = null;

  function track(activityType, description, metadata) {
    if (!window.API) return Promise.resolve(null);
    return API.session()
      .then(function (session) {
        if (!session) return null;
        return API.post("/activity", {
          activity_type: activityType,
          activity_description: description,
          page_url: location.pathname + location.search,
          metadata: metadata || {},
        });
      })
      .catch(function () {
        return null;
      });
  }

  function page(pageId, title) {
    var key = pageId || location.pathname;
    if (lastPage === key) return;
    lastPage = key;
    track("page_view", "Membuka halaman " + (title || key), { page: key });
  }

  function feature(name, description, metadata) {
    var key = "feature:" + name;
    if (sent[key]) return;
    sent[key] = true;
    track("feature_access", description || name, Object.assign({ feature: name }, metadata || {}));
  }

  function event(name, description, metadata) {
    track("feature_access", description || name, Object.assign({ feature: name }, metadata || {}));
  }

  window.Activity = { track: track, page: page, feature: feature, event: event };
})();
