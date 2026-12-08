// Runs before the app bundle so a stored theme never flashes. Keep the keys in
// sync with src/appearance.ts.
(function () {
  try {
    var theme = localStorage.getItem("api-client.theme");
    var dark = theme === "dark"
      || (theme !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    var size = Number(localStorage.getItem("api-client.editor-font-size"));
    if (size >= 12 && size <= 16) {
      document.documentElement.style.setProperty("--editor-font-size", size + "px");
    }
  } catch (_) {
    // Preferences are optional; the app applies defaults after load.
  }
})();
