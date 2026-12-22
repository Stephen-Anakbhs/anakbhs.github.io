import { useEffect, useState } from "react";
import { useScene, type Scene } from "../../content/scenes";
import { wallpaperArrived } from "../../lib/sheetPictures";
import { Picture } from "../ui/Picture";
import { liveBackdrop } from "./lensBackdrop";

// The fixed wallpaper. A new scene fades in over the previous one, which is dropped once covered. Until a
// wallpaper has arrived its stand-in shows, a small soft copy of it (lib/pictures.ts), and before everything
// else on the page the wallpaper itself is fetched.
export function SceneBackdrop() {
  const scene = useScene();
  const [layers, setLayers] = useState<Scene[]>([scene]);
  useEffect(() => {
    setLayers((current) => current[current.length - 1]?.id === scene.id ? current : [...current.slice(-1), scene]);
  }, [scene]);
  return (
    // data-liquid-skip: the navigation lens does not photograph the wallpaper where it follows it live (lensBackdrop.ts).
    <div className="site-backdrop" aria-hidden="true" data-liquid-skip={liveBackdrop ? "" : undefined}>
      {layers.map((layer, index) => (
        <div key={layer.id} className="backdrop-layer" data-entering={index > 0 ? "" : undefined}
          onAnimationEnd={(event) => { if (event.target === event.currentTarget) setLayers((current) => current.slice(-1)); }}>
          <Picture files={[layer.image]} later={-1} alt=""
            onLoad={(event) => { if (event.currentTarget.dataset.arrived !== undefined) wallpaperArrived(layer); }} />
          <Picture className="backdrop-calm" files={[layer.calm ?? layer.image]} later={-1} data-derived={layer.calm ? undefined : ""} alt="" />
        </div>
      ))}
    </div>
  );
}
