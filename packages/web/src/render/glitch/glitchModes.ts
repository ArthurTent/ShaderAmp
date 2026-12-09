// Ported from src/helpers/glitchModes.ts — keep in sync (checked by test/extensionSync.test.ts).
/**
 * Glitch mode metadata shared by the renderer (ShaderGlitchPass), options UI, MIDI
 * mapping and scene controller. Kept free of three.js so the background worker can use it.
 */

export type GlitchLayerSize =
    | "small"
    | "medium"
    | "large"
    | "xl"
    | "dathor"
    | "random"
    | "tears"
    | "camera"
    | "color"
    | "geometry"
    | "stage";

export type GlitchModeInfo = {
    id: number;
    name: string;
    category: "tears" | "camera" | "color" | "geometry" | "stage";
    minTier: "small" | "medium" | "large" | "xl" | "dathor";
};

export const GLITCH_MODES: readonly GlitchModeInfo[] = [
    {
        id: 0,
        name: "Rotating Square Blocks & Tile Swap",
        category: "tears",
        minTier: "small",
    },
    {
        id: 1,
        name: "X/Y Transient Slice Tear",
        category: "tears",
        minTier: "small",
    },
    {
        id: 2,
        name: "Beat-Snap Zoom-Echo & Brackets",
        category: "camera",
        minTier: "small",
    },
    {
        id: 3,
        name: "Slit-Scan Wave & Interlaced Field",
        category: "tears",
        minTier: "small",
    },
    {
        id: 4,
        name: "Beat Strobe & Anamorphic Streak",
        category: "color",
        minTier: "small",
    },
    {
        id: 5,
        name: "Whip-Pan X/Y Inertia Wrap",
        category: "camera",
        minTier: "small",
    },
    {
        id: 6,
        name: "Rolling & Tumbling Rotated Tiles",
        category: "camera",
        minTier: "small",
    },
    {
        id: 7,
        name: "Block Corrupt & Staircase Slice Shear",
        category: "tears",
        minTier: "small",
    },
    {
        id: 8,
        name: "RGBA Chroma Split & Aberration Surge",
        category: "color",
        minTier: "small",
    },
    {
        id: 9,
        name: "Color BitCrush & Posterize Quantizer",
        category: "color",
        minTier: "small",
    },
    {
        id: 10,
        name: "Negative Strobe & Solarize Pulse",
        category: "color",
        minTier: "small",
    },
    {
        id: 11,
        name: "Radial Iris Shutter & Vortex Twist",
        category: "camera",
        minTier: "small",
    },
    {
        id: 12,
        name: "VHS Tracking Tear & Head-Switch Jitter",
        category: "tears",
        minTier: "medium",
    },
    {
        id: 13,
        name: "Notch Mirror-Fold & Slit-Tile Matrix",
        category: "camera",
        minTier: "medium",
    },
    {
        id: 14,
        name: "Contrast-Adaptive Honeycomb Hex Grid",
        category: "geometry",
        minTier: "medium",
    },
    {
        id: 15,
        name: "Diagonal Vector Scanlines & Laser Hatch",
        category: "geometry",
        minTier: "medium",
    },
    {
        id: 16,
        name: "Morphing Quadtree Subdivision",
        category: "geometry",
        minTier: "medium",
    },
    {
        id: 17,
        name: "Live FFT Multi-Strand Oscilloscope",
        category: "stage",
        minTier: "medium",
    },
    {
        id: 18,
        name: "Overhead Stage Truss Sweeping Cones",
        category: "stage",
        minTier: "medium",
    },
    {
        id: 19,
        name: "Echo Trails & Velocity Ghost Persistence",
        category: "color",
        minTier: "medium",
    },
    {
        id: 20,
        name: "Notch Optical-Flow Contour Trace",
        category: "stage",
        minTier: "large",
    },
    {
        id: 21,
        name: "Perspective Horizon Wire-Grid",
        category: "geometry",
        minTier: "large",
    },
    {
        id: 22,
        name: "Kaleidoscopic Vector Star-Web",
        category: "camera",
        minTier: "large",
    },
    {
        id: 23,
        name: "Concert Light-Organ Spectrum Columns",
        category: "stage",
        minTier: "large",
    },
    {
        id: 24,
        name: "Voronoi Crystal Glass Shards",
        category: "geometry",
        minTier: "large",
    },
    {
        id: 25,
        name: "Isometric 60° Cube Lattice",
        category: "geometry",
        minTier: "large",
    },
    {
        id: 26,
        name: "GPU Pixel-Sort Luminance Streak",
        category: "tears",
        minTier: "large",
    },
    {
        id: 27,
        name: "Datamosh Motion-Blocks & Harmonic Moiré",
        category: "tears",
        minTier: "large",
    },
    {
        id: 28,
        name: "Liquid Frosted Glass Refraction",
        category: "color",
        minTier: "xl",
    },
    {
        id: 29,
        name: "RGB LED Dot-Matrix Wall",
        category: "stage",
        minTier: "xl",
    },
    {
        id: 30,
        name: "Thermal / Iridescent False-Color LUT",
        category: "color",
        minTier: "xl",
    },
    {
        id: 31,
        name: "Radial Zoom-Burst God-Rays",
        category: "camera",
        minTier: "xl",
    },
    {
        id: 32,
        name: "Log-Polar Infinite Wormhole Tunnel",
        category: "camera",
        minTier: "xl",
    },
    {
        id: 33,
        name: "Slit-Scan Time-Slice Echo",
        category: "tears",
        minTier: "xl",
    },
    {
        id: 34,
        name: "Cyber HUD Targeting Reticle & Audio Arcs",
        category: "geometry",
        minTier: "xl",
    },
    {
        id: 35,
        name: "Beat Shockwave Ripple Ring",
        category: "camera",
        minTier: "xl",
    },
    {
        id: 36,
        name: "Anamorphic Threshold Neon Bloom",
        category: "color",
        minTier: "xl",
    },
    {
        id: 37,
        name: "3D Perspective Plane Tilt & Flip Matrix",
        category: "camera",
        minTier: "xl",
    },
    {
        id: 38,
        name: "Freeze-Frame Impact Zoom",
        category: "camera",
        minTier: "dathor",
    },
    {
        id: 39,
        name: "Hollywood Hot-Skew & Dutch Roll",
        category: "camera",
        minTier: "dathor",
    },
    {
        id: 40,
        name: "Bullet-Time Shockwave & Speed-Lines",
        category: "camera",
        minTier: "dathor",
    },
    {
        id: 41,
        name: "RGB Phosphor Chromatic Echo Trails",
        category: "color",
        minTier: "dathor",
    },
    {
        id: 42,
        name: "Spiral Vortex Zoom-Trail Smear",
        category: "color",
        minTier: "dathor",
    },
    {
        id: 43,
        name: "Cinema Scope Letterbox Slam & Pan",
        category: "camera",
        minTier: "dathor",
    },
    {
        id: 44,
        name: "Action Whip-Zoom & Directional Streak",
        category: "camera",
        minTier: "dathor",
    },
    {
        id: 45,
        name: "Unreal Lumen Volumetrics & Scan-Grid",
        category: "stage",
        minTier: "dathor",
    },
    {
        id: 46,
        name: "Hollywood Anamorphic Flare & Bokeh",
        category: "color",
        minTier: "dathor",
    },
    {
        id: 47,
        name: "Dathor: Unreal Demoscene Overdrive",
        category: "stage",
        minTier: "dathor",
    },
];

