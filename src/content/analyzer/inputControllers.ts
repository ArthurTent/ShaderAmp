import browser from "webextension-polyfill";
import type { JoystickEvent } from "@src/helpers/joystickService";
import type { MidiEvent } from "@src/helpers/midiService";
import type { JoystickMappings, MidiMappings } from "@src/helpers/types";
import { NEXT_SHADER, PREV_SHADER } from "@src/helpers/constants";
import { SETTINGS_EQ_GAINS } from "@src/storage/storageConstants";
import { isSceneTarget, dispatchSceneTarget } from "@src/helpers/sceneMappingActions";
import { isOverlayTarget, dispatchOverlayTarget } from "@src/helpers/overlayMappingActions";
import { logger } from "@src/helpers/logger";
import { KEYBOARD_TEXTURE_WIDTH } from "../keyboardTexture";
import {
    JOYSTICK_TEXTURE_WIDTH,
    MIDI_TEXTURE_WIDTH,
} from "./constants";
import type { TUniform } from "./types";
import type { GlitchController } from "./glitchRuntime";
import { dispatchGlitchTarget, isGlitchTarget } from "./glitchMappingActions";

const SPECIAL_KEY_CODES: Record<string, number> = {
    Space: 32,
    Enter: 13,
    Escape: 27,
    Backspace: 8,
    Tab: 9,
    ShiftLeft: 16,
    ShiftRight: 16,
    ControlLeft: 17,
    ControlRight: 17,
    AltLeft: 18,
    AltRight: 18,
    CapsLock: 20,
    ArrowLeft: 37,
    ArrowUp: 38,
    ArrowRight: 39,
    ArrowDown: 40,
};

export function getKeyboardKeyCode(event: KeyboardEvent): number | null {
    if (event.keyCode != null && event.keyCode > 0 && event.keyCode < KEYBOARD_TEXTURE_WIDTH) {
        return event.keyCode;
    }
    if (event.key && event.key.length === 1) {
        const code = event.key.toUpperCase().charCodeAt(0);
        if (code >= 0 && code < KEYBOARD_TEXTURE_WIDTH) return code;
    }
    if (event.code) {
        if (event.code in SPECIAL_KEY_CODES) return SPECIAL_KEY_CODES[event.code];
        if (event.code.startsWith("Digit") && event.code.length === 6) {
            return 48 + Number(event.code[5]);
        }
        if (event.code.startsWith("Key") && event.code.length === 4) {
            return event.code.charCodeAt(3);
        }
    }
    return null;
}

export type JoystickDispatchContext = {
    evt: JoystickEvent;
    mappings: JoystickMappings;
    frequencyBins: number;
    midiFftInjection: Float32Array;
    joystickState: Uint8Array;
    activeAxisMappings: Set<string>;
    overlayThrottle: any;
    tuniform: TUniform | undefined;
    getMainUniforms: () => TUniform | undefined;
    resetTime: (u: TUniform) => void;
    glitch?: GlitchController;
};

/**
 * Shared handler for both direct Gamepad/Joystick events and relayed JOYSTICK_EVENT messages.
 */
