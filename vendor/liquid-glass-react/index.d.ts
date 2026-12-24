interface LiquidGlassProps {
    children: React.ReactNode;
    displacementScale?: number;
    blurAmount?: number;
    saturation?: number;
    aberrationIntensity?: number;
    elasticity?: number;
    cornerRadius?: number;
    globalMousePos?: {
        x: number;
        y: number;
    };
    mouseOffset?: {
        x: number;
        y: number;
    };
    mouseContainer?: React.RefObject<HTMLElement | null> | null;
    className?: string;
    padding?: string;
    style?: React.CSSProperties;
    overLight?: boolean;
    mode?: "standard" | "polar" | "prominent" | "shader";
    /** Returns a displacement map URL for the measured glass size; overrides `mode`. */
    displacementMap?: (width: number, height: number) => string;
    /** How far from its edges the map above bends anything, in px. With it (and `displacementPiece`) only that rim goes
     * through the refraction, in four strips; the middle of the pane keeps its blur and saturation. The same picture for
     * less work. */
    refractedRim?: (width: number, height: number) => number;
    /** The piece of the same map under one of those strips, `depth` px wide, and where on the pane it lies. */
    displacementPiece?: (width: number, height: number, side: "top" | "bottom" | "left" | "right", depth: number) => { href: string; x: number; y: number; width: number; height: number };
    /** Rim highlight layers to render: 2 (upstream), 1 (overlay rim only) or 0. */
    rims?: 0 | 1 | 2;
    onClick?: () => void;
}
export default function LiquidGlass({ children, displacementScale, blurAmount, saturation, aberrationIntensity, elasticity, cornerRadius, globalMousePos: externalGlobalMousePos, mouseOffset: externalMouseOffset, mouseContainer, className, padding, overLight, style, mode, displacementMap, displacementPiece, refractedRim, rims, onClick, }: LiquidGlassProps): import("react/jsx-runtime").JSX.Element;
export {};
