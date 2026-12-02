jest.mock("webextension-polyfill", () => ({
    __esModule: true,
    default: {
        storage: {
            local: {
                get: jest.fn(() => Promise.resolve({})),
                set: jest.fn(() => Promise.resolve()),
            },
        },
    },
}));

import browser from "webextension-polyfill";
import { dispatchGlitchTarget, isGlitchTarget } from "./glitchMappingActions";
import { GlitchRuntime } from "./glitchRuntime";
import {
    SETTINGS_APPLY_GLITCH_LAYER,
    SETTINGS_GLITCH_INTENSITY,
} from "@src/storage/storageConstants";

const press = { kind: "button" as const, pressed: true };
const release = { kind: "button" as const, pressed: false };
const momentary = { buttonMode: "momentary" as const, min: 0, max: 1 };
const toggle = { buttonMode: "toggle" as const, min: 0, max: 1 };

function runtime() {
    const rt = new GlitchRuntime();
    rt.attach({
        setAutoEnabled: jest.fn(),
        setModePool: jest.fn(),
        setIntensity: jest.fn(),
        setLockedMode: jest.fn(),
        setSize: jest.fn(),
        triggerBurst: jest.fn(),
    });
    return rt;
}

describe("glitch mapping actions", () => {
    beforeEach(() => jest.clearAllMocks());

    it("recognizes glitch targets", () => {
        expect(isGlitchTarget("glitchIntensity")).toBe(true);
        expect(isGlitchTarget("glitchMode:3")).toBe(true);
        expect(isGlitchTarget("nextShader")).toBe(false);
    });

    it("momentary glitchMode holds the effect while pressed", () => {
        const rt = runtime();
        dispatchGlitchTarget("glitchMode:9", press, momentary, rt);
        expect(rt.getManualLock()).toBe(9);
        dispatchGlitchTarget("glitchMode:9", release, momentary, rt);
        expect(rt.getManualLock()).toBeNull();
    });

    it("releasing a key does not clear a different held effect", () => {
        const rt = runtime();
        dispatchGlitchTarget("glitchMode:9", press, momentary, rt);
        dispatchGlitchTarget("glitchMode:4", press, momentary, rt);
        dispatchGlitchTarget("glitchMode:9", release, momentary, rt);
        expect(rt.getManualLock()).toBe(4);
    });

    it("toggle glitchMode flips on press only", () => {
        const rt = runtime();
        dispatchGlitchTarget("glitchMode:2", press, toggle, rt);
        dispatchGlitchTarget("glitchMode:2", release, toggle, rt);
        expect(rt.getManualLock()).toBe(2);
        dispatchGlitchTarget("glitchMode:2", press, toggle, rt);
        expect(rt.getManualLock()).toBeNull();
    });

    it("select knob + hold key + intensity knob", () => {
        jest.useFakeTimers();
        const rt = runtime();
        dispatchGlitchTarget(
            "glitchSelect",
            { kind: "fader", value01: 0.5, mapped: 23.5 },
            { min: 0, max: 47 },
            rt,
        );
        expect(rt.getSelected()).toBe(24);
        dispatchGlitchTarget("glitchLockSelected", press, momentary, rt);
        expect(rt.getEffective().lockedMode).toBe(24);
        dispatchGlitchTarget(
            "glitchSelect",
            { kind: "fader", value01: 0, mapped: 0 },
            { min: 0, max: 47 },
            rt,
        );
        expect(rt.getEffective().lockedMode).toBe(0);
        dispatchGlitchTarget(
            "glitchIntensity",
            { kind: "fader", value01: 0.75, mapped: 0.75 },
            { min: 0, max: 1 },
            rt,
        );
        expect(rt.getEffective().intensity).toBe(0.75);
        dispatchGlitchTarget("glitchLockSelected", release, momentary, rt);
        expect(rt.getEffective().lockedMode).toBeNull();

        expect(browser.storage.local.set).not.toHaveBeenCalled();
        jest.advanceTimersByTime(200);
        expect(browser.storage.local.set).toHaveBeenCalledWith({
            [SETTINGS_GLITCH_INTENSITY]: 0.75,
        });
        jest.useRealTimers();
    });

    it("a select button steps to the next effect", () => {
        const rt = runtime();
        rt.select(47);
        dispatchGlitchTarget("glitchSelect", press, momentary, rt);
        expect(rt.getSelected()).toBe(0);
    });

    it("toggleGlitch flips the stored auto flag (default on)", async () => {
        dispatchGlitchTarget("toggleGlitch", press, momentary, runtime());
        await Promise.resolve();
        await Promise.resolve();
        expect(browser.storage.local.set).toHaveBeenCalledWith({
            [SETTINGS_APPLY_GLITCH_LAYER]: false,
        });
    });
});
