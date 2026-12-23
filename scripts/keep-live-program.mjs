// A page opened or cached just before an update still asks for the program it was built with. The one that is live now
// is taken along beside the new one, so that it is found. .github/workflows/pages.yml runs this after the build:
//   node scripts/keep-live-program.mjs [https://renjun.one]
import { existsSync, writeFileSync } from "node:fs";

const site = process.argv[2] ?? "https://renjun.one";
const read = async (path) => {
  const answer = await fetch(site + path, { signal: AbortSignal.timeout(20_000) });
  if (!answer.ok) throw new Error(`${path}: ${answer.status}`);
  return answer.text();
};
/** Everything this text names, and what that names in turn. */
async function take(text) {
  for (const name of new Set(text.match(/(?<=\bassets\/|["'`]\.\/)[\w-]+\.(?:js|css)\b/g))) {
    const file = `dist/assets/${name}`;
    if (existsSync(file)) continue;
    const content = await read(`/assets/${name}`);
    writeFileSync(file, content);
    console.log(`kept ${name}, ${content.length} characters`);
    await take(content);
  }
}
await take(await read("/"));
