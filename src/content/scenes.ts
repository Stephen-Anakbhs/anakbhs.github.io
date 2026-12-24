import { useSyncExternalStore } from "react";
import { bringFont } from "../lib/fonts";
import { inLookEditor } from "../lib/lookEditor";
import { fetchNow, pictureAt, seek, standIn } from "../lib/pictures";

// "Domain randomization": each scene pairs a wallpaper with a heading glass tint and font. Every wallpaper
// is cropped to the same 2560x1520 frame, which the heading glass aligns to (liquidHeading.ts).
export type SceneMode = "light" | "dark";
export type Scene = {
  id: string;
  name: string;
  mode: SceneMode;
  image: string;
  /** Low-contrast copy for the readability "calm" lane; otherwise the wallpaper is calmed with a filter. */
  calm?: string;
  /** Page colour under the wallpaper while it loads. */
  base: string;
  /** Heading glass tint (also the plain-text fallback colour). */
  glass: string;
  /** Light scenes: how much backdrop shows through untinted (higher = paler glass). */
  clarity?: number;
  /** "system" keeps the site's own heading font (SF on Apple devices, Inter elsewhere). */
  headingFont: "system" | "Raleway";
};

// Photos (Unsplash License): glacier Heather Shevlin (photo-1504988102213), dune photo-1504548840739,
// night sea Max Muselmann (photo-1752058950030), silk photo-1686175600613, labradorite THLT LCX
// (photo-1611071821769). Cold stone: Scott Webb. Silver crystal reuses the site's earlier silver-strata crop.
// Photos (Pexels License, pexels.com/photo/<number>): marble 6634145, rose cloud 1831234, lagoon 8278194 (upside down,
// so its light side lies under the menu and the headings), dawn 1323550, aurora 1661146, ember 27564078, blue ridge
// 15740863, nebula 3607542 (mirrored, so its star sits beside the text, not under it).
// After adding one: its look in lib/siteLook.ts, `node scripts/media.mjs`, and the dashboard's own list.
export const scenes: Scene[] = [
  { id: "stone", name: "Cold Stone", mode: "light", image: "/media/cold-stone.webp", calm: "/media/cold-stone-calm.webp", base: "#d2d4d4", glass: "#c0262d", clarity: 0.42, headingFont: "system" },
  { id: "night-sea", name: "Night Sea", mode: "dark", image: "/media/scenes/night-sea.webp", base: "#0b1015", glass: "#8fd3ff", headingFont: "Raleway" },
  { id: "glacier", name: "Glacier", mode: "light", image: "/media/scenes/glacier.webp", base: "#e6ecef", glass: "#1d5fd0", headingFont: "Raleway" },
  { id: "silk", name: "Black Silk", mode: "dark", image: "/media/scenes/silk.webp", base: "#0c0c0d", glass: "#e8c37a", headingFont: "system" },
  { id: "dune", name: "Dune", mode: "light", image: "/media/scenes/dune.webp", base: "#cfccc6", glass: "#b2440f", headingFont: "system" },
  { id: "labradorite", name: "Labradorite", mode: "dark", image: "/media/scenes/labradorite.webp", base: "#0e1420", glass: "#f2b84b", headingFont: "Raleway" },
  { id: "silver-crystal", name: "Silver Crystal", mode: "light", image: "/media/scenes/silver-crystal.webp", base: "#d9dadb", glass: "#157f6e", headingFont: "Raleway" },
  { id: "marble", name: "White Marble", mode: "light", image: "/media/scenes/marble.webp", base: "#d2d3d4", glass: "#8c1d40", headingFont: "system" },
  { id: "aurora", name: "Aurora", mode: "dark", image: "/media/scenes/aurora.webp", base: "#0e171a", glass: "#7df0b8", headingFont: "Raleway" },
  { id: "rose-cloud", name: "Rose Cloud", mode: "light", image: "/media/scenes/rose-cloud.webp", base: "#f3d6d6", glass: "#4a3fc4", headingFont: "Raleway" },
  { id: "ember", name: "Ember", mode: "dark", image: "/media/scenes/ember.webp", base: "#17161c", glass: "#ff9a5c", headingFont: "system" },
  { id: "lagoon", name: "Lagoon", mode: "light", image: "/media/scenes/lagoon.webp", base: "#5fbabe", glass: "#0a3d8f", headingFont: "Raleway" },
  { id: "ridge", name: "Blue Ridge", mode: "dark", image: "/media/scenes/ridge.webp", base: "#1c2b3a", glass: "#ffc2a1", headingFont: "system" },
  { id: "dawn", name: "Dawn", mode: "light", image: "/media/scenes/dawn.webp", base: "#cfb89b", glass: "#7a1f5c", headingFont: "system" },
  { id: "nebula", name: "Nebula", mode: "dark", image: "/media/scenes/nebula.webp", base: "#161126", glass: "#e3a8ff", headingFont: "Raleway" },
];

