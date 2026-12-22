// The cover's film as the program sees it: cover/start.ts runs it, inside index.html, from before the program is here.
import type { Cover } from "../cover/start";

export const { rgCover: cover } = window as unknown as Window & { rgCover: Cover };
