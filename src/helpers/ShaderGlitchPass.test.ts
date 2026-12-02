import { ShaderMaterial, DataTexture } from "three";
import { ShaderGlitchPass, GLITCH_MODES } from "./ShaderGlitchPass";

const fakeGl = () =>
    ({
        getRenderTarget: jest.fn(() => null),
        setRenderTarget: jest.fn(),
        clear: jest.fn(),
        render: jest.fn(),
    }) as any;

const audio = new DataTexture(new Uint8Array(4), 1, 1);

/** Renders frames with periodic bass spikes so beats (and auto bursts) fire. */
function run(pass: ShaderGlitchPass, seconds: number, start = 0, fps = 60) {
    const gl = fakeGl();
    const src = new ShaderMaterial();
    const modes = new Set<number>();
    let maxEnv = 0;
    for (let f = 0; f < seconds * fps; f++) {
        const t = start + f / fps;
        const bass = f % 30 === 0 ? 0.9 : 0.1;
        pass.render(gl, src, t, t, audio, bass);
        const env = pass.material.uniforms.uGlitchActive.value as number;
        maxEnv = Math.max(maxEnv, env);
        if (env > 0) modes.add(pass.material.uniforms.uPrimaryMode.value);
    }
    return { modes, maxEnv };
}

describe("ShaderGlitchPass controls", () => {
    beforeAll(() => jest.spyOn(console, "log").mockImplementation(() => {}));

    it("auto bursts only pick from the custom pool", () => {
        const pass = new ShaderGlitchPass(8, 8, audio, "dathor");
        pass.setModePool([4, 8, 9]);
        const { modes, maxEnv } = run(pass, 30);
        expect(maxEnv).toBeGreaterThan(0);
        expect(Array.from(modes).every((m) => [4, 8, 9].includes(m))).toBe(
            true,
        );
    });

    it("auto disabled → no bursts and idle", () => {
        const pass = new ShaderGlitchPass(8, 8, audio);
        pass.setAutoEnabled(false);
        const { maxEnv } = run(pass, 10);
        expect(maxEnv).toBe(0);
        expect(pass.isIdle()).toBe(true);
    });

    it("an empty custom pool disables auto bursts", () => {
        const pass = new ShaderGlitchPass(8, 8, audio);
        pass.setModePool([]);
        expect(run(pass, 10).maxEnv).toBe(0);
    });

    it("manual trigger works with auto disabled", () => {
        const pass = new ShaderGlitchPass(8, 8, audio);
        pass.setAutoEnabled(false);
        pass.triggerBurst(31, 0.5);
        expect(pass.isIdle()).toBe(false);
        const { modes, maxEnv } = run(pass, 0.4);
        expect(maxEnv).toBeGreaterThan(0);
        expect(Array.from(modes)).toEqual([31]);
        run(pass, 1, 0.4);
        expect(pass.isIdle()).toBe(true);
    });

    it("lock keeps the pass active with the locked mode", () => {
        const pass = new ShaderGlitchPass(8, 8, audio);
        pass.setAutoEnabled(false);
        pass.setLockedMode(17);
        expect(pass.isIdle()).toBe(false);
        const { modes } = run(pass, 2);
        expect(Array.from(modes)).toEqual([17]);
        pass.setLockedMode(null);
        expect(pass.isIdle()).toBe(true);
    });

    it("external envelope overrides the burst logic", () => {
        const pass = new ShaderGlitchPass(8, 8, audio);
        pass.setAutoEnabled(false);
        pass.setExternalEnvelope(0.5, 22);
        run(pass, 0.1);
        expect(pass.material.uniforms.uGlitchActive.value).toBeCloseTo(0.5);
        expect(pass.material.uniforms.uPrimaryMode.value).toBe(22);
        pass.setExternalEnvelope(null);
        expect(pass.isIdle()).toBe(true);
    });

    it("clamps intensity and ignores invalid values", () => {
        const pass = new ShaderGlitchPass(8, 8, audio);
        pass.setIntensity(3);
        expect(pass.getIntensity()).toBe(1);
        pass.setIntensity(NaN);
        expect(pass.getIntensity()).toBe(1);
        expect(GLITCH_MODES).toHaveLength(48);
    });
});
