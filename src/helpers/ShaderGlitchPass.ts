import {
    WebGLRenderTarget,
    ShaderMaterial,
    LinearFilter,
    RGBAFormat,
    HalfFloatType,
    Vector3,
    DataTexture,
    Texture,
    WebGLRenderer,
    Scene,
    OrthographicCamera,
    PlaneGeometry,
    Mesh,
} from 'three';

export type GlitchLayerSize =
    | 'small'
    | 'medium'
    | 'large'
    | 'xl'
    | 'dathor'
    | 'random'
    | 'tears'
    | 'camera'
    | 'color'
    | 'geometry'
    | 'stage';

export type GlitchModeInfo = {
    id: number;
    name: string;
    category: 'tears' | 'camera' | 'color' | 'geometry' | 'stage';
    minTier: 'small' | 'medium' | 'large' | 'xl' | 'dathor';
};

export const GLITCH_MODES: readonly GlitchModeInfo[] = [
    { id: 0,  name: 'Rotating Square Blocks & Tile Swap',       category: 'tears',    minTier: 'small' },
    { id: 1,  name: 'X/Y Transient Slice Tear',                 category: 'tears',    minTier: 'small' },
    { id: 2,  name: 'Beat-Snap Zoom-Echo & Brackets',           category: 'camera',   minTier: 'small' },
    { id: 3,  name: 'Slit-Scan Wave & Interlaced Field',        category: 'tears',    minTier: 'small' },
    { id: 4,  name: 'Beat Strobe & Anamorphic Streak',          category: 'color',    minTier: 'small' },
    { id: 5,  name: 'Whip-Pan X/Y Inertia Wrap',                category: 'camera',   minTier: 'small' },
    { id: 6,  name: 'Rolling & Tumbling Rotated Tiles',         category: 'camera',   minTier: 'small' },
    { id: 7,  name: 'Block Corrupt & Staircase Slice Shear',    category: 'tears',    minTier: 'small' },
    { id: 8,  name: 'RGBA Chroma Split & Aberration Surge',     category: 'color',    minTier: 'small' },
    { id: 9,  name: 'Color BitCrush & Posterize Quantizer',     category: 'color',    minTier: 'small' },
    { id: 10, name: 'Negative Strobe & Solarize Pulse',         category: 'color',    minTier: 'small' },
    { id: 11, name: 'Radial Iris Shutter & Vortex Twist',       category: 'camera',   minTier: 'small' },
    { id: 12, name: 'VHS Tracking Tear & Head-Switch Jitter',   category: 'tears',    minTier: 'medium' },
    { id: 13, name: 'Notch Mirror-Fold & Slit-Tile Matrix',     category: 'camera',   minTier: 'medium' },
    { id: 14, name: 'Contrast-Adaptive Honeycomb Hex Grid',     category: 'geometry', minTier: 'medium' },
    { id: 15, name: 'Diagonal Vector Scanlines & Laser Hatch',  category: 'geometry', minTier: 'medium' },
    { id: 16, name: 'Morphing Quadtree Subdivision',            category: 'geometry', minTier: 'medium' },
    { id: 17, name: 'Live FFT Multi-Strand Oscilloscope',       category: 'stage',    minTier: 'medium' },
    { id: 18, name: 'Overhead Stage Truss Sweeping Cones',      category: 'stage',    minTier: 'medium' },
    { id: 19, name: 'Echo Trails & Velocity Ghost Persistence', category: 'color',    minTier: 'medium' },
    { id: 20, name: 'Notch Optical-Flow Contour Trace',         category: 'stage',    minTier: 'large' },
    { id: 21, name: 'Perspective Horizon Wire-Grid',            category: 'geometry', minTier: 'large' },
    { id: 22, name: 'Kaleidoscopic Vector Star-Web',            category: 'camera',   minTier: 'large' },
    { id: 23, name: 'Concert Light-Organ Spectrum Columns',     category: 'stage',    minTier: 'large' },
    { id: 24, name: 'Voronoi Crystal Glass Shards',             category: 'geometry', minTier: 'large' },
    { id: 25, name: 'Isometric 60° Cube Lattice',               category: 'geometry', minTier: 'large' },
    { id: 26, name: 'GPU Pixel-Sort Luminance Streak',          category: 'tears',    minTier: 'large' },
    { id: 27, name: 'Datamosh Motion-Blocks & Harmonic Moiré',  category: 'tears',    minTier: 'large' },
    { id: 28, name: 'Liquid Frosted Glass Refraction',          category: 'color',    minTier: 'xl' },
    { id: 29, name: 'RGB LED Dot-Matrix Wall',                  category: 'stage',    minTier: 'xl' },
    { id: 30, name: 'Thermal / Iridescent False-Color LUT',     category: 'color',    minTier: 'xl' },
    { id: 31, name: 'Radial Zoom-Burst God-Rays',               category: 'camera',   minTier: 'xl' },
    { id: 32, name: 'Log-Polar Infinite Wormhole Tunnel',       category: 'camera',   minTier: 'xl' },
    { id: 33, name: 'Slit-Scan Time-Slice Echo',                category: 'tears',    minTier: 'xl' },
    { id: 34, name: 'Cyber HUD Targeting Reticle & Audio Arcs', category: 'geometry', minTier: 'xl' },
    { id: 35, name: 'Beat Shockwave Ripple Ring',               category: 'camera',   minTier: 'xl' },
    { id: 36, name: 'Anamorphic Threshold Neon Bloom',          category: 'color',    minTier: 'xl' },
    { id: 37, name: '3D Perspective Plane Tilt & Flip Matrix',  category: 'camera',   minTier: 'xl' },
    { id: 38, name: 'Freeze-Frame Impact Zoom',                 category: 'camera',   minTier: 'dathor' },
    { id: 39, name: 'Hollywood Hot-Skew & Dutch Roll',          category: 'camera',   minTier: 'dathor' },
    { id: 40, name: 'Bullet-Time Shockwave & Speed-Lines',      category: 'camera',   minTier: 'dathor' },
    { id: 41, name: 'RGB Phosphor Chromatic Echo Trails',       category: 'color',    minTier: 'dathor' },
    { id: 42, name: 'Spiral Vortex Zoom-Trail Smear',           category: 'color',    minTier: 'dathor' },
    { id: 43, name: 'Cinema Scope Letterbox Slam & Pan',        category: 'camera',   minTier: 'dathor' },
    { id: 44, name: 'Action Whip-Zoom & Directional Streak',    category: 'camera',   minTier: 'dathor' },
    { id: 45, name: 'Unreal Lumen Volumetrics & Scan-Grid',     category: 'stage',    minTier: 'dathor' },
    { id: 46, name: 'Hollywood Anamorphic Flare & Bokeh',       category: 'color',    minTier: 'dathor' },
    { id: 47, name: 'Dathor: Unreal Demoscene Overdrive',       category: 'stage',    minTier: 'dathor' },
];

const ALL_MODE_IDS = GLITCH_MODES.map((m) => m.id);

const MODE_POOLS: Record<GlitchLayerSize, readonly number[]> = {
    small:    GLITCH_MODES.filter((m) => m.minTier === 'small').map((m) => m.id),
    medium:   GLITCH_MODES.filter((m) => m.minTier === 'small' || m.minTier === 'medium').map((m) => m.id),
    large:    GLITCH_MODES.filter((m) => m.minTier !== 'xl' && m.minTier !== 'dathor').map((m) => m.id),
    xl:       GLITCH_MODES.filter((m) => m.minTier !== 'dathor').map((m) => m.id),
    dathor:   ALL_MODE_IDS,
    random:   ALL_MODE_IDS,
    tears:    GLITCH_MODES.filter((m) => m.category === 'tears').map((m) => m.id),
    camera:   GLITCH_MODES.filter((m) => m.category === 'camera').map((m) => m.id),
    color:    GLITCH_MODES.filter((m) => m.category === 'color').map((m) => m.id),
    geometry: GLITCH_MODES.filter((m) => m.category === 'geometry').map((m) => m.id),
    stage:    GLITCH_MODES.filter((m) => m.category === 'stage').map((m) => m.id),
};

const GLITCH_VERTEX_SHADER =`
varying vec2 vUv;
void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const ADAPTIVE_48MODE_FRAGMENT_SHADER =`
uniform sampler2D tDiffuse;
uniform sampler2D tPrevFrame;
uniform sampler2D iAudioData;
uniform float iTime;
uniform float iAmplifiedTime;
uniform vec3 iResolution;
uniform int uSizeLevel; // 0 = small, 1 = medium/category, 2 = large, 3 = xl, 4 = dathor
uniform int uPrimaryMode;
uniform int uSecondaryMode;
uniform float uPrimaryMix;
uniform float uSecondaryMix;
uniform float uGlitchActive; // 0.0 = untouched base shader, 1.0 = full glitch burst
uniform float uBeatPulse;
uniform float uBeatStep;
uniform float uStrobeFlash;
uniform float uStrobeMode;
uniform float uMicroGlitch;
uniform float uFeedbackAmount;
uniform float uRandomSeed;
uniform float uIntensity;
varying vec2 vUv;

#define PI 3.14159265359
#define TAU 6.28318530718

// ------------------------------------------------------------------
// HASHES & NOISE
// ------------------------------------------------------------------
float hash11(float p) {
    p = fract(p * 0.1031);
    p *= p + 33.33;
    p *= p + p;
    return fract(p);
}

float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}

vec2 hash22(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.xx + p3.yz) * p3.zy);
}

float noise2D(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
        mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x),
        mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x),
        u.y
    );
}

float fbm2D(vec2 p) {
    float v = 0.0;
    float amp = 0.5;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 3; i++) {
        v += amp * noise2D(p);
        p = rot * p * 2.03 + vec2(17.1, 31.7);
        amp *= 0.5;
    }
    return v;
}

// ------------------------------------------------------------------
// DIRECT FFT SPECTRUM SAMPLERS (512-BIN iAudioData TEXTURE, ROW 0 = v 0.25)
// ------------------------------------------------------------------
float sampleFFTBin(float normFreq) {
    float logFreq = pow(clamp(normFreq, 0.0, 1.0), 1.65);
    return texture2D(iAudioData, vec2(logFreq, 0.25)).r;
}

float sampleFFTTransient(float normFreq) {
    float center = sampleFFTBin(normFreq);
    float left = sampleFFTBin(max(0.0, normFreq - 0.025));
    float right = sampleFFTBin(min(1.0, normFreq + 0.025));
    float localAvg = (left + right) * 0.5;
    return clamp((center - localAvg * 0.86) * 2.2, 0.0, 1.0) * center;
}

float getAudioBand(float startNorm, float endNorm) {
    float sum = 0.0;
    const int SAMPLES = 10;
    for (int i = 0; i < SAMPLES; i++) {
        float t = mix(startNorm, endNorm, float(i) / float(SAMPLES - 1));
        sum += texture2D(iAudioData, vec2(t, 0.25)).r;
    }
    return sum / float(SAMPLES);
}

