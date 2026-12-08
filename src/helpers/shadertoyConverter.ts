/**
 * Shadertoy to ShaderAmp Converter
 * 
 * Converts shaders from Shadertoy API format to ShaderAmp format.
 * Ported from shadertoy_to_shaderamp.py
 */

import { mapShadertoyTexture, isShadertoyMediaPath, isVolumeTextureHash } from './shadertoyAssetMapping';
import { downloadShaderAssets, isShadertoyExternalAsset } from './shadertoyAssetDownloader';
import { resolveShadertoyAiDisclosure, resolveShadertoyLicense } from './shadertoyLicense';

// ShaderAmp uniform header template - base uniforms without iChannel declarations
const SHADERAMP_UNIFORMS_BASE = `uniform float iAmplifiedTime;
uniform float iTime;
uniform float iTimeDelta;
uniform float iFrameRate;
uniform int iFrame;
uniform vec4 iDate;
uniform sampler2D iAudioData;
uniform sampler2D iVideo;
uniform vec3 iResolution;
uniform vec4 iMouse;
uniform sampler2D iKeyboard;
uniform vec3 iChannelResolution[4];
uniform float iChannelTime[4];
uniform float iSampleRate;

varying vec2 vUv;
`;

// Channel type definitions for cubemap and volume support
export type ChannelType = 'texture' | 'cubemap' | 'volume';

export interface ChannelTypes {
    iChannel0?: ChannelType;
    iChannel1?: ChannelType;
    iChannel2?: ChannelType;
    iChannel3?: ChannelType;
}

/**
 * Generate iChannel uniform declarations based on channel types
 * Uses samplerCube for cubemaps, sampler3D for volume textures, sampler2D for textures
 * Skips channels already replaced by iAudioData
 */
function generateChannelUniforms(channelTypes: ChannelTypes, skipChannels: Set<number> = new Set()): string {
    const lines: string[] = [];
    for (let i = 0; i < 4; i++) {
        if (skipChannels.has(i)) continue;
        const channelKey = `iChannel${i}` as keyof ChannelTypes;
        const type = channelTypes[channelKey] || 'texture';
        let samplerType: string;
        if (type === 'cubemap') samplerType = 'samplerCube';
        else if (type === 'volume') samplerType = 'highp sampler3D';
        else samplerType = 'sampler2D';
        lines.push(`uniform ${samplerType} iChannel${i};`);
    }
    return lines.join('\n');
}

/**
 * Generate full ShaderAmp uniforms header with correct channel types
 * Only audioChannel is omitted from iChannelN declarations (replaced by iAudioData)
 * Keyboard channels are also omitted (replaced by iKeyboard)
 * Video channels keep their iChannelN declaration
 */
function generateShaderAmpUniforms(channelTypes: ChannelTypes, audioChannel: number | null = null, _videoChannel: number | null = null, keyboardChannel: number | null = null): string {
    const skipChannels = new Set<number>();
    if (audioChannel !== null) skipChannels.add(audioChannel);
    if (keyboardChannel !== null) skipChannels.add(keyboardChannel);
    return SHADERAMP_UNIFORMS_BASE + generateChannelUniforms(channelTypes, skipChannels) + '\n';
}

// Main wrapper that converts vUv to fragCoord and calls mainImage
const SHADERAMP_MAIN_WRAPPER = `
void main() {
    vec2 fragCoord = vUv * iResolution.xy;
    mainImage(gl_FragColor, fragCoord);
}
`;

// Image pass wrapper: Shadertoy shows the Image output opaque (alpha is ignored).
// Many shaders leave alpha at 0 (e.g. vec4(r, g, 0, 0)), which would make the
// ShaderAmp canvas transparent / black, so force it to 1. Buffer passes keep
// their alpha because it carries data.
const SHADERAMP_IMAGE_MAIN_WRAPPER = `
void main() {
    vec2 fragCoord = vUv * iResolution.xy;
    mainImage(gl_FragColor, fragCoord);
    gl_FragColor.a = 1.0;
}
`;

// Cubemap pass wrapper: computes per-face ray direction (GL cube face conventions)
// and calls mainCubemap. iCubeFace is set by the runtime for each of the 6 faces.
const SHADERAMP_CUBEMAP_WRAPPER = `
uniform int iCubeFace;
void main() {
    vec2 fragCoord = vUv * iResolution.xy;
    vec2 st = vUv * 2.0 - 1.0;
    vec3 rayDir;
    if      (iCubeFace == 0) rayDir = vec3( 1.0, -st.y, -st.x);
    else if (iCubeFace == 1) rayDir = vec3(-1.0, -st.y,  st.x);
    else if (iCubeFace == 2) rayDir = vec3( st.x,  1.0,  st.y);
    else if (iCubeFace == 3) rayDir = vec3( st.x, -1.0, -st.y);
    else if (iCubeFace == 4) rayDir = vec3( st.x, -st.y,  1.0);
    else                     rayDir = vec3(-st.x, -st.y, -1.0);
    mainCubemap(gl_FragColor, fragCoord, vec3(0.0), normalize(rayDir));
}
`;

// Volume pass wrapper: renders one z-slice of a 3D volume per invocation.
// iVolumeSlice carries the texel-space z coordinate (0.5-centered) and the
// runtime attaches slice z of the 3D render target via framebufferTextureLayer.
const SHADERAMP_VOLUME_WRAPPER = `
uniform float iVolumeSlice;
void main() {
    vec3 fragCoord = vec3(gl_FragCoord.xy, iVolumeSlice);
    mainVolume(gl_FragColor, fragCoord);
}
`;

// Shadertoy API response types
export interface ShadertoyInput {
    id: string;
    channel: number;
    type: string;
    filepath?: string;
    sampler?: {
        filter?: string;
        wrap?: string;
        vflip?: string;
        srgb?: string;
        internal?: string;
    };
}

export interface ShadertoyOutput {
    id: string;
    channel: number;
}

export interface ShadertoyRenderPass {
    inputs: ShadertoyInput[];
    outputs: ShadertoyOutput[];
    code: string;
    name: string;
    description: string;
    type: string; // "image", "buffer", "common", "sound", "cubemap", "volume"
}

const isBufferPass = (rp: ShadertoyRenderPass): boolean => {
    const t = rp.type || "";
    if (t === "buffer" || t === "buf") return true;
    if (t === "image" || t === "img" || t === "common" || t === "cubemap" || t === "volume" || t === "sound") return false;
    return /Buf(?:fer)?\s*[A-D]/i.test(rp.name || "");
};

/**
 * Newer Shadertoy exports reference buffer passes as `type: "texture"` with a
 * `/media/previz/bufferNN.png` filepath instead of `type: "buffer"`. Rewrite those
 * inputs to `type: "buffer"` so every pass (image, buffers, cubemap, sound) resolves
 * them to render targets instead of trying to load the placeholder image.
 * Returns shallow copies; the caller's object is not mutated.
 */
export function normalizeBufferInputs(passes: ShadertoyRenderPass[]): ShadertoyRenderPass[] {
    const bufferOutputIds = new Set<string>();
    for (const rp of passes) {
        if (!isBufferPass(rp)) continue;
        for (const out of rp.outputs || []) if (out.id) bufferOutputIds.add(out.id);
    }
    return passes.map((rp) => {
        if (!rp.inputs?.length) return rp;
        let changed = false;
        const inputs = rp.inputs.map((inp) => {
            if (inp.type === "buffer") return inp;
            const byId = !!inp.id && bufferOutputIds.has(inp.id);
            const byPath = inp.type === "texture" && /\/media\/previz\/buffer\d+\.png$/.test(inp.filepath || "");
            if (!byId && !byPath) return inp;
            changed = true;
            return { ...inp, type: "buffer" };
        });
        return changed ? { ...rp, inputs } : rp;
    });
}

export interface ShadertoyInfo {
    id: string;
    date: string;
    viewed: number;
    name: string;
    username: string;
    description: string;
    likes: number;
    published: number;
    flags: number;
    usePreview: number;
    tags: string[];
    hasliked: number;
    parentid: string;
    parentname: string;
    /** Numeric license code (see shadertoyLicense.ts), e.g. "74" */
    license?: string | number;
    /** 0 = No AI, 1 = AI assisted, 2 = Mostly AI */
    ai_disclosure?: string | number;
}

export interface ShadertoyShader {
    ver: string;
    info: ShadertoyInfo;
    renderpass: ShadertoyRenderPass[];
}

// ShaderAmp output types
export interface SamplerConfig {
    filter: 'mipmap' | 'linear' | 'nearest';
    wrap: 'clamp' | 'repeat';
    vflip: boolean;
}

export interface ShaderAmpMeta {
    author: string;
    modifiedBy: string;
    shaderName: string;
    url: string;
    license: string;
    licenseURL?: string;
    licenseId?: string;
    aiDisclosure?: string;
    shaderSpeed: number;
    description?: string;
    tab?: string[];
    buffers?: BufferConfig[];
    cubemapPasses?: CubemapPassConfig[];
    volumePasses?: VolumePassConfig[];
    iChannel0?: string;
    iChannel1?: string;
    iChannel2?: string;
    iChannel3?: string;
    iChannel0Type?: 'texture' | 'cubemap';
    iChannel1Type?: 'texture' | 'cubemap';
    iChannel2Type?: 'texture' | 'cubemap';
    iChannel3Type?: 'texture' | 'cubemap';
    iChannel0Sampler?: SamplerConfig;
    iChannel1Sampler?: SamplerConfig;
    iChannel2Sampler?: SamplerConfig;
    iChannel3Sampler?: SamplerConfig;
    textureWrap?: string;
    hidden?: boolean;
    soundShader?: string;
    // Channel bindings of the sound pass (e.g. iChannel0: "buffer0")
    soundChannels?: SoundChannelConfig;
}

