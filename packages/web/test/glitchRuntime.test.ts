// Ported from src/content/analyzer/glitchRuntime.test.ts (jest -> vitest).
import { describe, expect, it, vi, type Mock, type Mocked } from 'vitest';
import {
    GlitchRuntime,
    DEFAULT_GLITCH_INTENSITY,
    type GlitchPassLike,
} from "../src/render/glitch/glitchRuntime";

function fakePass() {
    const pass = {
        setAutoEnabled: vi.fn(),
        setModePool: vi.fn(),
        setIntensity: vi.fn(),
        setLockedMode: vi.fn(),
        setSize: vi.fn(),
        triggerBurst: vi.fn(),
    };
    return pass as Mocked<GlitchPassLike>;
}

const last = (fn: Mock) => fn.mock.calls[fn.mock.calls.length - 1]?.[0];

describe("GlitchRuntime", () => {
    it("pushes user settings into the pass on attach", () => {
        const rt = new GlitchRuntime();
        rt.updateSettings({
            auto: false,
            pool: [3, 1],
            intensity: 0.5,
            size: "xl",
        });
        const pass = fakePass();
        rt.attach(pass);
        expect(last(pass.setAutoEnabled as Mock)).toBe(false);
        expect(last(pass.setModePool as Mock)).toEqual([1, 3]);
        expect(last(pass.setIntensity as Mock)).toBe(0.5);
        expect(last(pass.setSize as Mock)).toBe("xl");
        expect(last(pass.setLockedMode as Mock)).toBeNull();
    });

    it("scene override wins over settings and release restores them", () => {
        const rt = new GlitchRuntime();
        const pass = fakePass();
        rt.attach(pass);
        rt.setSceneState({
            auto: false,
            lockedMode: 7,
            pool: null,
            intensity: 0.9,
        });
        expect(rt.getEffective()).toMatchObject({
            auto: false,
            lockedMode: 7,
            intensity: 0.9,
        });
        expect(last(pass.setLockedMode as Mock)).toBe(7);
        rt.setSceneState(null);
        expect(rt.getEffective()).toMatchObject({
            auto: true,
            lockedMode: null,
            intensity: DEFAULT_GLITCH_INTENSITY,
        });
    });

    it("manual lock wins over the scene lock", () => {
        const rt = new GlitchRuntime();
        rt.attach(fakePass());
        rt.setSceneState({ auto: false, lockedMode: 7, pool: null });
        rt.lock(12);
        expect(rt.getEffective().lockedMode).toBe(12);
        rt.lock(null);
        expect(rt.getEffective().lockedMode).toBe(7);
    });

    it("select follows a held lock, lockSelected locks/unlocks the selection", () => {
        const rt = new GlitchRuntime();
        rt.attach(fakePass());
        rt.select(20.4);
        expect(rt.getSelected()).toBe(20);
        expect(rt.getEffective().lockedMode).toBeNull();
        rt.lockSelected(true);
        expect(rt.getEffective().lockedMode).toBe(20);
        rt.select(99);
        expect(rt.getSelected()).toBe(47);
        expect(rt.getEffective().lockedMode).toBe(47);
        rt.lockSelected(false);
        expect(rt.getEffective().lockedMode).toBeNull();
    });

    it("live intensity overrides until the stored setting changes", () => {
        const rt = new GlitchRuntime();
        rt.attach(fakePass());
        rt.setSceneState({
            auto: true,
            lockedMode: null,
            pool: null,
            intensity: 0.8,
        });
        rt.setIntensity(0.3);
        expect(rt.getEffective().intensity).toBe(0.3);
        rt.updateSettings({ intensity: 0.6 });
        expect(rt.getEffective().intensity).toBe(0.8); // scene intensity again
    });

    it("only calls setSize when the tier changes", () => {
        const rt = new GlitchRuntime();
        const pass = fakePass();
        rt.attach(pass);
        rt.updateSettings({ auto: false });
        rt.updateSettings({ size: "small" });
        expect((pass.setSize as Mock).mock.calls.map((c) => c[0])).toEqual(
            ["random", "small"],
        );
    });

    it("trigger and preview fire bursts", () => {
        const rt = new GlitchRuntime();
        const pass = fakePass();
        rt.attach(pass);
        rt.trigger();
        rt.preview(5);
        rt.preview(77);
        expect((pass.triggerBurst as Mock).mock.calls).toEqual([
            [null],
            [5, 2.5],
        ]);
    });
});
