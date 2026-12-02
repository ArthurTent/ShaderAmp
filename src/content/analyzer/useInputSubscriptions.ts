import { useEffect, type MutableRefObject } from "react";
import browser from "webextension-polyfill";
import type { WebGLRenderer } from "three";
import {
    SETTINGS_APPLY_GLITCH_LAYER,
    SETTINGS_GLITCH_LAYER_SIZE,
    SETTINGS_GLITCH_POOL,
    SETTINGS_GLITCH_INTENSITY,
    SETTINGS_GLITCH_IN_TRANSITIONS,
    SETTINGS_MIDI_ENABLED,
    SETTINGS_MIDI_MAPPINGS,
    SETTINGS_ENABLE_IAMPLIFIED_TIME,
    SETTINGS_WAIT_FOR_AUDIO,
    SETTINGS_JOYSTICK_ENABLED,
    SETTINGS_JOYSTICK_MAPPINGS,
    SETTINGS_EQ_GAINS,
    STATE_SCENE_CLOCK_PAUSED,
    SETTINGS_TRACK_SYNC,
    SETTINGS_VIDEO_FOLLOW_TIME,
} from "@src/storage/storageConstants";
import type { GlitchLayerSize } from "@src/helpers/glitchModes";
import type { GlitchController, GlitchUserSettings } from "./glitchRuntime";
import type { JoystickMappings, MidiMappings } from "@src/helpers/types";
import type { JoystickEvent } from "@src/helpers/joystickService";
import { createOverlayOpacityThrottle } from "@src/helpers/overlayMappingActions";
import { releaseAllKeys, resetKeyboardState, setKeyDown, type KeyboardState } from "../keyboardTexture";
import { getKeyboardKeyCode, processJoystickEvent, processMidiEvent } from "./inputControllers";
import type { MaterialProps, TUniform } from "./types";

export function usePointerUniform(
    threeProps: MaterialProps | undefined,
    gl: WebGLRenderer,
    renderScale: number,
    mouseClickFrameRef: MutableRefObject<boolean>
): void {
    useEffect(() => {
        if (!threeProps) return;

        let isMouseDown = false;
        const canvasEl = gl?.domElement as HTMLCanvasElement | undefined;
        const prevTouchAction = canvasEl?.style.touchAction ?? "";
        if (canvasEl) canvasEl.style.touchAction = "none";

        const setXY = (event: PointerEvent) => {
            const m = threeProps.tuniform?.iMouse?.value;
            if (!m) return;
            m.x = event.clientX * renderScale;
            m.y = (window.innerHeight - event.clientY) * renderScale;
        };

        const handlePointerMove = (event: PointerEvent) => {
            if (isMouseDown && event.isPrimary) setXY(event);
        };

        const handlePointerDown = (event: PointerEvent) => {
            if (!event.isPrimary || event.button !== 0) return;
            isMouseDown = true;
            const m = threeProps.tuniform?.iMouse?.value;
            if (!m) return;
            setXY(event);
            m.z = m.x;
            m.w = m.y;
            mouseClickFrameRef.current = true;
        };

        const release = () => {
            if (!isMouseDown) return;
            isMouseDown = false;
            const m = threeProps.tuniform?.iMouse?.value;
            if (!m) return;
            m.z = -Math.abs(m.z);
            m.w = -Math.abs(m.w);
        };

        const handlePointerUp = (event: PointerEvent) => {
            if (event.isPrimary && (event.button === 0 || event.type === "pointercancel")) release();
        };

        window.addEventListener("pointermove", handlePointerMove);
        window.addEventListener("pointerdown", handlePointerDown);
        window.addEventListener("pointerup", handlePointerUp);
        window.addEventListener("pointercancel", handlePointerUp);
        window.addEventListener("blur", release);

        return () => {
            window.removeEventListener("pointermove", handlePointerMove);
            window.removeEventListener("pointerdown", handlePointerDown);
            window.removeEventListener("pointerup", handlePointerUp);
            window.removeEventListener("pointercancel", handlePointerUp);
            window.removeEventListener("blur", release);
            if (canvasEl) canvasEl.style.touchAction = prevTouchAction;
        };
    }, [threeProps, gl, renderScale, mouseClickFrameRef]);
}