export function processJoystickEvent(ctx: JoystickDispatchContext) {
    const {
        evt,
        mappings,
        frequencyBins,
        midiFftInjection,
        joystickState,
        activeAxisMappings,
        overlayThrottle,
        tuniform,
        getMainUniforms,
        resetTime,
        glitch,
    } = ctx;

    for (const mapping of mappings) {
        const src = mapping.source;
        const evtIsButton = evt.type === "button_down" || evt.type === "button_up";
        const evtIsAxis = evt.type === "axis";
        if (src.type === "button" && !evtIsButton) continue;
        if (src.type === "axis" && !evtIsAxis) continue;
        if (src.gamepadIndex !== evt.gamepadIndex) continue;
        if (src.index !== evt.index) continue;

        const rawNorm = evtIsAxis ? (evt.value + 1) / 2 : evt.value;
        const mapped = mapping.min + rawNorm * (mapping.max - mapping.min);
        const target = mapping.target;
        const isPress = evt.type === "button_down";
        const isDiscrete =
            target !== "speedDivider" &&
            target !== "volumeAmplifier" &&
            !target.startsWith("uniform:") &&
            target !== "fftInject" &&
            target !== "mouseX" &&
            target !== "mouseY";

        let shouldTrigger: boolean;
        if (evtIsButton) {
            shouldTrigger = isPress;
        } else if (isDiscrete) {
            if (evt.value !== 0 && !activeAxisMappings.has(mapping.id)) {
                activeAxisMappings.add(mapping.id);
                shouldTrigger = true;
            } else if (evt.value === 0) {
                activeAxisMappings.delete(mapping.id);
                shouldTrigger = false;
            } else {
                shouldTrigger = false;
            }
        } else {
            shouldTrigger = true;
        }

        if (isGlitchTarget(target)) {
            dispatchGlitchTarget(
                target,
                evtIsButton
                    ? { kind: "button", pressed: isPress }
                    : { kind: "fader", value01: Math.max(0, Math.min(1, rawNorm)), mapped },
                mapping,
                glitch
            );
        } else if (target === "prevShader") {
            if (shouldTrigger) browser.runtime.sendMessage({ command: PREV_SHADER }).catch(() => {});
        } else if (target === "nextShader") {
            if (shouldTrigger) browser.runtime.sendMessage({ command: NEXT_SHADER }).catch(() => {});
        } else if (target === "resetTime") {
            const u = getMainUniforms();
            if (shouldTrigger && u) resetTime(u);
        } else if (target === "randomizeBeat") {
            if (shouldTrigger) {
                browser.storage.local.get("settings.randomizeBeat").then((r) => {
                    browser.storage.local.set({ "settings.randomizeBeat": !r["settings.randomizeBeat"] });
                });
            }
        } else if (target === "toggleShaderFade") {
            if (shouldTrigger) {
                const { key, defaultVal } = TOGGLE_STORAGE_MAP[target];
                browser.storage.local.get(key).then((r) => {
                    browser.storage.local.set({ [key]: !(r[key] ?? defaultVal ?? false) });
                });
            }
        } else if (target === "speedDivider") {
            browser.storage.local.set({ "settings.speedDivider": Math.round(mapped) });
        } else if (target === "volumeAmplifier") {
            browser.storage.local.set({ "settings.volumeAmplifier": mapped });
        } else if (target === "fftInject") {
            const bin = Math.floor(rawNorm * frequencyBins);
            if (bin < midiFftInjection.length) {
                midiFftInjection[bin] = Math.min(evt.value * 255, 254);
            }
        } else if (target === "mouseX") {
            if (tuniform?.iMouse) {
                tuniform.iMouse.value.x = rawNorm * tuniform.iResolution.value.x;
                if (tuniform.iMouse.value.z > 0) tuniform.iMouse.value.z = tuniform.iMouse.value.x;
            }
        } else if (target === "mouseY") {
            if (tuniform?.iMouse) {
                tuniform.iMouse.value.y = rawNorm * tuniform.iResolution.value.y;
                if (tuniform.iMouse.value.z > 0) tuniform.iMouse.value.w = tuniform.iMouse.value.y;
            }
        } else if (target === "mouseButton") {
            if (tuniform?.iMouse) {
                if (isPress) {
                    tuniform.iMouse.value.z = Math.abs(tuniform.iMouse.value.x);
                    tuniform.iMouse.value.w = Math.abs(tuniform.iMouse.value.y);
                } else if (evt.type === "button_up") {
                    tuniform.iMouse.value.z = -Math.abs(tuniform.iMouse.value.z);
                    tuniform.iMouse.value.w = -Math.abs(tuniform.iMouse.value.w);
                }
            }
        } else if (target.startsWith("uniform:")) {
            const uniformName = target.slice(8);
            const u = getMainUniforms();
            if (u?.[uniformName] !== undefined) {
                u[uniformName].value = mapped;
            }
        } else if (isOverlayTarget(target)) {
            if (evtIsButton) {
                dispatchOverlayTarget(target, { kind: "button", pressed: isPress }, mapping, overlayThrottle);
            } else {
                dispatchOverlayTarget(
                    target,
                    { kind: "fader", value01: Math.min(1, Math.abs(evt.value)) },
                    mapping,
                    overlayThrottle
                );
            }
        } else if (isSceneTarget(target)) {
            if (shouldTrigger) dispatchSceneTarget(target);
        } else if (target.startsWith("selectShader:")) {
            const shaderId = target.slice(13);
            if (shouldTrigger) {
                browser.runtime.sendMessage({ command: "SELECT_SHADER_BY_ID", shaderId }).catch(() => {});
            }
        }
    }

    if (evt.type === "axis" && evt.index < JOYSTICK_TEXTURE_WIDTH) {
        joystickState[evt.index] = Math.round(((evt.value + 1) / 2) * 255);
    } else if (evt.type === "button_down" && evt.index < JOYSTICK_TEXTURE_WIDTH) {
        joystickState[JOYSTICK_TEXTURE_WIDTH + evt.index] = 255;
        joystickState[JOYSTICK_TEXTURE_WIDTH * 2 + evt.index] = 255;
        joystickState[JOYSTICK_TEXTURE_WIDTH * 3 + evt.index] = 0;
    } else if (evt.type === "button_up" && evt.index < JOYSTICK_TEXTURE_WIDTH) {
        joystickState[JOYSTICK_TEXTURE_WIDTH + evt.index] = 0;
        joystickState[JOYSTICK_TEXTURE_WIDTH * 2 + evt.index] = 0;
        joystickState[JOYSTICK_TEXTURE_WIDTH * 3 + evt.index] = 255;
    }
}

