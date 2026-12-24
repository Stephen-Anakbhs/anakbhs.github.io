// The browsers for the rounds: the site's own Playwright, or the one in NEWEST with the browsers people have today. Firefox on
// Linux gets a screen (Xvfb) and WebGL drawn by the processor: without a screen it has none.
const playwright = require(process.env.NEWEST || "playwright");
if (process.platform === "linux" && process.env.DISPLAY) {
  const launch = playwright.firefox.launch.bind(playwright.firefox);
  playwright.firefox.launch = (options = {}) => launch({ ...options, headless: false, env: { ...process.env, LIBGL_ALWAYS_SOFTWARE: "1", ...options.env },
    firefoxUserPrefs: { "webgl.force-enabled": true, "webgl.disabled": false, ...options.firefoxUserPrefs } });
}
module.exports = playwright;
