// Ported from src/helpers/ShaderTransitionPass.ts — keep in sync (checked by test/extensionSync.test.ts).
import {
    WebGLRenderer,
    WebGLRenderTarget,
    ShaderMaterial,
    Scene,
    Camera,
    PlaneGeometry,
    Mesh,
    LinearFilter,
    RGBAFormat,
    HalfFloatType,
    Vector3,
    Texture,
    VideoTexture,
    IUniform,
    DoubleSide,
} from "three";

export enum TransitionEffect {
    FadeSmooth = 0,
    SlowShutter = 1,
    Datamosh = 2,
    WhipPan = 3,
    GlitchCut = 4,
    FilmFlash = 5,
    CustomShader = 6,

    WipeH = 7,
    WipeV = 8,
    WipeDiag = 9,
    IrisCircle = 10,
    FlashWhite = 11,
    ZoomBlur = 12,
    Pixelate = 13,
    RadialWarp = 14,
    GlitchTear = 15,
    LumaDissolve = 16,
    AnamorphicFlare = 17,
    BurnThrough = 18,
    LetterboxSlam = 19,
    IrisDiamond = 20,
    PullFocus = 21,
    RgbPrism = 22,
    KaleidoFlip = 23,
    HalftoneDrop = 24,
    VhsRewind = 25,
    CopperBars = 26,
    CheckerFlip = 27,
    TunnelZoom = 28,
    PlasmaMorph = 29,
    BlindsSlats = 30,
}

export type TransitionCategory = "Core" | "Hollywood" | "Music Video" | "Demoscene" | "Custom";

export type SequencerTransitionId =
    | "cut"
    | "crossfade"
    | "wipe_h"
    | "wipe_v"
    | "wipe_diag"
    | "iris_circle"
    | "flash_white"
    | "zoom_blur"
    | "pixelate"
    | "radial_warp"
    | "glitch_tear"
    | "luma_dissolve"
    | "slow_shutter"
    | "datamosh"
    | "whip_pan"
    | "glitch_cut"
    | "film_flash"
    | "anamorphic_flare"
    | "burn_through"
    | "letterbox_slam"
    | "iris_diamond"
    | "pull_focus"
    | "rgb_prism"
    | "kaleido_flip"
    | "halftone_drop"
    | "vhs_rewind"
    | "copper_bars"
    | "checker_flip"
    | "tunnel_zoom"
    | "plasma_morph"
    | "blinds_slats";

export interface TransitionEffectConfig {
    effect: TransitionEffect;
    id: SequencerTransitionId | "custom";
    name: string;
    shortName: string;
    category: TransitionCategory;
    defaultBeats: number;
    freezeOutgoing: boolean;
    description: string;
}

export interface SimpleTransitionItem {
    index: number;
    id: SequencerTransitionId;
    name: string;
    shortName: string;
    category: Exclude<TransitionCategory, "Custom">;
    defaultBeats: number;
    effect: TransitionEffect | null;
}