const ALL_MODE_IDS = GLITCH_MODES.map((m) => m.id);

export const MODE_POOLS: Record<GlitchLayerSize, readonly number[]> = {
    small: GLITCH_MODES.filter((m) => m.minTier === "small").map((m) => m.id),
    medium: GLITCH_MODES.filter(
        (m) => m.minTier === "small" || m.minTier === "medium",
    ).map((m) => m.id),
    large: GLITCH_MODES.filter(
        (m) => m.minTier !== "xl" && m.minTier !== "dathor",
    ).map((m) => m.id),
    xl: GLITCH_MODES.filter((m) => m.minTier !== "dathor").map((m) => m.id),
    dathor: ALL_MODE_IDS,
    random: ALL_MODE_IDS,
    tears: GLITCH_MODES.filter((m) => m.category === "tears").map((m) => m.id),
    camera: GLITCH_MODES.filter((m) => m.category === "camera").map(
        (m) => m.id,
    ),
    color: GLITCH_MODES.filter((m) => m.category === "color").map((m) => m.id),
    geometry: GLITCH_MODES.filter((m) => m.category === "geometry").map(
        (m) => m.id,
    ),
    stage: GLITCH_MODES.filter((m) => m.category === "stage").map((m) => m.id),
};

export type GlitchCategory = GlitchModeInfo["category"];
export type GlitchTier = GlitchModeInfo["minTier"];

