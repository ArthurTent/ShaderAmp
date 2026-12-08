import { HIGHP_SAMPLERS, injectShadertoyDefines } from "./shaderCompiler";

const SATURATE_GUARD = "#ifndef saturate\n#define saturate(a) clamp(a, 0.0, 1.0)\n#endif";

describe("injectShadertoyDefines", () => {
    it("adds a guarded saturate macro when the shader only has a commented-out define", () => {
        const code = "//#define saturate(a) clamp(a, 0.0, 1.0)\nfloat f(float x){ return saturate(x); }";
        const out = injectShadertoyDefines(code);
        expect(out).toContain(SATURATE_GUARD);
        expect(out).toContain("#define HW_PERFORMANCE 1");
    });

    it("ignores definitions inside block comments", () => {
        const out = injectShadertoyDefines("/* #define HW_PERFORMANCE 0 \n float saturate(float x) */ void main(){}");
        expect(out).toContain(SATURATE_GUARD);
        expect(out).toContain("#define HW_PERFORMANCE 1");
    });

    it("leaves active user definitions alone", () => {
        const macro = injectShadertoyDefines("#define saturate(x) clamp(x,0.,1.)\nvoid main(){}");
        expect(macro).not.toContain("#ifndef saturate");
        const fn = injectShadertoyDefines("vec3 saturate(vec3 x){ return clamp(x,0.,1.); }\nvoid main(){}");
        expect(fn).not.toContain("#ifndef saturate");
    });

    it("keeps the defines after a #version line", () => {
        const out = injectShadertoyDefines("#version 300 es\nvoid main(){}");
        expect(out.startsWith("#version 300 es\n#define HW_PERFORMANCE 1")).toBe(true);
    });

    it("declares highp sampler precision (three.js leaves samplers at the lowp default)", () => {
        const out = injectShadertoyDefines("void main(){}");
        expect(out).toContain(HIGHP_SAMPLERS);
        expect(out.indexOf(HIGHP_SAMPLERS)).toBeLessThan(out.indexOf("void main"));
        const versioned = injectShadertoyDefines("#version 300 es\nvoid main(){}");
        expect(versioned.startsWith("#version 300 es\n")).toBe(true);
        expect(versioned).toContain(HIGHP_SAMPLERS);
    });
});