export type MidiDispatchContext = {
    evt: MidiEvent;
    mappings: MidiMappings;
    frequencyBins: number;
    shaderName: string;
    midiFftInjection: Float32Array;
    midiState: Uint8Array;
    midiRelativeAcc: Map<string, number>;
    eqGains: number[];
    overlayThrottle: any;
    tuniform: TUniform | undefined;
    getMainUniforms: () => TUniform | undefined;
    resetTime: (u: TUniform) => void;
    glitch?: GlitchController;
};

const TOGGLE_STORAGE_MAP: Record<string, { key: string; defaultVal?: boolean }> = {
    randomizeBeat: { key: "settings.randomizeBeat" },
    toggleRandomizeShaders: { key: "settings.randomizeShaders" },
    toggleShaderCredits: { key: "state.showshadercredits" },
    toggleTabTitle: { key: "settings.showTabTitle" },
    toggleFps: { key: "settings.showFps" },
    toggleShaderFade: { key: "settings.shaderFade", defaultVal: true },
    toggleWebcam: { key: "settings.useWebcam" },
    toggleWebcamAudio: { key: "settings.useWebcamAudio" },
    toggleDisplayCapture: { key: "settings.useDisplayCapture" },
    toggleEnableIAmplifiedTime: { key: "settings.enableIAmplifiedTime" },
};