export function useKeyboardUniform(
    threeProps: MaterialProps | undefined,
    keyboardStateRef: MutableRefObject<KeyboardState>
): void {
    useEffect(() => {
        if (!threeProps) return;
        resetKeyboardState(keyboardStateRef.current);

        const handleKeyDown = (event: KeyboardEvent) => {
            const keyCode = getKeyboardKeyCode(event);
            if (keyCode !== null) setKeyDown(keyboardStateRef.current, keyCode, true);
        };

        const handleKeyUp = (event: KeyboardEvent) => {
            const keyCode = getKeyboardKeyCode(event);
            if (keyCode !== null) setKeyDown(keyboardStateRef.current, keyCode, false);
        };

        const handleBlur = () => releaseAllKeys(keyboardStateRef.current);

        window.addEventListener("keydown", handleKeyDown);
        window.addEventListener("keyup", handleKeyUp);
        window.addEventListener("blur", handleBlur);

        return () => {
            window.removeEventListener("keydown", handleKeyDown);
            window.removeEventListener("keyup", handleKeyUp);
            window.removeEventListener("blur", handleBlur);
        };
    }, [threeProps, keyboardStateRef]);
}

export function useStorageSettings(params: {
    onGlitchSettings: (partial: Partial<GlitchUserSettings>) => void;
    joystickEnabledRef: MutableRefObject<boolean>;
    joystickMappingsRef: MutableRefObject<JoystickMappings>;
    midiEnabledRef: MutableRefObject<boolean>;
    midiMappingsRef: MutableRefObject<MidiMappings>;
    eqGainsRef: MutableRefObject<number[]>;
    enableIAmplifiedTimeRef: MutableRefObject<boolean>;
    waitForAudioRef: MutableRefObject<boolean>;
    audioDetectedRef: MutableRefObject<boolean>;
    audioGateFramesRef: MutableRefObject<number>;
    clockPausedRef: MutableRefObject<boolean>;
    trackSyncEnabledRef: MutableRefObject<boolean>;
    videoFollowTimeRef: MutableRefObject<boolean>;
}): void {
    const {
        onGlitchSettings,
        joystickEnabledRef,
        joystickMappingsRef,
        midiEnabledRef,
        midiMappingsRef,
        eqGainsRef,
        enableIAmplifiedTimeRef,
        waitForAudioRef,
        audioDetectedRef,
        audioGateFramesRef,
        clockPausedRef,
        trackSyncEnabledRef,
        videoFollowTimeRef,
    } = params;

    useEffect(() => {
        browser.storage.local
            .get([
                SETTINGS_APPLY_GLITCH_LAYER,
                SETTINGS_GLITCH_LAYER_SIZE,
                SETTINGS_GLITCH_POOL,
                SETTINGS_GLITCH_INTENSITY,
                SETTINGS_GLITCH_IN_TRANSITIONS,
                SETTINGS_JOYSTICK_ENABLED,
                SETTINGS_JOYSTICK_MAPPINGS,
                SETTINGS_MIDI_ENABLED,
                SETTINGS_MIDI_MAPPINGS,
                SETTINGS_EQ_GAINS,
                SETTINGS_ENABLE_IAMPLIFIED_TIME,
                SETTINGS_WAIT_FOR_AUDIO,
                STATE_SCENE_CLOCK_PAUSED,
                SETTINGS_TRACK_SYNC,
                SETTINGS_VIDEO_FOLLOW_TIME,
            ])
            .then((result) => {
                const glitch: Partial<GlitchUserSettings> = {};
                if (result[SETTINGS_APPLY_GLITCH_LAYER] !== undefined) glitch.auto = Boolean(result[SETTINGS_APPLY_GLITCH_LAYER]);
                if (result[SETTINGS_GLITCH_LAYER_SIZE]) glitch.size = result[SETTINGS_GLITCH_LAYER_SIZE] as GlitchLayerSize;
                if (result[SETTINGS_GLITCH_POOL] !== undefined) glitch.pool = result[SETTINGS_GLITCH_POOL];
                if (typeof result[SETTINGS_GLITCH_INTENSITY] === "number") glitch.intensity = result[SETTINGS_GLITCH_INTENSITY];
                if (result[SETTINGS_GLITCH_IN_TRANSITIONS] !== undefined) glitch.inTransitions = Boolean(result[SETTINGS_GLITCH_IN_TRANSITIONS]);
                onGlitchSettings(glitch);
                joystickEnabledRef.current = result[SETTINGS_JOYSTICK_ENABLED] ?? false;
                joystickMappingsRef.current = result[SETTINGS_JOYSTICK_MAPPINGS] ?? [];
                midiEnabledRef.current = result[SETTINGS_MIDI_ENABLED] ?? false;
                midiMappingsRef.current = result[SETTINGS_MIDI_MAPPINGS] ?? [];
                if (Array.isArray(result[SETTINGS_EQ_GAINS])) {
                    eqGainsRef.current = [...result[SETTINGS_EQ_GAINS]];
                }
                enableIAmplifiedTimeRef.current = result[SETTINGS_ENABLE_IAMPLIFIED_TIME] ?? true;
                waitForAudioRef.current = result[SETTINGS_WAIT_FOR_AUDIO] ?? false;
                clockPausedRef.current = result[STATE_SCENE_CLOCK_PAUSED] ?? false;
                trackSyncEnabledRef.current = result[SETTINGS_TRACK_SYNC] ?? false;
                videoFollowTimeRef.current = result[SETTINGS_VIDEO_FOLLOW_TIME] ?? false;
            });

        const handleStorageChange = (changes: Record<string, any>) => {
            const glitch: Partial<GlitchUserSettings> = {};
            if (changes[SETTINGS_APPLY_GLITCH_LAYER] !== undefined) {
                glitch.auto = changes[SETTINGS_APPLY_GLITCH_LAYER].newValue ?? true;
            }
            if (changes[SETTINGS_GLITCH_LAYER_SIZE] !== undefined) {
                glitch.size = (changes[SETTINGS_GLITCH_LAYER_SIZE].newValue ?? "random") as GlitchLayerSize;
            }
            if (changes[SETTINGS_GLITCH_POOL] !== undefined) {
                glitch.pool = changes[SETTINGS_GLITCH_POOL].newValue ?? null;
            }
            if (changes[SETTINGS_GLITCH_INTENSITY] !== undefined && typeof changes[SETTINGS_GLITCH_INTENSITY].newValue === "number") {
                glitch.intensity = changes[SETTINGS_GLITCH_INTENSITY].newValue;
            }
            if (changes[SETTINGS_GLITCH_IN_TRANSITIONS] !== undefined) {
                glitch.inTransitions = Boolean(changes[SETTINGS_GLITCH_IN_TRANSITIONS].newValue);
            }
            if (Object.keys(glitch).length > 0) onGlitchSettings(glitch);
            if (changes[SETTINGS_JOYSTICK_ENABLED] !== undefined) {
                joystickEnabledRef.current = changes[SETTINGS_JOYSTICK_ENABLED].newValue ?? false;
            }
            if (changes[SETTINGS_JOYSTICK_MAPPINGS] !== undefined) {
                joystickMappingsRef.current = changes[SETTINGS_JOYSTICK_MAPPINGS].newValue ?? [];
            }
            if (changes[SETTINGS_MIDI_ENABLED] !== undefined) {
                midiEnabledRef.current = changes[SETTINGS_MIDI_ENABLED].newValue ?? false;
            }
            if (changes[SETTINGS_MIDI_MAPPINGS] !== undefined) {
                midiMappingsRef.current = changes[SETTINGS_MIDI_MAPPINGS].newValue ?? [];
            }
            if (changes[SETTINGS_EQ_GAINS] !== undefined && Array.isArray(changes[SETTINGS_EQ_GAINS].newValue)) {
                eqGainsRef.current = [...changes[SETTINGS_EQ_GAINS].newValue];
            }
            if (changes[SETTINGS_ENABLE_IAMPLIFIED_TIME] !== undefined) {
                enableIAmplifiedTimeRef.current = changes[SETTINGS_ENABLE_IAMPLIFIED_TIME].newValue ?? true;
            }
            if (changes[SETTINGS_WAIT_FOR_AUDIO] !== undefined) {
                const newValue = changes[SETTINGS_WAIT_FOR_AUDIO].newValue ?? false;
                waitForAudioRef.current = newValue;
                if (newValue) {
                    audioDetectedRef.current = false;
                    audioGateFramesRef.current = 0;
                }
            }
            if (changes[STATE_SCENE_CLOCK_PAUSED] !== undefined) {
                clockPausedRef.current = changes[STATE_SCENE_CLOCK_PAUSED].newValue ?? false;
            }
            if (changes[SETTINGS_TRACK_SYNC] !== undefined) {
                trackSyncEnabledRef.current = changes[SETTINGS_TRACK_SYNC].newValue ?? false;
            }
            if (changes[SETTINGS_VIDEO_FOLLOW_TIME] !== undefined) {
                videoFollowTimeRef.current = changes[SETTINGS_VIDEO_FOLLOW_TIME].newValue ?? false;
            }
        };

        browser.storage.onChanged.addListener(handleStorageChange);
        return () => {
            browser.storage.onChanged.removeListener(handleStorageChange);
        };
    }, []);
}