export interface SoundChannelConfig {
    iChannel0?: string;
    iChannel1?: string;
    iChannel2?: string;
    iChannel3?: string;
    iChannel0Sampler?: SamplerConfig;
    iChannel1Sampler?: SamplerConfig;
    iChannel2Sampler?: SamplerConfig;
    iChannel3Sampler?: SamplerConfig;
}

/**
 * Map the inputs of a Shadertoy sound pass to ShaderAmp channel references
 * ("bufferN", "cubemapX", "volumeX", "keyboard"). Inputs that cannot be bound
 * at runtime (textures, music, ...) are skipped with a warning.
 */
function resolveSoundChannels(
    inputs: ShadertoyInput[],
    bufferPassesWithChannel: Array<{ pass: ShadertoyRenderPass; outputChannel: number }>,
    cubemapOutputMap: Map<string, string>,
    volumeOutputMap: Map<string, string>,
    toSamplerConfig: (s: ShadertoyInput['sampler']) => SamplerConfig | undefined
): SoundChannelConfig {
    const result: SoundChannelConfig = {};
    for (const inp of inputs) {
        const ch = inp.channel ?? 0;
        if (ch < 0 || ch > 3) continue;
        const inpId = inp.id || "";
        let ref: string | undefined;
        if (inp.type === "buffer") {
            const entry = bufferPassesWithChannel.find((e) => (e.pass.outputs || []).some((o) => o.id === inpId));
            if (entry) ref = `buffer${entry.outputChannel}`;
        } else if (inp.type === "keyboard") {
            ref = "keyboard";
        } else if (inp.type === "cubemap") {
            ref = cubemapOutputMap.get(inpId);
        } else if (inp.type === "volume") {
            ref = volumeOutputMap.get(inpId);
        }
        if (!ref) {
            console.warn(`[ShaderAmp] Sound pass input on channel ${ch} (type "${inp.type}") is not supported and stays unbound`);
            continue;
        }
        const key = `iChannel${ch}` as 'iChannel0' | 'iChannel1' | 'iChannel2' | 'iChannel3';
        result[key] = ref;
        const sampler = ref !== "keyboard" ? toSamplerConfig(inp.sampler) : undefined;
        if (sampler) result[`${key}Sampler` as 'iChannel0Sampler'] = sampler;
    }
    return result;
}

export interface CubemapPassConfig {
    shaderName: string;
    letter: string;
    iChannel0?: string;
    iChannel1?: string;
    iChannel2?: string;
    iChannel3?: string;
    iChannel0Sampler?: SamplerConfig;
    iChannel1Sampler?: SamplerConfig;
    iChannel2Sampler?: SamplerConfig;
    iChannel3Sampler?: SamplerConfig;
    cubemaps?: string[];
}

export interface VolumePassConfig {
    shaderName: string;
    letter: string;
    resolution?: number; // volume edge length in voxels (Shadertoy renders at 128)
    iChannel0?: string;
    iChannel1?: string;
    iChannel2?: string;
    iChannel3?: string;
    iChannel0Sampler?: SamplerConfig;
    iChannel1Sampler?: SamplerConfig;
    iChannel2Sampler?: SamplerConfig;
    iChannel3Sampler?: SamplerConfig;
    cubemaps?: string[];
}

export interface BufferConfig {
    shaderName: string;
    output: number;
    iChannel0?: string;
    iChannel1?: string;
    iChannel2?: string;
    iChannel3?: string;
    iChannel0Sampler?: SamplerConfig;
    iChannel1Sampler?: SamplerConfig;
    iChannel2Sampler?: SamplerConfig;
    iChannel3Sampler?: SamplerConfig;
    cubemaps?: string[];
}

export interface ConvertedShader {
    filename: string;
    code: string;
    meta: ShaderAmpMeta;
}

export interface ConversionResult {
    mainShader: ConvertedShader;
    bufferShaders: ConvertedShader[];
    soundShader?: ConvertedShader;
    success: boolean;
    error?: string;
}

/**
 * Sanitize shader name to create a valid filename
 */
