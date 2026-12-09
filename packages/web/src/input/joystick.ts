// Gamepad/joystick input, adapted from the extension's src/helpers/joystickService.ts
// (polling, deadzone, edge detection) and src/content/analyzer/inputControllers.ts
// processJoystickEvent (mapping dispatch + iJoystick texture). Instead of module-level
// singletons and its own rAF loop, the service is polled by the ShaderAmp render loop.
import type { Vector4 } from 'three';
import type { JoystickMappings } from '../types';
import { createOverlayOpacityThrottle, isOverlayTarget, isSceneTarget, OVERLAY_HIDE_TARGET, overlayTargetRef } from '../midi/MidiMapper';
import type { MidiMapperHooks, OverlayManualAction } from '../midi/MidiMapper';
import { dispatchGlitchTarget, isGlitchTarget } from '../render/glitch/glitchMappingActions';

export const JOYSTICK_TEXTURE_WIDTH = 32;
export const JOYSTICK_TEXTURE_HEIGHT = 4;
const AXIS_DEADZONE = 0.05;

export type JoystickEventType = 'axis' | 'button_down' | 'button_up';

export type JoystickEvent = {
    type: JoystickEventType;
    gamepadIndex: number;
    index: number;
    value: number;
    gamepadId: string;
};

export type JoystickInputInfo = {
    index: number;
    id: string;
    axisCount: number;
    buttonCount: number;
};

export const isGamepadSupported = (): boolean =>
    typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function';

/** Polls navigator.getGamepads() and turns changes into axis / button events. */
export class JoystickService {
    private prevAxes = new Map<number, number[]>();
    private prevButtons = new Map<number, boolean[]>();

    constructor(private getGamepads: () => (Gamepad | null)[] = () => Array.from(navigator.getGamepads())) {}

    poll(): JoystickEvent[] {
        const events: JoystickEvent[] = [];
        let pads: (Gamepad | null)[];
        try { pads = this.getGamepads(); } catch { return events; }
        const seen = new Set<number>();
        for (const gp of pads) {
            if (!gp) continue;
            seen.add(gp.index);
            let prevAxes = this.prevAxes.get(gp.index);
            if (!prevAxes) {
                prevAxes = new Array(gp.axes.length).fill(0);
                this.prevAxes.set(gp.index, prevAxes);
            }
            for (let a = 0; a < gp.axes.length; a++) {
                const raw = gp.axes[a];
                const value = Math.abs(raw) < AXIS_DEADZONE ? 0 : raw;
                if (Math.abs(value - prevAxes[a]) > AXIS_DEADZONE || (value === 0 && prevAxes[a] !== 0)) {
                    prevAxes[a] = value;
                    events.push({ type: 'axis', gamepadIndex: gp.index, index: a, value, gamepadId: gp.id });
                }
            }
            let prevBtns = this.prevButtons.get(gp.index);
            if (!prevBtns) {
                prevBtns = new Array(gp.buttons.length).fill(false);
                this.prevButtons.set(gp.index, prevBtns);
            }
            for (let b = 0; b < gp.buttons.length; b++) {
                const pressed = gp.buttons[b].pressed;
                if (pressed !== prevBtns[b]) {
                    prevBtns[b] = pressed;
                    events.push({ type: pressed ? 'button_down' : 'button_up', gamepadIndex: gp.index, index: b, value: gp.buttons[b].value, gamepadId: gp.id });
                }
            }
        }
        // Disconnected pads start fresh when they come back (extension: gamepaddisconnected).
        for (const idx of [...this.prevAxes.keys()]) {
            if (!seen.has(idx)) {
                this.prevAxes.delete(idx);
                this.prevButtons.delete(idx);
            }
        }
        return events;
    }

    getInputs(): JoystickInputInfo[] {
        let pads: (Gamepad | null)[];
        try { pads = this.getGamepads(); } catch { return []; }
        return pads.filter((p): p is Gamepad => !!p).map((gp) => ({ index: gp.index, id: gp.id, axisCount: gp.axes.length, buttonCount: gp.buttons.length }));
    }
}