export const GLITCH_CATEGORIES: readonly GlitchCategory[] = [
    "tears",
    "camera",
    "color",
    "geometry",
    "stage",
];
export const GLITCH_TIERS: readonly GlitchTier[] = [
    "small",
    "medium",
    "large",
    "xl",
    "dathor",
];
/** Sizes offered as "tier" (strength / burst timing) in the UI. */
export const GLITCH_TIER_SIZES: readonly GlitchLayerSize[] = [
    "small",
    "medium",
    "large",
    "xl",
    "dathor",
    "random",
];

export const isValidGlitchModeId = (id: unknown): id is number =>
    typeof id === "number" &&
    Number.isInteger(id) &&
    id >= 0 &&
    id < GLITCH_MODES.length;

/** Mode ids a preset/category would use; handy for quick-filling a custom pool. */
export const poolForPreset = (size: GlitchLayerSize): number[] => [
    ...(MODE_POOLS[size] ?? MODE_POOLS.random),
];

/** Sanitises a stored pool: drops invalid/duplicate ids; null when absent. Empty array is kept (= nothing selected). */
export const normalizeGlitchPool = (pool: unknown): number[] | null => {
    if (!Array.isArray(pool)) return null;
    return Array.from(new Set(pool.filter(isValidGlitchModeId))).sort(
        (a, b) => a - b,
    );
};

export const glitchModeLabel = (id: number): string => {
    const info = GLITCH_MODES[id];
    return info ? `#${info.id} ${info.name}` : `#${id}`;
};

export const GLITCH_CATEGORY_LABELS: Record<GlitchCategory, string> = {
    tears: "Tears & slices",
    camera: "Camera moves",
    color: "Color & light",
    geometry: "Geometry",
    stage: "Stage & audio",
};

/**
 * Glitch transition effects are 'glitch' (pick from pool) or `glitch:<id>`.
 * Returns undefined when the effect is not a glitch transition, null for a pool pick,
 * or the mode id.
 */
export function glitchTransitionMode(
    effect: unknown,
): number | null | undefined {
    if (effect === "glitch") return null;
    if (typeof effect !== "string" || !effect.startsWith("glitch:"))
        return undefined;
    const id = Number(effect.slice("glitch:".length));
    return isValidGlitchModeId(id) ? id : undefined;
}

/** Normalised glitch scene node data → state written to STATE_GLITCH (null = release). */
export function buildGlitchSceneState(data: {
    glitchAction?: unknown;
    glitchModeId?: unknown;
    glitchCategory?: unknown;
    glitchIntensity?: unknown;
}): {
    auto: boolean;
    lockedMode: number | null;
    pool: number[] | null;
    intensity?: number;
} | null {
    const action = data.glitchAction ?? "auto";
    if (action === "release") return null;
    const intensity =
        typeof data.glitchIntensity === "number" &&
        Number.isFinite(data.glitchIntensity)
            ? Math.max(0, Math.min(1, data.glitchIntensity))
            : undefined;
    const withIntensity = <T extends object>(o: T) =>
        intensity === undefined ? o : { ...o, intensity };
    if (action === "off")
        return withIntensity({ auto: false, lockedMode: null, pool: null });
    if (action === "lock") {
        const mode = isValidGlitchModeId(data.glitchModeId)
            ? data.glitchModeId
            : 0;
        return withIntensity({ auto: false, lockedMode: mode, pool: null });
    }
    const cat = data.glitchCategory;
    let pool: number[] | null = null;
    if (cat === "all") pool = [...ALL_MODE_IDS];
    else if (typeof cat === "string" && cat in MODE_POOLS && cat !== "pool")
        pool = poolForPreset(cat as GlitchLayerSize);
    return withIntensity({ auto: true, lockedMode: null, pool });
}