export function processMidiEvent(ctx: MidiDispatchContext) {
    const {
        evt,
        mappings,
        frequencyBins,
        shaderName,
        midiFftInjection,
        midiState,
        midiRelativeAcc,
        eqGains,
        overlayThrottle,
        tuniform,
        getMainUniforms,
        resetTime,
        glitch,
    } = ctx;

    for (const mapping of mappings) {
        const src = mapping.source;
        const matchType =
            evt.type === src.type ||
            (evt.type === "noteon" && src.type === "noteon") ||
            (evt.type === "noteoff" && src.type === "noteon");
        if (!matchType || src.channel !== evt.channel || src.number !== evt.number) continue;

        let mapped: number;
        if (mapping.encoderMode === "relative") {
            const range = mapping.max - mapping.min;
            const step = range / 64;
            const delta = evt.value <= 63 ? evt.value * step : (evt.value - 128) * step;
            const prev = midiRelativeAcc.get(mapping.id) ?? (mapping.min + mapping.max) / 2;
            mapped = Math.min(mapping.max, Math.max(mapping.min, prev + delta));
            midiRelativeAcc.set(mapping.id, mapped);
        } else {
            const normalized = evt.value / 127;
            mapped = mapping.min + normalized * (mapping.max - mapping.min);
            if (mapping.step) mapped = Math.round(mapped / mapping.step) * mapping.step;
        }
        const target = mapping.target;

        if (isGlitchTarget(target)) {
            dispatchGlitchTarget(
                target,
                mapping.source.type === "noteon"
                    ? { kind: "button", pressed: evt.type === "noteon" }
                    : { kind: "fader", value01: evt.value / 127, mapped },
                mapping,
                glitch
            );
        } else if (target === "prevShader") {
            if (evt.type === "noteon") browser.runtime.sendMessage({ command: PREV_SHADER }).catch(() => {});
        } else if (target === "nextShader") {
            if (evt.type === "noteon") browser.runtime.sendMessage({ command: NEXT_SHADER }).catch(() => {});
        } else if (target === "resetTime") {
            const u = getMainUniforms();
            if (evt.type === "noteon" && tuniform && u) resetTime(u);
        } else if (target in TOGGLE_STORAGE_MAP) {
            if (evt.type === "noteon") {
                const { key, defaultVal } = TOGGLE_STORAGE_MAP[target];
                browser.storage.local.get(key).then((r) => {
                    browser.storage.local.set({ [key]: !(r[key] ?? defaultVal ?? false) });
                });
            }
        } else if (target === "randomizeTime") {
            browser.storage.local.set({ "settings.randomizeTime": Math.round(mapped) });
        } else if (target === "randomizeVariation") {
            browser.storage.local.set({ "settings.randomizeVariation": Math.round(mapped) });
        } else if (target === "randomizeBeatInterval") {
            browser.storage.local.set({ "settings.randomizeBeatInterval": Math.round(mapped) });
        } else if (target.startsWith("eqBand:")) {
            const bandIndex = parseInt(target.slice(7), 10);
            if (!Number.isNaN(bandIndex) && bandIndex >= 0 && bandIndex < eqGains.length) {
                eqGains[bandIndex] = Math.min(mapping.max, Math.max(mapping.min, mapped));
                browser.storage.local.set({ [SETTINGS_EQ_GAINS]: [...eqGains] });
            }
        } else if (target === "renderScale") {
            const RENDER_PRESETS = [1.0, 0.75, 2 / 3, 0.5, 1 / 3, 0.25];
            const idx = Math.min(RENDER_PRESETS.length - 1, Math.round((evt.value / 127) * (RENDER_PRESETS.length - 1)));
            browser.storage.local.set({ "settings.renderScale": RENDER_PRESETS[idx] });
        } else if (target === "speedDivider") {
            browser.storage.local.set({ "settings.speedDivider": Math.round(mapped) });
        } else if (target === "volumeAmplifier") {
            browser.storage.local.set({ "settings.volumeAmplifier": mapped });
        } else if (target === "fftInject") {
            const bin = Math.floor((evt.number / 128) * frequencyBins);
            if (bin < midiFftInjection.length) {
                midiFftInjection[bin] = Math.min(evt.value * 2, 254);
            }
        } else if (target.startsWith("uniform:")) {
            const uniformName = target.slice(8);
            const storageKey = `customUniforms_${shaderName}`;
            const u = getMainUniforms();
            if (mapping.buttonMode === "toggle" && evt.type === "noteon" && evt.value > 0) {
                browser.storage.local.get(storageKey).then((saved) => {
                    const current = saved[storageKey] ?? {};
                    const flipped = current[uniformName] ? 0 : 1;
                    browser.storage.local.set({ [storageKey]: { ...current, [uniformName]: flipped } });
                    if (u?.[uniformName] !== undefined) u[uniformName].value = flipped;
                });
            } else if (mapping.buttonMode === "momentary" && (evt.type === "noteon" || evt.type === "noteoff")) {
                const momentaryVal = evt.type === "noteoff" ? mapping.min : mapping.max;
                if (u?.[uniformName] !== undefined) u[uniformName].value = momentaryVal;
                browser.storage.local.get(storageKey).then((saved) => {
                    const current = saved[storageKey] ?? {};
                    browser.storage.local.set({ [storageKey]: { ...current, [uniformName]: momentaryVal } });
                });
            } else if (mapping.buttonMode !== "toggle" && mapping.buttonMode !== "momentary" && evt.type !== "noteoff") {
                if (u?.[uniformName] !== undefined) u[uniformName].value = mapped;
                browser.storage.local.get(storageKey).then((saved) => {
                    const current = saved[storageKey] ?? {};
                    browser.storage.local.set({ [storageKey]: { ...current, [uniformName]: mapped } });
                });
            }
        } else if (isOverlayTarget(target)) {
            if (mapping.source.type === "noteon") {
                if (evt.type === "noteon" || evt.type === "noteoff") {
                    dispatchOverlayTarget(target, { kind: "button", pressed: evt.type === "noteon" }, mapping, overlayThrottle);
                }
            } else if (evt.type === "cc") {
                const value01 =
                    mapping.max !== mapping.min
                        ? Math.min(1, Math.max(0, (mapped - mapping.min) / (mapping.max - mapping.min)))
                        : evt.value / 127;
                dispatchOverlayTarget(target, { kind: "fader", value01 }, mapping, overlayThrottle);
            }
        } else if (isSceneTarget(target)) {
            if (evt.type === "noteon") {
                logger.content.log("ShaderAmp", "MIDI ch%d note %d -> %s", evt.channel, evt.number, target);
                dispatchSceneTarget(target);
            }
        } else if (target.startsWith("selectShader:")) {
            const shaderId = target.slice(13);
            if (evt.type === "noteon") {
                browser.runtime.sendMessage({ command: "SELECT_SHADER_BY_ID", shaderId }).catch(() => {});
            }
        }
    }

    const note = evt.number;
    if (note < MIDI_TEXTURE_WIDTH) {
        if (evt.type === "noteon") {
            midiState[note] = 255;
            midiState[MIDI_TEXTURE_WIDTH + note] = 255;
            midiState[MIDI_TEXTURE_WIDTH * 2 + note] = 0;
            midiState[MIDI_TEXTURE_WIDTH * 3 + note] = evt.value * 2;
        } else if (evt.type === "noteoff") {
            midiState[note] = 0;
            midiState[MIDI_TEXTURE_WIDTH + note] = 0;
            midiState[MIDI_TEXTURE_WIDTH * 2 + note] = 255;
        }
    }
}
