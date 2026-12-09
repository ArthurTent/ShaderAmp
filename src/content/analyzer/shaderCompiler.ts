import {
    ClampToEdgeWrapping,
    LinearFilter,
    LinearMipmapLinearFilter,
    NearestFilter,
    RepeatWrapping,
    Vector4,
} from "three";
import type { ShaderTransitionSpec } from "@src/helpers/types";
import { TransitionEffect, TRANSITION_EFFECT_CONFIGS, resolveTransitionEffect } from "@src/helpers/ShaderTransitionPass";
import { injectGamepadUniform } from "@src/helpers/gamepadUniform";
import { glitchTransitionMode } from "@src/helpers/glitchModes";
import type { SamplerConfig } from "./types";

export function sceneTransitionEffectFor(spec: ShaderTransitionSpec | undefined): TransitionEffect | undefined {
    if (!spec) return undefined;
    // Glitch transitions run a smooth crossfade underneath the glitch pass.
    if (glitchTransitionMode(spec.effect) !== undefined) return TransitionEffect.FadeSmooth;
    const cfg = Object.values(TRANSITION_EFFECT_CONFIGS).find(
        (c) => c.name === spec.effect && c.effect !== TransitionEffect.CustomShader
    );
    if (cfg) return cfg.effect;
    // Scene Transition nodes store enum keys ('Datamosh', 'FadeSmooth', ...; see
    // SCENE_TRANSITION_OPTIONS), not display names ("Datamosh Melt"), so resolve those
    // and transition ids too. 'random' / unknown values stay undefined.
    const byKey = (TransitionEffect as unknown as Record<string, unknown>)[spec.effect];
    const effect = typeof byKey === "number" ? (byKey as TransitionEffect) : resolveTransitionEffect(spec.effect);
    return effect != null && effect !== TransitionEffect.CustomShader ? effect : undefined;
}

export function channelMediaTime(tex: any): number | null {
    const el = tex?.image;
    if (typeof HTMLMediaElement === "undefined" || !(el instanceof HTMLMediaElement)) return null;
    const t = el.currentTime;
    return isFinite(t) ? t : null;
}

export function applySamplerToTexture(
    tex: any,
    sampler?: SamplerConfig,
    fallbackWrap?: number,
    fallbackFlipY?: boolean
) {
    const wrap =
        sampler?.wrap === "repeat"
            ? RepeatWrapping
            : sampler?.wrap === "clamp"
            ? ClampToEdgeWrapping
            : fallbackWrap ?? ClampToEdgeWrapping;
    tex.wrapS = wrap;
    tex.wrapT = wrap;
    if (sampler?.filter === "nearest") {
        tex.minFilter = NearestFilter;
        tex.magFilter = NearestFilter;
        tex.generateMipmaps = false;
    } else if (sampler?.filter === "mipmap") {
        tex.minFilter = LinearMipmapLinearFilter;
        tex.magFilter = LinearFilter;
        tex.generateMipmaps = true;
    } else {
        tex.minFilter = LinearFilter;
        tex.magFilter = LinearFilter;
        tex.generateMipmaps = false;
    }
    tex.flipY = sampler?.vflip !== undefined ? sampler.vflip : fallbackFlipY ?? true;
}

export function stripGlslComments(code: string): string {
    return code.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\/\/[^\n]*/g, "");
}

// three.js only sets float/int precision. GLSL ES 3.00 defaults sampler2D/samplerCube to lowp,
// and drivers that honour it (e.g. Mesa radeonsi evaluates lowp/mediump as fp16) round every
// texture read to ~11 bits. Shadertoy uses highp samplers; shaders that store integer data in
// buffers (e.g. 24-bit words in Ncjczd) decode to noise without this.
export const HIGHP_SAMPLERS = "precision highp sampler2D;\nprecision highp samplerCube;";

export function injectShadertoyDefines(code: string): string {
    if (!code) return code;
    let out = injectGamepadUniform(code);
    // Detect user definitions on comment-free code: a commented-out "//#define saturate" must not count.
    const active = stripGlslComments(out);
    const defines: string[] = [];
    if (!/#define\s+HW_PERFORMANCE\b/.test(active)) {
        defines.push("#define HW_PERFORMANCE 1");
    }
    if (!/(?:#define\s+saturate\b|\b(?:float|vec2|vec3|vec4)\s+saturate\s*\()/.test(active)) {
        // three.js already defines a saturate macro when rendering to the screen (tone-mapping chunk)
        // but not for offscreen targets; #ifndef avoids a macro-redefinition compile error on screen.
        defines.push("#ifndef saturate\n#define saturate(a) clamp(a, 0.0, 1.0)\n#endif");
    }
    defines.push(HIGHP_SAMPLERS);
    if (defines.length > 0) {
        const header = defines.join("\n") + "\n";
        if (/^\s*#version\b[^\n]*\n/.test(out)) {
            out = out.replace(/^(\s*#version\b[^\n]*\n)/, `$1${header}`);
        } else {
            out = header + out;
        }
    }
    return out;
}

export function getCurrentDateVector(): Vector4 {
    const currentDate = new Date();
    return new Vector4(
        currentDate.getFullYear(),
        currentDate.getMonth(),
        currentDate.getDate(),
        currentDate.getHours() * 3600.0 +
            currentDate.getMinutes() * 60.0 +
            currentDate.getSeconds() +
            currentDate.getMilliseconds() / 1000.0
    );
}
