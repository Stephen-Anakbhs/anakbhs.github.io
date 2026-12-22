import { useEffect, useState } from "react";
import { useScene, type Scene } from "../../content/scenes";
import { arrived, keepTrying } from "../../lib/retryImage";
import { wallpaperArrived } from "../../lib/sheetPictures";
import { liveBackdrop } from "./lensBackdrop";

// The fixed wallpaper. A new scene fades in over the previous one, which is dropped once covered.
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
          <img src={layer.image} alt="" fetchPriority={index === 0 ? "high" : undefined} onError={keepTrying}
            onLoad={(event) => { arrived(event); wallpaperArrived(layer); }} />
          <img className="backdrop-calm" src={layer.calm ?? layer.image} data-derived={layer.calm ? undefined : ""} alt="" onError={keepTrying} onLoad={arrived} />
        </div>
      ))}
    </div>
  );
}
