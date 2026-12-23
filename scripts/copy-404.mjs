import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const dist = process.argv[2] ?? "dist";
const indexPath = resolve(dist, "index.html");

if (existsSync(indexPath)) {
  // Shown for every address that does not exist. The program says so by itself (NotFoundPage.tsx), the page as text cannot.
  const page = readFileSync(indexPath, "utf8");
  const lost = page.replace('<main class="plain-page">', "$&\n<p><strong>Page not found.</strong> Here is the home page instead.</p>");
  if (lost === page) throw new Error("index.html has no page as text (plain-page.ts)");
  writeFileSync(resolve(dist, "404.html"), lost);
  // GitHub Pages must serve existing routes with 200, not the SPA's 404 fallback.
  for (const route of ["publications", "about", "research", "portfolio"]) {
    const directory = resolve(dist, route);
    mkdirSync(directory, { recursive: true });
    copyFileSync(indexPath, resolve(directory, "index.html"));
  }
}