export const TRANSITION_EFFECT_CONFIGS: Record<TransitionEffect, TransitionEffectConfig> = {
    [TransitionEffect.FadeSmooth]: {
        effect: TransitionEffect.FadeSmooth,
        id: "crossfade",
        name: "Smooth Dissolve",
        shortName: "Dissolve",
        category: "Core",
        defaultBeats: 2,
        freezeOutgoing: true,
        description: "Clean smoothstep crossfade blend between outgoing and incoming scenes.",
    },
    [TransitionEffect.SlowShutter]: {
        effect: TransitionEffect.SlowShutter,
        id: "slow_shutter",
        name: "Slow Shutter Ghost",
        shortName: "Shutter",
        category: "Hollywood",
        defaultBeats: 2.5,
        freezeOutgoing: true,
        description: "Temporal ghosting shutter drag fading outgoing frame trails.",
    },
    [TransitionEffect.Datamosh]: {
        effect: TransitionEffect.Datamosh,
        id: "datamosh",
        name: "Datamosh Melt",
        shortName: "Mosh",
        category: "Music Video",
        defaultBeats: 2,
        freezeOutgoing: true,
        description: "32x18 macroblock motion-vector displacement & RGB chroma melt.",
    },
    [TransitionEffect.WhipPan]: {
        effect: TransitionEffect.WhipPan,
        id: "whip_pan",
        name: "Whip Pan Smear",
        shortName: "WhipPan",
        category: "Hollywood",
        defaultBeats: 1.25,
        freezeOutgoing: true,
        description: "8-tap horizontal camera whip-pan directional blur & exposure dip.",
    },
    [TransitionEffect.GlitchCut]: {
        effect: TransitionEffect.GlitchCut,
        id: "glitch_cut",
        name: "Digital Glitch Cut",
        shortName: "GlitchCut",
        category: "Music Video",
        defaultBeats: 1,
        freezeOutgoing: true,
        description: "Row-jitter block shear with high-contrast digital dropout flicker.",
    },
    [TransitionEffect.FilmFlash]: {
        effect: TransitionEffect.FilmFlash,
        id: "film_flash",
        name: "Film Flash Leak",
        shortName: "FilmBurn",
        category: "Hollywood",
        defaultBeats: 1.5,
        freezeOutgoing: true,
        description: "Warm amber celluloid light-leak flare surging across the edit.",
    },
    [TransitionEffect.CustomShader]: {
        effect: TransitionEffect.CustomShader,
        id: "custom",
        name: "CustomShader",
        shortName: "Custom",
        category: "Custom",
        defaultBeats: 2,
        freezeOutgoing: true,
        description: "Custom GLSL transition shader.",
    },
    [TransitionEffect.WipeH]: {
        effect: TransitionEffect.WipeH,
        id: "wipe_h",
        name: "Horizontal Wipe",
        shortName: "Wipe H",
        category: "Core",
        defaultBeats: 1.5,
        freezeOutgoing: true,
        description: "Feathered horizontal sweep with bright leading edge.",
    },
    [TransitionEffect.WipeV]: {
        effect: TransitionEffect.WipeV,
        id: "wipe_v",
        name: "Vertical Shutter",
        shortName: "Wipe V",
        category: "Core",
        defaultBeats: 1.5,
        freezeOutgoing: true,
        description: "Top-to-bottom feathered shutter reveal.",
    },
    [TransitionEffect.WipeDiag]: {
        effect: TransitionEffect.WipeDiag,
        id: "wipe_diag",
        name: "Diagonal Slash",
        shortName: "Slash",
        category: "Core",
        defaultBeats: 1.5,
        freezeOutgoing: true,
        description: "Angled 45-degree blade wipe with neon edge bloom.",
    },
    [TransitionEffect.IrisCircle]: {
        effect: TransitionEffect.IrisCircle,
        id: "iris_circle",
        name: "Radial Iris",
        shortName: "Iris",
        category: "Core",
        defaultBeats: 2,
        freezeOutgoing: true,
        description: "Expanding circular aperture from center outward.",
    },
    [TransitionEffect.FlashWhite]: {
        effect: TransitionEffect.FlashWhite,
        id: "flash_white",
        name: "Strobe Flash",
        shortName: "Flash",
        category: "Music Video",
        defaultBeats: 1.5,
        freezeOutgoing: true,
        description: "Overexposed whiteout peak right at the cut boundary.",
    },
    [TransitionEffect.ZoomBlur]: {
        effect: TransitionEffect.ZoomBlur,
        id: "zoom_blur",
        name: "Whip Zoom Blur",
        shortName: "Zoom",
        category: "Hollywood",
        defaultBeats: 2,
        freezeOutgoing: true,
        description: "High-velocity radial zoom blur surge across the cut.",
    },
    [TransitionEffect.Pixelate]: {
        effect: TransitionEffect.Pixelate,
        id: "pixelate",
        name: "Mosaic Pixelate",
        shortName: "Mosaic",
        category: "Demoscene",
        defaultBeats: 2,
        freezeOutgoing: true,
        description: "Quantizes image into coarse pixel blocks across the midpoint.",
    },
    [TransitionEffect.RadialWarp]: {
        effect: TransitionEffect.RadialWarp,
        id: "radial_warp",
        name: "Vortex Warp",
        shortName: "Vortex",
        category: "Music Video",
        defaultBeats: 2.5,
        freezeOutgoing: true,
        description: "Twisting UV tunnel distortion spinning between shots.",
    },
    [TransitionEffect.GlitchTear]: {
        effect: TransitionEffect.GlitchTear,
        id: "glitch_tear",
        name: "Sync Tear Cut",
        shortName: "Tear",
        category: "Music Video",
        defaultBeats: 1.5,
        freezeOutgoing: true,
        description: "Horizontal scanline tearing and RGB chromatic split across cut.",
    },
    [TransitionEffect.LumaDissolve]: {
        effect: TransitionEffect.LumaDissolve,
        id: "luma_dissolve",
        name: "Luma Threshold",
        shortName: "Luma",
        category: "Hollywood",
        defaultBeats: 2.5,
        freezeOutgoing: true,
        description: "Organic luminance-driven matte dissolve from bright areas.",
    },
    [TransitionEffect.AnamorphicFlare]: {
        effect: TransitionEffect.AnamorphicFlare,
        id: "anamorphic_flare",
        name: "Anamorphic Sweep",
        shortName: "Flare",
        category: "Hollywood",
        defaultBeats: 2,
        freezeOutgoing: true,
        description: "Horizontal cyan-gold cinema lens flare sweeping across frame.",
    },
    [TransitionEffect.BurnThrough]: {
        effect: TransitionEffect.BurnThrough,
        id: "burn_through",
        name: "Celluloid Burn",
        shortName: "Emulsion",
        category: "Hollywood",
        defaultBeats: 2.5,
        freezeOutgoing: true,
        description: "Organic blistered orange-white film emulsion burn-through.",
    },
    [TransitionEffect.LetterboxSlam]: {
        effect: TransitionEffect.LetterboxSlam,
        id: "letterbox_slam",
        name: "Cinema Scope Slam",
        shortName: "Scope",
        category: "Hollywood",
        defaultBeats: 1.5,
        freezeOutgoing: true,
        description: "2.39:1 matte bar squeeze and vertical camera snap across cut.",
    },
    [TransitionEffect.IrisDiamond]: {
        effect: TransitionEffect.IrisDiamond,
        id: "iris_diamond",
        name: "Blade Aperture",
        shortName: "Blade",
        category: "Hollywood",
        defaultBeats: 2,
        freezeOutgoing: true,
        description: "Rotating octagonal cinema mechanical shutter iris.",
    },
    [TransitionEffect.PullFocus]: {
        effect: TransitionEffect.PullFocus,
        id: "pull_focus",
        name: "Rack Focus Defocus",
        shortName: "Bokeh",
        category: "Hollywood",
        defaultBeats: 2,
        freezeOutgoing: true,
        description: "Shallow-DoF 8-tap bokeh defocus pull into sharp incoming scene.",
    },
    [TransitionEffect.RgbPrism]: {
        effect: TransitionEffect.RgbPrism,
        id: "rgb_prism",
        name: "RGB Prism Whip",
        shortName: "Prism",
        category: "Music Video",
        defaultBeats: 1.5,
        freezeOutgoing: true,
        description: "Heavy directional R/G/B separation & kinetic scale punch.",
    },
    [TransitionEffect.KaleidoFlip]: {
        effect: TransitionEffect.KaleidoFlip,
        id: "kaleido_flip",
        name: "Kaleido Mirror Flip",
        shortName: "Kaleido",
        category: "Music Video",
        defaultBeats: 2,
        freezeOutgoing: true,
        description: "6-fold symmetric mirror spin folding into the next shot.",
    },
    [TransitionEffect.HalftoneDrop]: {
        effect: TransitionEffect.HalftoneDrop,
        id: "halftone_drop",
        name: "Print Halftone Drop",
        shortName: "Halftone",
        category: "Music Video",
        defaultBeats: 1.5,
        freezeOutgoing: true,
        description: "Expanding pop-art halftone dot-matrix sweep transition.",
    },
    [TransitionEffect.VhsRewind]: {
        effect: TransitionEffect.VhsRewind,
        id: "vhs_rewind",
        name: "VHS Tape Snap",
        shortName: "VHS",
        category: "Music Video",
        defaultBeats: 1.5,
        freezeOutgoing: true,
        description: "Vertical head-roll tracking glitch with analog snow burst.",
    },
    [TransitionEffect.CopperBars]: {
        effect: TransitionEffect.CopperBars,
        id: "copper_bars",
        name: "Amiga Copper Bars",
        shortName: "Copper",
        category: "Demoscene",
        defaultBeats: 2,
        freezeOutgoing: true,
        description: "Metallic rainbow horizontal raster curtains sweeping the screen.",
    },
    [TransitionEffect.CheckerFlip]: {
        effect: TransitionEffect.CheckerFlip,
        id: "checker_flip",
        name: "Checkerboard Flip",
        shortName: "Checker",
        category: "Demoscene",
        defaultBeats: 2,
        freezeOutgoing: true,
        description: "Staggered 8x5 demoscene tile flip curtain reveal.",
    },
    [TransitionEffect.TunnelZoom]: {
        effect: TransitionEffect.TunnelZoom,
        id: "tunnel_zoom",
        name: "Vector Tunnel Punch",
        shortName: "Tunnel",
        category: "Demoscene",
        defaultBeats: 2,
        freezeOutgoing: true,
        description: "Log-polar infinite tunnel pull zooming into the next scene.",
    },
    [TransitionEffect.PlasmaMorph]: {
        effect: TransitionEffect.PlasmaMorph,
        id: "plasma_morph",
        name: "Plasma Interference",
        shortName: "Plasma",
        category: "Demoscene",
        defaultBeats: 2.5,
        freezeOutgoing: true,
        description: "Classic sine-wave plasma matte wipe with iridescent edge.",
    },
    [TransitionEffect.BlindsSlats]: {
        effect: TransitionEffect.BlindsSlats,
        id: "blinds_slats",
        name: "Venetian Blinds",
        shortName: "Blinds",
        category: "Demoscene",
        defaultBeats: 1.5,
        freezeOutgoing: true,
        description: "Crisp angled raster slat curtains snapping open in sync.",
    },
};

export const BUILTIN_TRANSITION_EFFECTS: TransitionEffect[] = [
    TransitionEffect.FadeSmooth,
    TransitionEffect.WipeH,
    TransitionEffect.WipeV,
    TransitionEffect.WipeDiag,
    TransitionEffect.IrisCircle,
    TransitionEffect.FlashWhite,
    TransitionEffect.ZoomBlur,
    TransitionEffect.Pixelate,
    TransitionEffect.RadialWarp,
    TransitionEffect.GlitchTear,
    TransitionEffect.LumaDissolve,
    TransitionEffect.SlowShutter,
    TransitionEffect.Datamosh,
    TransitionEffect.WhipPan,
    TransitionEffect.GlitchCut,
    TransitionEffect.FilmFlash,
    TransitionEffect.AnamorphicFlare,
    TransitionEffect.BurnThrough,
    TransitionEffect.LetterboxSlam,
    TransitionEffect.IrisDiamond,
    TransitionEffect.PullFocus,
    TransitionEffect.RgbPrism,
    TransitionEffect.KaleidoFlip,
    TransitionEffect.HalftoneDrop,
    TransitionEffect.VhsRewind,
    TransitionEffect.CopperBars,
    TransitionEffect.CheckerFlip,
    TransitionEffect.TunnelZoom,
    TransitionEffect.PlasmaMorph,
    TransitionEffect.BlindsSlats,
];

