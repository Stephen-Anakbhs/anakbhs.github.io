// Puts a copy of the built site's files on the second server (cloudflare/media-backup). To be run after every
// update of the site, from the same build:
//   npm run build && npm run backup            (--dry: only lays the files out and says where)
// The copy is exactly what the site has now: a file taken off the site is gone from here as well.
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const dist = join(root, "dist");
if (!existsSync(join(dist, "assets"))) throw new Error("Nothing built yet: npm run build");
// The site is built from the repository's line ends. From Windows ones comes a program of another name, which nobody asks for.
const { stdout } = spawnSync("git", ["ls-files", "--eol", "index.html", "public", "src"], { cwd: root, encoding: "utf8" });
if (/^i\/lf\s+w\/(crlf|mixed)/m.test(stdout)) throw new Error("Windows line ends here (.gitattributes): check the files out anew, then build again");

const stage = mkdtempSync(join(tmpdir(), "media-backup-"));
const sizes = {};
for (const folder of ["media", "fonts", "assets"]) {
  for (const entry of readdirSync(join(dist, folder), { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = join(entry.parentPath, entry.name), bytes = readFileSync(file);
    const version = folder === "assets" ? "a" : createHash("sha256").update(bytes).digest("hex").slice(0, 10);
    const address = `/${version}/${relative(dist, file).replaceAll("\\", "/")}`;
    mkdirSync(dirname(join(stage, address)), { recursive: true });
    writeFileSync(join(stage, address), bytes);
    sizes[address] = bytes.length;
  }
}
const worker = readFileSync(join(root, "cloudflare", "media-backup", "_worker.js"), "utf8");
writeFileSync(join(stage, "_worker.js"), worker.replace("const sizes = {};", `const sizes = ${JSON.stringify(sizes)};`));
writeFileSync(join(stage, "404.html"), "Not here.\n"); // without it every address would answer with a page
console.log(`${Object.keys(sizes).length} files laid out in ${stage}`);

if (!process.argv.includes("--dry")) {
  const { status } = spawnSync("npx", ["--yes", "wrangler@4", "pages", "deploy", stage, "--project-name", "renjun-media", "--branch", "main", "--commit-dirty=true"], { stdio: "inherit", shell: true, cwd: stage });
  rmSync(stage, { recursive: true, force: true });
  process.exit(status ?? 1);
}