export function useJoystickSubscription(params: {
    threeProps: MaterialProps | undefined;
    joystickEnabledRef: MutableRefObject<boolean>;
    joystickMappingsRef: MutableRefObject<JoystickMappings>;
    joystickDirectActiveRef: MutableRefObject<boolean>;
    relayedGamepadRef: MutableRefObject<{ axes: number[]; buttons: number[]; at: number }>;
    fbcArrayRef: MutableRefObject<Uint8Array>;
    midiFftInjectionRef: MutableRefObject<Float32Array>;
    joystickStateRef: MutableRefObject<Uint8Array>;
    getMainUniforms: () => TUniform | undefined;
    resetTime: (u: TUniform) => void;
    glitch?: GlitchController;
}): void {
    const {
        glitch,
        threeProps,
        joystickEnabledRef,
        joystickMappingsRef,
        joystickDirectActiveRef,
        relayedGamepadRef,
        fbcArrayRef,
        midiFftInjectionRef,
        joystickStateRef,
        getMainUniforms,
        resetTime,
    } = params;

    useEffect(() => {
        let unsubFn: (() => void) | null = null;
        const activeAxisMappings = new Set<string>();
        const overlayThrottle = createOverlayOpacityThrottle();

        const dispatch = (evt: JoystickEvent) => {
            if (!joystickEnabledRef.current) return;
            processJoystickEvent({
                evt,
                mappings: joystickMappingsRef.current,
                frequencyBins: fbcArrayRef.current.length,
                midiFftInjection: midiFftInjectionRef.current,
                joystickState: joystickStateRef.current,
                activeAxisMappings,
                overlayThrottle,
                tuniform: threeProps?.tuniform,
                getMainUniforms,
                resetTime,
                glitch,
            });
        };

        (async () => {
            const svc = await import("@src/helpers/joystickService");
            svc.subscribe(dispatch);
            joystickDirectActiveRef.current = true;
            unsubFn = () => {
                svc.unsubscribe(dispatch);
                joystickDirectActiveRef.current = false;
            };
        })();

        const handleRelayed = (msg: any) => {
            if (msg?.type !== "JOYSTICK_EVENT") return;
            const e = msg.event as JoystickEvent;
            const rg = relayedGamepadRef.current;
            if (e && typeof e.index === "number" && e.index < 64) {
                if (e.type === "axis") rg.axes[e.index] = e.value;
                else rg.buttons[e.index] = e.type === "button_down" ? e.value || 1 : 0;
                rg.at = performance.now();
            }
            if (!joystickDirectActiveRef.current && e) {
                dispatch(e);
            }
        };

        browser.runtime.onMessage.addListener(handleRelayed);
        return () => {
            unsubFn?.();
            browser.runtime.onMessage.removeListener(handleRelayed);
        };
    }, [threeProps]);
}