export const SIMPLE_TRANSITION_LIST: readonly SimpleTransitionItem[] = [
    { index: 0, id: "cut", name: "Hard Cut", shortName: "Cut", category: "Core", defaultBeats: 0, effect: null },
    { index: 1, id: "crossfade", name: "Smooth Dissolve", shortName: "Dissolve", category: "Core", defaultBeats: 2, effect: TransitionEffect.FadeSmooth },
    { index: 2, id: "wipe_h", name: "Horizontal Wipe", shortName: "Wipe H", category: "Core", defaultBeats: 1.5, effect: TransitionEffect.WipeH },
    { index: 3, id: "wipe_v", name: "Vertical Shutter", shortName: "Wipe V", category: "Core", defaultBeats: 1.5, effect: TransitionEffect.WipeV },
    { index: 4, id: "wipe_diag", name: "Diagonal Slash", shortName: "Slash", category: "Core", defaultBeats: 1.5, effect: TransitionEffect.WipeDiag },
    { index: 5, id: "iris_circle", name: "Radial Iris", shortName: "Iris", category: "Core", defaultBeats: 2, effect: TransitionEffect.IrisCircle },
    { index: 6, id: "flash_white", name: "Strobe Flash", shortName: "Flash", category: "Music Video", defaultBeats: 1.5, effect: TransitionEffect.FlashWhite },
    { index: 7, id: "zoom_blur", name: "Whip Zoom Blur", shortName: "Zoom", category: "Hollywood", defaultBeats: 2, effect: TransitionEffect.ZoomBlur },
    { index: 8, id: "pixelate", name: "Mosaic Pixelate", shortName: "Mosaic", category: "Demoscene", defaultBeats: 2, effect: TransitionEffect.Pixelate },
    { index: 9, id: "radial_warp", name: "Vortex Warp", shortName: "Vortex", category: "Music Video", defaultBeats: 2.5, effect: TransitionEffect.RadialWarp },
    { index: 10, id: "glitch_tear", name: "Sync Tear Cut", shortName: "Tear", category: "Music Video", defaultBeats: 1.5, effect: TransitionEffect.GlitchTear },
    { index: 11, id: "luma_dissolve", name: "Luma Threshold", shortName: "Luma", category: "Hollywood", defaultBeats: 2.5, effect: TransitionEffect.LumaDissolve },
    { index: 12, id: "slow_shutter", name: "Slow Shutter Ghost", shortName: "Shutter", category: "Hollywood", defaultBeats: 2.5, effect: TransitionEffect.SlowShutter },
    { index: 13, id: "datamosh", name: "Datamosh Melt", shortName: "Mosh", category: "Music Video", defaultBeats: 2, effect: TransitionEffect.Datamosh },
    { index: 14, id: "whip_pan", name: "Whip Pan Smear", shortName: "WhipPan", category: "Hollywood", defaultBeats: 1.25, effect: TransitionEffect.WhipPan },
    { index: 15, id: "glitch_cut", name: "Digital Glitch Cut", shortName: "GlitchCut", category: "Music Video", defaultBeats: 1, effect: TransitionEffect.GlitchCut },
    { index: 16, id: "film_flash", name: "Film Flash Leak", shortName: "FilmBurn", category: "Hollywood", defaultBeats: 1.5, effect: TransitionEffect.FilmFlash },
    { index: 17, id: "anamorphic_flare", name: "Anamorphic Sweep", shortName: "Flare", category: "Hollywood", defaultBeats: 2, effect: TransitionEffect.AnamorphicFlare },
    { index: 18, id: "burn_through", name: "Celluloid Burn", shortName: "Emulsion", category: "Hollywood", defaultBeats: 2.5, effect: TransitionEffect.BurnThrough },
    { index: 19, id: "letterbox_slam", name: "Cinema Scope Slam", shortName: "Scope", category: "Hollywood", defaultBeats: 1.5, effect: TransitionEffect.LetterboxSlam },
    { index: 20, id: "iris_diamond", name: "Blade Aperture", shortName: "Blade", category: "Hollywood", defaultBeats: 2, effect: TransitionEffect.IrisDiamond },
    { index: 21, id: "pull_focus", name: "Rack Focus Defocus", shortName: "Bokeh", category: "Hollywood", defaultBeats: 2, effect: TransitionEffect.PullFocus },
    { index: 22, id: "rgb_prism", name: "RGB Prism Whip", shortName: "Prism", category: "Music Video", defaultBeats: 1.5, effect: TransitionEffect.RgbPrism },
    { index: 23, id: "kaleido_flip", name: "Kaleido Mirror Flip", shortName: "Kaleido", category: "Music Video", defaultBeats: 2, effect: TransitionEffect.KaleidoFlip },
    { index: 24, id: "halftone_drop", name: "Print Halftone Drop", shortName: "Halftone", category: "Music Video", defaultBeats: 1.5, effect: TransitionEffect.HalftoneDrop },
    { index: 25, id: "vhs_rewind", name: "VHS Tape Snap", shortName: "VHS", category: "Music Video", defaultBeats: 1.5, effect: TransitionEffect.VhsRewind },
    { index: 26, id: "copper_bars", name: "Amiga Copper Bars", shortName: "Copper", category: "Demoscene", defaultBeats: 2, effect: TransitionEffect.CopperBars },
    { index: 27, id: "checker_flip", name: "Checkerboard Flip", shortName: "Checker", category: "Demoscene", defaultBeats: 2, effect: TransitionEffect.CheckerFlip },
    { index: 28, id: "tunnel_zoom", name: "Vector Tunnel Punch", shortName: "Tunnel", category: "Demoscene", defaultBeats: 2, effect: TransitionEffect.TunnelZoom },
    { index: 29, id: "plasma_morph", name: "Plasma Interference", shortName: "Plasma", category: "Demoscene", defaultBeats: 2.5, effect: TransitionEffect.PlasmaMorph },
    { index: 30, id: "blinds_slats", name: "Venetian Blinds", shortName: "Blinds", category: "Demoscene", defaultBeats: 1.5, effect: TransitionEffect.BlindsSlats },
];

export const TRANSITION_CATEGORIES: readonly Exclude<TransitionCategory, "Custom">[] = [
    "Core",
    "Hollywood",
    "Music Video",
    "Demoscene",
];

/** Built-in transitions selectable for the random pool (Hard Cut has no effect and is excluded). */
export const POOL_TRANSITIONS: readonly (SimpleTransitionItem & { effect: TransitionEffect })[] =
    SIMPLE_TRANSITION_LIST.filter(
        (t): t is SimpleTransitionItem & { effect: TransitionEffect } =>
            t.effect !== null && BUILTIN_TRANSITION_EFFECTS.includes(t.effect)
    );

/**
 * Normalise a stored random-transition pool: keep valid built-in effect ids, drop duplicates.
 * null / non-array -> null (= all built-in transitions). An empty array stays empty.
 */
export function normalizeTransitionPool(value: unknown): TransitionEffect[] | null {
    if (!Array.isArray(value)) return null;
    const out: TransitionEffect[] = [];
    for (const v of value) {
        const n = typeof v === "number" ? v : Number(v);
        if (Number.isInteger(n) && BUILTIN_TRANSITION_EFFECTS.includes(n) && !out.includes(n)) out.push(n);
    }
    return out;
}

const TRANSITION_BY_ID = new Map<string, SimpleTransitionItem>(
    SIMPLE_TRANSITION_LIST.map((item) => [item.id, item])
);

export function resolveTransitionEffect(
    idOrEffect: string | TransitionEffect | undefined | null
): TransitionEffect | null | undefined {
    if (idOrEffect === undefined || idOrEffect === null) return undefined;
    if (typeof idOrEffect === "number") {
        return idOrEffect in TRANSITION_EFFECT_CONFIGS ? idOrEffect : undefined;
    }
    const normalized = idOrEffect.trim().toLowerCase();
    if (normalized === "fadesmooth" || normalized === "fade") return TransitionEffect.FadeSmooth;
    if (normalized === "slowshutter") return TransitionEffect.SlowShutter;
    if (normalized === "whippan") return TransitionEffect.WhipPan;
    if (normalized === "glitchcut") return TransitionEffect.GlitchCut;
    if (normalized === "filmflash") return TransitionEffect.FilmFlash;
    const found = TRANSITION_BY_ID.get(normalized);
    return found ? found.effect : undefined;
}

