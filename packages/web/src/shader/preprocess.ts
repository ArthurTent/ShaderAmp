// Wrappers copied from ShaderAmp/src/helpers/vrShader.ts; defines follow
// src/content/analyzer/shaderCompiler.ts injectShadertoyDefines.
import { injectGamepadUniform } from '../input/gamepadUniform';

/** Same order as the extension: block comments first, so a `//` inside a block comment can't eat code. */
export const stripGlslComments = (src: string): string =>
    src.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, '');

export const hasMainVR = (code?: string | null): boolean =>
    !!code && /\bvoid\s+mainVR\s*\(/.test(stripGlslComments(code));

const VR_UNIFORM_DECLS = 'uniform int iVRMode;\nvarying vec3 vRayOri;\nvarying vec3 vRayDir;\n';

export function injectRuntimeWrappers(code: string): string {
    if (!code || code.includes('iTransitionOpacity')) return code;

    const isVR = hasMainVR(code);
    let processed = 'uniform float iTransitionOpacity;\n';
    if (isVR && !/\biVRMode\b/.test(stripGlslComments(code))) {
        processed += VR_UNIFORM_DECLS;
    }
    processed += code;
    processed = processed.replace(/\bvoid\s+main\s*\(\s*(void)?\s*\)/g, 'void shaderamp_main_fade()');
    if (isVR) {
        processed += '\nvoid main() {\n' +
            '    if (iVRMode == 1) { mainVR(gl_FragColor, vUv * iResolution.xy, vRayOri, normalize(vRayDir)); }\n' +
            '    else { shaderamp_main_fade(); }\n' +
            '    gl_FragColor *= iTransitionOpacity;\n' +
            '}\n';
    } else {
        processed += '\nvoid main() {\n    shaderamp_main_fade();\n    gl_FragColor *= iTransitionOpacity;\n}\n';
    }
    return processed;
}

// three.js already defines a saturate macro when rendering to the screen (tone-mapping chunk)
// but not for offscreen targets; #ifndef avoids a macro-redefinition compile error on screen.
const SATURATE_DEFINE = '#ifndef saturate\n#define saturate(a) clamp(a, 0.0, 1.0)\n#endif';

// three.js only sets float/int precision; GLSL ES 3.00 defaults sampler2D/samplerCube to lowp,
// which some drivers (Mesa radeonsi) evaluate as fp16. Shadertoy uses highp samplers.
export const HIGHP_SAMPLERS = 'precision highp sampler2D;\nprecision highp samplerCube;';

/**
 * Shadertoy built-ins three.js doesn't provide (extension: shaderCompiler.ts injectShadertoyDefines):
 * iGamepad, HW_PERFORMANCE, saturate() and highp samplers. Inserted after `#version` if present.
 * Unlike the extension it is idempotent (the highp precision lines are added only once).
 */
export function injectShadertoyDefines(code: string): string {
    if (!code) return code;
    let out = injectGamepadUniform(code);
    const active = stripGlslComments(out);
    const defines: string[] = [];
    if (!/#define\s+HW_PERFORMANCE\b/.test(active)) defines.push('#define HW_PERFORMANCE 1');
    if (!/(?:#define\s+saturate\b|\b(?:float|vec2|vec3|vec4)\s+saturate\s*\()/.test(active)) defines.push(SATURATE_DEFINE);
    if (!/precision\s+highp\s+sampler2D\s*;/.test(active)) defines.push(HIGHP_SAMPLERS);
    if (defines.length > 0) {
        const header = defines.join('\n') + '\n';
        out = /^\s*#version\b[^\n]*\n/.test(out)
            ? out.replace(/^(\s*#version\b[^\n]*\n)/, `$1${header}`)
            : header + out;
    }
    return out;
}

export function prepareMainShader(code: string): string {
    return injectRuntimeWrappers(injectShadertoyDefines(code));
}

export function prepareBufferShader(code: string): string {
    return injectShadertoyDefines(code);
}