/** Host actions for joystick mappings: the MIDI hooks plus mouse emulation. */
export interface JoystickMapperHooks extends Omit<MidiMapperHooks, 'midiState' | 'frequencyBins'> {
    frequencyBins(): number;
    /** iMouse uniform value (x, y, z = click x, w = click y; sign = pressed). */
    mouse(): Vector4;
    resolution(): { x: number; y: number };
    /** iJoystick texture data (32x4): row 0 axes, 1 held, 2 just pressed, 3 just released. */
    readonly joystickState: Uint8Array;
}

export class JoystickMapper {
    private activeAxisMappings = new Set<string>();
    private overlayThrottle = createOverlayOpacityThrottle((msg) => this.hooks.overlay(msg));
    private glitchTierState = { lastTierIndex: -1 };

    constructor(private hooks: JoystickMapperHooks) {}

    /** Per frame, before the texture upload: clear the one-frame rows (just pressed / released). */
    endFrame(): void {
        const s = this.hooks.joystickState;
        for (let i = 0; i < JOYSTICK_TEXTURE_WIDTH; i++) {
            s[JOYSTICK_TEXTURE_WIDTH * 2 + i] = 0;
            s[JOYSTICK_TEXTURE_WIDTH * 3 + i] = 0;
        }
    }

    handleEvent(evt: JoystickEvent, mappings: JoystickMappings): void {
        const h = this.hooks;
        for (const mapping of mappings) {
            const src = mapping.source;
            const evtIsButton = evt.type === 'button_down' || evt.type === 'button_up';
            const evtIsAxis = evt.type === 'axis';
            if (src.type === 'button' && !evtIsButton) continue;
            if (src.type === 'axis' && !evtIsAxis) continue;
            if (src.gamepadIndex !== evt.gamepadIndex) continue;
            if (src.index !== evt.index) continue;

            const rawNorm = evtIsAxis ? (evt.value + 1) / 2 : evt.value;
            const mapped = mapping.min + rawNorm * (mapping.max - mapping.min);
            const target = mapping.target;
            const isPress = evt.type === 'button_down';
            const isDiscrete =
                target !== 'speedDivider' &&
                target !== 'volumeAmplifier' &&
                !target.startsWith('uniform:') &&
                target !== 'fftInject' &&
                target !== 'mouseX' &&
                target !== 'mouseY';

            // Axes trigger discrete actions once when leaving the rest position.
            let shouldTrigger: boolean;
            if (evtIsButton) {
                shouldTrigger = isPress;
            } else if (isDiscrete) {
                if (evt.value !== 0 && !this.activeAxisMappings.has(mapping.id)) {
                    this.activeAxisMappings.add(mapping.id);
                    shouldTrigger = true;
                } else if (evt.value === 0) {
                    this.activeAxisMappings.delete(mapping.id);
                    shouldTrigger = false;
                } else {
                    shouldTrigger = false;
                }
            } else {
                shouldTrigger = true;
            }

            if (isGlitchTarget(target)) {
                if (h.glitchSettings) {
                    dispatchGlitchTarget(
                        target,
                        evtIsButton
                            ? { kind: 'button', pressed: isPress }
                            : { kind: 'fader', value01: Math.max(0, Math.min(1, rawNorm)), mapped },
                        mapping,
                        h.glitch?.(),
                        h.glitchSettings,
                        this.glitchTierState,
                    );
                }
            } else if (target === 'prevShader') {
                if (shouldTrigger) h.prevShader();
            } else if (target === 'nextShader') {
                if (shouldTrigger) h.nextShader();
            } else if (target === 'resetTime') {
                if (shouldTrigger) h.resetTime();
            } else if (target === 'randomizeBeat') {
                if (shouldTrigger) h.toggleSetting?.('randomizeBeat');
            } else if (target === 'toggleShaderFade') {
                if (shouldTrigger) h.setOption('fade', h.getOption('fade') === false);
            } else if (target === 'speedDivider') {
                h.setOption('speedDivider', Math.round(mapped));
            } else if (target === 'volumeAmplifier') {
                h.setOption('volumeAmplifier', mapped);
            } else if (target === 'fftInject') {
                const bin = Math.floor(rawNorm * h.frequencyBins());
                h.injectFft(bin, Math.min(evt.value * 255, 254));
            } else if (target === 'mouseX') {
                const m = h.mouse();
                m.x = rawNorm * h.resolution().x;
                if (m.z > 0) m.z = m.x;
            } else if (target === 'mouseY') {
                const m = h.mouse();
                m.y = rawNorm * h.resolution().y;
                if (m.z > 0) m.w = m.y;
            } else if (target === 'mouseButton') {
                const m = h.mouse();
                if (isPress) {
                    m.z = Math.abs(m.x);
                    m.w = Math.abs(m.y);
                } else if (evt.type === 'button_up') {
                    m.z = -Math.abs(m.z);
                    m.w = -Math.abs(m.w);
                }
            } else if (target.startsWith('uniform:')) {
                h.setUniform(target.slice(8), mapped);
            } else if (isOverlayTarget(target)) {
                this.dispatchOverlay(target, evtIsButton ? { kind: 'button', pressed: isPress } : { kind: 'fader', value01: Math.min(1, Math.abs(evt.value)) }, mapping);
            } else if (isSceneTarget(target)) {
                if (shouldTrigger) {
                    if (target.startsWith('playScene:')) {
                        const id = target.slice('playScene:'.length);
                        if (id) h.playScene(id);
                    } else if (target === 'sceneStop') h.stopScene();
                    else h.toggleScenePause();
                }
            } else if (target.startsWith('selectShader:')) {
                if (shouldTrigger) h.selectShader(target.slice(13));
            }
        }

        const s = h.joystickState;
        if (evt.type === 'axis' && evt.index < JOYSTICK_TEXTURE_WIDTH) {
            s[evt.index] = Math.round(((evt.value + 1) / 2) * 255);
        } else if (evt.type === 'button_down' && evt.index < JOYSTICK_TEXTURE_WIDTH) {
            s[JOYSTICK_TEXTURE_WIDTH + evt.index] = 255;
            s[JOYSTICK_TEXTURE_WIDTH * 2 + evt.index] = 255;
            s[JOYSTICK_TEXTURE_WIDTH * 3 + evt.index] = 0;
        } else if (evt.type === 'button_up' && evt.index < JOYSTICK_TEXTURE_WIDTH) {
            s[JOYSTICK_TEXTURE_WIDTH + evt.index] = 0;
            s[JOYSTICK_TEXTURE_WIDTH * 2 + evt.index] = 0;
            s[JOYSTICK_TEXTURE_WIDTH * 3 + evt.index] = 255;
        }
    }