const TRANSITION_VERTEX_SHADER = `
varying vec2 vUv;
void main() {
    vUv = uv;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
}
`;

export const BUILTIN_TRANSITION_FRAGMENT_SHADER = `
varying vec2 vUv;
uniform sampler2D iChannelFrom;
uniform sampler2D iChannelTo;
uniform float uProgress;      // 0.0 -> 1.0
uniform float iTime;
uniform vec3 iResolution;
uniform sampler2D iAudioData;
uniform int uTransitionType;

#define PI 3.14159265359
#define TAU 6.28318530718

float rand(vec2 co) {
    return fract(sin(dot(co.xy, vec2(12.9898, 78.233))) * 43758.5453);
}

float noise2D(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
        mix(rand(i), rand(i + vec2(1.0, 0.0)), u.x),
        mix(rand(i + vec2(0.0, 1.0)), rand(i + vec2(1.0, 1.0)), u.x),
        u.y
    );
}

float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
        v += a * noise2D(p);
        p = p * 2.02 + vec2(13.7, 29.3);
        a *= 0.5;
    }
    return v;
}

vec2 rotate2D(vec2 p, float a) {
    float s = sin(a);
    float c = cos(a);
    return mat2(c, -s, s, c) * p;
}

float luma(vec3 c) {
    return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

vec4 transFadeSmooth(vec2 uv, float p) {
    return mix(texture(iChannelFrom, uv), texture(iChannelTo, uv), smoothstep(0.0, 1.0, p));
}

vec4 transSlowShutter(vec2 uv, float p) {
    float env = sin(p * PI);
    vec2 drift = vec2(cos(p * 4.0), sin(p * 3.0)) * 0.018 * env;
    vec4 fromCol = mix(
        texture(iChannelFrom, uv),
        texture(iChannelFrom, clamp(uv + drift, 0.0, 1.0)),
        0.5 * env
    );
    vec4 toCol = texture(iChannelTo, uv);
    float ghost = 1.0 - smoothstep(0.0, 1.0, pow(p, 0.78));
    return vec4(mix(toCol.rgb, max(toCol.rgb * 0.85, fromCol.rgb), ghost), 1.0);
}

vec4 transDatamosh(vec2 uv, float p) {
    vec2 grid = vec2(32.0, 18.0);
    vec2 blockId = floor(uv * grid);
    vec2 blockUv = (blockId + 0.5) / grid;

    vec4 blockFrom = texture(iChannelFrom, blockUv);
    float blockNoise = rand(blockId + floor(p * 12.0) * 0.13);

    float moshEnv = sin(p * PI);
    vec2 motionVec = (blockFrom.rg - 0.5) * 0.35 + (vec2(rand(blockId), rand(blockId + 7.1)) - 0.5) * 0.25;
    vec2 displacedUv = clamp(uv + motionVec * moshEnv, 0.0, 1.0);

    float threshold = smoothstep(0.1, 0.9, p + (blockNoise - 0.5) * 0.35);
    vec4 fromSmeared = texture(iChannelFrom, displacedUv);
    vec4 toSmeared   = texture(iChannelTo, clamp(uv - motionVec * (1.0 - p) * 0.5, 0.0, 1.0));

    float chromaShift = 0.015 * moshEnv;
    toSmeared.r = texture(iChannelTo, clamp(uv - motionVec * (1.0 - p) * 0.5 + vec2(chromaShift, 0.0), 0.0, 1.0)).r;
    toSmeared.b = texture(iChannelTo, clamp(uv - motionVec * (1.0 - p) * 0.5 - vec2(chromaShift, 0.0), 0.0, 1.0)).b;

    return mix(fromSmeared, toSmeared, threshold);
}

vec4 transWhipPan(vec2 uv, float p) {
    float whipInt = sin(p * PI);
    float blurAmt = whipInt * 0.08;

    vec4 accFrom = vec4(0.0);
    vec4 accTo   = vec4(0.0);
    const int TAPS = 8;

    for (int i = 0; i < TAPS; i++) {
        float t = (float(i) / float(TAPS) - 0.5) * blurAmt;
        vec2 sampleUv = clamp(uv + vec2(t, 0.0), 0.0, 1.0);
        accFrom += textureLod(iChannelFrom, sampleUv, 0.0);
        accTo   += textureLod(iChannelTo, sampleUv, 0.0);
    }

    vec4 blended = mix(accFrom / float(TAPS), accTo / float(TAPS), smoothstep(0.35, 0.65, p));
    blended.rgb *= (1.0 - whipInt * 0.45);
    return blended;
}

vec4 transGlitchCut(vec2 uv, float p) {
    float intensity = sin(p * PI);
    vec2 sampleUV = uv;
    float brightness = 1.0;

    if (intensity > 0.01) {
        float blockY = floor(sampleUV.y * 20.0);
        float noise = rand(vec2(blockY, floor(iTime * 24.0)));
        sampleUV.x = clamp(sampleUV.x + (noise - 0.5) * 0.2 * intensity, 0.0, 1.0);

        if (rand(vec2(floor(iTime * 30.0), sampleUV.y)) > 0.8) {
            brightness = 0.25;
        }
    }

    vec4 fromCol = texture(iChannelFrom, sampleUV);
    vec4 toCol   = texture(iChannelTo, sampleUV);
    float cut = step(0.5, p + (rand(vec2(uv.y, iTime)) - 0.5) * 0.2 * intensity);
    vec4 col = mix(fromCol, toCol, cut);
    return vec4(col.rgb * brightness, 1.0);
}

vec4 transFilmFlash(vec2 uv, float p) {
    float flash = sin(p * PI);
    vec4 fromCol = texture(iChannelFrom, uv);
    vec4 toCol   = texture(iChannelTo, uv);
    vec4 base = mix(fromCol, toCol, smoothstep(0.4, 0.6, p));
    vec3 burnCol = vec3(1.0, 0.5, 0.1) * pow(flash, 1.5) * 2.5;
    return vec4(base.rgb + burnCol, 1.0);
}

vec4 transWipeH(vec2 uv, float p) {
    float edge = mix(-0.08, 1.08, smoothstep(0.0, 1.0, p));
    float mask = smoothstep(edge + 0.05, edge - 0.05, uv.x);
    float glow = exp(-abs(uv.x - edge) * 38.0) * sin(p * PI);
    vec4 col = mix(texture(iChannelFrom, uv), texture(iChannelTo, uv), mask);
    return vec4(col.rgb + vec3(0.85, 0.95, 1.0) * glow * 0.9, 1.0);
}

vec4 transWipeV(vec2 uv, float p) {
    float edge = mix(1.08, -0.08, smoothstep(0.0, 1.0, p));
    float mask = smoothstep(edge - 0.05, edge + 0.05, uv.y);
    float glow = exp(-abs(uv.y - edge) * 38.0) * sin(p * PI);
    vec4 col = mix(texture(iChannelFrom, uv), texture(iChannelTo, uv), mask);
    return vec4(col.rgb + vec3(0.85, 0.95, 1.0) * glow * 0.85, 1.0);
}

vec4 transWipeDiag(vec2 uv, float p) {
    float coord = (uv.x + (1.0 - uv.y)) * 0.5;
    float edge = mix(-0.08, 1.08, smoothstep(0.0, 1.0, p));
    float mask = smoothstep(edge + 0.04, edge - 0.04, coord);
    float slashGlow = exp(-abs(coord - edge) * 48.0) * sin(p * PI);
    vec3 neon = mix(vec3(0.15, 0.85, 1.0), vec3(1.0, 0.25, 0.85), uv.x);
    vec4 col = mix(texture(iChannelFrom, uv), texture(iChannelTo, uv), mask);
    return vec4(col.rgb + neon * slashGlow * 1.35, 1.0);
}

vec4 transIrisCircle(vec2 uv, float p) {
    float aspect = iResolution.x / max(iResolution.y, 1.0);
    float maxR = length(vec2(0.5 * aspect, 0.5)) + 0.06;
    float d = length((uv - 0.5) * vec2(aspect, 1.0));
    float radius = smoothstep(0.0, 1.0, p) * maxR;
    float mask = smoothstep(radius + 0.035, radius - 0.035, d);
    float rim = exp(-abs(d - radius) * 45.0) * sin(p * PI);
    vec4 col = mix(texture(iChannelFrom, uv), texture(iChannelTo, uv), mask);
    return vec4(col.rgb + vec3(0.9, 0.96, 1.0) * rim * 0.75, 1.0);
}

vec4 transFlashWhite(vec2 uv, float p) {
    float env = pow(sin(p * PI), 2.2);
    vec4 fromCol = texture(iChannelFrom, uv);
    vec4 toCol   = texture(iChannelTo, uv);
    vec4 base = mix(fromCol, toCol, smoothstep(0.42, 0.58, p));
    return vec4(mix(base.rgb, vec3(1.0), clamp(env * 1.15, 0.0, 1.0)), 1.0);
}

vec4 transZoomBlur(vec2 uv, float p) {
    float env = sin(p * PI);
    vec2 dir = (uv - 0.5) * 0.14 * env;
    vec4 accFrom = vec4(0.0);
    vec4 accTo   = vec4(0.0);
    const int TAPS = 8;
    for (int i = 0; i < TAPS; i++) {
        float t = float(i) / float(TAPS - 1);
        vec2 sUv = clamp(uv - dir * t, 0.0, 1.0);
        accFrom += textureLod(iChannelFrom, sUv, 0.0);
        accTo   += textureLod(iChannelTo, sUv, 0.0);
    }
    return mix(accFrom / float(TAPS), accTo / float(TAPS), smoothstep(0.32, 0.68, p));
}

vec4 transPixelate(vec2 uv, float p) {
    float aspect = iResolution.x / max(iResolution.y, 1.0);
    float env = sin(p * PI);
    float blocks = mix(320.0, 14.0, pow(env, 0.85));
    vec2 grid = vec2(blocks * aspect, blocks);
    vec2 pUv = (floor(uv * grid) + 0.5) / grid;
    return mix(texture(iChannelFrom, pUv), texture(iChannelTo, pUv), smoothstep(0.35, 0.65, p));
}

vec4 transRadialWarp(vec2 uv, float p) {
    float aspect = iResolution.x / max(iResolution.y, 1.0);
    float env = sin(p * PI);
    vec2 c = (uv - 0.5) * vec2(aspect, 1.0);
    float r = length(c);
    float twist = env * 4.5 * exp(-r * 1.6);
    vec2 wc = rotate2D(c, twist) * (1.0 - 0.25 * env);
    wc.x /= aspect;
    vec2 wUv = clamp(wc + 0.5, 0.0, 1.0);
    return mix(texture(iChannelFrom, wUv), texture(iChannelTo, wUv), smoothstep(0.28, 0.72, p));
}

vec4 transGlitchTear(vec2 uv, float p) {
    float env = sin(p * PI);
    float row = floor(uv.y * 42.0);
    float n = rand(vec2(row, floor(p * 30.0) + floor(iTime * 20.0)));
    float tear = (n - 0.5) * 0.22 * env * step(0.45, n);
    float chroma = 0.022 * env;

    vec2 uFrom = fract(uv + vec2(tear, 0.0));
    vec2 uTo   = fract(uv - vec2(tear * 0.8, 0.0));

    vec3 cFrom = vec3(
        texture(iChannelFrom, fract(uFrom + vec2(chroma, 0.0))).r,
        texture(iChannelFrom, uFrom).g,
        texture(iChannelFrom, fract(uFrom - vec2(chroma, 0.0))).b
    );
    vec3 cTo = vec3(
        texture(iChannelTo, fract(uTo + vec2(chroma, 0.0))).r,
        texture(iChannelTo, uTo).g,
        texture(iChannelTo, fract(uTo - vec2(chroma, 0.0))).b
    );
    float cut = step(0.5, p + (n - 0.5) * 0.35 * env);
    return vec4(mix(cFrom, cTo, cut), 1.0);
}

vec4 transLumaDissolve(vec2 uv, float p) {
    vec4 fromCol = texture(iChannelFrom, uv);
    vec4 toCol   = texture(iChannelTo, uv);
    float lum = mix(luma(fromCol.rgb), luma(toCol.rgb), 0.5);
    float thresh = mix(-0.15, 1.15, smoothstep(0.0, 1.0, p));
    float mask = smoothstep(thresh + 0.12, thresh - 0.12, 1.0 - lum);
    return mix(fromCol, toCol, mask);
}

vec4 transAnamorphicFlare(vec2 uv, float p) {
    float env = sin(p * PI);
    float sweepX = mix(-0.2, 1.2, smoothstep(0.0, 1.0, p));
    float streak = exp(-abs(uv.y - 0.5) * 34.0) * exp(-abs(uv.x - sweepX) * 2.8) * env;
    float core = exp(-length((uv - vec2(sweepX, 0.5)) * vec2(1.0, 4.0)) * 7.0) * env;
    vec3 flareCol = mix(vec3(0.15, 0.85, 1.0), vec3(1.0, 0.78, 0.35), smoothstep(0.3, 0.7, uv.x));
    vec4 base = mix(texture(iChannelFrom, uv), texture(iChannelTo, uv), smoothstep(0.35, 0.65, p));
    return vec4(base.rgb + flareCol * (streak * 1.3 + core * 1.5), 1.0);
}

vec4 transBurnThrough(vec2 uv, float p) {
    float n = fbm(uv * 5.5 + vec2(1.7, -2.3));
    float edge = mix(-0.2, 1.25, smoothstep(0.0, 1.0, p));
    float mask = smoothstep(edge + 0.08, edge - 0.08, n);
    float ember = smoothstep(0.14, 0.0, abs(n - edge)) * sin(p * PI);
    vec3 burnGlow = mix(vec3(0.95, 0.25, 0.03), vec3(1.0, 0.92, 0.65), pow(ember, 1.5)) * ember * 2.2;
    vec4 base = mix(texture(iChannelFrom, uv), texture(iChannelTo, uv), mask);
    return vec4(base.rgb + burnGlow, 1.0);
}

vec4 transLetterboxSlam(vec2 uv, float p) {
    float env = sin(p * PI);
    float barHeight = env * 0.26;
    float snapY = (p < 0.5 ? -p : (1.0 - p)) * 0.16;
    vec2 sUv = clamp(vec2(uv.x, (uv.y - 0.5) / (1.0 + 0.14 * env) + 0.5 + snapY), 0.0, 1.0);
    vec4 base = mix(texture(iChannelFrom, sUv), texture(iChannelTo, sUv), step(0.5, p));
    float inBars = step(0.5 - barHeight, abs(uv.y - 0.5));
    return vec4(mix(base.rgb, vec3(0.0), inBars), 1.0);
}

vec4 transIrisDiamond(vec2 uv, float p) {
    float aspect = iResolution.x / max(iResolution.y, 1.0);
    vec2 c = rotate2D((uv - 0.5) * vec2(aspect, 1.0), p * PI * 0.75);
    float a = atan(c.y, c.x) + PI;
    float r = TAU / 8.0;
    float octDist = cos(floor(0.5 + a / r) * r - a) * length(c);
    float radius = smoothstep(0.0, 1.0, p) * (0.65 * max(aspect, 1.0));
    float mask = smoothstep(radius + 0.02, radius - 0.02, octDist);
    float bladeEdge = exp(-abs(octDist - radius) * 55.0) * sin(p * PI);
    vec4 base = mix(texture(iChannelFrom, uv), texture(iChannelTo, uv), mask);
    return vec4(base.rgb + vec3(0.85, 0.9, 1.0) * bladeEdge * 0.8, 1.0);
}

vec4 transPullFocus(vec2 uv, float p) {
    float env = sin(p * PI);
    float aspect = iResolution.x / max(iResolution.y, 1.0);
    float radius = env * 0.032;
    vec4 accFrom = vec4(0.0);
    vec4 accTo   = vec4(0.0);
    const int TAPS = 8;
    for (int i = 0; i < TAPS; i++) {
        float ang = (float(i) / float(TAPS)) * TAU;
        vec2 off = vec2(cos(ang) / aspect, sin(ang)) * radius;
        vec2 sUv = clamp(uv + off, 0.0, 1.0);
        accFrom += textureLod(iChannelFrom, sUv, 0.0);
        accTo   += textureLod(iChannelTo, sUv, 0.0);
    }
    return mix(accFrom / float(TAPS), accTo / float(TAPS), smoothstep(0.35, 0.65, p));
}

vec4 transRgbPrism(vec2 uv, float p) {
    float env = sin(p * PI);
    float zoom = 1.0 + 0.18 * env;
    vec2 zUv = (uv - 0.5) / zoom + 0.5;
    vec2 shift = vec2(0.038, 0.012) * env;
    vec3 cFrom = vec3(
        texture(iChannelFrom, clamp(zUv + shift, 0.0, 1.0)).r,
        texture(iChannelFrom, clamp(zUv, 0.0, 1.0)).g,
        texture(iChannelFrom, clamp(zUv - shift, 0.0, 1.0)).b
    );
    vec3 cTo = vec3(
        texture(iChannelTo, clamp(zUv + shift, 0.0, 1.0)).r,
        texture(iChannelTo, clamp(zUv, 0.0, 1.0)).g,
        texture(iChannelTo, clamp(zUv - shift, 0.0, 1.0)).b
    );
    return vec4(mix(cFrom, cTo, smoothstep(0.35, 0.65, p)), 1.0);
}

vec4 transKaleidoFlip(vec2 uv, float p) {
    float aspect = iResolution.x / max(iResolution.y, 1.0);
    float env = sin(p * PI);
    vec2 c = (uv - 0.5) * vec2(aspect, 1.0);
    float r = length(c);
    float a = atan(c.y, c.x) + env * 1.4;
    float sector = TAU / 6.0;
    float folded = abs(mod(a, sector) - sector * 0.5);
    vec2 kUv = vec2(cos(folded), sin(folded)) * r;
    kUv.x /= aspect;
    vec2 targetUv = mix(uv, abs(mod(kUv + 0.5 + 1.0, 2.0) - 1.0), env * 0.85);
    return mix(texture(iChannelFrom, targetUv), texture(iChannelTo, targetUv), smoothstep(0.3, 0.7, p));
}

vec4 transHalftoneDrop(vec2 uv, float p) {
    float aspect = iResolution.x / max(iResolution.y, 1.0);
    vec2 grid = vec2(42.0 * aspect, 42.0);
    vec2 cell = fract(uv * grid) - 0.5;
    vec2 cellId = floor(uv * grid) / grid;
    float sweep = clamp((p * 1.35) - cellId.x * 0.35, 0.0, 1.0);
    float dotR = smoothstep(0.0, 1.0, sweep) * 0.75;
    float mask = smoothstep(dotR + 0.05, dotR - 0.05, length(cell));
    return mix(texture(iChannelFrom, uv), texture(iChannelTo, uv), mask);
}

vec4 transVhsRewind(vec2 uv, float p) {
    float env = sin(p * PI);
    float roll = fract(uv.y + env * 0.35);
    float band = smoothstep(0.09, 0.0, abs(roll - 0.5));
    float jitter = (rand(vec2(floor(uv.y * 200.0), floor(iTime * 60.0))) - 0.5) * 0.08 * env;
    vec2 vUv = vec2(fract(uv.x + band * 0.06 * sin(uv.y * 80.0 + iTime * 40.0) + jitter), roll);
    float snow = rand(uv * iResolution.xy + iTime * 97.0) * band * env * 0.85;
    vec4 base = mix(texture(iChannelFrom, vUv), texture(iChannelTo, vUv), step(0.5, p));
    return vec4(base.rgb + vec3(snow), 1.0);
}

vec4 transCopperBars(vec2 uv, float p) {
    float barPos = fract(uv.y * 6.0 - p * 3.0);
    float barShade = sin(barPos * PI);
    vec3 copperCol = (0.5 + 0.5 * cos(TAU * (vec3(0.0, 0.33, 0.67) + floor(uv.y * 6.0) * 0.14 + p))) * pow(barShade, 0.7);
    float wipe = smoothstep(p + 0.08, p - 0.08, 1.0 - uv.y);
    float curtain = sin(p * PI) * 0.85;
    vec4 base = mix(texture(iChannelFrom, uv), texture(iChannelTo, uv), wipe);
    return vec4(mix(base.rgb, copperCol, curtain * barShade), 1.0);
}

vec4 transCheckerFlip(vec2 uv, float p) {
    vec2 grid = vec2(8.0, 5.0);
    vec2 id = floor(uv * grid);
    vec2 f = fract(uv * grid) - 0.5;
    float delay = (id.x + id.y) / (grid.x + grid.y - 2.0) * 0.45;
    float localP = clamp((p - delay) / 0.55, 0.0, 1.0);
    float scaleX = max(0.02, abs(cos(localP * PI)));
    vec2 tileUv = (id + vec2(f.x / scaleX, f.y) + 0.5) / grid;
    float inTile = step(abs(f.x / scaleX), 0.5);
    vec4 tex = localP < 0.5 ? texture(iChannelFrom, clamp(tileUv, 0.0, 1.0)) : texture(iChannelTo, clamp(tileUv, 0.0, 1.0));
    return vec4(tex.rgb * inTile, 1.0);
}

vec4 transTunnelZoom(vec2 uv, float p) {
    float aspect = iResolution.x / max(iResolution.y, 1.0);
    float env = sin(p * PI);
    vec2 c = (uv - 0.5) * vec2(aspect, 1.0);
    float r = max(length(c), 0.03);
    float a = atan(c.y, c.x);
    vec2 tUv = vec2(fract(a / TAU + p * 0.35), fract(0.32 / r + p * 1.4));
    vec2 sampleUv = mix(uv, tUv, env * 0.85);
    float grid = smoothstep(0.06, 0.0, abs(fract(0.32 / r + p * 1.4) - 0.5)) * env;
    vec4 base = mix(texture(iChannelFrom, sampleUv), texture(iChannelTo, sampleUv), smoothstep(0.35, 0.65, p));
    return vec4(base.rgb + vec3(0.2, 0.85, 1.0) * grid * 0.75, 1.0);
}

vec4 transPlasmaMorph(vec2 uv, float p) {
    float v = sin(uv.x * 10.0 + p * 6.0)
            + sin(uv.y * 10.0 - p * 5.0)
            + sin((uv.x + uv.y) * 8.0 + p * 4.0)
            + sin(length(uv - 0.5) * 14.0 - p * 7.0);
    float norm = v * 0.125 + 0.5;
    float edge = mix(-0.15, 1.15, smoothstep(0.0, 1.0, p));
    float mask = smoothstep(edge + 0.08, edge - 0.08, norm);
    float rim = exp(-abs(norm - edge) * 28.0) * sin(p * PI);
    vec3 iridescence = 0.5 + 0.5 * cos(TAU * (vec3(0.0, 0.33, 0.67) + norm + p));
    vec4 base = mix(texture(iChannelFrom, uv), texture(iChannelTo, uv), mask);
    return vec4(base.rgb + iridescence * rim * 1.1, 1.0);
}

vec4 transBlindsSlats(vec2 uv, float p) {
    float slats = 12.0;
    float coord = fract((uv.x * 0.85 + uv.y * 0.15) * slats);
    float mask = step(coord, smoothstep(0.0, 1.0, p));
    return mix(texture(iChannelFrom, uv), texture(iChannelTo, uv), mask);
}

void main() {
    vec2 uv = vUv;
    vec4 result;

    if (uTransitionType == 1)       result = transSlowShutter(uv, uProgress);
    else if (uTransitionType == 2)  result = transDatamosh(uv, uProgress);
    else if (uTransitionType == 3)  result = transWhipPan(uv, uProgress);
    else if (uTransitionType == 4)  result = transGlitchCut(uv, uProgress);
    else if (uTransitionType == 5)  result = transFilmFlash(uv, uProgress);
    else if (uTransitionType == 7)  result = transWipeH(uv, uProgress);
    else if (uTransitionType == 8)  result = transWipeV(uv, uProgress);
    else if (uTransitionType == 9)  result = transWipeDiag(uv, uProgress);
    else if (uTransitionType == 10) result = transIrisCircle(uv, uProgress);
    else if (uTransitionType == 11) result = transFlashWhite(uv, uProgress);
    else if (uTransitionType == 12) result = transZoomBlur(uv, uProgress);
    else if (uTransitionType == 13) result = transPixelate(uv, uProgress);
    else if (uTransitionType == 14) result = transRadialWarp(uv, uProgress);
    else if (uTransitionType == 15) result = transGlitchTear(uv, uProgress);
    else if (uTransitionType == 16) result = transLumaDissolve(uv, uProgress);
    else if (uTransitionType == 17) result = transAnamorphicFlare(uv, uProgress);
    else if (uTransitionType == 18) result = transBurnThrough(uv, uProgress);
    else if (uTransitionType == 19) result = transLetterboxSlam(uv, uProgress);
    else if (uTransitionType == 20) result = transIrisDiamond(uv, uProgress);
    else if (uTransitionType == 21) result = transPullFocus(uv, uProgress);
    else if (uTransitionType == 22) result = transRgbPrism(uv, uProgress);
    else if (uTransitionType == 23) result = transKaleidoFlip(uv, uProgress);
    else if (uTransitionType == 24) result = transHalftoneDrop(uv, uProgress);
    else if (uTransitionType == 25) result = transVhsRewind(uv, uProgress);
    else if (uTransitionType == 26) result = transCopperBars(uv, uProgress);
    else if (uTransitionType == 27) result = transCheckerFlip(uv, uProgress);
    else if (uTransitionType == 28) result = transTunnelZoom(uv, uProgress);
    else if (uTransitionType == 29) result = transPlasmaMorph(uv, uProgress);
    else if (uTransitionType == 30) result = transBlindsSlats(uv, uProgress);
    else                            result = transFadeSmooth(uv, uProgress);

    gl_FragColor = result;
}
`;

