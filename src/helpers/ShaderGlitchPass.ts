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

export type GlitchLayerSize = 'small' | 'medium' | 'large';

const GLITCH_VERTEX_SHADER = `
varying vec2 vUv;
void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const ADAPTIVE_20MODE_FRAGMENT_SHADER = `
uniform sampler2D tDiffuse;
uniform sampler2D tPrevFrame;
uniform sampler2D iAudioData;
uniform float iTime;
uniform float iAmplifiedTime;
uniform vec3 iResolution;
uniform int uSizeLevel; // 0 = small (5 modes), 1 = medium (10 modes), 2 = large (20 modes)
uniform int uPrimaryMode;
uniform int uSecondaryMode;
uniform float uPrimaryMix;
uniform float uSecondaryMix;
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
// DIRECT FFT SPECTRUM SAMPLERS (512-BIN iAudioData TEXTURE)
// ------------------------------------------------------------------
float sampleFFTBin(float normFreq) {
    float logFreq = pow(clamp(normFreq, 0.0, 1.0), 1.65);
    return texture2D(iAudioData, vec2(logFreq, 0.5)).r;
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
        sum += texture2D(iAudioData, vec2(t, 0.5)).r;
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

// ------------------------------------------------------------------
// SCENE-COLOR & DARKNESS CONTRAST ANALYZER
// Computes a complementary high-contrast color & boosts pattern visibility in dark scenes
// ------------------------------------------------------------------
vec3 getSceneAdaptiveColor(vec3 sceneSample, float phase, out float darknessBoost) {
    float luma = getLuma(sceneSample);
    // Boost pattern glow in dark scenes (luma < 0.35), soften on bright scenes
    darknessBoost = mix(1.55, 0.75, smoothstep(0.08, 0.75, luma));

    // Complementary chromatic shift opposite the underlying shader's dominant hue
    vec3 invertedHue = vec3(1.0) - clamp(sceneSample, 0.0, 1.0);
    // Normalize saturation so complementary color stays vivid even on near-black pixels
    float maxC = max(max(invertedHue.r, invertedHue.g), invertedHue.b);
    float minC = min(min(invertedHue.r, invertedHue.g), invertedHue.b);
    vec3 vividComplement = (maxC - minC > 0.08)
        ? (invertedHue - minC) / max(maxC - minC, 0.001)
        : spectrumTint(phase);

    vec3 spectral = spectrumTint(phase);
    // Blend vivid scene-complement with spectral accent so it pops cleanly over the background
    vec3 contrastCol = mix(vividComplement, spectral, 0.42);
    // On dark backgrounds, lift with luminous cyan/gold/magenta energy; on very bright scenes, keep crisp tinted contrast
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

// Hexagonal grid helper: returns vec4(localXY, cellIdXY)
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
// BEAT-SYNCED DEMOSCENE CAMERA RIG (SNAP MOVES, PUNCH ZOOM & TILT)
// ------------------------------------------------------------------
vec2 applyDemosceneCameraRig(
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
// GLOBAL FFT SPECTRAL SLICE GLITCHES (ALWAYS ACTIVE, SCALED BY TIER)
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

    if (binSpike > 0.40) {
        float dir = hash11(bandIdx + stepTick * 7.0) > 0.5 ? 1.0 : -1.0;
        float rawTear = dir * pow((binSpike - 0.40) / 0.60, 1.3) * (0.028 + 0.04 * binAmp) * glitchScale;
        uv.x = fract(uv.x + clamp(rawTear, -maxTear, maxTear));
    }

    float highBin = sampleFFTBin(0.68 + fract(uv.y * 9.0) * 0.28);
    if (highBin > 0.68) {
        float micro = (hash12(vec2(floor(uv.y * 140.0), floor(t * 48.0))) - 0.5);
        uv.x = fract(uv.x + clamp(micro * (highBin - 0.68) * 0.026 * glitchScale, -maxTear * 0.35, maxTear * 0.35));
    }

    return uv;
}

// ------------------------------------------------------------------
// 20-MODE ENGINE:
//   0..4   = SMALL (5 Pure Beat-Synced Glitches & Camera Snaps)
//   0..9   = MEDIUM (10 Total: Adds Honeycomb, Square Grid, Wave, Stage Cones)
//   0..19  = LARGE (20 Total: Adds Datamosh, Pixel-Sort, Voronoi, Iso, Radar, etc.)
// ------------------------------------------------------------------
vec2 evaluateMode20(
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
    inout float extraStrobe
) {
    if (strength <= 0.0001) return uv;

    float t = iTime;
    float ampT = iAmplifiedTime;
    float stepTick = floor(beatStep);
    vec2 outUv = uv;

    float centerClear = smoothstep(0.05, 0.36, length(p));
    float zoneMask = smoothstep(0.24, 0.76, fbm2D(p * 2.1 + vec2(ampT * 0.18, -t * 0.14) + seed));
    vec3 patCol = adaptiveCol * darknessBoost;

    // ==================================================================
    // TIER 1: MODES 0..4 (SMALL — 5 PURE GLITCH & CAMERA SNAP MODES)
    // ==================================================================

    // 0: BEAT-STEPPED ROTATING SQUARE BLOCKS & TILE-SWAP GLITCH
    if (mode == 0) {
        float gridCols = floor(mix(5.0, 10.0, hash11(stepTick * 1.7 + seed)));
        float gridRows = max(3.0, floor(gridCols / max(aspect, 0.6)));
        vec2 gridDim = vec2(gridCols, gridRows);
        vec2 blockId = floor(uv * gridDim);
        vec2 blockLocal = fract(uv * gridDim) - 0.5;

        float blockHash = hash12(blockId + stepTick * 3.1 + seed);
        float blockBin = sampleFFTBin(hash12(blockId + seed));
        float thresh = mix(0.88, 0.58, beatPulse);

        if (blockHash > thresh) {
            float act = smoothstep(thresh, 1.0, blockHash) * beatPulse;
            float spinDir = hash11(blockHash * 37.0) > 0.5 ? 1.0 : -1.0;
            float angle = clamp(spinDir * (0.18 + 0.42 * blockBin) * warpScale * act, -0.7854, 0.7854);

            vec2 pAsp = vec2(blockLocal.x * aspect, blockLocal.y);
            vec2 rot = rotate2D(pAsp, angle) * (1.0 - 0.10 * act);
            rot.x /= aspect;
            vec2 slide = (hash22(blockId + stepTick) - 0.5) * (maxTear * 0.8) * act;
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
        if (colRnd > 0.72 && snareSpike > 0.35) {
            outUv.y = fract(uv.y + (colRnd - 0.5) * maxTear * 1.1 * snareSpike);
        }
        float rowIdx = floor(uv.y * 32.0);
        float rowRnd = hash11(rowIdx + stepTick * 17.0);
        if (rowRnd > 0.74 && hatSpike > 0.35) {
            outUv.x = fract(uv.x + (rowRnd - 0.5) * maxTear * 1.1 * hatSpike);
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
        outUv.x = fract(uv.x + (wave * 0.012 + rowParity * 0.006 * beatPulse) * warpScale);
        crtMatrixAmt = max(crtMatrixAmt, 0.25 * strength);
    }
    // 4: BEAT STROBE ACCENT & ANAMORPHIC LENS STREAK
    else if (mode == 4) {
        extraStrobe = max(extraStrobe, beatPulse * 0.45 * strength);
        float streak = exp(-abs(p.y - sin(t * 0.4) * 0.14) * 28.0) * smoothstep(0.95, 0.0, abs(p.x));
        lineLayer += patCol * streak * (0.28 + 0.45 * beatPulse) * strength;
    }

    // ==================================================================
    // TIER 2: MODES 5..9 (MEDIUM — ADDS HONEYCOMB, SQUARE GRID, WAVE, STAGE)
    // ==================================================================

    // 5: CONTRAST-ADAPTIVE HONEYCOMB HEXAGONAL PATTERN
    else if (mode == 5) {
        float density = 6.5 + 3.0 * sin(t * 0.35 + seed);
        float rot = ampT * 0.15 + sin(t * 0.25) * 0.2;
        vec2 hexP = rotate2D(p, rot) * density + vec2(ampT * 0.2, cos(t * 0.3) * 0.3);
        vec4 hex = getHexGrid(hexP);
        vec2 gv = hex.xy;
        vec2 id = hex.zw;

        float rnd = hash12(id + seed);
        float cellBin = sampleFFTBin(rnd);
        // Subtle hex cell refraction on audio peaks
        outUv = clamp(uv + gv * (0.010 + 0.016 * cellBin) * warpScale * zoneMask, 0.001, 0.999);

        float d = hexDist(gv);
        float border = smoothstep(0.455, 0.498, d);
        float innerGlow = smoothstep(0.35, 0.50, d) * 0.22 * cellBin;
        lineLayer += patCol * (border * (0.38 + 0.45 * cellBin) + innerGlow) * zoneMask * strength;
    }
    // 6: BEAT-SYNCED DIAGONAL VECTOR SCANLINES & CROSS-HATCH LASER GRID
    else if (mode == 6) {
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
    // 7: MORPHING QUADTREE SQUARE SUBDIVISION PATTERN (PER-CELL FFT)
    else if (mode == 7) {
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
    // 8: LIVE FFT OSCILLOSCOPE / MULTI-STRAND VECTOR WAVEFORM LINES
    else if (mode == 8) {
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
    // 9: OVERHEAD STAGE TRUSS SWEEPING CONE LIGHTS
    else if (mode == 9) {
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

    // ==================================================================
    // TIER 3: MODES 10..19 (LARGE — 20 TOTAL: ADVANCED PATTERNS & GLITCHES)
    // ==================================================================

    // 10: NOTCH OPTICAL-FLOW MOVING CONTOUR LINES & EDGE TRACE
    else if (mode == 10) {
        vec2 grad = getLumaGradient(uv);
        vec2 swirl = vec2(-grad.y, grad.x);
        float fftLocal = sampleFFTBin(uv.x);
        outUv = clamp(uv + swirl * (0.035 + 0.05 * fftLocal) * warpScale * zoneMask, 0.001, 0.999);

        float edgeMag = length(grad);
        float contour = crispLine(edgeMag * 18.0 - ampT * 1.6, 0.08);
        float rim = smoothstep(0.05, 0.26, edgeMag);
        lineLayer += patCol * (rim * 0.35 + contour * rim * 0.55) * (0.4 + 0.6 * fftLocal) * zoneMask * strength;
    }
    // 11: FAST-SCROLLING PERSPECTIVE HORIZON WIRE-GRID
    else if (mode == 11) {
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
    // 12: KALEIDOSCOPIC ROTATING VECTOR LINE-WEB & POLAR STAR PATTERN
    else if (mode == 12) {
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
    // 13: CONCERT BACKGROUND LIGHT-ORGAN / FLASHING SPECTRUM COLUMNS
    else if (mode == 13) {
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
    // 14: LOCALIZED VORONOI CRYSTAL GLASS SHARDS (PER-SHARD FFT REFRACTION)
    else if (mode == 14) {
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
    // 15: ISOMETRIC 60-DEGREE RHOMBUS / CUBE LATTICE TESSELLATION
    else if (mode == 15) {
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
    // 16: REAL-TIME GPU PIXEL-SORT / LUMINANCE STREAK GLITCH
    else if (mode == 16) {
        float luma = getLuma(texture2D(tDiffuse, uv).rgb);
        float thresh = 0.42 + 0.20 * sin(t * 1.7);
        if (luma > thresh) {
            float pull = clamp((luma - thresh) * (0.05 + 0.08 * beatPulse) * glitchScale, 0.0, maxTear);
            if (mod(stepTick, 2.0) < 0.5) outUv.y = fract(uv.y - pull);
            else outUv.x = fract(uv.x + pull);
        }
    }
    // 17: DATAMOSH P-FRAME MOTION-BLOCK ADVECTION GLITCH
    else if (mode == 17) {
        vec2 blockId = floor(uv * vec2(16.0, 9.0));
        float blockTransient = sampleFFTTransient(hash12(blockId + seed));
        if (blockTransient > 0.38) {
            vec2 mVec = (hash22(blockId + stepTick) - 0.5) * (0.06 * blockTransient) * glitchScale;
            outUv = fract(uv + clamp(mVec, vec2(-maxTear), vec2(maxTear)));
        }
        datamoshAmt = max(datamoshAmt, (0.28 + 0.35 * blockTransient) * strength);
    }
    // 18: COUNTER-ROTATING POLAR RADAR & CONCENTRIC RING GRID
    else if (mode == 18) {
        float r = length(p);
        float a = atan(p.y, p.x);
        float ringCoord = r * 9.0 - ampT * 1.1;
        float ringIdx = floor(ringCoord);
        float spinDir = mod(ringIdx, 2.0) == 0.0 ? 1.0 : -1.0;
        float rotA = a + spinDir * (0.025 + 0.03 * beatPulse) * warpScale;

        vec2 polarUv = vec2(cos(rotA), sin(rotA)) * r;
        polarUv.x /= aspect;
        outUv = mix(uv, clamp(polarUv + 0.5, 0.001, 0.999), zoneMask * centerClear * 0.45);

        float ringLine = crispLine(ringCoord, 0.045);
        float spokeLine = crispLine(((a + ampT * 0.25) / TAU) * 16.0, 0.04);
        float mask = max(ringLine, spokeLine) * centerClear * zoneMask;
        lineLayer += patCol * mask * (0.30 + 0.40 * mids) * strength;
    }
    // 19: HARMONIC MOIRÉ INTERFERENCE WAVE + SUB-PIXEL CRT APERTURE
    else {
        vec2 c1 = vec2(sin(ampT * 0.8 + seed), cos(ampT * 0.65)) * 0.35;
        vec2 c2 = vec2(cos(ampT * 0.72 - seed), sin(ampT * 0.9)) * 0.35;
        float moire = sin(length(p - c1) * 34.0 - ampT * 3.5) * sin(length(p - c2) * 34.0 + ampT * 3.0);

        outUv = clamp(uv + normalize(p + 0.001) * moire * (0.007 + 0.012 * beatPulse) * warpScale * zoneMask, 0.001, 0.999);
        float ringGlow = smoothstep(0.58, 0.98, abs(moire));
        lineLayer += patCol * ringGlow * (0.32 + 0.38 * mids) * zoneMask * strength;
        crtMatrixAmt = max(crtMatrixAmt, 0.32 * zoneMask * strength);
    }

    return mix(uv, outUv, clamp(strength, 0.0, 0.88));
}

void main() {
    vec2 uv = vUv;
    float t = iTime;
    float ampT = iAmplifiedTime;
    float master = clamp(uIntensity, 0.0, 1.0);

    // Tier multipliers:
    //   0 = small (5 glitch/camera modes, crisp & subtle)
    //   1 = medium (10 modes, balanced honeycomb/square patterns + synced glitches)
    //   2 = large (20 modes, full demoscene glitch & pattern arsenal)
    float sizeCamScale    = (uSizeLevel == 0) ? 0.45 : ((uSizeLevel == 1) ? 0.95 : 1.55);
    float sizeLineScale   = (uSizeLevel == 0) ? 0.55 : ((uSizeLevel == 1) ? 0.95 : 1.45);
    float sizeWarpScale   = (uSizeLevel == 0) ? 0.50 : ((uSizeLevel == 1) ? 0.95 : 1.55);
    float sizeGlitchScale = (uSizeLevel == 0) ? 0.75 : ((uSizeLevel == 1) ? 1.15 : 1.85);
    float maxTearCap      = (uSizeLevel == 0) ? 0.028 : ((uSizeLevel == 1) ? 0.052 : 0.088);

    float subBass   = sampleFFTBin(0.03);
    float snareMid  = sampleFFTBin(0.28);
    float hiHatHigh = sampleFFTBin(0.72);
    float mids      = getAudioBand(0.10, 0.35);
    float highs     = getAudioBand(0.45, 0.85);
    float beat      = max(uBeatPulse, smoothstep(0.46, 0.90, subBass));

    float aspect = iResolution.x / max(iResolution.y, 1.0);

    // Sample underlying scene color BEFORE distortion to detect dark scenes & complementary contrast hues
    vec3 rawSceneCol = texture2D(tDiffuse, uv).rgb;
    float darknessBoost = 1.0;
    vec3 adaptiveCol = getSceneAdaptiveColor(rawSceneCol, t * 0.08 + floor(uBeatStep) * 0.11 + uRandomSeed * 0.15, darknessBoost);

    // 1. BEAT-SYNCED DEMOSCENE CAMERA RIG (SNAP MOVES, PUNCH ZOOM & TILT)
    uv = applyDemosceneCameraRig(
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

    float pStrength = uPrimaryMix * (master * 10.0) * sizeLineScale;
    float sStrength = uSecondaryMix * 0.72 * (master * 10.0) * sizeLineScale;

    uv = evaluateMode20(
        uPrimaryMode, uv, p, aspect, pStrength, sizeWarpScale, sizeGlitchScale, maxTearCap,
        beat, uBeatStep, mids, highs, adaptiveCol, darknessBoost, uRandomSeed,
        lineLayer, crtMatrixAmt, datamoshAmt, extraStrobe
    );
    uv = evaluateMode20(
        uSecondaryMode, uv, p, aspect, sStrength, sizeWarpScale, sizeGlitchScale, maxTearCap,
        beat, uBeatStep, mids, highs, adaptiveCol, darknessBoost, uRandomSeed + 59.3,
        lineLayer, crtMatrixAmt, datamoshAmt, extraStrobe
    );

    // 2. ALWAYS-ON FFT SPECTRAL SLICE GLITCHES
    float spectralSpike = 0.0;
    float burstEnv = clamp(max(uMicroGlitch, beat * 0.75), 0.0, 1.0);
    float activeGlitchGain = sizeGlitchScale * (0.75 + 0.55 * burstEnv);

    uv = applyFFTSpectralSliceGlitch(
        uv,
        activeGlitchGain,
        maxTearCap,
        uBeatStep,
        uRandomSeed,
        spectralSpike
    );

    // 3. FREQUENCY-SPLIT RGB CHROMATIC DISPERSION
    float baseChroma = clamp((0.0006 + 0.0024 * spectralSpike + 0.0026 * uMicroGlitch) * max(0.6, sizeWarpScale), 0.0, 0.009);
    float edgeWeight = smoothstep(0.05, 0.65, length(p));
    vec2 radialVec = normalize(p + vec2(0.0001)) * edgeWeight;
    vec2 redOffset = radialVec * (baseChroma + subBass * 0.0024 * sizeWarpScale);
    vec2 blueOffset = -radialVec * (baseChroma + hiHatHigh * 0.0028 * sizeWarpScale)
                    + vec2(cos(t * 2.2), sin(t * 1.8)) * (snareMid * 0.0018 * sizeWarpScale);

    float r = texture2D(tDiffuse, clamp(uv + redOffset, 0.001, 0.999)).r;
    float g = texture2D(tDiffuse, clamp(uv, 0.001, 0.999)).g;
    float b = texture2D(tDiffuse, clamp(uv + blueOffset, 0.001, 0.999)).b;
    vec3 col = vec3(r, g, b);

    // 4. LATERAL / OPTICAL-FLOW TRAIL PERSISTENCE (NO CENTER BUILDUP)
    vec2 grad = getLumaGradient(vUv);
    vec2 lateralDrift = vec2(sin(t * 0.7), cos(t * 0.5)) * 0.0015;
    vec2 fbUv = vUv + lateralDrift - grad * (0.003 + 0.004 * beat) * sizeWarpScale;
    vec3 prevCol = texture2D(tPrevFrame, clamp(fbUv, 0.001, 0.999)).rgb;
    float fbMix = clamp((uFeedbackAmount * (0.04 + 0.06 * beat) + datamoshAmt * 0.14) * sizeLineScale, 0.0, 0.24);
    col = mix(col, max(col, prevCol * 0.91), fbMix);

    // Subtle Trinitron RGB sub-pixel aperture
    if (crtMatrixAmt > 0.005) {
        vec2 px = vUv * iResolution.xy;
        vec3 triad = vec3(
            0.86 + 0.14 * sin(px.x * PI * 0.666),
            0.86 + 0.14 * sin(px.x * PI * 0.666 + 2.094),
            0.86 + 0.14 * sin(px.x * PI * 0.666 + 4.188)
        );
        col = mix(col, col * triad * 1.06, clamp(crtMatrixAmt, 0.0, 0.36));
    }

    // 5. CONTRAST-ADAPTIVE SCREEN-BLEND OF HONEYCOMB, SQUARE & VECTOR PATTERNS
    vec3 crispLines = lineLayer * (0.30 + 0.22 * beat);
    col = 1.0 - (1.0 - col) * (1.0 - clamp(crispLines, 0.0, 0.48));
    col += crispLines * 0.22;

    // 6. RHYTHMIC DEMOSCENE STROBE (EXPOSURE FLASH + PARTIAL NEGATIVE FLASH)
    float totalStrobe = max(uStrobeFlash, extraStrobe);
    if (totalStrobe > 0.005) {
        float strobeStrength = totalStrobe * ((uSizeLevel == 0) ? 0.22 : ((uSizeLevel == 1) ? 0.42 : 0.68));
        vec3 flashCol = mix(
            col + vec3(0.45, 0.52, 0.65) * strobeStrength,
            mix(col, 1.0 - col, clamp(strobeStrength * 0.75, 0.0, 0.55)),
            uStrobeMode
        );
        col = flashCol;
    }

    // Fine sensor grain
    float grain = (hash12(vUv * iResolution.xy + fract(t) * 311.0) - 0.5) * 0.011;
    col += grain;

    gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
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

    private size: GlitchLayerSize = 'medium';

    // Beat detector, camera step & strobe state
    private beatPulse: number = 0;
    private beatStep: number = 0;
    private lastBeatTime: number = -1;
    private strobeFlash: number = 0;
    private strobeMode: number = 0;
    private lastStrobeTime: number = -1;

    // Dual-layer randomized scheduler state
    private primaryMode: number = 0;
    private secondaryMode: number = 5;
    private primaryEnd: number = 0;
    private primaryStart: number = 0;
    private secondaryEnd: number = 0;
    private secondaryStart: number = 0;
    private microGlitchEnd: number = 0;

    constructor(width: number, height: number, audioTex?: DataTexture, initialSize: GlitchLayerSize = 'medium') {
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
            fragmentShader: ADAPTIVE_20MODE_FRAGMENT_SHADER,
            uniforms: {
                tDiffuse: { value: this.target.texture },
                tPrevFrame: { value: this.feedbackTargets[0].texture },
                iAudioData: { value: audioTex ?? null },
                iTime: { value: 0 },
                iAmplifiedTime: { value: 0 },
                iResolution: { value: new Vector3(width, height, 1) },
                uSizeLevel: { value: 1 },
                uPrimaryMode: { value: 0 },
                uSecondaryMode: { value: 5 },
                uPrimaryMix: { value: 0.85 },
                uSecondaryMix: { value: 0.72 },
                uBeatPulse: { value: 0.0 },
                uBeatStep: { value: 0.0 },
                uStrobeFlash: { value: 0.0 },
                uStrobeMode: { value: 0.0 },
                uMicroGlitch: { value: 0.0 },
                uFeedbackAmount: { value: 0.32 },
                uRandomSeed: { value: Math.random() * 256.0 },
                uIntensity: { value: 0.12 },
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

    public setSize(size: GlitchLayerSize) {
        this.size = size;
        this.material.uniforms.uSizeLevel.value = size === 'small' ? 0 : size === 'large' ? 2 : 1;
        // Ensure active modes belong to the selected tier's range (small: 0..4, medium: 0..9, large: 0..19)
        const maxModes = this.getMaxModesForSize();
        if (this.primaryMode >= maxModes) {
            this.primaryMode = this.pickNextMode(-1, this.secondaryMode);
            this.material.uniforms.uPrimaryMode.value = this.primaryMode;
        }
        if (this.secondaryMode >= maxModes) {
            this.secondaryMode = this.pickNextMode(this.primaryMode, -1);
            this.material.uniforms.uSecondaryMode.value = this.secondaryMode;
        }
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

    private getMaxModesForSize(): number {
        if (this.size === 'small') return 5;   // Modes 0..4
        if (this.size === 'medium') return 10; // Modes 0..9
        return 20;                             // Modes 0..19
    }

    private pickNextMode(excludeA: number, excludeB: number): number {
        const count = this.getMaxModesForSize();
        let m = Math.floor(Math.random() * count);
        let guard = 0;
        while ((m === excludeA || m === excludeB) && guard < 32) {
            m = (m + 1) % count;
            guard++;
        }
        return m;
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

        // 1. Capture active shader (single, multipass, or transition) into tDiffuse
        this.captureQuad.material = sourceMaterial;
        gl.setRenderTarget(this.target);
        gl.clear(true, true, false);
        gl.render(this.captureScene, this.camera);

        // 2. Beat onset & rhythmic camera/glitch step advancement
        const beatThreshold = this.size === 'large' ? 0.68 : this.size === 'small' ? 0.82 : 0.75;
        const minBeatInterval = 0.22;
        if (bassEnergy > beatThreshold && time - this.lastBeatTime > minBeatInterval) {
            this.lastBeatTime = time;
            this.beatStep += 1.0;
            this.beatPulse = 1.0;

            const strobeCooldown = this.size === 'large' ? 0.35 : 0.75;
            const strobeChance = this.size === 'large' ? 0.55 : this.size === 'small' ? 0.20 : 0.35;
            if (time - this.lastStrobeTime > strobeCooldown && Math.random() < strobeChance) {
                this.lastStrobeTime = time;
                this.strobeFlash = 1.0;
                this.strobeMode = Math.random() > 0.55 ? 1.0 : 0.0;
            }
        } else {
            this.beatPulse *= 0.84;
        }

        this.strobeFlash *= 0.62;
        if (this.strobeFlash < 0.01) this.strobeFlash = 0.0;

        const strongBeat = this.beatPulse > 0.72;

        // 3. Schedule Primary Layer
        if (time >= this.primaryEnd && (strongBeat || time - this.primaryEnd > 0.6)) {
            this.primaryMode = this.pickNextMode(this.primaryMode, this.secondaryMode);
            this.primaryStart = time;
            this.primaryEnd = time + (2.6 + Math.random() * 2.8);
            this.material.uniforms.uPrimaryMode.value = this.primaryMode;
            this.material.uniforms.uRandomSeed.value = Math.random() * 512.0;
        }

        // 4. Schedule Secondary Layered Effect
        if (time >= this.secondaryEnd && (strongBeat || time - this.secondaryEnd > 0.6)) {
            this.secondaryMode = this.pickNextMode(this.secondaryMode, this.primaryMode);
            this.secondaryStart = time;
            this.secondaryEnd = time + (2.0 + Math.random() * 2.4);
            this.material.uniforms.uSecondaryMode.value = this.secondaryMode;
        }

        // 5. Crisp beat-triggered demoscene glitch bursts
        const glitchChance = this.size === 'large' ? 0.30 : this.size === 'small' ? 0.68 : 0.52;
        if (strongBeat && time >= this.microGlitchEnd && Math.random() > glitchChance) {
            const baseDur = this.size === 'large' ? 0.085 : this.size === 'small' ? 0.04 : 0.06;
            this.microGlitchEnd = time + (baseDur + Math.random() * baseDur);
        }
        const microGlitch = time < this.microGlitchEnd ? 1.0 : 0.0;

        const pElapsed = time - this.primaryStart;
        const pRem = this.primaryEnd - time;
        const primaryEnv = Math.max(0.55, Math.min(1.0, pElapsed / 0.45) * Math.min(1.0, pRem / 0.45));

        const sElapsed = time - this.secondaryStart;
        const sRem = this.secondaryEnd - time;
        const secondaryEnv = Math.max(0.45, Math.min(1.0, sElapsed / 0.5) * Math.min(1.0, sRem / 0.5));

        // 6. Update uniforms with previous feedback frame
        const readFb = this.feedbackTargets[this.fbReadIndex];
        const writeFb = this.feedbackTargets[this.fbWriteIndex];

        this.material.uniforms.tPrevFrame.value = readFb.texture;
        this.material.uniforms.iTime.value = time;
        this.material.uniforms.iAmplifiedTime.value = amplifiedTime;
        this.material.uniforms.iAudioData.value = audioTex;
        this.material.uniforms.uPrimaryMix.value = primaryEnv;
        this.material.uniforms.uSecondaryMix.value = secondaryEnv;
        this.material.uniforms.uBeatPulse.value = this.beatPulse;
        this.material.uniforms.uBeatStep.value = this.beatStep;
        this.material.uniforms.uStrobeFlash.value = this.strobeFlash;
        this.material.uniforms.uStrobeMode.value = this.strobeMode;
        this.material.uniforms.uMicroGlitch.value = microGlitch;
        this.material.uniforms.uFeedbackAmount.value = 0.32 + bassEnergy * 0.20;

        // 7. Render into ping-pong feedback target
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