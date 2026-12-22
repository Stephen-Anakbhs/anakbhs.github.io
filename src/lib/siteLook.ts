import { getScene, onSceneGlass, preloadScene, scenes, setScene } from "../content/scenes";
import { inLookEditor } from "./lookEditor";

// Readability treatment per scene, chosen on the admin dashboard (stats.renjun.one, "网站外观"): each wallpaper
// gets none | vibrancy | calm | sheets (+ calm strength; sheet clarity and transparency, 0-100). The last known config is applied before the first
// render, refreshed from the dashboard's public config, and re-applied whenever the scene changes.
// ?look=…&calm=… previews one treatment on every scene without saving it (with ?scene=… to pick the wallpaper).
// Inside the dashboard's live editor the dashboard posts the unsaved config instead (see lookEditor.ts).
const ENDPOINTS = ["https://stats.renjun.one/site-config", "https://renjun-stats.pages.dev/site-config"];
const EDITOR_ORIGINS = import.meta.env.DEV ? ["https://stats.renjun.one", "http://127.0.0.1:8789"] : ["https://stats.renjun.one"];
const LOOKS = new Set(["none", "vibrancy", "calm", "sheets"]);
const CACHE_KEY = "rg-look";

type Appearance = { look: string; calm: number; clarity?: number; transparency?: number };
type Config = Appearance & { scenes?: Record<string, Appearance> };

// The dashboard's choices when this was built. A visitor whose line does not reach the dashboard sees these; what it
// says today replaces them. New scenes belong in both.
const DEFAULTS: Config = {
  look: "none", calm: 100,
  scenes: {
    stone: { look: "calm", calm: 50, clarity: 65, transparency: 100 },
    glacier: { look: "sheets", calm: 100, clarity: 80, transparency: 70 },
    dune: { look: "calm", calm: 100, clarity: 50, transparency: 60 },
    "silver-crystal": { look: "sheets", calm: 100, clarity: 50, transparency: 60 },
    "night-sea": { look: "sheets", calm: 100, clarity: 90, transparency: 65 },
    silk: { look: "calm", calm: 75, clarity: 50, transparency: 60 },
    labradorite: { look: "sheets", calm: 100, clarity: 100, transparency: 60 },
    marble: { look: "sheets", calm: 100, clarity: 80, transparency: 65 },
    aurora: { look: "sheets", calm: 100, clarity: 85, transparency: 50 },
    "rose-cloud": { look: "vibrancy", calm: 100, clarity: 50, transparency: 60 },
    ember: { look: "sheets", calm: 100, clarity: 85, transparency: 55 },
    lagoon: { look: "sheets", calm: 100, clarity: 75, transparency: 45 },
    ridge: { look: "sheets", calm: 100, clarity: 90, transparency: 65 },
    dawn: { look: "sheets", calm: 100, clarity: 55, transparency: 50 },
    nebula: { look: "sheets", calm: 100, clarity: 90, transparency: 60 },
  },
};

let config = DEFAULTS;
let preview: Appearance | null = null;
let sceneId = "";
const listeners = new Set<() => void>();

/** What a sheet does to the wallpaper's colors after blurring it (readability.css, --sheet-filter). */
export const SHEET_SATURATION = "150%";

/** The blur of a scene's reading sheets in CSS px; null where the scene has another look. */
export function sheetBlurOf(id: string) {
  const { look, clarity } = preview ?? config.scenes?.[id] ?? config;
  if (look !== "sheets") return null;
  const clear = percent(clarity);
  return clear === null ? 20 : blurFrom(clear);
}

/** Calls back whenever a look has been applied: a new scene, or a new choice on the dashboard. */
export function onSiteLook(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

const blurFrom = (clear: number) => Number(((100 - clear) * 0.4).toFixed(1));

function apply() {
  const { look, calm, clarity, transparency } = preview ?? config.scenes?.[sceneId] ?? config;
  const root = document.documentElement;
  root.dataset.look = LOOKS.has(look) ? look : "none";
  const strength = Number.isFinite(Number(calm)) ? Math.max(0, Math.min(100, Number(calm))) / 100 : 1;
  root.style.setProperty("--calm-strength", String(strength));
  // Sheets: clarity 100 = no blur, 0 = 40px; transparency 100 = no tint, 0 = opaque. Unset keeps the CSS default.
  const clear = percent(clarity), see = percent(transparency);
  if (clear === null) root.style.removeProperty("--sheet-blur");
  else root.style.setProperty("--sheet-blur", `${blurFrom(clear)}px`);
  if (see === null) root.style.removeProperty("--sheet-alpha");
  else root.style.setProperty("--sheet-alpha", String((100 - see) / 100));
  listeners.forEach((listener) => listener());
}

function percent(value: unknown) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : null;
}

function configFrom(value: unknown): Config | null {
  const v = value as Config | null;
  if (!v || typeof v.look !== "string") return null;
  // A scene the dashboard does not know yet keeps the look it was made with.
  return { look: v.look, calm: Number(v.calm), scenes: { ...DEFAULTS.scenes, ...(v.scenes && typeof v.scenes === "object" ? v.scenes : {}) } };
}

// Live editor: { type: "rg-look", config, scene? } from the dashboard sets the look (and the wallpaper) at once,
// keeping the scroll position; every scene change, including the visitor's own button, is reported back.
function followEditor() {
  window.addEventListener("message", (event) => {
    if (!EDITOR_ORIGINS.includes(event.origin) || event.data?.type !== "rg-look") return;
    config = configFrom(event.data.config) ?? config;
    apply();
    const target = scenes.find((scene) => scene.id === event.data.scene);
    if (target && target.id !== getScene().id) void preloadScene(target).then(() => setScene(target));
  });
  onSceneGlass((scene) => window.parent.postMessage({ type: "rg-scene", id: scene.id }, "*"));
}

function cached(): Config | null {
  try { return configFrom(JSON.parse(localStorage.getItem(CACHE_KEY) || "null")); } catch { return null; }
}

/** The dashboard's public config, from whichever of its two addresses answers. */
async function ask() {
  for (const endpoint of ENDPOINTS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      const response = await fetch(endpoint, { signal: controller.signal, cache: "no-cache" });
      const next = response.ok ? configFrom(await response.json()) : null;
      if (next) return next;
    } catch { /* the other one */ } finally { clearTimeout(timer); }
  }
  return null; // the last known or built-in look stays
}

export function initSiteLook() {
  const params = new URLSearchParams(location.search);
  const look = params.get("look");
  if (look && LOOKS.has(look)) {
    preview = { look, calm: Number(params.get("calm") ?? 100), clarity: percent(params.get("clarity")) ?? undefined,
      transparency: percent(params.get("transparency")) ?? undefined };
  }
  config = cached() ?? config;
  onSceneGlass((scene) => { sceneId = scene.id; apply(); });
  if (inLookEditor) return followEditor();
  if (preview) return;
  void ask().then((next) => {
    if (!next) return;
    config = next;
    apply();
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(config)); } catch { /* private mode */ }
  });
}