    /** Extension overlayMappingActions.dispatchOverlayTarget. */
    private dispatchOverlay(
        target: string,
        input: { kind: 'button'; pressed: boolean } | { kind: 'fader'; value01: number },
        mapping: { buttonMode?: 'toggle' | 'momentary'; overlayOpacity?: number; overlayBlendMode?: 'additive' | 'normal' },
    ): void {
        if (target === OVERLAY_HIDE_TARGET) {
            if (input.kind === 'button' ? input.pressed : input.value01 > 0.5) this.hooks.overlay({ action: 'hide' });
            return;
        }
        const shaderRef = overlayTargetRef(target);
        if (!shaderRef) return;
        const maxOpacity = Math.min(1, Math.max(0, mapping.overlayOpacity ?? 1));
        const blendMode = mapping.overlayBlendMode === 'normal' ? 'normal' : 'additive';
        if (input.kind === 'fader') {
            this.overlayThrottle(shaderRef, input.value01 * maxOpacity, blendMode);
            return;
        }
        const action: OverlayManualAction | null =
            mapping.buttonMode === 'toggle' ? (input.pressed ? 'toggle' : null) : input.pressed ? 'show' : 'release';
        if (action) this.hooks.overlay({ action, shaderRef, opacity: maxOpacity, blendMode });
    }
}