export function useMidiSubscription(params: {
    threeProps: MaterialProps | undefined;
    shaderName: string;
    midiEnabledRef: MutableRefObject<boolean>;
    midiMappingsRef: MutableRefObject<MidiMappings>;
    fbcArrayRef: MutableRefObject<Uint8Array>;
    midiFftInjectionRef: MutableRefObject<Float32Array>;
    midiStateRef: MutableRefObject<Uint8Array>;
    midiRelativeAccRef: MutableRefObject<any>;
    eqGainsRef: MutableRefObject<number[]>;
    getMainUniforms: () => TUniform | undefined;
    resetTime: (u: TUniform) => void;
    glitch?: GlitchController;
}): void {
    const {
        glitch,
        threeProps,
        shaderName,
        midiEnabledRef,
        midiMappingsRef,
        fbcArrayRef,
        midiFftInjectionRef,
        midiStateRef,
        midiRelativeAccRef,
        eqGainsRef,
        getMainUniforms,
        resetTime,
    } = params;

    useEffect(() => {
        let unsubFn: (() => void) | null = null;
        const overlayThrottle = createOverlayOpacityThrottle();

        (async () => {
            const svc = await import("@src/helpers/midiService");
            if (!svc.isMidiInitialized()) return;

            const handler = (evt: import("@src/helpers/midiService").MidiEvent) => {
                if (!midiEnabledRef.current) return;
                processMidiEvent({
                    evt,
                    mappings: midiMappingsRef.current,
                    frequencyBins: fbcArrayRef.current.length,
                    shaderName,
                    midiFftInjection: midiFftInjectionRef.current,
                    midiState: midiStateRef.current,
                    midiRelativeAcc: midiRelativeAccRef.current,
                    eqGains: eqGainsRef.current,
                    overlayThrottle,
                    tuniform: threeProps?.tuniform,
                    getMainUniforms,
                    resetTime,
                    glitch,
                });
            };

            svc.subscribe(handler);
            unsubFn = () => svc.unsubscribe(handler);
        })();

        return () => {
            unsubFn?.();
        };
    }, [threeProps, shaderName]);
}