const STORAGE_KEY = "rg-scene"; // the scene shown last, so the next visit opens on a different one
const byId = (id: string | null | undefined) => scenes.find((scene) => scene.id === id);
const draw = (pool: Scene[]) => pool[Math.floor(Math.random() * pool.length)] ?? scenes[0];

/** Every visit opens on a scene drawn at random, so the set gets noticed without the control:
 * the first visit on one matching the system's light or dark preference, later visits on one
 * other than the scene shown last. `?scene=` (dashboard previews) still names one outright. */
function opening(): Scene {
  const requested = byId(new URLSearchParams(location.search).get("scene"));
  if (requested) return requested;
  let last: Scene | undefined;
  try { last = byId(localStorage.getItem(STORAGE_KEY)); } catch { /* private mode */ }
  const scene = last
    ? draw(scenes.filter((candidate) => candidate.id !== last.id))
    : draw(scenes.filter((candidate) => candidate.mode === (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")));
  if (!inLookEditor) try { localStorage.setItem(STORAGE_KEY, scene.id); } catch { /* private mode */ }
  return scene;
}

let current: Scene = typeof window === "undefined" ? scenes[0] : opening();
const listeners = new Set<() => void>();
const glassListeners = new Set<(scene: Scene) => void>();

/** What the glass headings are filled with: the wallpaper, or its stand-in while it is on its way. */
const showWall = (scene: Scene) => document.documentElement.style.setProperty("--scene-wall", `url("${pictureAt(scene.image) ?? standIn(scene.image)}")`);

/** Page-wide attributes and variables; called before the first render so the opening scene never flashes. */
export function applyScene(scene: Scene = current) {
  const root = document.documentElement;
  root.dataset.scene = scene.id;
  root.dataset.sceneMode = scene.mode;
  showWall(scene);
  if (!pictureAt(scene.image)) seek(scene.image, () => -1, () => { if (scene === current) showWall(scene); });
  root.style.setProperty("--scene-base", scene.base);
  root.style.setProperty("--scene-glass", scene.glass);
  if (scene.headingFont === "system") root.style.removeProperty("--scene-heading-font");
  else {
    root.style.setProperty("--scene-heading-font", `"${scene.headingFont}", var(--font-heading)`);
    bringFont(scene.headingFont);
  }
  root.style.colorScheme = scene.mode;
  // "Only": browsers that darken every light page by themselves shall leave this one be. The wallpaper would stay light,
  // and the words on it turn white. (Browsers that do not know the word keep the line above.)
  if (scene.mode === "light") root.style.colorScheme = "only light";
  glassListeners.forEach((listener) => listener(scene));
}

export function setScene(scene: Scene) {
  if (scene.id === current.id) return;
  current = scene;
  if (!inLookEditor) try { localStorage.setItem(STORAGE_KEY, scene.id); } catch { /* private mode: keep it for this visit */ }
  applyScene(scene);
  listeners.forEach((listener) => listener());
}

/** Lets the heading glass filter follow the scene without importing React state. */
export function onSceneGlass(listener: (scene: Scene) => void) {
  glassListeners.add(listener);
  listener(current);
  return () => { glassListeners.delete(listener); };
}

// A shuffle bag per mode: each click flips light/dark and draws a scene not shown since the bag was refilled.
const bags: Record<SceneMode, Scene[]> = { light: [], dark: [] };
export function nextScene(from: Scene = current): Scene {
  const mode: SceneMode = from.mode === "light" ? "dark" : "light";
  if (!bags[mode].length) {
    bags[mode] = scenes.filter((scene) => scene.mode === mode).sort(() => Math.random() - 0.5);
  }
  return bags[mode].pop()!;
}

const LONGEST = 1500; // ms a press waits for its wallpaper; after that the scene comes in on the stand-in

/** Resolves when the scene can come in: with its wallpaper here, or without it where the line is slow. */
export function preloadScene(scene: Scene) {
  return Promise.race([fetchNow(scene.image), new Promise((resolve) => { window.setTimeout(resolve, LONGEST); })]);
}

let called = 0;
/** Brings a scene in, once it can. One asked for later takes its place. */
export async function bringScene(scene: Scene) {
  const call = ++called;
  await preloadScene(scene);
  if (call === called) setScene(scene);
}

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const useScene = () => useSyncExternalStore(subscribe, () => current, () => scenes[0]);
export const getScene = () => current;