export function sanitizeFilename(name: string): string {
    // Remove or replace invalid characters
    let sanitized = name.replace(/[<>:"/\\|?*]/g, '');
    // Replace spaces with nothing
    sanitized = sanitized.replace(/\s+/g, '');
    // Remove leading/trailing whitespace
    sanitized = sanitized.trim();
    // Ensure it's not empty
    if (!sanitized) {
        sanitized = "UnnamedShader";
    }
    return sanitized;
}

/**
 * Detect which channel is used for audio input (music, musicstream, or microphone)
 */
function detectAudioChannel(inputs: ShadertoyInput[]): number | null {
    for (const inp of inputs) {
        if (["music", "musicstream", "microphone"].includes(inp.type)) {
            return inp.channel ?? 0;
        }
    }
    return null;
}

/**
 * Detect which channel is used for microphone input specifically
 */
function detectMicrophoneChannel(inputs: ShadertoyInput[]): number | null {
    for (const inp of inputs) {
        if (inp.type === "microphone") {
            return inp.channel ?? 0;
        }
    }
    return null;
}

/**
 * Detect which channel is used for video input
 */
function detectVideoChannel(inputs: ShadertoyInput[]): number | null {
    for (const inp of inputs) {
        if (inp.type === "video") {
            return inp.channel ?? 0;
        }
    }
    return null;
}

/**
 * Detect which channel is used for keyboard input
 */
function detectKeyboardChannel(inputs: ShadertoyInput[]): number | null {
    for (const inp of inputs) {
        if (inp.type === "keyboard") {
            return inp.channel ?? 0;
        }
    }
    return null;
}

/**
 * Get texture/video inputs with their channel numbers
 */
function getTextureInputs(inputs: ShadertoyInput[]): Map<number, ShadertoyInput> {
    const textures = new Map<number, ShadertoyInput>();
    for (const inp of inputs) {
        if (["texture", "cubemap", "video", "volume"].includes(inp.type)) {
            const channel = inp.channel ?? 0;
            textures.set(channel, inp);
        }
    }
    return textures;
}

/**
 * Extract channel types (texture, cubemap, volume) from inputs
 */
function getChannelTypes(inputs: ShadertoyInput[]): ChannelTypes {
    const channelTypes: ChannelTypes = {};
    for (const inp of inputs) {
        const channel = inp.channel ?? 0;
        const key = `iChannel${channel}` as keyof ChannelTypes;
        if (inp.type === "cubemap") {
            channelTypes[key] = 'cubemap';
            console.log(`[ShaderAmp] Cubemap detected on channel ${channel}`);
        } else if (inp.type === "volume") {
            channelTypes[key] = 'volume';
            console.log(`[ShaderAmp] Volume texture detected on channel ${channel}`);
        }
    }
    return channelTypes;
}

/**
 * Replace audio channel references with iAudioData
 */
function replaceAudioChannel(code: string, audioChannel: number | null): string {
    if (audioChannel === null) {
        return code;
    }
    
    const channelName = `iChannel${audioChannel}`;
    
    // Replace all GLSL texture sampling calls for the audio channel
    const audioSamplers = ['texture', 'texelFetch', 'textureLod', 'textureGrad', 'textureProjLod', 'textureLodOffset'];
    for (const fn of audioSamplers) {
        code = code.replace(
            new RegExp(`\\b${fn}\\s*\\(\\s*${channelName}\\s*,`, 'g'),
            `${fn}(iAudioData,`
        );
    }
    
    // Replace any remaining bare iChannelN references (e.g. passed as sampler2D arguments)
    // These are left after the uniform declaration is stripped from the header
    code = code.replace(new RegExp(`\\b${channelName}\\b`, 'g'), 'iAudioData');
    
    return code;
}

/**
 * Video channels are kept as iChannelN — no renaming needed.
 * Shadertoy video inputs are stored in metadata with iChannelNType='video'
 * and loaded as VideoTexture at runtime by AnalyzerMesh.
 */
function replaceVideoChannel(code: string, _videoChannel: number | null): string {
    return code;
}

/**
 * Replace keyboard channel references with iKeyboard
 * Keyboard uses sampler2D and is handled by the existing iKeyboard uniform system
 */
function replaceKeyboardChannel(code: string, keyboardChannel: number | null): string {
    if (keyboardChannel === null) {
        return code;
    }

    const channelName = `iChannel${keyboardChannel}`;

    // Replace all GLSL texture sampling calls for the keyboard channel
    const keyboardSamplers = ['texture', 'texelFetch', 'textureLod', 'textureGrad', 'textureProjLod', 'textureLodOffset'];

    for (const sampler of keyboardSamplers) {
        // Match: sampler(iChannelN, ...) -> sampler(iKeyboard, ...)
        const pattern = new RegExp(`\\b${sampler}\\s*\\(\\s*${channelName}\\b`, 'g');
        code = code.replace(pattern, `${sampler}(iKeyboard`);
    }

    // Replace any remaining bare iChannelN references (e.g. passed as sampler2D
    // arguments to user-defined functions like Key_IsPressed, or aliased via #define)
    // These are left after the uniform declaration is stripped from the header
    code = code.replace(new RegExp(`\\b${channelName}\\b`, 'g'), 'iKeyboard');

    return code;
}

/**
 * Convert HLSL-style syntax to GLSL
 * Handles common HLSL types and functions that aren't in standard GLSL
 */
function convertHLSLtoGLSL(code: string): string {
    // Convert HLSL vector types to GLSL (float2/3/4 -> vec2/3/4, int2/3/4 -> ivec2/3/4, etc.)
    // Use word boundaries to avoid replacing inside other identifiers
    code = code.replace(/\bfloat2\b/g, 'vec2');
    code = code.replace(/\bfloat3\b/g, 'vec3');
    code = code.replace(/\bfloat4\b/g, 'vec4');
    code = code.replace(/\bint2\b/g, 'ivec2');
    code = code.replace(/\bint3\b/g, 'ivec3');
    code = code.replace(/\bint4\b/g, 'ivec4');
    code = code.replace(/\buint2\b/g, 'uvec2');
    code = code.replace(/\buint3\b/g, 'uvec3');
    code = code.replace(/\buint4\b/g, 'uvec4');
    code = code.replace(/\bbool2\b/g, 'bvec2');
    code = code.replace(/\bbool3\b/g, 'bvec3');
    code = code.replace(/\bbool4\b/g, 'bvec4');
    
    // Convert HLSL matrix types (float2x2 -> mat2, float3x3 -> mat3, float4x4 -> mat4)
    code = code.replace(/\bfloat2x2\b/g, 'mat2');
    code = code.replace(/\bfloat3x3\b/g, 'mat3');
    code = code.replace(/\bfloat4x4\b/g, 'mat4');
    
    // HLSL's lerp is GLSL's mix
    code = code.replace(/\blerp\s*\(/g, 'mix(');
    
    // HLSL's frac is GLSL's fract
    code = code.replace(/\bfrac\s*\(/g, 'fract(');
    
    // HLSL's rsqrt is 1.0/sqrt in GLSL (or inversesqrt)
    code = code.replace(/\brsqrt\s*\(/g, 'inversesqrt(');
    
    // HLSL's ddx/ddy are GLSL's dFdx/dFdy
    code = code.replace(/\bddx\s*\(/g, 'dFdx(');
    code = code.replace(/\bddy\s*\(/g, 'dFdy(');
    
    // HLSL's atan2(y,x) is GLSL's atan(y,x) - same signature, just different name
    code = code.replace(/\batan2\s*\(/g, 'atan(');
    
    // Rename saturate to saturate_sa: three.js injects `#define saturate( a ) clamp( a, 0.0, 1.0 )`
    // into fragment shaders, so any function named saturate (user-defined or injected) gets
    // macro-expanded into invalid GLSL. A word-boundary rename covers definitions, macros and
    // call sites at any nesting depth.
    code = code.replace(/\bsaturate\b/g, 'saturate_sa');
    
    return code;
}

// GLSL saturate_sa() overloads injected when a shader uses saturate without defining it
// (HLSL's saturate(x) is equivalent to GLSL's clamp(x, 0.0, 1.0)).
// Named saturate_sa because three.js injects a `saturate` macro into fragment shaders,
// making any function literally named saturate invalid (see convertHLSLtoGLSL rename).
const SATURATE_OVERLOADS = `
// saturate() overloads injected by ShaderAmp converter
float saturate_sa(float x) { return clamp(x, 0.0, 1.0); }
vec2 saturate_sa(vec2 x) { return clamp(x, 0.0, 1.0); }
vec3 saturate_sa(vec3 x) { return clamp(x, 0.0, 1.0); }
vec4 saturate_sa(vec4 x) { return clamp(x, 0.0, 1.0); }
`;

/**
 * Check whether GLSL code uses saturate_sa() without defining it.
 * Runs on code already processed by convertHLSLtoGLSL (saturate -> saturate_sa rename).
 * Detects user definitions via #define macros, function definitions, or prototypes.
 */
export function needsSaturateInjection(codeWithoutComments: string): boolean {
    const usesSaturate = /\bsaturate_sa\s*\(/.test(codeWithoutComments);
    if (!usesSaturate) return false;
    const definesMacro = /^\s*#define\s+saturate_sa\b/m.test(codeWithoutComments);
    const definesFunction = /\b(?:float|vec2|vec3|vec4|int|ivec2|ivec3|ivec4)\s+saturate_sa\s*\(/.test(codeWithoutComments);
    return !definesMacro && !definesFunction;
}

/**
 * Process iAmplifiedTime transformations for ShaderAmp imports
 * - Removes local iAmplifiedTime variable declarations (to avoid conflict with uniform)
 * - Removes iAmplifiedTime assignments (since ShaderAmp provides the uniform value)
 * - Replaces iTime with iAmplifiedTime (only if shader doesn't already use iAmplifiedTime)
 */
export function processIAmplifiedTimeTransform(code: string): string {
    let processed = code;
    
    // Check if shader already has a local iAmplifiedTime variable definition
    const hasLocalIAmplifiedTime = /\b(float|vec2|vec3|vec4|int|double)\s+iAmplifiedTime\b/.test(code);
    
    // Step 1: Always remove local iAmplifiedTime declarations to avoid uniform redefinition
    // Match: type iAmplifiedTime; or type iAmplifiedTime = value;
    const declarationPattern = /\b(float|vec2|vec3|vec4|int|double)\s+iAmplifiedTime\b[^;]*;\s*\n?/g;
    processed = processed.replace(declarationPattern, '');
    
    // Step 2: Always remove iAmplifiedTime assignments (simple and compound)
    // Match: iAmplifiedTime = ...; iAmplifiedTime += ...; iAmplifiedTime -= ...; etc.
    const assignmentPattern = /\biAmplifiedTime\s*([+\-*\/]?=)\s*[^;]+;\s*\n?/g;
    processed = processed.replace(assignmentPattern, '');
    
    // Step 3: Only replace iTime with iAmplifiedTime if shader didn't have local iAmplifiedTime
    // This avoids changing shaders that were already adapted for ShaderAmp
    if (!hasLocalIAmplifiedTime) {
        const iTimePattern = /\biTime\b/g;
        processed = processed.replace(iTimePattern, 'iAmplifiedTime');
    }
    
    return processed;
}

/**
 * Process shader code and wrap it for ShaderAmp
 */
function processShaderCode(
    code: string, 
    commonCode: string, 
    audioChannel: number | null,
    videoChannel: number | null = null,
    isBuffer: boolean = false,
    channelTypes: ChannelTypes = {},
    useIAmplifiedTime: boolean = false,
    keyboardChannel: number | null = null,
    isCubemapPass: boolean = false,
    isVolumePass: boolean = false
): string {
    let processedCode = code;
    let processedCommon = commonCode;

    // Neutralize #include directives (e.g. C++ code left inside GLSL comments).
    // three.js resolves `#include <name>` against its ShaderChunk registry without
    // stripping comments and throws "Can not resolve #include <...>" otherwise.
    processedCode = processedCode.replace(/#include/g, '//#include');
    processedCommon = processedCommon.replace(/#include/g, '//#include');

    // Strip GLSL-sandbox compat macros that break the three.js environment:
    // - `#define gl_FragColor ...` collides with three's own `#define gl_FragColor pc_fragColor`
    // - `#define gl_FragCoord ...` rewrites the builtin into an identifier that may be out of scope
    // - `#define main() mainImage(...)` turns a literal `void main()` into a mainImage definition,
    //   leaving no real entry point while fooling the hasMain detection below
    const stripCompatDefines = (src: string): string => src
        .replace(/^[ \t]*#define[ \t]+gl_Frag(Color|Coord)\b.*$/gm, (m) => `//${m}`)
        .replace(/^[ \t]*#define[ \t]+main[ \t]*\(\s*\).*$/gm, (m) => `//${m}`);
    processedCode = stripCompatDefines(processedCode);
    processedCommon = stripCompatDefines(processedCommon);
    
    // Apply iAmplifiedTime transformation if enabled (before HLSL conversion)
    if (useIAmplifiedTime) {
        processedCode = processIAmplifiedTimeTransform(processedCode);
        processedCommon = processIAmplifiedTimeTransform(processedCommon);
    }
    
    // Convert HLSL syntax to GLSL first
    processedCode = convertHLSLtoGLSL(processedCode);
    
    // Replace audio channel references
    processedCode = replaceAudioChannel(processedCode, audioChannel);

    // Replace video channel references
    processedCode = replaceVideoChannel(processedCode, videoChannel);

    // Replace keyboard channel references
    processedCode = replaceKeyboardChannel(processedCode, keyboardChannel);

    // Also process common code if present
    if (commonCode) {
        processedCommon = convertHLSLtoGLSL(processedCommon);
        processedCommon = replaceAudioChannel(processedCommon, audioChannel);
        processedCommon = replaceVideoChannel(processedCommon, videoChannel);
        processedCommon = replaceKeyboardChannel(processedCommon, keyboardChannel);
    }
    
    // Helper to strip comments for accurate function detection
    const stripComments = (code: string): string => {
        // Remove single-line comments (// ...)
        let result = code.replace(/\/\/.*$/gm, '');
        // Remove multi-line comments (/* ... */)
        result = result.replace(/\/\*[\s\S]*?\*\//g, '');
        return result;
    };
    
    const codeWithoutComments = stripComments(processedCode);
    const commonWithoutComments = processedCommon ? stripComments(processedCommon) : '';
    
    // Check if mainImage function exists (after stripping comments)
    const hasMainImage = /\bvoid\s+mainImage\s*\(/.test(codeWithoutComments);
    
    // Check if mainCubemap function exists (cubemap render passes)
    const hasMainCubemap = /\bvoid\s+mainCubemap\s*\(/.test(codeWithoutComments);

    // Check if mainVolume function exists (volume render passes)
    const hasMainVolume = /\bvoid\s+mainVolume\s*\(/.test(codeWithoutComments);
    
    // Check if main() already exists (after stripping comments)
    const hasMain = /\bvoid\s+main\s*\(\s*\)/.test(codeWithoutComments);
    
    // Build the final shader code
    const parts: string[] = [];
    
    // Add ShaderAmp uniforms at the top (with correct channel types for cubemap support)
    // Skip iChannelN declarations for audio/keyboard channels (replaced by iAudioData/iKeyboard)
    // Video channels keep their iChannelN declaration
    parts.push(generateShaderAmpUniforms(channelTypes, audioChannel, videoChannel, keyboardChannel));
    
    // Inject saturate() overloads if the shader uses saturate without defining it
    // (user-defined saturate functions/macros are left intact and take precedence)
    if (needsSaturateInjection(commonWithoutComments + '\n' + codeWithoutComments)) {
        parts.push(SATURATE_OVERLOADS);
    }
    
    // Add common code if present
    if (processedCommon) {
        parts.push("\n// === Common Code ===\n");
        parts.push(processedCommon.trim());
        parts.push("\n// === End Common Code ===\n\n");
    }
    
    // Add the processed shader code
    parts.push(processedCode.trim());
    
    // Add main() wrapper if mainImage/mainCubemap exists and main() doesn't
    if (isVolumePass && hasMainVolume && !hasMain) {
        parts.push(SHADERAMP_VOLUME_WRAPPER);
    } else if (isCubemapPass && hasMainCubemap && !hasMain) {
        parts.push(SHADERAMP_CUBEMAP_WRAPPER);
    } else if (hasMainImage && !hasMain) {
        parts.push(isBuffer ? SHADERAMP_MAIN_WRAPPER : SHADERAMP_IMAGE_MAIN_WRAPPER);
    } else if (!hasMainImage && !hasMain) {
        // No mainImage and no main - add a simple main() that outputs black
        parts.push(`
void main() {
    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
}
`);
    }
    
    return parts.join("\n");
}

/**
 * Process a Shadertoy sound pass into a fragment shader that renders audio
 * samples into a float render target. Each texel's x coordinate is one sample:
 * samp = iSoundBlockOffset + int(gl_FragCoord.x), and the stereo result of
 * mainSound() is written to RG.
 *
 * Unlike processShaderCode this must NOT apply the iAmplifiedTime transform:
 * audio time is driven by the sample index so it stays locked to the sound card
 * clock (and therefore to the score the image pass animates against).
 */
function processSoundShaderCode(
    code: string,
    commonCode: string,
    channelTypes: ChannelTypes = {},
    keyboardChannel: number | null = null
): string {
    let processedCode = replaceKeyboardChannel(code, keyboardChannel);
    let processedCommon = replaceKeyboardChannel(commonCode, keyboardChannel);

    // Same sanitization as image/buffer passes
    processedCode = processedCode.replace(/#include/g, '//#include');
    processedCommon = processedCommon.replace(/#include/g, '//#include');
    const stripCompatDefines = (src: string): string => src
        .replace(/^[ \t]*#define[ \t]+gl_Frag(Color|Coord)\b.*$/gm, (m) => `//${m}`)
        .replace(/^[ \t]*#define[ \t]+main[ \t]*\(\s*\).*$/gm, (m) => `//${m}`);
    processedCode = stripCompatDefines(processedCode);
    processedCommon = stripCompatDefines(processedCommon);
    processedCode = convertHLSLtoGLSL(processedCode);
    processedCommon = convertHLSLtoGLSL(processedCommon);

    const stripComments = (src: string): string =>
        src.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    const codeWithoutComments = stripComments(processedCode);
    const commonWithoutComments = processedCommon ? stripComments(processedCommon) : '';

    // Detect the mainSound signature: vec2 mainSound( in int samp, float time )
    // is the modern form; a few old shaders use vec2 mainSound( float time ).
    const takesSampleIndex = /\bvec2\s+mainSound\s*\(\s*(?:in\s+)?int\b/.test(codeWithoutComments);
    const hasMainSound = /\bvec2\s+mainSound\s*\(/.test(codeWithoutComments);

    const parts: string[] = [];
    parts.push(SHADERAMP_UNIFORMS_BASE);
    // Sound passes can sample buffer/cubemap/volume passes (Shadertoy sound inputs)
    parts.push(generateChannelUniforms(channelTypes, keyboardChannel !== null ? new Set([keyboardChannel]) : new Set()));
    parts.push('uniform int iSoundBlockOffset;\n');

    if (needsSaturateInjection(commonWithoutComments + '\n' + codeWithoutComments)) {
        parts.push(SATURATE_OVERLOADS);
    }

    if (processedCommon) {
        parts.push("\n// === Common Code ===\n");
        parts.push(processedCommon.trim());
        parts.push("\n// === End Common Code ===\n\n");
    }

    parts.push(processedCode.trim());

    if (hasMainSound) {
        parts.push(takesSampleIndex ? `
void main() {
    int samp = iSoundBlockOffset + int(gl_FragCoord.x);
    float time = float(samp) / iSampleRate;
    gl_FragColor = vec4(mainSound(samp, time), 0.0, 1.0);
}
` : `
void main() {
    int samp = iSoundBlockOffset + int(gl_FragCoord.x);
    float time = float(samp) / iSampleRate;
    gl_FragColor = vec4(mainSound(time), 0.0, 1.0);
}
`);
    } else {
        parts.push(`
void main() {
    gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
}
`);
    }

    return parts.join("\n");
}

/**
 * Create credits header for shader file
 */
function createCreditsHeader(
    shaderId: string,
    shaderName: string,
    username: string,
    bufferName?: string
): string {
    const nameSuffix = bufferName ? ` - ${bufferName}` : '';
    return `// https://www.shadertoy.com/view/${shaderId}
// Modified by ShaderAmp Converter
// Created by ${username}
// Original Shader Name: ${shaderName}${nameSuffix}
// License: Please check the original shader's license at https://www.shadertoy.com/view/${shaderId}

`;
}

/**
 * Create meta file content for main shader
 */
function createMainMeta(
    shaderInfo: ShadertoyInfo,
    bufferConfig: BufferConfig[],
    mainChannelRefs: Map<number, string>,
    textures: Map<number, ShadertoyInput>,
    audioChannel: number | null,
    channelTypes: ChannelTypes = {},
    assetUrlMapping: Map<string, string> = new Map()
): ShaderAmpMeta {
    const meta: ShaderAmpMeta = {
        author: shaderInfo.username || "Unknown",
        modifiedBy: "ShaderAmp Converter",
        shaderName: shaderInfo.name || "Unnamed Shader",
        url: `https://www.shadertoy.com/view/${shaderInfo.id}`,
        license: `Please check the original shader license at https://www.shadertoy.com/view/${shaderInfo.id}`,
        shaderSpeed: 0.4,
    };

    // License / AI disclosure declared on Shadertoy (informational, set by the author)
    const license = resolveShadertoyLicense(shaderInfo.license);
    if (license) {
        meta.license = license.label;
        meta.licenseId = license.id;
        if (license.url) meta.licenseURL = license.url;
    }
    const aiDisclosure = resolveShadertoyAiDisclosure(shaderInfo.ai_disclosure);
    if (aiDisclosure) meta.aiDisclosure = aiDisclosure;
    
    // Add description if present
    if (shaderInfo.description) {
        meta.description = shaderInfo.description;
    }
    
    // Add tags
    if (shaderInfo.tags && shaderInfo.tags.length > 0) {
        meta.tab = ["Converted from Shadertoy"];
    }
    
    // Add buffer configuration for multipass shaders
    if (bufferConfig.length > 0) {
        meta.buffers = bufferConfig;
    }
    
    // Add main shader's buffer/cubemap channel references
    mainChannelRefs.forEach((ref, channel) => {
        (meta as any)[`iChannel${channel}`] = ref;
        // Set type for cubemap/volume pass references
        if (ref.startsWith('cubemap')) {
            (meta as any)[`iChannel${channel}Type`] = 'cubemap';
        } else if (ref.startsWith('volume')) {
            (meta as any)[`iChannel${channel}Type`] = 'volume';
        }
    });
    
    // Add texture/video references and per-channel sampler settings (skip audio channel)
    textures.forEach((texInfo, channel) => {
        if (channel === audioChannel) return;
        // Skip if this channel is already a cubemap/volume pass reference
        if (mainChannelRefs.has(channel) && /^(cubemap|volume)/.test(mainChannelRefs.get(channel)!)) return;
        const filepath = texInfo.filepath || "";
        const isCubemap = texInfo.type === 'cubemap';
        const isVideo = texInfo.type === 'video';
        if (isVideo) {
            // Check if we have a downloaded asset for this video
            if (assetUrlMapping.has(filepath)) {
                (meta as any)[`iChannel${channel}`] = assetUrlMapping.get(filepath);
                console.log(`[ShaderAmp] Using downloaded video for channel ${channel}: ${assetUrlMapping.get(filepath)}`);
            } else {
                // Video channels keep their iChannelN name; mark type so runtime loads VideoTexture
                (meta as any)[`iChannel${channel}Type`] = 'video';
                // Store filepath as the channel value (runtime will use fallback video)
                (meta as any)[`iChannel${channel}`] = filepath || 'video';
            }
        } else if (filepath) {
            // Check if we have a downloaded asset for this texture/cubemap/volume
            if (assetUrlMapping.has(filepath)) {
                (meta as any)[`iChannel${channel}`] = assetUrlMapping.get(filepath);
                if (isCubemap) {
                    (meta as any)[`iChannel${channel}Type`] = 'cubemap';
                }
                console.log(`[ShaderAmp] Using downloaded asset for channel ${channel}: ${assetUrlMapping.get(filepath)}`);
            } else if (texInfo.type === 'volume') {
                // Volume texture - prefer downloaded volume, fall back to procedural noise
                const hashMatch = filepath.match(/\/media\/a\/([a-f0-9]+)\.[a-z]+$/i);
                const hash = hashMatch ? hashMatch[1] : null;
                (meta as any)[`iChannel${channel}Type`] = 'volume';
                (meta as any)[`iChannel${channel}`] = hash === 'fa9a1bb94a81f5abf54b477622351077450bf9399ea8343e7979fa8f34f947c' ? 'rgbaNoise3D' : 'greyNoise3D';
            } else if (isShadertoyMediaPath(filepath)) {
                // Use asset mapping for Shadertoy media paths
                (meta as any)[`iChannel${channel}`] = mapShadertoyTexture(filepath, isCubemap);
            } else {
                // Keep original filename for non-Shadertoy paths
                const filename = filepath.split('/').pop() || "";
                (meta as any)[`iChannel${channel}`] = isCubemap ? `images/cubemaps/${filename.replace(/\.[^.]+$/, '')}` : `images/${filename}`;
            }
        }
        // Write per-channel sampler settings
        if (texInfo.sampler) {
            const s = texInfo.sampler;
            const sampler: SamplerConfig = {
                filter: (s.filter === 'mipmap' || s.filter === 'linear' || s.filter === 'nearest') ? s.filter : 'linear',
                wrap: s.wrap === 'repeat' ? 'repeat' : 'clamp',
                vflip: s.vflip === 'true' || (s.vflip as any) === true,
            };
            (meta as any)[`iChannel${channel}Sampler`] = sampler;
        }
    });
    
    // Add channel types for cubemap and volume texture support
    if (channelTypes.iChannel0) (meta as any).iChannel0Type = channelTypes.iChannel0;
    if (channelTypes.iChannel1) (meta as any).iChannel1Type = channelTypes.iChannel1;
    if (channelTypes.iChannel2) (meta as any).iChannel2Type = channelTypes.iChannel2;
    if (channelTypes.iChannel3) (meta as any).iChannel3Type = channelTypes.iChannel3;
    
    return meta;
}

/**
 * Create meta file content for buffer shader
 */
function createBufferMeta(
    baseName: string,
    bufferName: string,
    author: string
): ShaderAmpMeta {
    return {
        hidden: true,
        shaderName: `${baseName}${bufferName}`,
        author: author,
        modifiedBy: "ShaderAmp Converter",
        url: "",
        license: "Please check the original shader license on Shadertoy",
        shaderSpeed: 1.0,
    };
}

/**
 * Convert a Shadertoy shader to ShaderAmp format
 */
export async function convertShadertoyShader(
    shader: ShadertoyShader, 
    useIAmplifiedTime: boolean = false,
    downloadAssets: boolean = false,
    onProgress?: (current: number, total: number, status: string) => void
): Promise<ConversionResult> {
    try {
        const shaderInfo = shader.info;
        const shaderId = shaderInfo.id;
        const shaderName = shaderInfo.name || "UnnamedShader";
        const username = shaderInfo.username || "Unknown";
        
        const passes = normalizeBufferInputs(shader.renderpass || []);
        if (passes.length === 0) {
            return {
                mainShader: null as any,
                bufferShaders: [],
                success: false,
                error: "No render passes found"
            };
        }
        
        // Separate passes by type
        let imagePass: ShadertoyRenderPass | null = null;
        let commonPass: ShadertoyRenderPass | null = null;
        const bufferPasses = new Map<string, ShadertoyRenderPass>();
        const cubemapPasses = new Map<string, ShadertoyRenderPass>();
        const volumePasses = new Map<string, ShadertoyRenderPass>();
        let soundPass: ShadertoyRenderPass | null = null;

        // Debug: log all passes received
        console.log(`[ShaderAmp] Processing ${passes.length} render passes:`);
        for (const rp of passes) {
            const rpType = rp.type || "";
            const rpName = rp.name || "";
            const codeLen = rp.code?.length || 0;
            console.log(`[ShaderAmp]   - Type: "${rpType}", Name: "${rpName}", Code length: ${codeLen}`);

            const isImage = rpType === "image" || rpType === "img";
            const isCommon = rpType === "common";
            const isBuffer = rpType === "buffer" || rpType === "buf";
            const isCubemap = rpType === "cubemap";
            const isVolume = rpType === "volume";
            const isSound = rpType === "sound" || rpName.toLowerCase() === "sound";
            const nameMatchesBuffer = /Buf(?:fer)?\s*([A-D])/i.test(rpName);
            const nameMatchesCubemap = /Cube\s*([A-D])/i.test(rpName);
            const nameMatchesVolume = /Vol(?:ume)?\s*([A-D])/i.test(rpName);

            if (isSound) {
                soundPass = rp;
            } else if (isVolume || (!isImage && !isBuffer && !isCommon && !isCubemap && nameMatchesVolume)) {
                // Extract volume letter from name (e.g., "Volume A" -> "A")
                const match = rpName.match(/Vol(?:ume)?\s*([A-D])/i);
                if (match) {
                    const volumeLetter = match[1].toUpperCase();
                    volumePasses.set(volumeLetter, rp);
                    console.log(`[ShaderAmp] Volume pass detected: Volume ${volumeLetter}`);
                }
            } else if (isImage || (!isBuffer && !isCommon && !isCubemap && !isVolume && rpName.toLowerCase() === "image")) {
                imagePass = rp;
            } else if (isCommon || rpName.toLowerCase() === "common") {
                commonPass = rp;
            } else if (isBuffer || (!isImage && !isCommon && !isCubemap && nameMatchesBuffer)) {
                // Extract buffer letter from name (e.g., "Buffer A" or "Buf A" -> "A")
                const match = rpName.match(/Buf(?:fer)?\s*([A-D])/i);
                if (match) {
                    const bufferLetter = match[1].toUpperCase();
                    bufferPasses.set(bufferLetter, rp);
                }
            } else if (isCubemap || (!isImage && !isCommon && !isBuffer && nameMatchesCubemap)) {
                // Extract cubemap letter from name (e.g., "Cube A" -> "A")
                const match = rpName.match(/Cube\s*([A-D])/i);
                if (match) {
                    const cubeLetter = match[1].toUpperCase();
                    cubemapPasses.set(cubeLetter, rp);
                    console.log(`[ShaderAmp] Cubemap pass detected: Cube ${cubeLetter}`);
                }
            }
        }
        
        if (!imagePass) {
            return {
                mainShader: null as any,
                bufferShaders: [],
                success: false,
                error: "No image pass found"
            };
        }
        
        // Get common code if present
        const commonCode = commonPass?.code || "";
        console.log(`[ShaderAmp] Common code found: ${commonCode.length > 0 ? `${commonCode.length} chars` : 'NONE'}`);
        
        // Detect audio, video, and keyboard channels per pass
        const imageAudioChannel = detectAudioChannel(imagePass.inputs || []);
        const imageMicrophoneChannel = detectMicrophoneChannel(imagePass.inputs || []);
        const imageVideoChannel = detectVideoChannel(imagePass.inputs || []);
        const imageKeyboardChannel = detectKeyboardChannel(imagePass.inputs || []);

        const bufferAudioChannels = new Map<string, number | null>();
        const bufferVideoChannels = new Map<string, number | null>();
        const bufferKeyboardChannels = new Map<string, number | null>();
        bufferPasses.forEach((bp, letter) => {
            bufferAudioChannels.set(letter, detectAudioChannel(bp.inputs || []));
            bufferVideoChannels.set(letter, detectVideoChannel(bp.inputs || []));
            bufferKeyboardChannels.set(letter, detectKeyboardChannel(bp.inputs || []));
        });

        // Also detect special channels inside the cubemap pass so they are rewritten correctly
        const cubemapAudioChannels = new Map<string, number | null>();
        const cubemapVideoChannels = new Map<string, number | null>();
        const cubemapKeyboardChannels = new Map<string, number | null>();
        cubemapPasses.forEach((cp, letter) => {
            cubemapAudioChannels.set(letter, detectAudioChannel(cp.inputs || []));
            cubemapVideoChannels.set(letter, detectVideoChannel(cp.inputs || []));
            cubemapKeyboardChannels.set(letter, detectKeyboardChannel(cp.inputs || []));
        });

        // Volume passes can read audio/video/keyboard too (e.g. a music history
        // volume), so their iChannelN references need the same rewrite
        const volumeAudioChannels = new Map<string, number | null>();
        const volumeVideoChannels = new Map<string, number | null>();
        const volumeKeyboardChannels = new Map<string, number | null>();
        volumePasses.forEach((vp, letter) => {
            volumeAudioChannels.set(letter, detectAudioChannel(vp.inputs || []));
            volumeVideoChannels.set(letter, detectVideoChannel(vp.inputs || []));
            volumeKeyboardChannels.set(letter, detectKeyboardChannel(vp.inputs || []));
        });

        // Log detected special inputs
        if (imageMicrophoneChannel !== null) {
            console.log(`[ShaderAmp] Microphone input detected on channel ${imageMicrophoneChannel} -> mapped to iAudioData`);
        }
        if (imageVideoChannel !== null) {
            console.log(`[ShaderAmp] Video input detected on channel ${imageVideoChannel} -> mapped to iVideo`);
        }
        if (imageKeyboardChannel !== null) {
            console.log(`[ShaderAmp] Keyboard input detected on channel ${imageKeyboardChannel} -> mapped to iKeyboard`);
        }
        cubemapPasses.forEach((cp, letter) => {
            const a = cubemapAudioChannels.get(letter);
            const v = cubemapVideoChannels.get(letter);
            const k = cubemapKeyboardChannels.get(letter);
            if (a !== null && a !== undefined) console.log(`[ShaderAmp] Cubemap ${letter} audio input detected on channel ${a} -> mapped to iAudioData`);
            if (v !== null && v !== undefined) console.log(`[ShaderAmp] Cubemap ${letter} video input detected on channel ${v} -> mapped to iVideo`);
            if (k !== null && k !== undefined) console.log(`[ShaderAmp] Cubemap ${letter} keyboard input detected on channel ${k} -> mapped to iKeyboard`);
        });
        
        const textures = getTextureInputs(imagePass.inputs || []);
        
        // Extract channel types for cubemap support
        const imageChannelTypes = getChannelTypes(imagePass.inputs || []);
        
        // Collect all inputs from all passes for asset downloading
        const allInputs: ShadertoyInput[] = [];
        
        // Add image pass inputs
        if (imagePass.inputs) {
            allInputs.push(...imagePass.inputs);
        }
        
        // Add buffer pass inputs
        bufferPasses.forEach(pass => {
            if (pass.inputs) {
                allInputs.push(...pass.inputs);
            }
        });
        
        // Add cubemap pass inputs
        cubemapPasses.forEach(pass => {
            if (pass.inputs) {
                allInputs.push(...pass.inputs);
            }
        });

        // Add volume pass inputs
        volumePasses.forEach(pass => {
            if (pass.inputs) {
                allInputs.push(...pass.inputs);
            }
        });
        
        // Download external assets if enabled
        let assetUrlMapping = new Map<string, string>();
        if (downloadAssets && allInputs.length > 0) {
            console.log(`[ShaderAmp] Downloading external assets from ${allInputs.length} inputs across all passes...`);
            assetUrlMapping = await downloadShaderAssets(allInputs, onProgress, true);
            console.log(`[ShaderAmp] Downloaded ${assetUrlMapping.size} assets`);
        }
        
        // Create output filename base
        const baseFilename = sanitizeFilename(shaderName);
        
        // Build buffer configuration for meta file
        const bufferConfig: BufferConfig[] = [];
        const bufferShaders: ConvertedShader[] = [];
        
        // Process buffer passes sorted by buffer letter (rendering order)
        // Shadertoy always renders buffers in alphabetical order: A(0) -> B(1) -> C(2) -> D(3) -> Image
        // Note: outputs[].channel is always 0 in Shadertoy JSON - it does NOT represent the buffer slot
        // The buffer slot is determined by the buffer name (Buffer A = 0, Buffer B = 1, etc.)
        const bufferPassesWithChannel: Array<{letter: string; pass: ShadertoyRenderPass; outputChannel: number}> = [];
        bufferPasses.forEach((pass, letter) => {
            // Buffer slot is determined by the letter: A=0, B=1, C=2, D=3
            const outputChannel = letter.charCodeAt(0) - 'A'.charCodeAt(0);
            bufferPassesWithChannel.push({ letter, pass, outputChannel });
        });
        
        // Sort by buffer letter to ensure correct rendering order (A, B, C, D)
        bufferPassesWithChannel.sort((a, b) => a.outputChannel - b.outputChannel);

        // Prepare cubemap pass list and output-id map BEFORE processing buffers,
        // so buffer inputs referencing a cubemap pass can be resolved to cubemapX refs
        const cubemapPassesWithChannel: Array<{letter: string; pass: ShadertoyRenderPass; outputChannel: number}> = [];
        cubemapPasses.forEach((pass, letter) => {
            const outputChannel = letter.charCodeAt(0) - 'A'.charCodeAt(0);
            cubemapPassesWithChannel.push({ letter, pass, outputChannel });
        });
        cubemapPassesWithChannel.sort((a, b) => a.outputChannel - b.outputChannel);

        // Maps cubemap pass output id to cubemap reference (e.g., "cubemapA")
        const cubemapOutputMap = new Map<string, string>();
        for (const { letter: cubeLetter, pass: cubePass } of cubemapPassesWithChannel) {
            for (const out of cubePass.outputs || []) {
                if (out.id) {
                    cubemapOutputMap.set(out.id, `cubemap${cubeLetter}`);
                }
            }
        }

        // Prepare volume pass list and output-id map BEFORE processing buffers,
        // so buffer/cubemap/image inputs referencing a volume pass resolve to volumeX refs
        const volumePassesWithChannel: Array<{letter: string; pass: ShadertoyRenderPass}> = [];
        volumePasses.forEach((pass, letter) => {
            volumePassesWithChannel.push({ letter, pass });
        });
        volumePassesWithChannel.sort((a, b) => a.letter.localeCompare(b.letter));

        // Maps volume pass output id to volume reference (e.g., "volumeA")
        const volumeOutputMap = new Map<string, string>();
        for (const { letter: volLetter, pass: volPass } of volumePassesWithChannel) {
            for (const out of volPass.outputs || []) {
                if (out.id) {
                    volumeOutputMap.set(out.id, `volume${volLetter}`);
                }
            }
        }

        // Helper to convert a Shadertoy sampler to a SamplerConfig
        const toSamplerConfig = (s: ShadertoyInput['sampler']): SamplerConfig | undefined => {
            if (!s) return undefined;
            return {
                filter: (s.filter === 'mipmap' || s.filter === 'linear' || s.filter === 'nearest') ? s.filter : 'linear',
                wrap: s.wrap === 'repeat' ? 'repeat' : 'clamp',
                vflip: s.vflip === 'true' || (s.vflip as any) === true,
            };
        };

        for (const { letter: bufferLetter, pass: bufferPass, outputChannel: bufferIdx } of bufferPassesWithChannel) {
            
            const bufferFilename = `${baseFilename}Buffer${bufferLetter}.frag`;
            const bufferCode = bufferPass.code || "";
            
            // Process buffer shader code
            const bufferAudio = bufferAudioChannels.get(bufferLetter) ?? null;
            const bufferVideo = bufferVideoChannels.get(bufferLetter) ?? null;
            const bufferKeyboard = bufferKeyboardChannels.get(bufferLetter) ?? null;
            const bufferChannelTypes = getChannelTypes(bufferPass.inputs || []);
            const processedBufferCode = processShaderCode(
                bufferCode, commonCode, bufferAudio, bufferVideo, true, bufferChannelTypes, useIAmplifiedTime, bufferKeyboard
            );
            
            // Create buffer shader content
            const bufferContent = createCreditsHeader(
                shaderId, shaderName, username, `Buffer ${bufferLetter}`
            ) + processedBufferCode;
            
            // Create buffer meta
            const bufferMeta = createBufferMeta(baseFilename, `Buffer${bufferLetter}`, username);
            
            bufferShaders.push({
                filename: bufferFilename,
                code: bufferContent,
                meta: bufferMeta
            });
            
            // Build buffer config entry
            const bufferEntry: BufferConfig = {
                shaderName: bufferFilename,
                output: bufferIdx
            };
            
            // Check buffer inputs for references to other buffers, textures, and cubemaps
            const bufferInputs = bufferPass.inputs || [];
            const bufferCubemaps: string[] = [];
            for (const inp of bufferInputs) {
                if (inp.type === "buffer") {
                    const inpId = inp.id || "";
                    const inpChannel = inp.channel ?? 0;
                    // Find which buffer this references by checking outputs
                    for (const entry of bufferPassesWithChannel) {
                        for (const out of entry.pass.outputs || []) {
                            if (out.id === inpId) {
                                // Use the actual output channel, not letter position
                                (bufferEntry as any)[`iChannel${inpChannel}`] = `buffer${entry.outputChannel}`;
                                break;
                            }
                        }
                    }
                } else if (inp.type === "cubemap" && cubemapOutputMap.has(inp.id || "")) {
                    // Reference to a cubemap render pass output (not an image file)
                    const ch = inp.channel ?? 0;
                    (bufferEntry as any)[`iChannel${ch}`] = cubemapOutputMap.get(inp.id || "");
                    (bufferEntry as any)[`iChannel${ch}Type`] = 'cubemap';
                    const sampler = toSamplerConfig(inp.sampler);
                    if (sampler) (bufferEntry as any)[`iChannel${ch}Sampler`] = sampler;
                    console.log(`[ShaderAmp] Buffer ${bufferLetter} cubemap pass reference: channel ${ch} -> ${cubemapOutputMap.get(inp.id || "")}`);
                } else if (inp.type === "volume" && volumeOutputMap.has(inp.id || "")) {
                    // Reference to a volume render pass output (3D render target)
                    const ch = inp.channel ?? 0;
                    (bufferEntry as any)[`iChannel${ch}`] = volumeOutputMap.get(inp.id || "");
                    (bufferEntry as any)[`iChannel${ch}Type`] = 'volume';
                    const sampler = toSamplerConfig(inp.sampler);
                    if (sampler) (bufferEntry as any)[`iChannel${ch}Sampler`] = sampler;
                    console.log(`[ShaderAmp] Buffer ${bufferLetter} volume pass reference: channel ${ch} -> ${volumeOutputMap.get(inp.id || "")}`);
                } else if (inp.type === "texture" || inp.type === "cubemap" || inp.type === "video" || inp.type === "volume") {
                    const ch = inp.channel ?? 0;
                    const isCubemap = inp.type === "cubemap";
                    const isVideo = inp.type === "video";
                    const isVolume = inp.type === "volume";
                    const fp = inp.filepath || "";
                    if (isVideo) {
                        // Check if we have a downloaded asset for this video
                        if (assetUrlMapping.has(fp)) {
                            (bufferEntry as any)[`iChannel${ch}`] = assetUrlMapping.get(fp);
                        } else {
                            (bufferEntry as any)[`iChannel${ch}Type`] = 'video';
                            (bufferEntry as any)[`iChannel${ch}`] = fp || 'video';
                        }
                    } else if (isVolume) {
                        (bufferEntry as any)[`iChannel${ch}Type`] = 'volume';
                        if (assetUrlMapping.has(fp)) {
                            (bufferEntry as any)[`iChannel${ch}`] = assetUrlMapping.get(fp);
                        } else {
                            const hashMatch = fp.match(/\/media\/a\/([a-f0-9]+)\.[a-z]+$/i);
                            const hash = hashMatch ? hashMatch[1] : null;
                            (bufferEntry as any)[`iChannel${ch}Type`] = 'volume';
                            (bufferEntry as any)[`iChannel${ch}`] = hash === 'fa9a1bb94a81f5abf54b477622351077450bf9399ea8343e7979fa8f34f947c' ? 'rgbaNoise3D' : 'greyNoise3D';
                        }
                    } else if (fp) {
                        // Check if we have a downloaded asset for this texture/cubemap
                        if (assetUrlMapping.has(fp)) {
                            (bufferEntry as any)[`iChannel${ch}`] = assetUrlMapping.get(fp);
                            if (isCubemap) {
                                (bufferEntry as any)[`iChannel${ch}Type`] = 'cubemap';
                            }
                        } else if (isShadertoyMediaPath(fp)) {
                            (bufferEntry as any)[`iChannel${ch}`] = mapShadertoyTexture(fp, isCubemap);
                        } else {
                            const fname = fp.split('/').pop() || "";
                            (bufferEntry as any)[`iChannel${ch}`] = isCubemap
                                ? `images/cubemaps/${fname.replace(/\.[^.]+$/, '')}`
                                : `images/${fname}`;
                        }
                    }
                    if (isCubemap) bufferCubemaps.push(`iChannel${ch}`);
                    // Write per-channel sampler settings for buffer texture inputs
                    if (inp.sampler) {
                        const s = inp.sampler;
                        const sampler: SamplerConfig = {
                            filter: (s.filter === 'mipmap' || s.filter === 'linear' || s.filter === 'nearest') ? s.filter : 'linear',
                            wrap: s.wrap === 'repeat' ? 'repeat' : 'clamp',
                            vflip: s.vflip === 'true' || (s.vflip as any) === true,
                        };
                        (bufferEntry as any)[`iChannel${ch}Sampler`] = sampler;
                    }
                }
            }
            if (bufferCubemaps.length > 0) bufferEntry.cubemaps = bufferCubemaps;

            bufferConfig.push(bufferEntry);
        }

        // Process cubemap passes (rendered into cube render targets at runtime)
        const cubemapPassConfigs: CubemapPassConfig[] = [];
        for (const { letter: cubeLetter, pass: cubePass } of cubemapPassesWithChannel) {
            // Process cubemap shader code
            const cubeAudio = cubemapAudioChannels.get(cubeLetter) ?? null;
            const cubeVideo = cubemapVideoChannels.get(cubeLetter) ?? null;
            const cubeKeyboard = cubemapKeyboardChannels.get(cubeLetter) ?? null;
            const cubeChannelTypes = getChannelTypes(cubePass.inputs || []);
            const cubeCode = cubePass.code || "";
            const processedCubeCode = processShaderCode(
                cubeCode, commonCode, cubeAudio, cubeVideo, true, cubeChannelTypes, useIAmplifiedTime, cubeKeyboard, true
            );

            const cubeFilename = `${baseFilename}Cube${cubeLetter}.frag`;
            const cubeContent = createCreditsHeader(
                shaderId, shaderName, username, `Cube ${cubeLetter}`
            ) + processedCubeCode;

            // Create cubemap meta
            const cubeMeta = createBufferMeta(baseFilename, `Cube${cubeLetter}`, username);

            bufferShaders.push({
                filename: cubeFilename,
                code: cubeContent,
                meta: cubeMeta
            });

            // Build cubemap pass config entry (channel refs resolved like buffers)
            const cubeEntry: CubemapPassConfig = {
                shaderName: cubeFilename,
                letter: cubeLetter
            };
            const cubeCubemaps: string[] = [];
            for (const inp of cubePass.inputs || []) {
                const ch = inp.channel ?? 0;
                if (inp.type === "buffer") {
                    const inpId = inp.id || "";
                    for (const entry of bufferPassesWithChannel) {
                        for (const out of entry.pass.outputs || []) {
                            if (out.id === inpId) {
                                (cubeEntry as any)[`iChannel${ch}`] = `buffer${entry.outputChannel}`;
                                break;
                            }
                        }
                    }
                } else if (inp.type === "cubemap" && cubemapOutputMap.has(inp.id || "")) {
                    // Reference to a cubemap render pass (typically self-feedback)
                    (cubeEntry as any)[`iChannel${ch}`] = cubemapOutputMap.get(inp.id || "");
                    (cubeEntry as any)[`iChannel${ch}Type`] = 'cubemap';
                    const sampler = toSamplerConfig(inp.sampler);
                    if (sampler) (cubeEntry as any)[`iChannel${ch}Sampler`] = sampler;
                } else if (inp.type === "volume" && volumeOutputMap.has(inp.id || "")) {
                    // Reference to a volume render pass output (3D render target)
                    (cubeEntry as any)[`iChannel${ch}`] = volumeOutputMap.get(inp.id || "");
                    (cubeEntry as any)[`iChannel${ch}Type`] = 'volume';
                    const sampler = toSamplerConfig(inp.sampler);
                    if (sampler) (cubeEntry as any)[`iChannel${ch}Sampler`] = sampler;
                } else if (inp.type === "texture" || inp.type === "cubemap" || inp.type === "volume") {
                    const isCubemapTex = inp.type === "cubemap";
                    const isVolumeTex = inp.type === "volume";
                    const fp = inp.filepath || "";
                    if (isVolumeTex) {
                        (cubeEntry as any)[`iChannel${ch}Type`] = 'volume';
                        if (assetUrlMapping.has(fp)) {
                            (cubeEntry as any)[`iChannel${ch}`] = assetUrlMapping.get(fp);
                        } else {
                            const hashMatch = fp.match(/\/media\/a\/([a-f0-9]+)\.[a-z]+$/i);
                            const hash = hashMatch ? hashMatch[1] : null;
                            (cubeEntry as any)[`iChannel${ch}Type`] = 'volume';
                            (cubeEntry as any)[`iChannel${ch}`] = hash === 'fa9a1bb94a81f5abf54b477622351077450bf9399ea8343e7979fa8f34f947c' ? 'rgbaNoise3D' : 'greyNoise3D';
                        }
                    } else if (fp) {
                        if (assetUrlMapping.has(fp)) {
                            (cubeEntry as any)[`iChannel${ch}`] = assetUrlMapping.get(fp);
                        } else if (isShadertoyMediaPath(fp)) {
                            (cubeEntry as any)[`iChannel${ch}`] = mapShadertoyTexture(fp, isCubemapTex);
                        } else {
                            const fname = fp.split('/').pop() || "";
                            (cubeEntry as any)[`iChannel${ch}`] = isCubemapTex
                                ? `images/cubemaps/${fname.replace(/\.[^.]+$/, '')}`
                                : `images/${fname}`;
                        }
                    }
                    if (isCubemapTex) cubeCubemaps.push(`iChannel${ch}`);
                    const sampler = toSamplerConfig(inp.sampler);
                    if (sampler) (cubeEntry as any)[`iChannel${ch}Sampler`] = sampler;
                } else if (inp.type === "keyboard") {
                    (cubeEntry as any)[`iChannel${ch}`] = 'keyboard';
                }
            }
            if (cubeCubemaps.length > 0) cubeEntry.cubemaps = cubeCubemaps;
            cubemapPassConfigs.push(cubeEntry);

            console.log(`[ShaderAmp] Cubemap ${cubeLetter} processed: ${cubeFilename}`);
        }

        // Process volume passes (rendered into 3D render targets at runtime)
        const volumePassConfigs: VolumePassConfig[] = [];
        for (const { letter: volLetter, pass: volPass } of volumePassesWithChannel) {
            const volAudio = volumeAudioChannels.get(volLetter) ?? null;
            const volVideo = volumeVideoChannels.get(volLetter) ?? null;
            const volKeyboard = volumeKeyboardChannels.get(volLetter) ?? null;
            const volChannelTypes = getChannelTypes(volPass.inputs || []);
            const volCode = volPass.code || "";
            const processedVolCode = processShaderCode(
                volCode, commonCode, volAudio, volVideo, true, volChannelTypes, useIAmplifiedTime, volKeyboard, false, true
            );

            const volFilename = `${baseFilename}Volume${volLetter}.frag`;
            const volContent = createCreditsHeader(
                shaderId, shaderName, username, `Volume ${volLetter}`
            ) + processedVolCode;

            const volMeta = createBufferMeta(baseFilename, `Volume${volLetter}`, username);

            bufferShaders.push({
                filename: volFilename,
                code: volContent,
                meta: volMeta
            });

            // Build volume pass config entry (channel refs resolved like buffers)
            const volEntry: VolumePassConfig = {
                shaderName: volFilename,
                letter: volLetter,
                resolution: 128
            };
            for (const inp of volPass.inputs || []) {
                const ch = inp.channel ?? 0;
                if (inp.type === "buffer") {
                    const inpId = inp.id || "";
                    for (const entry of bufferPassesWithChannel) {
                        for (const out of entry.pass.outputs || []) {
                            if (out.id === inpId) {
                                (volEntry as any)[`iChannel${ch}`] = `buffer${entry.outputChannel}`;
                                break;
                            }
                        }
                    }
                } else if (inp.type === "cubemap" && cubemapOutputMap.has(inp.id || "")) {
                    (volEntry as any)[`iChannel${ch}`] = cubemapOutputMap.get(inp.id || "");
                    (volEntry as any)[`iChannel${ch}Type`] = 'cubemap';
                    const sampler = toSamplerConfig(inp.sampler);
                    if (sampler) (volEntry as any)[`iChannel${ch}Sampler`] = sampler;
                } else if (inp.type === "volume" && volumeOutputMap.has(inp.id || "")) {
                    (volEntry as any)[`iChannel${ch}`] = volumeOutputMap.get(inp.id || "");
                    (volEntry as any)[`iChannel${ch}Type`] = 'volume';
                    const sampler = toSamplerConfig(inp.sampler);
                    if (sampler) (volEntry as any)[`iChannel${ch}Sampler`] = sampler;
                }
            }
            volumePassConfigs.push(volEntry);
            console.log(`[ShaderAmp] Volume ${volLetter} processed: ${volFilename}`);
        }

        // Process main image pass
        const imageCode = imagePass.code || "";
        const processedImageCode = processShaderCode(
            imageCode, commonCode, imageAudioChannel, imageVideoChannel, false, imageChannelTypes, useIAmplifiedTime, imageKeyboardChannel
        );
        
        // Determine main shader's channel references
        const imageInputs = imagePass.inputs || [];
        const mainChannelRefs = new Map<number, string>();
        
        for (const inp of imageInputs) {
            if (inp.type === "buffer") {
                const inpId = inp.id || "";
                const inpChannel = inp.channel ?? 0;
                // Find which buffer this references
                for (const entry of bufferPassesWithChannel) {
                    for (const out of entry.pass.outputs || []) {
                        if (out.id === inpId) {
                            // Use the actual output channel, not letter position
                            mainChannelRefs.set(inpChannel, `buffer${entry.outputChannel}`);
                            break;
                        }
                    }
                }
            } else if (inp.type === "cubemap") {
                const inpId = inp.id || "";
                const inpChannel = inp.channel ?? 0;
                // Check if this references a cubemap pass
                const cubemapRef = cubemapOutputMap.get(inpId);
                if (cubemapRef) {
                    mainChannelRefs.set(inpChannel, cubemapRef);
                    console.log(`[ShaderAmp] Image pass cubemap reference: channel ${inpChannel} -> ${cubemapRef}`);
                }
            } else if (inp.type === "volume") {
                const inpId = inp.id || "";
                const inpChannel = inp.channel ?? 0;
                // Check if this references a volume render pass output
                const volumeRef = volumeOutputMap.get(inpId);
                if (volumeRef) {
                    mainChannelRefs.set(inpChannel, volumeRef);
                    console.log(`[ShaderAmp] Image pass volume reference: channel ${inpChannel} -> ${volumeRef}`);
                }
            }
        }
        
        // Create main shader content
        const mainFilename = `${baseFilename}.frag`;
        const mainContent = createCreditsHeader(shaderId, shaderName, username) + processedImageCode;
        
        // Process sound pass (renders audio samples on the GPU; played back via Web Audio)
        let soundShader: ConvertedShader | undefined;
        let soundShaderFilename: string | undefined;
        if (soundPass && (soundPass.code || "").trim().length > 0) {
            soundShaderFilename = `${baseFilename}Sound.frag`;
            const soundInputs = soundPass.inputs || [];
            const processedSoundCode = processSoundShaderCode(
                soundPass.code || "", commonCode, getChannelTypes(soundInputs), detectKeyboardChannel(soundInputs)
            );
            const soundContent = createCreditsHeader(shaderId, shaderName, username, "Sound") + processedSoundCode;
            soundShader = {
                filename: soundShaderFilename,
                code: soundContent,
                meta: createBufferMeta(baseFilename, "Sound", username)
            };
            console.log(`[ShaderAmp] Sound pass detected: ${soundShaderFilename}`);
        }

        // Create main meta
        console.log('[SA] bufferConfig before mainMeta:', JSON.stringify(bufferConfig));
        const mainMeta = createMainMeta(
            shaderInfo, bufferConfig, mainChannelRefs, textures, imageAudioChannel, imageChannelTypes, assetUrlMapping
        );
        if (soundShaderFilename) {
            mainMeta.soundShader = soundShaderFilename;
            const soundChannels = resolveSoundChannels(
                soundPass?.inputs || [], bufferPassesWithChannel, cubemapOutputMap, volumeOutputMap, toSamplerConfig
            );
            if (Object.keys(soundChannels).length > 0) {
                mainMeta.soundChannels = soundChannels;
                console.log('[SA] mainMeta.soundChannels:', JSON.stringify(soundChannels));
            }
        }
        if (cubemapPassConfigs.length > 0) {
            mainMeta.cubemapPasses = cubemapPassConfigs;
            console.log('[SA] mainMeta.cubemapPasses:', JSON.stringify(cubemapPassConfigs));
        }
        if (volumePassConfigs.length > 0) {
            mainMeta.volumePasses = volumePassConfigs;
            console.log('[SA] mainMeta.volumePasses:', JSON.stringify(volumePassConfigs));
        }
        console.log('[SA] mainMeta.buffers:', JSON.stringify(mainMeta.buffers));
        
        return {
            mainShader: {
                filename: mainFilename,
                code: mainContent,
                meta: mainMeta
            },
            bufferShaders,
            soundShader,
            success: true
        };
        
    } catch (error) {
        return {
            mainShader: null as any,
            bufferShaders: [],
            success: false,
            error: error instanceof Error ? error.message : String(error)
        };
    }
}

/**
 * Fetch shader data from Shadertoy API
 */
export async function fetchShadertoyShader(shaderId: string): Promise<ShadertoyShader | null> {
    try {
        const formData = new URLSearchParams();
        formData.append('s', JSON.stringify({ shaders: [shaderId] }));
        formData.append('nt', '1');
        formData.append('nl', '1');
        formData.append('np', '1');
        
        const response = await fetch('https://www.shadertoy.com/shadertoy', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: formData.toString()
        });
        
        if (!response.ok) {
            console.error('[ShaderAmp] Failed to fetch shader:', response.status);
            return null;
        }
        
        const data = await response.json();
        console.log('[ShaderAmp] Raw API response type:', typeof data, Array.isArray(data) ? `array[${data.length}]` : 'object', 'keys:', Array.isArray(data) ? (data[0] ? Object.keys(data[0]).join(',') : 'empty') : Object.keys(data).join(','));
        
        // Response is an array with one shader
        if (Array.isArray(data) && data.length > 0) {
            // Handle both direct format {ver,renderpass} and wrapped format {Shader:{ver,renderpass}}
            const item = data[0];
            const shader = (item.Shader || item) as ShadertoyShader;
            console.log(`[ShaderAmp] API returned shader with ${shader.renderpass?.length || 0} render passes, pass types:`, shader.renderpass?.map((rp: any) => `${rp.name}(${rp.type})`).join(', '));
            return shader;
        }
        
        // Handle non-array response (some API versions return object directly)
        if (data && data.renderpass) {
            console.log(`[ShaderAmp] API returned direct shader object with ${data.renderpass.length} passes`);
            return data as ShadertoyShader;
        }
        if (data && data.Shader) {
            console.log(`[ShaderAmp] API returned wrapped shader with ${data.Shader.renderpass?.length} passes`);
            return data.Shader as ShadertoyShader;
        }
        
        console.log(`[ShaderAmp] API response format unexpected:`, JSON.stringify(data).slice(0, 200));
        return null;
    } catch (error) {
        console.error('[ShaderAmp] Error fetching shader:', error);
        return null;
    }
}

/**
 * Extract shader ID from Shadertoy URL
 */
export function extractShaderIdFromUrl(url: string): string | null {
    // Match patterns like:
    // https://www.shadertoy.com/view/WXyczK
    // https://shadertoy.com/view/WXyczK
    const match = url.match(/shadertoy\.com\/view\/([a-zA-Z0-9]+)/);
    return match ? match[1] : null;
}
