import "./lib/boot";
import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { App } from "./App";
import { Boundary } from "./components/ui/Boundary";
import "./styles/global.css";
import "./styles/cursors.css";
import "./styles/print.css";
import { initSiteLook } from "./lib/siteLook";
import { applyScene } from "./content/scenes";
import { initGlassCursor } from "./lib/glassCursor";
import { keepPageAtRest } from "./lib/siteView";
import { fault } from "./lib/trouble";

// None of these is worth the page itself.
for (const begin of [initSiteLook, applyScene, initGlassCursor, keepPageAtRest]) {
  try { begin(); } catch (error) { fault(error); }
}

const root = ReactDOM.createRoot(document.getElementById("root") as HTMLElement);
if (import.meta.env.DEV && location.pathname.replace(/\/$/, '') === '/__glass') {
  void import('./dev/GlassStudio').then(({ default: GlassStudio }) => root.render(<React.StrictMode><GlassStudio /></React.StrictMode>));
} else {
  if (import.meta.env.DEV) void import('./dev/glassStudioBridge');
  root.render(
  <React.StrictMode>
    <Boundary onBreak={() => { const page = window as unknown as Window & { rgAnew(): boolean; rgPlain(): void }; if (!page.rgAnew()) page.rgPlain(); }}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </Boundary>
  </React.StrictMode>
);
}