function wrapCustomTransitionShader(glslSource: string): string {
    const header = `
#define HW_PERFORMANCE 1
varying vec2 vUv;
uniform sampler2D iChannelFrom;
uniform sampler2D iChannelTo;
uniform float uProgress;
uniform float iTime;
uniform vec3 iResolution;
uniform sampler2D iAudioData;
`;
    let code = glslSource;
    if (!/uniform\s+sampler2D\s+iChannelFrom\b/.test(code)) {
        code = header + "\n" + code;
    }
    if (/\bvoid\s+mainImage\s*\(/.test(code) && !/\bvoid\s+main\s*\(/.test(code)) {
        code += `
void main() {
    vec4 fragColor = vec4(0.0);
    mainImage(fragColor, vUv * iResolution.xy);
    gl_FragColor = fragColor;
}
`;
    }
    return code;
}

const COMPLETION_STATUS_KHR = 0x91b1;

export class ShaderTransitionPass {
    public rtFrom: WebGLRenderTarget;
    public rtTo: WebGLRenderTarget;

    private builtinMaterial: ShaderMaterial;
    private customMaterial: ShaderMaterial | null = null;
    private sharedUniforms: { [uniform: string]: IUniform };

    private fromScene: Scene;
    private toScene: Scene;
    private fromMesh: Mesh;
    private toMesh: Mesh;
    private lastRandomEffect: TransitionEffect | null = null;
    private randomPool: TransitionEffect[] | null = null;
    private fromCapturedThisTransition = false;

    constructor(width: number, height: number, audioTexture?: Texture) {
        const w = Math.max(1, Math.round(width));
        const h = Math.max(1, Math.round(height));

        const opts = {
            minFilter: LinearFilter,
            magFilter: LinearFilter,
            format: RGBAFormat,
            type: HalfFloatType,
            depthBuffer: false,
            stencilBuffer: false,
        };

        this.rtFrom = new WebGLRenderTarget(w, h, opts);
        this.rtTo = new WebGLRenderTarget(w, h, opts);

        this.sharedUniforms = {
            iChannelFrom: { value: this.rtFrom.texture },
            iChannelTo: { value: this.rtTo.texture },
            uProgress: { value: 0.0 },
            iTime: { value: 0.0 },
            iResolution: { value: new Vector3(w, h, 1.0) },
            iAudioData: { value: audioTexture ?? null },
            uTransitionType: { value: TransitionEffect.FadeSmooth },
        };

        this.builtinMaterial = this.createCheckedMaterial(
            BUILTIN_TRANSITION_FRAGMENT_SHADER,
            "BuiltinTransitionShader"
        );

        const geo = new PlaneGeometry(1, 1);
        this.fromScene = new Scene();
        this.toScene = new Scene();
        this.fromMesh = new Mesh(geo);
        this.toMesh = new Mesh(geo);
        this.fromMesh.frustumCulled = false;
        this.toMesh.frustumCulled = false;
        this.fromScene.add(this.fromMesh);
        this.toScene.add(this.toMesh);
    }

    private createCheckedMaterial(fragmentShader: string, label: string): ShaderMaterial {
        const mat = new ShaderMaterial({
            vertexShader: TRANSITION_VERTEX_SHADER,
            fragmentShader,
            side: DoubleSide,
            depthTest: false,
            depthWrite: false,
            uniforms: this.sharedUniforms,
        });
        mat.name = label;
        return mat;
    }

    public get activeMaterial(): ShaderMaterial {
        if (this.sharedUniforms.uTransitionType.value === TransitionEffect.CustomShader && this.customMaterial) {
            return this.customMaterial;
        }
        return this.builtinMaterial;
    }

    public isTransitionShaderReady(gl: WebGLRenderer): boolean {
        return ShaderTransitionPass.areMaterialsReady(gl, [this.activeMaterial]);
    }

    public get hasCapturedOutgoingFrame(): boolean {
        return this.fromCapturedThisTransition;
    }

    public resetTransitionCapture(): void {
        this.fromCapturedThisTransition = false;
    }

    public setTransitionType(type: TransitionEffect): void {
        this.sharedUniforms.uTransitionType.value = type;
    }

    /** Restrict random picks to these effects (null = all built-ins, [] = Smooth Dissolve only). */
    public setRandomPool(pool: readonly TransitionEffect[] | null): void {
        this.randomPool = pool ? [...pool] : null;
    }

    /** Number of effects the random pick can choose from (an empty pool still yields one: FadeSmooth). */
    public getRandomPoolSize(): number {
        return Math.max(1, (this.randomPool ?? BUILTIN_TRANSITION_EFFECTS).length);
    }

    public pickRandomTransition(): TransitionEffect {
        const source = this.randomPool ?? BUILTIN_TRANSITION_EFFECTS;
        let chosen: TransitionEffect;
        if (source.length === 0) {
            chosen = TransitionEffect.FadeSmooth;
        } else {
            const pool = source.length > 1 ? source.filter((e) => e !== this.lastRandomEffect) : source;
            chosen = pool[Math.floor(Math.random() * pool.length)];
        }
        this.lastRandomEffect = chosen;
        this.setTransitionType(chosen);
        return chosen;
    }

    public captureOutgoingFrame(
        gl: WebGLRenderer,
        camera: Camera,
        viewportWidth: number,
        viewportHeight: number,
        fromMaterial: ShaderMaterial
    ): void {
        const prevTarget = gl.getRenderTarget();
        const fboW = this.rtFrom.width;
        const fboH = this.rtFrom.height;

        if (fromMaterial.uniforms.iTransitionOpacity) {
            fromMaterial.uniforms.iTransitionOpacity.value = 1.0;
        }
        this.fromMesh.scale.set(viewportWidth, viewportHeight, 1);
        fromMaterial.side = DoubleSide;
        this.fromMesh.material = fromMaterial;

        const prevFromRes = fromMaterial.uniforms.iResolution?.value?.clone();
        if (fromMaterial.uniforms.iResolution?.value) {
            fromMaterial.uniforms.iResolution.value.set(fboW, fboH, 1.0);
        }
        gl.setRenderTarget(this.rtFrom);
        gl.clear(true, true, false);
        gl.render(this.fromScene, camera);
        if (prevFromRes && fromMaterial.uniforms.iResolution?.value) {
            fromMaterial.uniforms.iResolution.value.copy(prevFromRes);
        }
        gl.setRenderTarget(prevTarget);
        this.fromCapturedThisTransition = true;
    }

    public static syncVideoTexture(videoTex?: VideoTexture | null, videoEl?: HTMLVideoElement | null): void {
        if (videoTex && videoEl && videoEl.readyState >= 2) {
            videoTex.needsUpdate = true;
        }
    }

    public static areMaterialsReady(gl: WebGLRenderer, materials: (ShaderMaterial | null | undefined)[]): boolean {
        const rawGl = gl.getContext();
        const parallelExt = gl.extensions.get("KHR_parallel_shader_compile");
        if (!parallelExt) return true;

        const props = (gl as any).properties;
        for (const mat of materials) {
            if (!mat) continue;
            const matProps = props?.get(mat);
            if (!matProps) continue;

            const programs: any[] = matProps.programs
                ? Array.from(matProps.programs.values())
                : [matProps.currentProgram || matProps.program].filter(Boolean);

            if (programs.length === 0) {
                continue;
            }

            for (const program of programs) {
                if (!program?.program) continue;
                if (program.vertexShader && rawGl.getShaderParameter(program.vertexShader, COMPLETION_STATUS_KHR) === false) {
                    return false;
                }
                if (program.fragmentShader && rawGl.getShaderParameter(program.fragmentShader, COMPLETION_STATUS_KHR) === false) {
                    return false;
                }
                if (rawGl.getProgramParameter(program.program, COMPLETION_STATUS_KHR) === false) {
                    return false;
                }
            }
        }
        return true;
    }

    public static async precompileShaders(
        gl: WebGLRenderer,
        camera: Camera,
        materials: (ShaderMaterial | null | undefined)[],
        extraPasses?: { scene: Scene; camera: Camera }[],
        isCancelled?: () => boolean,
        label: string = "shader"
    ): Promise<number> {
        const startTime = performance.now();
        const tempGeo = new PlaneGeometry(1, 1);
        const tempScene = new Scene();
        const trackedMaterials: ShaderMaterial[] = [];

        for (const mat of materials) {
            if (!mat) continue;
            trackedMaterials.push(mat);
            const tempMesh = new Mesh(tempGeo, mat);
            tempMesh.frustumCulled = false;
            tempScene.add(tempMesh);
        }

        if (extraPasses) {
            for (const pass of extraPasses) {
                pass.scene.traverse((obj: any) => {
                    if (obj?.material && obj.material.isShaderMaterial) {
                        trackedMaterials.push(obj.material);
                    }
                });
            }
        }

        try {
            const hasCompileAsync = typeof (gl as any).compileAsync === "function";
            const parallelExt = gl.extensions.get("KHR_parallel_shader_compile");
            console.log(
                `[COMPILE][START] "${label}" | programs=${trackedMaterials.length} | compileAsync=${hasCompileAsync} | KHR_parallel=${Boolean(parallelExt)}`
            );

            if (hasCompileAsync) {
                const tasks: Promise<any>[] = [(gl as any).compileAsync(tempScene, camera)];
                if (extraPasses) {
                    for (const pass of extraPasses) {
                        tasks.push((gl as any).compileAsync(pass.scene, pass.camera));
                    }
                }
                await Promise.all(tasks);
            } else {
                gl.compile(tempScene, camera);
                if (extraPasses) {
                    for (const pass of extraPasses) {
                        gl.compile(pass.scene, pass.camera);
                    }
                }
            }

            let polls = 0;
            if (parallelExt && trackedMaterials.length > 0) {
                await new Promise<void>((resolve) => {
                    const maxPolls = 30;
                    const poll = () => {
                        polls++;
                        if (isCancelled?.() || polls >= maxPolls) {
                            resolve();
                            return;
                        }
                        if (ShaderTransitionPass.areMaterialsReady(gl, trackedMaterials)) {
                            resolve();
                        } else {
                            requestAnimationFrame(poll);
                        }
                    };
                    poll();
                });
            }

            const elapsed = performance.now() - startTime;
            console.log(
                `[COMPILE][DONE] "${label}" in ${elapsed.toFixed(1)}ms (polls=${polls}, cancelled=${Boolean(isCancelled?.())})`
            );
            return elapsed;
        } finally {
            tempGeo.dispose();
        }
    }

    public setCustomTransitionShader(glslSource: string): void {
        if (this.customMaterial) {
            this.customMaterial.dispose();
        }
        this.customMaterial = this.createCheckedMaterial(
            wrapCustomTransitionShader(glslSource),
            "CustomTransitionShader"
        );
        this.sharedUniforms.uTransitionType.value = TransitionEffect.CustomShader;
        this.fromCapturedThisTransition = false;
    }

    public resize(width: number, height: number): void {
        const w = Math.max(1, Math.round(width));
        const h = Math.max(1, Math.round(height));
        this.rtFrom.setSize(w, h);
        this.rtTo.setSize(w, h);
        this.sharedUniforms.iResolution.value.set(w, h, 1.0);
    }

    public updateOffscreenTargets(
        gl: WebGLRenderer,
        camera: Camera,
        viewportWidth: number,
        viewportHeight: number,
        toMaterial: ShaderMaterial,
        progress: number,
        time: number,
        audioTexture?: Texture
    ): void {
        if (!this.isTransitionShaderReady(gl)) {
            return;
        }

        const prevTarget = gl.getRenderTarget();
        const fboW = this.rtFrom.width;
        const fboH = this.rtFrom.height;

        if (toMaterial.uniforms.iTransitionOpacity) {
            toMaterial.uniforms.iTransitionOpacity.value = 1.0;
        }
        this.toMesh.scale.set(viewportWidth, viewportHeight, 1);
        toMaterial.side = DoubleSide;
        this.toMesh.material = toMaterial;

        const prevToRes = toMaterial.uniforms.iResolution?.value?.clone();
        if (toMaterial.uniforms.iResolution?.value) {
            toMaterial.uniforms.iResolution.value.set(fboW, fboH, 1.0);
        }
        gl.setRenderTarget(this.rtTo);
        gl.clear(true, true, false);
        gl.render(this.toScene, camera);
        if (prevToRes && toMaterial.uniforms.iResolution?.value) {
            toMaterial.uniforms.iResolution.value.copy(prevToRes);
        }

        gl.setRenderTarget(prevTarget);

        this.sharedUniforms.iChannelFrom.value = this.rtFrom.texture;
        this.sharedUniforms.iChannelTo.value = this.rtTo.texture;
        this.sharedUniforms.uProgress.value = progress;
        this.sharedUniforms.iTime.value = time;
        if (audioTexture) {
            this.sharedUniforms.iAudioData.value = audioTexture;
        }
    }

    public dispose(): void {
        this.rtFrom.dispose();
        this.rtTo.dispose();
        this.builtinMaterial.dispose();
        this.customMaterial?.dispose();
    }
}