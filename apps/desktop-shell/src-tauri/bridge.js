/**
 * Injected into the ChetMedia WebView before page JS runs.
 * Exposes window.ChetMediaDesktop and relays postMessage → Tauri invoke.
 *
 * Placeholders replaced at inject time: __CHETMEDIA_DESKTOP_VERSION__
 */
(function () {
  if (window.ChetMediaDesktop) return;

  var VERSION = "__CHETMEDIA_DESKTOP_VERSION__";
  var SOURCE = "chetmedia-desktop";

  function invoke(cmd, args) {
    var t = window.__TAURI__;
    if (t && t.core && typeof t.core.invoke === "function") {
      return t.core.invoke(cmd, args || {});
    }
    return Promise.reject(new Error("ChetMediaDesktop: Tauri IPC unavailable"));
  }

  function postPresence(payload) {
    return invoke("presence_set", { payload: payload }).catch(function () {
      /* soft degrade — Discord / IPC optional */
    });
  }

  function clearPresence() {
    return invoke("presence_clear").catch(function () {
      /* soft degrade */
    });
  }

  window.ChetMediaDesktop = {
    version: VERSION,
    postPresence: postPresence,
    clearPresence: clearPresence,
  };

  window.addEventListener("message", function (ev) {
    var data = ev && ev.data;
    if (!data || data.source !== SOURCE) return;
    if (data.type === "presence" && data.payload) {
      void postPresence(data.payload);
    } else if (data.type === "presence_clear" || data.type === "clear_presence") {
      void clearPresence();
    }
  });
})();