float getLuma(vec3 c) {
    return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

vec2 getLumaGradient(vec2 uv) {
    vec2 texel = 2.0 / max(iResolution.xy, vec2(1.0));
    float lL = getLuma(texture2D(tDiffuse, uv - vec2(texel.x, 0.0)).rgb);
    float lR = getLuma(texture2D(tDiffuse, uv + vec2(texel.x, 0.0)).rgb);
    float lD = getLuma(texture2D(tDiffuse, uv - vec2(0.0, texel.y)).rgb);
    float lU = getLuma(texture2D(tDiffuse, uv + vec2(0.0, texel.y)).rgb);
    return vec2(lR - lL, lU - lD);
}

vec3 spectrumTint(float phase) {
    return 0.58 + 0.42 * cos(TAU * (vec3(1.0, 1.0, 1.0) * phase + vec3(0.00, 0.26, 0.60)));
}

vec3 thermalPalette(float t) {
    vec3 c0 = vec3(0.06, 0.02, 0.18);
    vec3 c1 = vec3(0.42, 0.05, 0.58);
    vec3 c2 = vec3(0.95, 0.24, 0.18);
    vec3 c3 = vec3(1.00, 0.82, 0.15);
    vec3 c4 = vec3(0.96, 0.99, 1.00);
    t = clamp(t, 0.0, 1.0);
    if (t < 0.25) return mix(c0, c1, t * 4.0);
    if (t < 0.50) return mix(c1, c2, (t - 0.25) * 4.0);
    if (t < 0.75) return mix(c2, c3, (t - 0.50) * 4.0);
    return mix(c3, c4, (t - 0.75) * 4.0);
}

// ------------------------------------------------------------------
// SCENE-COLOR & DARKNESS CONTRAST ANALYZER
// ------------------------------------------------------------------
vec3 getSceneAdaptiveColor(vec3 sceneSample, float phase, out float darknessBoost) {
    float luma = getLuma(sceneSample);
    darknessBoost = mix(1.55, 0.75, smoothstep(0.08, 0.75, luma));

    vec3 invertedHue = vec3(1.0) - clamp(sceneSample, 0.0, 1.0);
    float maxC = max(max(invertedHue.r, invertedHue.g), invertedHue.b);
    float minC = min(min(invertedHue.r, invertedHue.g), invertedHue.b);
    vec3 vividComplement = (maxC - minC > 0.08)
        ? (invertedHue - minC) / max(maxC - minC, 0.001)
        : spectrumTint(phase);

    vec3 spectral = spectrumTint(phase);
    vec3 contrastCol = mix(vividComplement, spectral, 0.42);
    return mix(contrastCol * 1.15 + vec3(0.12), contrastCol * 0.85, smoothstep(0.3, 0.85, luma));
}

vec2 rotate2D(vec2 p, float angle) {
    float s = sin(angle);
    float c = cos(angle);
    return mat2(c, -s, s, c) * p;
}

float crispLine(float coord, float width) {
    float dist = abs(fract(coord + 0.5) - 0.5);
    return smoothstep(width, width * 0.15, dist);
}

vec4 getHexGrid(vec2 p) {
    vec2 r = vec2(1.0, 1.7320508);
    vec2 h = r * 0.5;
    vec2 a = mod(p, r) - h;
    vec2 b = mod(p - h, r) - h;
    vec2 gv = dot(a, a) < dot(b, b) ? a : b;
    vec2 id = p - gv;
    return vec4(gv, id);
}

float hexDist(vec2 p) {
    p = abs(p);
    return max(dot(p, normalize(vec2(1.0, 1.7320508))), p.x);
}

// ------------------------------------------------------------------
// BEAT-SYNCED MODERN CAMERA RIG
// ------------------------------------------------------------------
vec2 applyModernCameraRig(
    vec2 uv,
    float aspect,
    float camScale,
    float beatPulse,
    float beatStep,
    float microGlitch,
    float seed
) {
    float barStep = floor(beatStep * 0.5);
    float subStep = floor(beatStep);

    vec2 snapOffset = (hash22(vec2(barStep, seed)) - 0.5) * 0.045 * camScale;
    vec2 driftOffset = vec2(sin(iTime * 0.6 + seed), cos(iTime * 0.45 + seed)) * 0.012 * camScale;

    float stepZoom = 1.0 + hash11(subStep * 3.7 + seed) * 0.075 * camScale;
    float beatPunchZoom = 1.0 + pow(beatPulse, 1.6) * 0.085 * camScale;
    float totalZoom = stepZoom * beatPunchZoom;

    float snapTilt = (hash11(barStep * 5.3 + seed) - 0.5) * 0.11 * camScale;
    float beatKickTilt = sin(subStep * 2.1) * beatPulse * 0.035 * camScale;
    float rollAngle = snapTilt + beatKickTilt;

    float shakePower = clamp((beatPulse * 0.002 + microGlitch * 0.004) * camScale, 0.0, 0.012);
    vec2 shake = (hash22(vec2(floor(iTime * 50.0), seed)) - 0.5) * shakePower;

    vec2 p = (uv - 0.5) * vec2(aspect, 1.0);
    p = rotate2D(p, rollAngle);
    p /= totalZoom;
    p.x /= aspect;

    vec2 camUv = p + 0.5 + snapOffset + driftOffset + shake;
    return abs(mod(camUv + 1.0, 2.0) - 1.0);
}

// ------------------------------------------------------------------
// FFT SPECTRAL SLICE GLITCHES (ACTIVE DURING GLITCH BURSTS)
// ------------------------------------------------------------------
vec2 applyFFTSpectralSliceGlitch(
    vec2 uv,
    float glitchScale,
    float maxTear,
    float beatStep,
    float seed,
    inout float spectralSpikeOut
) {
    float t = iTime;
    float stepTick = floor(beatStep);

    float bandCount = mix(36.0, 84.0, hash11(stepTick + seed));
    float bandIdx = floor(uv.y * bandCount);
    float binCoord = fract((bandIdx / bandCount) + hash11(stepTick + seed) * 0.4);

    float binAmp = sampleFFTBin(binCoord);
    float binSpike = sampleFFTTransient(binCoord);
    spectralSpikeOut = max(spectralSpikeOut, binSpike);

    if (binSpike > 0.25) {
        float dir = hash11(bandIdx + stepTick * 7.0) > 0.5 ? 1.0 : -1.0;
        float rawTear = dir * pow((binSpike - 0.25) / 0.75, 1.2) * (0.035 + 0.05 * binAmp) * glitchScale;
        uv.x = fract(uv.x + clamp(rawTear, -maxTear, maxTear));
    }

    float highBin = sampleFFTBin(0.68 + fract(uv.y * 9.0) * 0.28);
    if (highBin > 0.45) {
        float micro = (hash12(vec2(floor(uv.y * 140.0), floor(t * 48.0))) - 0.5);
        uv.x = fract(uv.x + clamp(micro * (highBin - 0.45) * 0.035 * glitchScale, -maxTear * 0.45, maxTear * 0.45));
    }

    return uv;
}

// ------------------------------------------------------------------
// 48-MODE MODERN ENGINE (0..47)
// ------------------------------------------------------------------
vec2 evaluateMode48(
    int mode,
    vec2 uv,
    vec2 p,
    float aspect,
    float strength,
    float warpScale,
    float glitchScale,
    float maxTear,
    float beatPulse,
    float beatStep,
    float mids,
    float highs,
    vec3 adaptiveCol,
    float darknessBoost,
    float seed,
    inout vec3 lineLayer,
    inout float crtMatrixAmt,
    inout float datamoshAmt,
    inout float extraStrobe,
    inout float negativePulse,
    inout float bitCrushAmt,
    inout float chromaBoost,
    inout vec2 whipBlurVec,
    inout float radialIrisAmt,
    inout float zoomBlurAmt,
    inout float timeSliceMix,
    inout float thermalMix,
    inout float ledWallAmt,
    inout float neonBloomAmt,
    inout float freezeZoomAmt,
    inout float chromaTrailAmt,
    inout float vortexTrailAmt,
    inout float letterboxAmt
) {
    if (strength <= 0.0001) return uv;

    float t = iTime;
    float ampT = iAmplifiedTime;
    float stepTick = floor(beatStep);
    vec2 outUv = uv;

    float centerClear = smoothstep(0.05, 0.36, length(p));
    float zoneMask = smoothstep(0.24, 0.76, fbm2D(p * 2.1 + vec2(ampT * 0.18, -t * 0.14) + seed));
    vec3 patCol = adaptiveCol * darknessBoost;

    // 0: BEAT-STEPPED ROTATING SQUARE BLOCKS & TILE-SWAP GLITCH
    if (mode == 0) {
        float gridCols = floor(mix(5.0, 10.0, hash11(stepTick * 1.7 + seed)));
        float gridRows = max(3.0, floor(gridCols / max(aspect, 0.6)));
        vec2 gridDim = vec2(gridCols, gridRows);
        vec2 blockId = floor(uv * gridDim);
        vec2 blockLocal = fract(uv * gridDim) - 0.5;

        float blockHash = hash12(blockId + stepTick * 3.1 + seed);
        float blockBin = sampleFFTBin(hash12(blockId + seed));
        float thresh = mix(0.84, 0.48, beatPulse);

        if (blockHash > thresh) {
            float act = smoothstep(thresh, 1.0, blockHash) * max(beatPulse, 0.35);
            float spinDir = hash11(blockHash * 37.0) > 0.5 ? 1.0 : -1.0;
            float angle = clamp(spinDir * (0.18 + 0.42 * blockBin) * warpScale * act, -0.7854, 0.7854);

            vec2 pAsp = vec2(blockLocal.x * aspect, blockLocal.y);
            vec2 rot = rotate2D(pAsp, angle) * (1.0 - 0.10 * act);
            rot.x /= aspect;
            vec2 slide = (hash22(blockId + stepTick) - 0.5) * (maxTear * 0.85) * act;
            outUv = fract((blockId + rot + 0.5) / gridDim + slide);

            float edge = 0.5 - max(abs(blockLocal.x), abs(blockLocal.y));
            lineLayer += patCol * smoothstep(0.04, 0.002, edge) * act * 0.55 * strength;
        }
    }
    // 1: VERTICAL & HORIZONTAL TRANSIENT SLICE TEAR GLITCH
    else if (mode == 1) {
        float snareSpike = sampleFFTTransient(0.28);
        float hatSpike = sampleFFTTransient(0.72);
        float colIdx = floor(uv.x * 26.0);
        float colRnd = hash11(colIdx + stepTick * 11.0);
        if (colRnd > 0.68 && (snareSpike > 0.22 || beatPulse > 0.4)) {
            outUv.y = fract(uv.y + (colRnd - 0.5) * maxTear * 1.15 * max(snareSpike, beatPulse * 0.6));
        }
        float rowIdx = floor(uv.y * 32.0);
        float rowRnd = hash11(rowIdx + stepTick * 17.0);
        if (rowRnd > 0.70 && (hatSpike > 0.22 || beatPulse > 0.4)) {
            outUv.x = fract(uv.x + (rowRnd - 0.5) * maxTear * 1.15 * max(hatSpike, beatPulse * 0.6));
        }
    }
    // 2: BEAT-SNAP CAMERA ZOOM-ECHO & REGISTRATION BRACKETS
    else if (mode == 2) {
        float echoZoom = 1.0 + fract(beatStep * 0.25) * 0.14 * beatPulse * warpScale;
        vec2 zoomUv = (uv - 0.5) / echoZoom + 0.5;
        outUv = mix(uv, zoomUv, 0.55 * beatPulse);

        vec2 box = abs(uv - 0.5);
        float frameBorder = smoothstep(0.004, 0.0008, abs(max(box.x, box.y) - (0.44 - beatPulse * 0.02)));
        float cornerMask = step(0.32, min(box.x, box.y));
        lineLayer += patCol * frameBorder * cornerMask * (0.4 + 0.5 * beatPulse) * strength;
    }
    // 3: SLIT-SCAN WAVE PHASE-SHIFT + INTERLACED FIELD COMB
    else if (mode == 3) {
        float freq = 14.0 + 8.0 * mod(stepTick, 3.0);
        float wave = sin(uv.y * freq + ampT * 4.5 + beatStep);
        float rowParity = mod(floor(uv.y * iResolution.y * 0.25), 2.0) * 2.0 - 1.0;
        outUv.x = fract(uv.x + (wave * 0.014 + rowParity * 0.008 * max(beatPulse, 0.3)) * warpScale);
        crtMatrixAmt = max(crtMatrixAmt, 0.25 * strength);
    }
    // 4: BEAT STROBE ACCENT & ANAMORPHIC LENS STREAK
    else if (mode == 4) {
        extraStrobe = max(extraStrobe, beatPulse * 0.45 * strength);
        float streak = exp(-abs(p.y - sin(t * 0.4) * 0.14) * 28.0) * smoothstep(0.95, 0.0, abs(p.x));
        lineLayer += patCol * streak * (0.28 + 0.45 * beatPulse) * strength;
    }
    // 5: WHIP-PAN SCREEN-X & SCREEN-Y INERTIA WRAP + DIRECTIONAL BLUR
    else if (mode == 5) {
        float whipPhase = pow(beatPulse, 1.8);
        float axisChoice = hash11(stepTick * 2.3 + seed);
        vec2 dir = axisChoice > 0.45
            ? vec2(hash11(stepTick + seed) > 0.5 ? 1.0 : -1.0, 0.0)
            : vec2(0.0, hash11(stepTick + seed * 1.7) > 0.5 ? 1.0 : -1.0);
        float panTravel = (beatStep * 0.35 + whipPhase * 0.42) * warpScale;
        outUv = fract(uv + dir * panTravel);
        whipBlurVec += dir * whipPhase * 0.024 * warpScale * strength;
    }
    // 6: ROLLING & TUMBLING ROTATED TILE CAROUSEL
    else if (mode == 6) {
        float cols = floor(mix(3.0, 6.0, hash11(stepTick * 0.9 + seed)));
        float rows = max(2.0, floor(cols / max(aspect, 0.7)));
        vec2 grid = vec2(cols, rows);
        vec2 cellId = floor(uv * grid);

        float rowDir = mod(cellId.y, 2.0) == 0.0 ? 1.0 : -1.0;
        float rollSlide = rowDir * (ampT * 0.35 + beatPulse * 0.25) * warpScale;
        vec2 shiftedUv = fract(vec2(uv.x + rollSlide / cols, uv.y));
        vec2 newId = floor(shiftedUv * grid);
        vec2 newLocal = fract(shiftedUv * grid) - 0.5;

        float cellRnd = hash12(newId + stepTick + seed);
        float rotAngle = (cellRnd - 0.5) * 0.65 * beatPulse * warpScale;
        vec2 rotLocal = rotate2D(vec2(newLocal.x * aspect, newLocal.y), rotAngle);
        rotLocal.x /= aspect;

        outUv = fract((newId + rotLocal + 0.5) / grid);
        float border = smoothstep(0.03, 0.002, 0.5 - max(abs(newLocal.x), abs(newLocal.y)));
        lineLayer += patCol * border * (0.25 + 0.45 * beatPulse) * strength;
    }
    // 7: BLOCK CORRUPT & STAIRCASE SLICE SHEAR
    else if (mode == 7) {
        vec2 macroGrid = vec2(12.0, 7.0);
        vec2 mId = floor(uv * macroGrid);
        float corruptHash = hash12(mId + floor(t * 14.0) + seed);
        if (corruptHash > mix(0.86, 0.58, beatPulse)) {
            vec2 corruptShift = (hash22(mId + stepTick) - 0.5) * maxTear * 1.4;
            outUv = fract(uv + corruptShift);
        }
        float steps = 10.0 + 6.0 * mod(stepTick, 3.0);
        float stairX = floor(uv.y * steps) / steps;
        float stairY = floor(uv.x * steps) / steps;
        float shearAmt = sin(stairX * TAU + stepTick) * maxTear * 0.55 * max(beatPulse, 0.3);
        float shearAmtY = cos(stairY * TAU - stepTick) * maxTear * 0.35 * beatPulse;
        outUv = fract(outUv + vec2(shearAmt, shearAmtY));
    }
    // 8: RGBA CHROMA SPLIT & CHROMATIC ABERRATION SURGE
    else if (mode == 8) {
        chromaBoost = max(chromaBoost, (1.8 + 2.4 * beatPulse) * strength);
        float splitBand = smoothstep(0.65, 0.98, sin(uv.y * 18.0 + ampT * 5.0));
        outUv.x = fract(outUv.x + splitBand * 0.012 * beatPulse * warpScale);
    }
    // 9: COLOR BITCRUSH & POSTERIZE QUANTIZER
    else if (mode == 9) {
        bitCrushAmt = max(bitCrushAmt, (0.45 + 0.55 * max(beatPulse, mids)) * strength);
        float pxScale = mix(220.0, 96.0, beatPulse * strength);
        vec2 snapped = floor(uv * vec2(pxScale * aspect, pxScale)) / vec2(pxScale * aspect, pxScale);
        outUv = mix(uv, snapped, 0.35 * beatPulse * strength);
    }
    // 10: NEGATIVE STROBE & SOLARIZE INVERSION PULSE
    else if (mode == 10) {
        negativePulse = max(negativePulse, pow(beatPulse, 1.4) * 0.88 * strength);
        float flashWave = smoothstep(0.75, 1.0, sin(uv.y * 6.0 - ampT * 8.0)) * beatPulse;
        negativePulse = max(negativePulse, flashWave * 0.65 * strength);
    }
    // 11: RADIAL IRIS / SHUTTER APERTURE & NOTCH VORTEX TWIST
    else if (mode == 11) {
        float r = length(p);
        float twistAngle = exp(-r * 3.2) * sin(ampT * 1.8 + stepTick) * 0.55 * max(beatPulse, 0.25) * warpScale;
        vec2 twisted = rotate2D(p, twistAngle);
        twisted.x /= aspect;
        outUv = clamp(twisted + 0.5, 0.001, 0.999);

        radialIrisAmt = max(radialIrisAmt, (0.45 + 0.55 * (1.0 - beatPulse)) * strength);
        float irisRadius = mix(0.28, 0.58, beatPulse);
        float ring = smoothstep(0.012, 0.0015, abs(r - irisRadius));
        lineLayer += patCol * ring * (0.45 + 0.45 * beatPulse) * strength;
    }
    // 12: VHS TRACKING TEAR & HEAD-SWITCH JITTER
    else if (mode == 12) {
        float bandPos = fract(0.15 + ampT * 0.22 + hash11(stepTick) * 0.3);
        float bandDist = abs(uv.y - bandPos);
        float trackingBand = smoothstep(0.08, 0.0, bandDist);
        float staticNoise = (hash12(vec2(floor(uv.y * 240.0), floor(t * 60.0))) - 0.5);
        outUv.x = fract(uv.x + trackingBand * (0.045 * sin(uv.y * 90.0 + t * 40.0) + staticNoise * 0.05) * glitchScale);
        if (uv.y < 0.06) {
            outUv.x = fract(uv.x + (0.06 - uv.y) * 0.45 * sin(t * 50.0) * glitchScale);
        }
        lineLayer += vec3(0.85, 0.92, 1.0) * trackingBand * abs(staticNoise) * 0.65 * strength;
        chromaBoost = max(chromaBoost, trackingBand * 2.0 * strength);
    }
    // 13: NOTCH MIRROR-FOLD & SLIT-TILE KALEIDO MATRIX
    else if (mode == 13) {
        float tiles = 2.0 + mod(stepTick, 2.0);
        vec2 mUv = abs(fract(uv * tiles) - 0.5) * 2.0;
        outUv = mix(uv, mUv, clamp((0.35 + 0.50 * beatPulse) * strength, 0.0, 0.85));
        vec2 seam = abs(fract(uv * tiles) - 0.5);
        float seamLine = smoothstep(0.008, 0.001, min(seam.x, seam.y));
        lineLayer += patCol * seamLine * (0.35 + 0.45 * beatPulse) * strength;
    }
    // 14: CONTRAST-ADAPTIVE HONEYCOMB HEXAGONAL PATTERN
    else if (mode == 14) {
        float density = 6.5 + 3.0 * sin(t * 0.35 + seed);
        float rot = ampT * 0.15 + sin(t * 0.25) * 0.2;
        vec2 hexP = rotate2D(p, rot) * density + vec2(ampT * 0.2, cos(t * 0.3) * 0.3);
        vec4 hex = getHexGrid(hexP);
        vec2 gv = hex.xy;
        vec2 id = hex.zw;

        float rnd = hash12(id + seed);
        float cellBin = sampleFFTBin(rnd);
        outUv = clamp(uv + gv * (0.010 + 0.016 * cellBin) * warpScale * zoneMask, 0.001, 0.999);

        float d = hexDist(gv);
        float border = smoothstep(0.455, 0.498, d);
        float innerGlow = smoothstep(0.35, 0.50, d) * 0.22 * cellBin;
        lineLayer += patCol * (border * (0.38 + 0.45 * cellBin) + innerGlow) * zoneMask * strength;
    }
    // 15: BEAT-SYNCED DIAGONAL VECTOR SCANLINES & CROSS-HATCH LASER GRID
    else if (mode == 15) {
        float angle = (mod(stepTick, 4.0) - 1.5) * 0.38 + sin(t * 0.3) * 0.15;
        vec2 rotP = rotate2D(p, angle);
        float density = 10.0 + 4.0 * mod(stepTick, 3.0);
        float scroll = ampT * 1.4 + beatStep * 0.35;

        float lineA = crispLine(rotP.x * density + scroll, 0.035 + 0.025 * beatPulse);
        float lineB = crispLine(rotP.y * (density * 0.5) - scroll * 0.7, 0.025);
        float gridLines = max(lineA, lineB * 0.65);

        outUv = clamp(uv + vec2(lineA * 0.008 * beatPulse * warpScale, 0.0), 0.001, 0.999);
        lineLayer += patCol * gridLines * (0.34 + 0.45 * beatPulse + 0.25 * highs) * strength;
    }
    // 16: MORPHING QUADTREE SQUARE SUBDIVISION PATTERN
    else if (mode == 16) {
        vec2 drift = vec2(ampT * 0.14, sin(t * 0.32 + seed) * 0.16);
        vec2 cellUv = fract(uv + drift);
        vec2 cellId = floor(uv + drift);
        float scale = 1.0;

        for (int level = 0; level < 3; level++) {
            vec2 id = floor(cellUv * 2.0);
            float n = hash12(id + cellId * 7.0 + seed + float(level) * 19.0);
            float fftCell = sampleFFTBin(n);
            if (fftCell > 0.44 - float(level) * 0.06) {
                cellId = cellId * 2.0 + id;
                cellUv = fract(cellUv * 2.0);
                scale *= 2.0;
            } else {
                break;
            }
        }
        float cellAudio = sampleFFTBin(hash12(cellId + seed));
        vec2 cellPulse = (cellUv - 0.5) * cellAudio * (0.012 + 0.016 * beatPulse) * warpScale * zoneMask;
        outUv = clamp(uv + cellPulse, 0.001, 0.999);

        float edge = min(min(cellUv.x, 1.0 - cellUv.x), min(cellUv.y, 1.0 - cellUv.y));
        float line = smoothstep(0.022 * scale * 0.35, 0.001, edge);
        lineLayer += patCol * line * (0.28 + 0.52 * cellAudio) * zoneMask * strength;
    }
    // 17: LIVE FFT OSCILLOSCOPE / MULTI-STRAND VECTOR WAVEFORM LINES
    else if (mode == 17) {
        float binAtX = sampleFFTBin(uv.x);
        float transientAtX = sampleFFTTransient(uv.x);

        vec3 waveAccum = vec3(0.0);
        for (int i = 0; i < 4; i++) {
            float fi = float(i);
            float baseY = 0.2 + fi * 0.2;
            float waveOffset = (binAtX - 0.35) * (0.14 + 0.08 * beatPulse) * sin(uv.x * (8.0 + fi * 3.0) + ampT * 2.5 + fi);
            float dist = abs(uv.y - (baseY + waveOffset));
            float strand = smoothstep(0.006, 0.0008, dist) + exp(-dist * 90.0) * 0.25;
            waveAccum += patCol * strand;
        }
        outUv.x = fract(uv.x + transientAtX * 0.025 * warpScale);
        lineLayer += waveAccum * (0.38 + 0.45 * mids) * strength;
    }
    // 18: OVERHEAD STAGE TRUSS SWEEPING CONE LIGHTS
    else if (mode == 18) {
        vec3 beamAccum = vec3(0.0);
        float fft0 = sampleFFTBin(0.05);
        float fft1 = sampleFFTBin(0.26);
        float fft2 = sampleFFTBin(0.52);
        float fft3 = sampleFFTBin(0.76);

        for (int b = 0; b < 4; b++) {
            float fb = float(b);
            float audioDrive = (b == 0) ? fft0 : ((b == 1) ? fft1 : ((b == 2) ? fft2 : fft3));
            vec2 apex = vec2((fb - 1.5) * 0.42 * aspect, 0.52);
            float sweepAngle = sin(ampT * (0.75 + fb * 0.15) + fb * 1.3 + seed) * 0.65 - PI * 0.5;
            vec2 dir = vec2(cos(sweepAngle), sin(sweepAngle));

            vec2 rel = p - apex;
            float along = max(dot(rel, dir), 0.0);
            float perp = abs(rel.x * (-dir.y) + rel.y * dir.x);
            float coneHalfWidth = 0.012 + along * (0.09 + 0.06 * audioDrive);

            float cone = smoothstep(coneHalfWidth, coneHalfWidth * 0.15, perp) * exp(-along * 1.15);
            float edgeLine = smoothstep(0.008, 0.001, abs(perp - coneHalfWidth * 0.92)) * exp(-along * 1.2) * 0.6;
            beamAccum += patCol * (cone * 0.55 + edgeLine) * (0.3 + 0.85 * audioDrive);
        }
        lineLayer += beamAccum * (0.35 + 0.35 * highs) * strength;
    }
    // 19: ECHO TRAILS & VELOCITY GHOST PERSISTENCE
    else if (mode == 19) {
        datamoshAmt = max(datamoshAmt, (0.55 + 0.42 * beatPulse) * strength);
        vec2 ghostShift = vec2(cos(ampT * 1.3), sin(ampT * 1.1)) * 0.008 * beatPulse * warpScale;
        outUv = clamp(uv + ghostShift, 0.001, 0.999);
    }
    // 20: NOTCH OPTICAL-FLOW MOVING CONTOUR LINES & EDGE TRACE
    else if (mode == 20) {
        vec2 grad = getLumaGradient(uv);
        vec2 swirl = vec2(-grad.y, grad.x);
        float fftLocal = sampleFFTBin(uv.x);
        outUv = clamp(uv + swirl * (0.035 + 0.05 * fftLocal) * warpScale * zoneMask, 0.001, 0.999);

        float edgeMag = length(grad);
        float contour = crispLine(edgeMag * 18.0 - ampT * 1.6, 0.08);
        float rim = smoothstep(0.05, 0.26, edgeMag);
        lineLayer += patCol * (rim * 0.35 + contour * rim * 0.55) * (0.4 + 0.6 * fftLocal) * zoneMask * strength;
    }
    // 21: FAST-SCROLLING PERSPECTIVE HORIZON WIRE-GRID
    else if (mode == 21) {
        float roll = sin(t * 0.35 + seed) * 0.12;
        vec2 rp = rotate2D(p, roll);
        float dy = rp.y;
        float mask = smoothstep(0.06, 0.28, abs(dy));
        float z = 0.28 / max(abs(dy), 0.05);
        float gx = rp.x * z + sin(ampT * 0.4) * 1.4;
        float gz = z + ampT * 2.6 + beatStep * 0.2;

        float wire = max(crispLine(gx, 0.045), crispLine(gz, 0.045)) * exp(-z * 0.22) * mask;
        lineLayer += patCol * wire * (0.35 + 0.45 * mids + 0.3 * beatPulse) * strength;
    }
    // 22: KALEIDOSCOPIC ROTATING VECTOR LINE-WEB & POLAR STAR PATTERN
    else if (mode == 22) {
        float segments = 6.0 + 2.0 * mod(stepTick, 4.0);
        float r = length(p);
        float a = atan(p.y, p.x) + ampT * 0.28 + stepTick * 0.2;
        float sector = TAU / segments;
        float foldedA = abs(mod(a, sector) - sector * 0.5);

        float fftRing = sampleFFTBin(clamp(r * 0.85, 0.0, 1.0));
        vec2 kaleidoUv = vec2(cos(foldedA), sin(foldedA)) * r;
        kaleidoUv.x /= aspect;
        outUv = mix(uv, fract(kaleidoUv + 0.5), clamp((0.08 + 0.12 * fftRing) * warpScale * zoneMask * centerClear, 0.0, 0.28));

        float starPattern = sin(foldedA * segments * 2.0 + r * 14.0 - ampT * 2.4);
        float starLines = crispLine(starPattern * 1.5, 0.06);
        lineLayer += patCol * starLines * zoneMask * centerClear * (0.35 + 0.55 * fftRing) * strength;
    }
    // 23: CONCERT BACKGROUND LIGHT-ORGAN / FLASHING SPECTRUM COLUMNS
    else if (mode == 23) {
        float numCols = 28.0;
        float colIdx = floor(uv.x * numCols);
        float colLocalX = fract(uv.x * numCols) - 0.5;
        float normCol = (colIdx + 0.5) / numCols;

        float symFreq = abs(normCol * 2.0 - 1.0);
        float binEnergy = sampleFFTBin(symFreq * 0.92);
        float binSpike = sampleFFTTransient(symFreq * 0.92);

        float numRows = 20.0;
        float rowIdx = floor(uv.y * numRows);
        float rowLocalY = fract(uv.y * numRows) - 0.5;
        float normRow = (rowIdx + 0.5) / numRows;

        float barHeight = clamp(binEnergy * 1.15 + binSpike * 0.25, 0.04, 0.98);
        float litMask = smoothstep(barHeight + 0.04, barHeight - 0.04, normRow);
        float peakCap = smoothstep(0.04, 0.0, abs(normRow - min(0.96, barHeight + 0.05))) * (0.45 + 0.55 * binSpike);

        float cellBox = smoothstep(0.45, 0.22, abs(colLocalX)) * smoothstep(0.42, 0.18, abs(rowLocalY));
        vec3 organCol = mix(patCol, vec3(1.0, 0.94, 0.88), binSpike * 0.45);
        float backdropMask = smoothstep(0.08, 0.55, length(p * vec2(0.65, 1.0)));

        lineLayer += organCol * cellBox * (litMask * 0.50 + peakCap) * backdropMask * (0.65 + 0.45 * binSpike) * 0.42 * strength;
    }
    // 24: LOCALIZED VORONOI CRYSTAL GLASS SHARDS
    else if (mode == 24) {
        vec2 warpedP = p * (3.2 + sin(t * 0.3 + seed)) + vec2(fbm2D(p * 2.0 + t * 0.2) * 0.85);
        vec2 n = floor(warpedP);
        vec2 f = fract(warpedP);
        float d1 = 8.0, d2 = 8.0;
        vec2 bestId = n;

        for (int j = -1; j <= 1; j++) {
            for (int i = -1; i <= 1; i++) {
                vec2 g = vec2(float(i), float(j));
                vec2 o = 0.15 + 0.7 * (0.5 + 0.5 * sin(ampT * 1.1 + TAU * hash22(n + g + seed)));
                vec2 rVec = g + o - f;
                float d = dot(rVec, rVec);
                if (d < d1) { d2 = d1; d1 = d; bestId = n + g; }
                else if (d < d2) { d2 = d; }
            }
        }
        float shardEnergy = sampleFFTBin(hash12(bestId + seed));
        float edgeDist = sqrt(d2) - sqrt(d1);
        float crystalEdge = smoothstep(0.05, 0.0, edgeDist) * 0.45 + exp(-edgeDist * 11.0) * 0.28;
        outUv = clamp(uv + (hash22(bestId) - 0.5) * (0.022 * shardEnergy) * warpScale * zoneMask, 0.001, 0.999);
        lineLayer += patCol * crystalEdge * zoneMask * (0.3 + 0.6 * shardEnergy) * strength;
    }
    // 25: ISOMETRIC 60-DEGREE RHOMBUS / CUBE LATTICE TESSELLATION
    else if (mode == 25) {
        float rot = sin(t * 0.28 + seed) * 0.25 + ampT * 0.10;
        vec2 rp = rotate2D(p, rot) * (5.5 + 1.5 * cos(t * 0.4));
        vec2 iso = vec2(rp.x - rp.y * 0.57735, rp.y * 1.1547);
        vec2 id = floor(iso);
        vec2 f = fract(iso);

        float cellBin = sampleFFTBin(hash12(id + seed));
        outUv = clamp(uv + (f - 0.5) * (0.012 + 0.016 * cellBin) * warpScale * zoneMask, 0.001, 0.999);

        float edge = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
        float diag = abs(f.x - f.y);
        float wire = smoothstep(0.038, 0.004, min(edge, diag));
        lineLayer += patCol * wire * (0.30 + 0.45 * cellBin) * zoneMask * strength;
    }
    // 26: REAL-TIME GPU PIXEL-SORT / LUMINANCE STREAK GLITCH
    else if (mode == 26) {
        float luma = getLuma(texture2D(tDiffuse, uv).rgb);
        float thresh = 0.42 + 0.20 * sin(t * 1.7);
        if (luma > thresh) {
            float pull = clamp((luma - thresh) * (0.05 + 0.08 * max(beatPulse, 0.35)) * glitchScale, 0.0, maxTear);
            if (mod(stepTick, 2.0) < 0.5) outUv.y = fract(uv.y - pull);
            else outUv.x = fract(uv.x + pull);
        }
    }
    // 27: DATAMOSH P-FRAME MOTION-BLOCK ADVECTION + HARMONIC MOIRÉ
    else if (mode == 27) {
        vec2 blockId = floor(uv * vec2(16.0, 9.0));
        float blockTransient = sampleFFTTransient(hash12(blockId + seed));
        if (blockTransient > 0.24) {
            vec2 mVec = (hash22(blockId + stepTick) - 0.5) * (0.07 * blockTransient) * glitchScale;
            outUv = fract(uv + clamp(mVec, vec2(-maxTear), vec2(maxTear)));
        }
        datamoshAmt = max(datamoshAmt, (0.32 + 0.38 * blockTransient) * strength);

        vec2 c1 = vec2(sin(ampT * 0.8 + seed), cos(ampT * 0.65)) * 0.35;
        vec2 c2 = vec2(cos(ampT * 0.72 - seed), sin(ampT * 0.9)) * 0.35;
        float moire = sin(length(p - c1) * 34.0 - ampT * 3.5) * sin(length(p - c2) * 34.0 + ampT * 3.0);
        float ringGlow = smoothstep(0.62, 0.98, abs(moire));
        lineLayer += patCol * ringGlow * (0.28 + 0.35 * mids) * zoneMask * strength;
    }
    // 28: LIQUID FROSTED GLASS REFRACTION RIPPLE
    else if (mode == 28) {
        vec2 nCoord = p * 14.0 + vec2(ampT * 0.9, -ampT * 0.7) + seed;
        vec2 refractOff = vec2(
            noise2D(nCoord) - 0.5,
            noise2D(nCoord + vec2(37.2, 91.4)) - 0.5
        ) * (0.022 + 0.028 * beatPulse) * warpScale;
        outUv = clamp(uv + refractOff, 0.001, 0.999);
        float caustic = pow(abs(sin(refractOff.x * 160.0 + refractOff.y * 140.0)), 4.0);
        lineLayer += patCol * caustic * 0.32 * (0.4 + 0.6 * highs) * strength;
    }
    // 29: RGB LED DOT-MATRIX WALL
    else if (mode == 29) {
        ledWallAmt = max(ledWallAmt, (0.55 + 0.45 * beatPulse) * strength);
        float cells = mix(64.0, 38.0, beatPulse * strength);
        vec2 grid = vec2(cells * aspect, cells);
        outUv = (floor(uv * grid) + 0.5) / grid;
    }
    // 30: THERMAL / IRIDESCENT FALSE-COLOR LUT
    else if (mode == 30) {
        thermalMix = max(thermalMix, (0.42 + 0.50 * max(beatPulse, mids)) * strength);
    }
    // 31: RADIAL ZOOM-BURST GOD-RAYS
    else if (mode == 31) {
        zoomBlurAmt = max(zoomBlurAmt, (0.35 + 0.65 * beatPulse) * strength);
        float zoomPull = 1.0 + 0.045 * beatPulse * warpScale;
        outUv = clamp((uv - 0.5) / zoomPull + 0.5, 0.001, 0.999);
    }
    // 32: LOG-POLAR INFINITE WORMHOLE TUNNEL
    else if (mode == 32) {
        float r = max(length(p), 0.04);
        float a = atan(p.y, p.x);
        vec2 tunnelUv = vec2(
            fract(a / TAU + ampT * 0.08 + stepTick * 0.125),
            fract(0.35 / r + ampT * 0.38)
        );
        outUv = mix(uv, tunnelUv, clamp((0.25 + 0.45 * beatPulse) * strength * centerClear, 0.0, 0.72));
        float ring = crispLine(0.35 / r + ampT * 0.38, 0.04);
        lineLayer += patCol * ring * centerClear * (0.3 + 0.5 * beatPulse) * strength;
    }
    // 33: SLIT-SCAN TIME-SLICE ECHO
    else if (mode == 33) {
        timeSliceMix = max(timeSliceMix, (0.45 + 0.50 * max(beatPulse, mids)) * strength);
        float sliceWave = sin(uv.y * 22.0 + ampT * 3.0) * 0.01 * warpScale;
        outUv.x = fract(uv.x + sliceWave);
    }
    // 34: CYBER HUD TARGETING RETICLE & AUDIO ARCS
    else if (mode == 34) {
        float r = length(p);
        float a = atan(p.y, p.x);
        float ring1 = smoothstep(0.005, 0.0008, abs(r - (0.24 + 0.04 * beatPulse)));
        float ring2 = smoothstep(0.004, 0.0008, abs(r - 0.38)) * step(0.0, sin(a * 6.0 + ampT * 2.5));
        float ticks = smoothstep(0.018, 0.0, abs(r - 0.31)) * crispLine((a / TAU) * 32.0 + stepTick * 0.25, 0.06);
        float crossX = smoothstep(0.003, 0.0005, abs(p.y)) * smoothstep(0.08, 0.02, abs(abs(p.x) - 0.16));
        float crossY = smoothstep(0.003, 0.0005, abs(p.x)) * smoothstep(0.08, 0.02, abs(abs(p.y) - 0.16));
        float hud = max(max(ring1, ring2), max(ticks, max(crossX, crossY)));
        lineLayer += patCol * hud * (0.45 + 0.55 * beatPulse) * strength;
    }
    // 35: BEAT SHOCKWAVE RIPPLE RING
    else if (mode == 35) {
        float waveRadius = fract(ampT * 0.65 + beatStep * 0.25) * 0.85;
        float distToRing = length(p) - waveRadius;
        float ringEnv = exp(-abs(distToRing) * 26.0) * (1.0 - waveRadius);
        vec2 pushDir = normalize(p + vec2(0.0001));
        outUv = clamp(uv - pushDir * ringEnv * 0.045 * warpScale, 0.001, 0.999);
        lineLayer += patCol * ringEnv * (0.65 + 0.55 * beatPulse) * strength;
        chromaBoost = max(chromaBoost, (1.0 + ringEnv * 3.0) * strength);
    }
    // 36: ANAMORPHIC THRESHOLD NEON BLOOM
    else if (mode == 36) {
        neonBloomAmt = max(neonBloomAmt, (0.45 + 0.55 * max(beatPulse, highs)) * strength);
    }
    // 37: 3D PERSPECTIVE PLANE TILT & FLIP MATRIX
    else if (mode == 37) {
        float yaw = sin(ampT * 0.7 + stepTick * 0.6) * 0.45 * warpScale;
        float pitch = cos(ampT * 0.55 - stepTick * 0.4) * 0.35 * warpScale;
        float z = max(0.45, 1.0 + p.x * yaw + p.y * pitch);
        vec2 persp = p / z;
        persp.x /= aspect;
        outUv = abs(mod(persp + 0.5 + 1.0, 2.0) - 1.0);
        float border = smoothstep(0.012, 0.001, 0.5 - max(abs(persp.x), abs(persp.y)));
        lineLayer += patCol * border * (0.35 + 0.45 * beatPulse) * strength;
    }

    // ==================================================================
    // TIER 5: MODES 38..47 (DATHOR / HOLLYWOOD / ACTION / UNREAL ENGINE)
    // ==================================================================

    // 38: FREEZE-FRAME IMPACT ZOOM (SNAPPY VIDEO FREEZE + PUNCH ZOOM)
    else if (mode == 38) {
        float punch = 1.0 + pow(beatPulse, 0.7) * 0.42 * warpScale;
        vec2 focus = (hash22(vec2(stepTick, seed)) - 0.5) * 0.16;
        outUv = clamp((uv - 0.5 - focus) / punch + 0.5 + focus, 0.001, 0.999);
        freezeZoomAmt = max(freezeZoomAmt, (0.72 + 0.28 * beatPulse) * strength);
        zoomBlurAmt = max(zoomBlurAmt, 0.45 * beatPulse * strength);

        float impactRing = smoothstep(0.018, 0.002, abs(length(p - focus * vec2(aspect, 1.0)) - (0.18 + beatPulse * 0.32)));
        lineLayer += patCol * impactRing * beatPulse * 0.75 * strength;
    }
    // 39: HOLLYWOOD HOT-SKEW & DUTCH ROLL
    else if (mode == 39) {
        float dirSign = mod(stepTick, 2.0) == 0.0 ? 1.0 : -1.0;
        float skewX = dirSign * (0.28 + 0.22 * beatPulse) * warpScale;
        float skewY = -dirSign * (0.12 + 0.14 * beatPulse) * warpScale;
        float dutchAngle = dirSign * (0.14 + 0.12 * beatPulse) * warpScale;

        vec2 sp = rotate2D(p, dutchAngle);
        sp = vec2(sp.x + sp.y * skewX, sp.y + sp.x * skewY) / (1.0 + 0.18 * beatPulse);
        sp.x /= aspect;
        outUv = abs(mod(sp + 0.5 + 1.0, 2.0) - 1.0);

        float slash = crispLine(sp.x * 4.0 + sp.y * 2.0 + ampT * 2.0, 0.022);
        lineLayer += patCol * slash * (0.30 + 0.45 * beatPulse) * strength;
        chromaBoost = max(chromaBoost, (1.6 + 1.8 * beatPulse) * strength);
    }
    // 40: BULLET-TIME SHOCKWAVE & ACTION SPEED-LINES
    else if (mode == 40) {
        float r = length(p);
        float a = atan(p.y, p.x);
        // Slow-motion core lens magnification + outer radial stretch
        float bulletWarp = mix(0.76, 1.18, smoothstep(0.12, 0.58, r));
        vec2 btP = p * mix(1.0, bulletWarp, (0.45 + 0.45 * beatPulse) * warpScale);
        btP.x /= aspect;
        outUv = clamp(btP + 0.5, 0.001, 0.999);

        // High-speed radial action lines around the perimeter
        float rayHash = hash11(floor((a / TAU + 0.5) * 96.0) + stepTick * 3.0);
        float streakMask = smoothstep(0.26, 0.62, r) * step(0.62, rayHash);
        float rayLine = crispLine((a / TAU) * 96.0, 0.14) * streakMask;
        lineLayer += mix(patCol, vec3(1.0), 0.45) * rayLine * (0.45 + 0.55 * beatPulse) * strength;
        zoomBlurAmt = max(zoomBlurAmt, 0.50 * strength);
    }
    // 41: RGB PHOSPHOR CHROMATIC ECHO TRAILS
    else if (mode == 41) {
        chromaTrailAmt = max(chromaTrailAmt, (0.65 + 0.35 * beatPulse) * strength);
        vec2 drift = vec2(cos(ampT * 1.5), sin(ampT * 1.2)) * 0.012 * warpScale;
        outUv = clamp(uv + drift, 0.001, 0.999);
    }
    // 42: SPIRAL VORTEX ZOOM-TRAIL SMEAR
    else if (mode == 42) {
        vortexTrailAmt = max(vortexTrailAmt, (0.65 + 0.35 * beatPulse) * strength);
        float spin = 0.045 * (mod(stepTick, 2.0) == 0.0 ? 1.0 : -1.0) * warpScale;
        vec2 rotP = rotate2D(p, spin) * (1.0 - 0.025 * beatPulse);
        rotP.x /= aspect;
        outUv = clamp(rotP + 0.5, 0.001, 0.999);
    }
    // 43: CINEMA SCOPE LETTERBOX SLAM & VERTICAL ACTION PAN
    else if (mode == 43) {
        letterboxAmt = max(letterboxAmt, (0.65 + 0.35 * beatPulse) * strength);
        float panY = sin(ampT * 2.2 + stepTick) * 0.08 * beatPulse * warpScale;
        float zoom = 1.0 + 0.12 * beatPulse * warpScale;
        outUv = clamp((uv - 0.5) / zoom + 0.5 + vec2(0.0, panY), 0.001, 0.999);
        float barEdge = smoothstep(0.006, 0.001, abs(abs(uv.y - 0.5) - 0.36));
        lineLayer += patCol * barEdge * 0.55 * strength;
    }
    // 44: ACTION WHIP-ZOOM & DIRECTIONAL STREAK
    else if (mode == 44) {
        float phase = fract(beatStep * 0.5 + beatPulse * 0.5);
        float whipZoom = phase < 0.5 ? mix(1.0, 1.38, beatPulse) : mix(1.0, 0.84, beatPulse);
        vec2 zUv = (uv - 0.5) / mix(1.0, whipZoom, warpScale * 0.7) + 0.5;
        outUv = abs(mod(zUv + 1.0, 2.0) - 1.0);
        zoomBlurAmt = max(zoomBlurAmt, (0.45 + 0.55 * beatPulse) * strength);
        chromaBoost = max(chromaBoost, (1.8 + 2.2 * beatPulse) * strength);
    }
    // 45: UNREAL LUMEN VOLUMETRICS & 3D DEPTH SCAN-GRID
    else if (mode == 45) {
        // Sweeping volumetric light shafts + projected 3D world-space scan grid
        float beamAngle = -0.55 + sin(ampT * 0.6 + seed) * 0.25;
        vec2 bp = rotate2D(p, beamAngle);
        float shafts = pow(0.5 + 0.5 * sin(bp.x * 16.0 + ampT * 2.0), 3.0) * smoothstep(0.6, -0.4, bp.y);
        lineLayer += patCol * shafts * (0.38 + 0.45 * highs) * strength;

        float zDepth = 0.35 / max(abs(p.y + 0.35), 0.08);
        float gridX = crispLine(p.x * zDepth * 1.6 + ampT * 0.8, 0.04);
        float gridZ = crispLine(zDepth * 1.4 - ampT * 2.4, 0.04);
        float floorMask = smoothstep(-0.02, -0.22, p.y) * exp(-zDepth * 0.18);
        lineLayer += patCol * max(gridX, gridZ) * floorMask * (0.45 + 0.45 * beatPulse) * strength;
        neonBloomAmt = max(neonBloomAmt, 0.42 * strength);
    }
    // 46: HOLLYWOOD ANAMORPHIC LENS FLARE & HEX BOKEH
    else if (mode == 46) {
        neonBloomAmt = max(neonBloomAmt, (0.65 + 0.35 * beatPulse) * strength);
        // Horizontal cinema anamorphic flare bar across bright center
        float flareY = sin(stepTick * 1.7 + seed) * 0.18;
        float horizBar = exp(-abs(p.y - flareY) * 42.0) * exp(-abs(p.x) * 1.4);
        float coreGlow = exp(-length(p - vec2(0.0, flareY)) * 8.0);
        lineLayer += mix(vec3(0.25, 0.78, 1.0), patCol, 0.5) * (horizBar * 0.75 + coreGlow * 0.65) * (0.5 + 0.6 * beatPulse) * strength;
    }
    // 47: DATHOR — UNREAL MODERN DEMOSCENE OVERDRIVE
    else {
        // 1. 3D camera banking + snappy beat zoom
        float bankAngle = sin(ampT * 1.1 + stepTick * 0.8) * 0.18 * warpScale;
        float zPersp = max(0.55, 1.0 + p.x * sin(stepTick * 1.3) * 0.32 * warpScale);
        vec2 dp = rotate2D(p / zPersp, bankAngle) / (1.0 + 0.14 * beatPulse * warpScale);
        dp.x /= aspect;
        outUv = abs(mod(dp + 0.5 + 1.0, 2.0) - 1.0);

        // 2. Chromatic ghost trails + volumetric bloom + HUD horizon grid
        chromaTrailAmt = max(chromaTrailAmt, 0.72 * strength);
        neonBloomAmt = max(neonBloomAmt, (0.55 + 0.45 * beatPulse) * strength);
        zoomBlurAmt = max(zoomBlurAmt, 0.35 * beatPulse * strength);

        float zFloor = 0.30 / max(abs(p.y + 0.32), 0.06);
        float wire = max(crispLine(p.x * zFloor * 1.8 + ampT * 1.2, 0.045), crispLine(zFloor * 1.5 - ampT * 3.0, 0.045));
        float horizonMask = smoothstep(-0.02, -0.20, p.y) * exp(-zFloor * 0.20);
        float hudArc = smoothstep(0.005, 0.0008, abs(length(p) - (0.32 + 0.05 * beatPulse)));
        lineLayer += patCol * (wire * horizonMask * 0.65 + hudArc * 0.55) * (0.5 + 0.5 * beatPulse) * strength;
    }

    return mix(uv, outUv, clamp(strength, 0.0, 0.90));
}

void main() {
    vec2 uv = vUv;
    vec3 cleanCol = texture2D(tDiffuse, uv).rgb;
    float activeEnv = clamp(uGlitchActive, 0.0, 1.0);

    // When no glitch burst is active, pass through the original shader 100% untouched
    if (activeEnv <= 0.001) {
        gl_FragColor = vec4(cleanCol, 1.0);
        return;
    }

    float t = iTime;
    float master = clamp(uIntensity, 0.0, 1.0) * activeEnv;

    float sizeCamScale    = (uSizeLevel == 0) ? 0.55 : ((uSizeLevel == 1) ? 0.95 : ((uSizeLevel == 2) ? 1.40 : ((uSizeLevel == 3) ? 1.75 : 2.10)));
    float sizeLineScale   = (uSizeLevel == 0) ? 0.65 : ((uSizeLevel == 1) ? 0.95 : ((uSizeLevel == 2) ? 1.35 : ((uSizeLevel == 3) ? 1.65 : 1.95)));
    float sizeWarpScale   = (uSizeLevel == 0) ? 0.65 : ((uSizeLevel == 1) ? 0.95 : ((uSizeLevel == 2) ? 1.40 : ((uSizeLevel == 3) ? 1.75 : 2.10)));
    float sizeGlitchScale = (uSizeLevel == 0) ? 0.85 : ((uSizeLevel == 1) ? 1.15 : ((uSizeLevel == 2) ? 1.65 : ((uSizeLevel == 3) ? 2.10 : 2.45)));
    float maxTearCap      = (uSizeLevel == 0) ? 0.036 : ((uSizeLevel == 1) ? 0.056 : ((uSizeLevel == 2) ? 0.085 : ((uSizeLevel == 3) ? 0.115 : 0.145)));

    float subBass   = sampleFFTBin(0.03);
    float snareMid  = sampleFFTBin(0.28);
    float hiHatHigh = sampleFFTBin(0.72);
    float mids      = getAudioBand(0.10, 0.35);
    float highs     = getAudioBand(0.45, 0.85);
    float beat      = max(uBeatPulse, smoothstep(0.32, 0.78, subBass));

    float aspect = iResolution.x / max(iResolution.y, 1.0);

    float darknessBoost = 1.0;
    vec3 adaptiveCol = getSceneAdaptiveColor(cleanCol, t * 0.08 + floor(uBeatStep) * 0.11 + uRandomSeed * 0.15, darknessBoost);

    // 1. BEAT-SYNCED MODERN CAMERA RIG
    uv = applyModernCameraRig(
        uv,
        aspect,
        sizeCamScale * (master * 10.0),
        beat,
        uBeatStep,
        uMicroGlitch,
        uRandomSeed
    );

    vec2 p = (uv - 0.5) * vec2(aspect, 1.0);

    vec3 lineLayer = vec3(0.0);
    float crtMatrixAmt = 0.0;
    float datamoshAmt = 0.0;
    float extraStrobe = 0.0;
    float negativePulse = 0.0;
    float bitCrushAmt = 0.0;
    float chromaBoost = 1.0;
    vec2 whipBlurVec = vec2(0.0);
    float radialIrisAmt = 0.0;
    float zoomBlurAmt = 0.0;
    float timeSliceMix = 0.0;
    float thermalMix = 0.0;
    float ledWallAmt = 0.0;
    float neonBloomAmt = 0.0;
    float freezeZoomAmt = 0.0;
    float chromaTrailAmt = 0.0;
    float vortexTrailAmt = 0.0;
    float letterboxAmt = 0.0;

    float pStrength = uPrimaryMix * (master * 10.0) * sizeLineScale;
    float sStrength = uSecondaryMix * 0.72 * (master * 10.0) * sizeLineScale;

    uv = evaluateMode48(
        uPrimaryMode, uv, p, aspect, pStrength, sizeWarpScale, sizeGlitchScale, maxTearCap,
        beat, uBeatStep, mids, highs, adaptiveCol, darknessBoost, uRandomSeed,
        lineLayer, crtMatrixAmt, datamoshAmt, extraStrobe, negativePulse, bitCrushAmt,
        chromaBoost, whipBlurVec, radialIrisAmt, zoomBlurAmt, timeSliceMix, thermalMix,
        ledWallAmt, neonBloomAmt, freezeZoomAmt, chromaTrailAmt, vortexTrailAmt, letterboxAmt
    );
    uv = evaluateMode48(
        uSecondaryMode, uv, p, aspect, sStrength, sizeWarpScale, sizeGlitchScale, maxTearCap,
        beat, uBeatStep, mids, highs, adaptiveCol, darknessBoost, uRandomSeed + 59.3,
        lineLayer, crtMatrixAmt, datamoshAmt, extraStrobe, negativePulse, bitCrushAmt,
        chromaBoost, whipBlurVec, radialIrisAmt, zoomBlurAmt, timeSliceMix, thermalMix,
        ledWallAmt, neonBloomAmt, freezeZoomAmt, chromaTrailAmt, vortexTrailAmt, letterboxAmt
    );

    // 2. FFT SPECTRAL SLICE GLITCHES
    float spectralSpike = 0.0;
    float burstEnv = clamp(max(uMicroGlitch, beat * 0.85), 0.0, 1.0);
    float activeGlitchGain = sizeGlitchScale * (0.85 + 0.65 * burstEnv) * activeEnv;

    uv = applyFFTSpectralSliceGlitch(
        uv,
        activeGlitchGain,
        maxTearCap,
        uBeatStep,
        uRandomSeed,
        spectralSpike
    );

    // 3. FREQUENCY-SPLIT RGBA CHROMATIC DISPERSION + WHIP-PAN / ZOOM-BURST BLUR
    float baseChroma = clamp(
        (0.0012 + 0.003 * spectralSpike + 0.0032 * uMicroGlitch) * max(0.6, sizeWarpScale) * chromaBoost * activeEnv,
        0.0,
        0.024
    );
    float edgeWeight = smoothstep(0.05, 0.65, length(p));
    vec2 radialVec = normalize(p + vec2(0.0001)) * edgeWeight;
    vec2 redOffset = radialVec * (baseChroma + subBass * 0.003 * sizeWarpScale * chromaBoost * activeEnv);
    vec2 blueOffset = -radialVec * (baseChroma + hiHatHigh * 0.0035 * sizeWarpScale * chromaBoost * activeEnv)
                    + vec2(cos(t * 2.2), sin(t * 1.8)) * (snareMid * 0.0022 * sizeWarpScale * activeEnv);

    float r = texture2D(tDiffuse, clamp(uv + redOffset, 0.001, 0.999)).r;
    float g = texture2D(tDiffuse, clamp(uv, 0.001, 0.999)).g;
    float b = texture2D(tDiffuse, clamp(uv + blueOffset, 0.001, 0.999)).b;
    vec3 col = vec3(r, g, b);

    // Freeze-frame impact zoom blends frozen tPrevFrame with live zoomed punch
    if (freezeZoomAmt > 0.01) {
        vec3 frozenCol = texture2D(tPrevFrame, clamp(uv, 0.001, 0.999)).rgb;
        col = mix(col, frozenCol, clamp(freezeZoomAmt * 0.72, 0.0, 0.72));
    }

    if (length(whipBlurVec) > 0.0002) {
        vec3 blurAccum = col;
        blurAccum += texture2D(tDiffuse, fract(uv - whipBlurVec * 0.5)).rgb;
        blurAccum += texture2D(tDiffuse, fract(uv - whipBlurVec)).rgb;
        blurAccum += texture2D(tDiffuse, fract(uv + whipBlurVec * 0.5)).rgb;
        col = blurAccum * 0.25;
    }

    if (zoomBlurAmt > 0.01) {
        vec2 toCenter = (uv - 0.5) * 0.038 * zoomBlurAmt;
        vec3 rays = col;
        rays += texture2D(tDiffuse, clamp(uv - toCenter * 0.5, 0.001, 0.999)).rgb;
        rays += texture2D(tDiffuse, clamp(uv - toCenter, 0.001, 0.999)).rgb;
        rays += texture2D(tDiffuse, clamp(uv - toCenter * 1.5, 0.001, 0.999)).rgb;
        col = mix(col, max(col, rays * 0.27), clamp(zoomBlurAmt * 0.78, 0.0, 0.78));
    }

    // 4. ANAMORPHIC THRESHOLD NEON BLOOM
    if (neonBloomAmt > 0.01) {
        vec3 flare = vec3(0.0);
        for (int k = -2; k <= 2; k++) {
            vec2 off = vec2(float(k) * 0.015 * neonBloomAmt, 0.0);
            vec3 s = texture2D(tDiffuse, clamp(uv + off, 0.001, 0.999)).rgb;
            float hi = smoothstep(0.52, 0.95, getLuma(s));
            flare += s * hi;
        }
        col += (flare * 0.24) * adaptiveCol * neonBloomAmt * 1.4;
    }

    // 5. RGB LED DOT-MATRIX MASK
    if (ledWallAmt > 0.01) {
        float cells = mix(64.0, 38.0, beat * clamp(ledWallAmt, 0.0, 1.0));
        vec2 grid = vec2(cells * aspect, cells);
        vec2 cellLocal = fract(vUv * grid) - 0.5;
        float luma = getLuma(col);
        float dotRadius = mix(0.22, 0.48, luma);
        float dotMask = smoothstep(dotRadius + 0.06, dotRadius - 0.06, length(cellLocal));
        col = mix(col, col * (0.25 + 1.15 * dotMask), clamp(ledWallAmt * 0.85, 0.0, 0.85));
    }

    // 6. COLOR BITCRUSH & THERMAL FALSE-COLOR LUT
    if (bitCrushAmt > 0.01) {
        float levels = mix(24.0, 5.0, clamp(bitCrushAmt, 0.0, 1.0));
        vec3 crushed = floor(col * levels + 0.5) / levels;
        col = mix(col, crushed, clamp(bitCrushAmt, 0.0, 0.9));
    }

    if (thermalMix > 0.01) {
        vec3 therm = thermalPalette(getLuma(col) + 0.12 * beat);
        col = mix(col, therm, clamp(thermalMix * 0.75, 0.0, 0.75));
    }

    // 7. TRAIL ALTERNATIVES: OPTICAL-FLOW, RGB CHROMATIC ECHO & SPIRAL VORTEX TRAILS
    vec2 grad = getLumaGradient(vUv);
    vec2 lateralDrift = vec2(sin(t * 0.7), cos(t * 0.5)) * 0.0015;
    vec2 fbUv = vUv + lateralDrift - grad * (0.003 + 0.004 * beat) * sizeWarpScale;
    vec3 prevCol = texture2D(tPrevFrame, clamp(fbUv, 0.001, 0.999)).rgb;
    float fbMix = clamp((uFeedbackAmount * (0.05 + 0.08 * beat) + datamoshAmt * 0.24) * sizeLineScale * activeEnv, 0.0, 0.42);
    col = mix(col, max(col, prevCol * 0.92), fbMix);

    if (chromaTrailAmt > 0.01) {
        vec2 trailDir = normalize(p + vec2(0.001)) * 0.012 * chromaTrailAmt;
        vec3 rgbEcho = vec3(
            texture2D(tPrevFrame, clamp(vUv - trailDir * 1.4, 0.001, 0.999)).r,
            texture2D(tPrevFrame, clamp(vUv - trailDir * 0.8, 0.001, 0.999)).g,
            texture2D(tPrevFrame, clamp(vUv + trailDir * 1.1, 0.001, 0.999)).b
        );
        col = mix(col, max(col, rgbEcho * 0.94), clamp(chromaTrailAmt * 0.55, 0.0, 0.55));
    }

    if (vortexTrailAmt > 0.01) {
        vec2 vp = rotate2D((vUv - 0.5) * vec2(aspect, 1.0), 0.05 * vortexTrailAmt) * (1.0 - 0.02 * vortexTrailAmt);
        vp.x /= aspect;
        vec3 vortexPrev = texture2D(tPrevFrame, clamp(vp + 0.5, 0.001, 0.999)).rgb;
        col = mix(col, max(col, vortexPrev * 0.93), clamp(vortexTrailAmt * 0.58, 0.0, 0.58));
    }

    if (timeSliceMix > 0.01) {
        float sliceBand = step(0.5, fract(vUv.y * (16.0 + 8.0 * mod(floor(uBeatStep), 3.0)) + t * 1.5));
        col = mix(col, prevCol, sliceBand * clamp(timeSliceMix * 0.65, 0.0, 0.65));
    }

    // Subtle RGB sub-pixel aperture
    if (crtMatrixAmt > 0.005) {
        vec2 px = vUv * iResolution.xy;
        vec3 triad = vec3(
            0.86 + 0.14 * sin(px.x * PI * 0.666),
            0.86 + 0.14 * sin(px.x * PI * 0.666 + 2.094),
            0.86 + 0.14 * sin(px.x * PI * 0.666 + 4.188)
        );
        col = mix(col, col * triad * 1.06, clamp(crtMatrixAmt, 0.0, 0.36));
    }

    // 8. CONTRAST-ADAPTIVE SCREEN-BLEND OF GEOMETRIC & VECTOR PATTERNS
    vec3 crispLines = lineLayer * (0.30 + 0.22 * beat);
    col = 1.0 - (1.0 - col) * (1.0 - clamp(crispLines, 0.0, 0.48));
    col += crispLines * 0.22;

    // 9. RADIAL IRIS SHUTTER & CINEMA LETTERBOX SLAM
    if (radialIrisAmt > 0.01) {
        float irisOpen = mix(0.32, 0.78, beat);
        float irisMask = smoothstep(irisOpen + 0.22, irisOpen - 0.12, length(p));
        col *= mix(1.0, irisMask, clamp(radialIrisAmt * 0.75, 0.0, 0.75));
    }

    if (letterboxAmt > 0.01) {
        float barMask = smoothstep(0.36, 0.375, abs(vUv.y - 0.5));
        col *= mix(1.0, 1.0 - barMask, clamp(letterboxAmt * 0.92, 0.0, 0.92));
    }

    // 10. RHYTHMIC STROBE & NEGATIVE INVERSION PULSE
    float totalStrobe = max(uStrobeFlash, extraStrobe) * activeEnv;
    if (totalStrobe > 0.005) {
        float strobeStrength = totalStrobe * ((uSizeLevel == 0) ? 0.24 : ((uSizeLevel == 1) ? 0.44 : ((uSizeLevel == 2) ? 0.68 : ((uSizeLevel == 3) ? 0.85 : 0.95))));
        vec3 flashCol = mix(
            col + vec3(0.45, 0.52, 0.65) * strobeStrength,
            mix(col, 1.0 - col, clamp(strobeStrength * 0.75, 0.0, 0.55)),
            uStrobeMode
        );
        col = flashCol;
    }

    if (negativePulse > 0.005) {
        vec3 negCol = 1.0 - col;
        col = mix(col, negCol, clamp(negativePulse, 0.0, 0.85));
    }

    // Fine sensor grain (scaled by activeEnv so idle shader has zero noise)
    float grain = (hash12(vUv * iResolution.xy + fract(t) * 311.0) - 0.5) * 0.011 * activeEnv;
    col += grain;

    vec3 finalCol = mix(cleanCol, clamp(col, 0.0, 1.0), activeEnv);
    gl_FragColor = vec4(finalCol, 1.0);
}
`;

export class ShaderGlitchPass {
    public target: WebGLRenderTarget;
    private feedbackTargets: [WebGLRenderTarget, WebGLRenderTarget];
    private fbReadIndex: number = 0;
    private fbWriteIndex: number = 1;

    public material: ShaderMaterial;
    private captureScene: Scene;
    private feedbackScene: Scene;
    private camera: OrthographicCamera;
    private captureQuad: Mesh;
    private feedbackQuad: Mesh;

    private size: GlitchLayerSize = 'random';
    private lockedMode: number | null = null;
    private recentModes: number[] = [];

    private rollingEnergyAvg: number = 0.20;
    private silenceFrames: number = 0;

    private beatPulse: number = 0;
    private beatStep: number = 0;
    private lastBeatTime: number = -1;
    private strobeFlash: number = 0;
    private strobeMode: number = 0;
    private lastStrobeTime: number = -1;

    private burstStart: number = -10;
    private burstEnd: number = -10;
    private nextAllowedBurstTime: number = 1.0;
    private useSecondaryLayer: boolean = false;

    private primaryMode: number = 0;
    private secondaryMode: number = 8;
    private microGlitchEnd: number = 0;

    constructor(width: number, height: number, audioTex?: DataTexture, initialSize: GlitchLayerSize = 'random') {
        const rtOpts = {
            minFilter: LinearFilter,
            magFilter: LinearFilter,
            format: RGBAFormat,
            type: HalfFloatType,
            depthBuffer: false,
            stencilBuffer: false,
        };

        this.target = new WebGLRenderTarget(width, height, rtOpts);
        this.feedbackTargets = [
            new WebGLRenderTarget(width, height, rtOpts),
            new WebGLRenderTarget(width, height, rtOpts),
        ];

        this.material = new ShaderMaterial({
            vertexShader: GLITCH_VERTEX_SHADER,
            fragmentShader: ADAPTIVE_48MODE_FRAGMENT_SHADER,
            uniforms: {
                tDiffuse: { value: this.target.texture },
                tPrevFrame: { value: this.feedbackTargets[0].texture },
                iAudioData: { value: audioTex ?? null },
                iTime: { value: 0 },
                iAmplifiedTime: { value: 0 },
                iResolution: { value: new Vector3(width, height, 1) },
                uSizeLevel: { value: 2 },
                uPrimaryMode: { value: 0 },
                uSecondaryMode: { value: 8 },
                uPrimaryMix: { value: 0.95 },
                uSecondaryMix: { value: 0.72 },
                uGlitchActive: { value: 0.0 },
                uBeatPulse: { value: 0.0 },
                uBeatStep: { value: 0.0 },
                uStrobeFlash: { value: 0.0 },
                uStrobeMode: { value: 0.0 },
                uMicroGlitch: { value: 0.0 },
                uFeedbackAmount: { value: 0.36 },
                uRandomSeed: { value: Math.random() * 256.0 },
                uIntensity: { value: 0.22 },
            },
        });

        this.camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
        this.captureScene = new Scene();
        this.captureQuad = new Mesh(new PlaneGeometry(2, 2), this.material);
        this.captureScene.add(this.captureQuad);

        this.feedbackScene = new Scene();
        this.feedbackQuad = new Mesh(new PlaneGeometry(2, 2), this.material);
        this.feedbackScene.add(this.feedbackQuad);

        this.setSize(initialSize);
    }

    private formatModeLabel(modeId: number): string {
        const info = GLITCH_MODES[modeId];
        return info ? `#${info.id} "${info.name}" [${info.category}/${info.minTier}]` : `#${modeId}`;
    }

    private resolveSizeLevel(size: GlitchLayerSize): number {
        switch (size) {
            case 'small':
                return 0;
            case 'large':
                return 2;
            case 'xl':
                return 3;
            case 'dathor':
                return 4;
            case 'random':
                return 1 + Math.floor(Math.random() * 4);
            default:
                return 1;
        }
    }

    public setSize(size: GlitchLayerSize) {
        this.size = size;
        this.recentModes = [];
        this.material.uniforms.uSizeLevel.value = this.resolveSizeLevel(size);

        console.log(`[ShaderGlitchPass] Preset set to "${size}" (pool size: ${this.getActivePool().length} modes)`);

        if (this.lockedMode !== null) return;

        const pool = this.getActivePool();
        if (!pool.includes(this.primaryMode)) {
            this.primaryMode = this.pickNextMode(-1, this.secondaryMode);
            this.material.uniforms.uPrimaryMode.value = this.primaryMode;
        }
        if (!pool.includes(this.secondaryMode)) {
            this.secondaryMode = this.pickNextMode(this.primaryMode, -1);
            this.material.uniforms.uSecondaryMode.value = this.secondaryMode;
        }
    }

    public setLockedMode(modeId: number | null) {
        if (modeId === null || modeId < 0 || modeId >= GLITCH_MODES.length) {
            this.lockedMode = null;
            console.log('[ShaderGlitchPass] Mode lock cleared');
            return;
        }
        this.lockedMode = modeId;
        this.primaryMode = modeId;
        this.secondaryMode = modeId;
        this.material.uniforms.uPrimaryMode.value = modeId;
        this.material.uniforms.uSecondaryMode.value = modeId;
        console.log(`[ShaderGlitchPass] Locked -> ${this.formatModeLabel(modeId)}`);
    }

    public setIntensity(intensity: number) {
        this.material.uniforms.uIntensity.value = Math.max(0, Math.min(1, intensity));
    }

    public resize(width: number, height: number) {
        this.target.setSize(width, height);
        this.feedbackTargets[0].setSize(width, height);
        this.feedbackTargets[1].setSize(width, height);
        this.material.uniforms.iResolution.value.set(width, height, 1);
    }

    private getActivePool(): readonly number[] {
        return MODE_POOLS[this.size] ?? MODE_POOLS.random;
    }

    private pickNextMode(excludeA: number, excludeB: number): number {
        if (this.lockedMode !== null) return this.lockedMode;
        const pool = this.getActivePool();
        if (pool.length === 0) return 0;
        if (pool.length === 1) return pool[0];

        const maxHistory = Math.min(22, Math.floor(pool.length * 0.65));
        const candidates = pool.filter(
            (id) => id !== excludeA && id !== excludeB && !this.recentModes.includes(id)
        );
        const source = candidates.length > 0 ? candidates : pool.filter((id) => id !== excludeA && id !== excludeB);
        const pickFrom = source.length > 0 ? source : pool;

        const chosen = pickFrom[Math.floor(Math.random() * pickFrom.length)];
        this.recentModes.push(chosen);
        if (this.recentModes.length > maxHistory) {
            this.recentModes.shift();
        }
        return chosen;
    }

    public render(
        gl: WebGLRenderer,
        sourceMaterial: ShaderMaterial,
        time: number,
        amplifiedTime: number,
        audioTex: Texture,
        bassEnergy: number = 0
    ) {
        const prevTarget = gl.getRenderTarget();

        if (time < this.burstStart) {
            this.burstStart = -10;
            this.burstEnd = -10;
            this.nextAllowedBurstTime = time + 1.0;
            this.lastBeatTime = -1;
            this.lastStrobeTime = -1;
        }

        this.captureQuad.material = sourceMaterial;
        gl.setRenderTarget(this.target);
        gl.clear(true, true, false);
        gl.render(this.captureScene, this.camera);

        const minSignalFloor = 0.035;
        if (bassEnergy < minSignalFloor) {
            this.silenceFrames++;
            this.beatPulse *= 0.82;
        } else {
            this.silenceFrames = 0;
            const alpha = bassEnergy > this.rollingEnergyAvg ? 0.02 : 0.05;
            this.rollingEnergyAvg = this.rollingEnergyAvg * (1.0 - alpha) + bassEnergy * alpha;
        }

        const isHighTier =
            this.size === 'large' || this.size === 'xl' || this.size === 'dathor' || this.size === 'random';
        const spikeRatio = isHighTier ? 1.10 : this.size === 'small' ? 1.18 : 1.14;
        const dynamicThreshold = Math.max(minSignalFloor, this.rollingEnergyAvg * spikeRatio);
        const minBeatInterval = 0.22;
        let beatJustTriggered = false;

        if (
            this.silenceFrames === 0 &&
            bassEnergy > dynamicThreshold &&
            time - this.lastBeatTime > minBeatInterval
        ) {
            this.lastBeatTime = time;
            this.beatStep += 1.0;
            this.beatPulse = 1.0;
            beatJustTriggered = true;
        } else {
            this.beatPulse *= 0.86;
        }

        if (this.lockedMode === null && time >= this.burstEnd && time >= this.nextAllowedBurstTime && beatJustTriggered) {
            this.primaryMode = this.pickNextMode(this.primaryMode, this.secondaryMode);
            this.secondaryMode = this.pickNextMode(this.secondaryMode, this.primaryMode);
            this.useSecondaryLayer = Math.random() < (this.size === 'dathor' ? 0.70 : 0.55);

            const burstDur =
                this.size === 'small'
                    ? 0.65 + Math.random() * 0.65
                    : isHighTier
                    ? 0.90 + Math.random() * 0.95
                    : 0.75 + Math.random() * 0.80;

            const cooldown =
                this.size === 'small'
                    ? 2.8 + Math.random() * 2.6
                    : isHighTier
                    ? 1.8 + Math.random() * 2.4
                    : 2.2 + Math.random() * 2.5;

            this.burstStart = time;
            this.burstEnd = time + burstDur;
            this.nextAllowedBurstTime = this.burstEnd + cooldown;

            this.material.uniforms.uPrimaryMode.value = this.primaryMode;
            this.material.uniforms.uSecondaryMode.value = this.secondaryMode;
            this.material.uniforms.uRandomSeed.value = Math.random() * 512.0;
            if (this.size === 'random') {
                this.material.uniforms.uSizeLevel.value = 1 + Math.floor(Math.random() * 4);
            }

            console.log(
                `[ShaderGlitchPass] Burst (${burstDur.toFixed(2)}s, next in ${cooldown.toFixed(1)}s) -> Primary: ${this.formatModeLabel(this.primaryMode)}${
                    this.useSecondaryLayer ? ` + Secondary: ${this.formatModeLabel(this.secondaryMode)}` : ''
                }`
            );
        }

        let glitchActiveEnv = 0.0;
        if (this.lockedMode !== null) {
            glitchActiveEnv = Math.min(1.0, 0.70 + this.beatPulse * 0.30);
        } else if (time >= this.burstStart && time <= this.burstEnd) {
            const elapsed = time - this.burstStart;
            const remaining = this.burstEnd - time;
            const attack = Math.min(1.0, elapsed / 0.06);
            const release = Math.min(1.0, remaining / 0.16);
            const audioPump = Math.min(1.0, 0.80 + this.beatPulse * 0.20);
            glitchActiveEnv = attack * release * audioPump;
        }

        if (glitchActiveEnv > 0.15 && beatJustTriggered) {
            const strobeCooldown = isHighTier ? 0.30 : 0.55;
            const strobeChance = isHighTier ? 0.50 : 0.30;
            if (time - this.lastStrobeTime > strobeCooldown && Math.random() < strobeChance) {
                this.lastStrobeTime = time;
                this.strobeFlash = 1.0;
                this.strobeMode = Math.random() > 0.50 ? 1.0 : 0.0;
            }
            if (time >= this.microGlitchEnd && Math.random() < 0.75) {
                this.microGlitchEnd = time + (0.08 + Math.random() * 0.09);
            }
        }

        this.strobeFlash *= 0.62;
        if (this.strobeFlash < 0.01) this.strobeFlash = 0.0;
        const microGlitch = glitchActiveEnv > 0.1 && time < this.microGlitchEnd ? 1.0 : 0.0;

        const primaryEnv = glitchActiveEnv > 0.001 ? Math.min(1.0, 0.78 + this.beatPulse * 0.22) : 0.0;
        const secondaryEnv =
            glitchActiveEnv > 0.001 && this.useSecondaryLayer && this.lockedMode === null
                ? Math.min(0.90, 0.55 + this.beatPulse * 0.35)
                : 0.0;

        const readFb = this.feedbackTargets[this.fbReadIndex];
        const writeFb = this.feedbackTargets[this.fbWriteIndex];

        this.material.uniforms.tPrevFrame.value = readFb.texture;
        this.material.uniforms.iTime.value = time;
        this.material.uniforms.iAmplifiedTime.value = amplifiedTime;
        this.material.uniforms.iAudioData.value = audioTex;
        this.material.uniforms.uGlitchActive.value = glitchActiveEnv;
        this.material.uniforms.uPrimaryMix.value = primaryEnv;
        this.material.uniforms.uSecondaryMix.value = secondaryEnv;
        this.material.uniforms.uBeatPulse.value = this.beatPulse;
        this.material.uniforms.uBeatStep.value = this.beatStep;
        this.material.uniforms.uStrobeFlash.value = this.strobeFlash * glitchActiveEnv;
        this.material.uniforms.uStrobeMode.value = this.strobeMode;
        this.material.uniforms.uMicroGlitch.value = microGlitch;
        this.material.uniforms.uFeedbackAmount.value = (0.36 + bassEnergy * 0.22) * glitchActiveEnv;

        gl.setRenderTarget(writeFb);
        gl.clear(true, true, false);
        gl.render(this.feedbackScene, this.camera);

        const tmp = this.fbReadIndex;
        this.fbReadIndex = this.fbWriteIndex;
        this.fbWriteIndex = tmp;

        gl.setRenderTarget(prevTarget);
    }

    public dispose() {
        this.target.dispose();
        this.feedbackTargets[0].dispose();
        this.feedbackTargets[1].dispose();
        this.material.dispose();
        this.captureQuad.geometry.dispose();
        this.feedbackQuad.geometry.dispose();
    }
}