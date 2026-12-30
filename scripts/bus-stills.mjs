// Takes the pictures that stand in for the bus to be driven (portfolio/BusDrive.tsx) until it is there: the first moment of
// its own scene, without the controls. Run it with the site's sources being served, after anything in that scene has changed:
//
//   npm install --no-save sharp && npx vite --port 5191 &
//   node scripts/bus-stills.mjs http://127.0.0.1:5191 && node scripts/media.mjs
//
// The width alone decides how large the bus is in the scene. Each picture is as tall as the view ever gets for its width,
// so that the page, which cuts it at the top and bottom, always shows the bus where the scene will.
import { chromium } from "playwright";
import sharp from "sharp";

const base = (process.argv[2] || "http://127.0.0.1:5191").replace(/\/$/, "");
const shapes = { wide: [1440, 522], medium: [768, 512], narrow: [390, 386] }; // width of the window, height of the view
const browser = await chromium.launch({ channel: "chromium", args: ["--enable-gpu", "--ignore-gpu-blocklist"] });
await Promise.all(Object.entries(shapes).map(async ([shape, [width, height]]) => {
  // With reduced motion the bus does not open its doors by itself.
  const page = await browser.newPage({ viewport: { width, height: 1000 }, deviceScaleFactor: 2, reducedMotion: "reduce" });
  await page.goto(`${base}/#projects`, { waitUntil: "commit" });
  await page.addStyleTag({ content: `
    .bus-drive-place { --bus-view: ${height}px !important; }
    .drive-screen { border-radius: 0 !important; }
    .drive :is(.drive-top, .drive-lens, .drive-hint, .drive-panel) { visibility: hidden !important; }` });
  await page.locator("[data-track-item='project:lego-bus'] .showcase-image").click();
  await page.locator(".project-drive").click();
  await page.locator(".drive[data-state=ready]").waitFor({ timeout: 60000 });
  await page.waitForTimeout(1200);
  const file = `public/media/derived/bus-drive.${shape}.webp`;
  const shot = sharp(await page.locator(".drive-mat").screenshot()), size = await shot.metadata();
  // The view may begin between two rows of the screen, and then the sheet shines through in the first and the last.
  const picture = await shot.extract({ left: 0, top: 2, width: size.width, height: size.height - 4 }).webp({ quality: 90, effort: 6 }).toFile(file);
  console.log(`${file}  ${picture.width}x${picture.height}  ${(picture.size / 1024).toFixed(0)} KB`);
}));
await browser.close();
