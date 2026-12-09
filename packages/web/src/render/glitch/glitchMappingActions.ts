// Adapted from src/content/analyzer/glitchMappingActions.ts: the extension persists
// toggle/intensity/tier to browser.storage; here the host applies them through hooks.
import { GLITCH_MODES, GLITCH_TIER_SIZES, isValidGlitchModeId } from './glitchModes';
import type { GlitchLayerSize } from './glitchModes';
import type { GlitchController } from './glitchRuntime';

/** Glitch targets shared by MIDI and joystick mappings. */
export const GLITCH_ACTION_TARGETS = [
    'toggleGlitch',
    'glitchIntensity',
    'glitchTier',
    'glitchTrigger',
    'glitchSelect',
    'glitchLockSelected',
    'glitchUnlock',
] as const;

/** Continuous (knob/fader) glitch targets that use the mapping's min/max range. */
export const GLITCH_RANGE_TARGETS: readonly string[] = ['glitchIntensity', 'glitchSelect'];

export const isGlitchTarget = (target: string): boolean =>
    (GLITCH_ACTION_TARGETS as readonly string[]).includes(target) || target.startsWith('glitchMode:');

export const glitchModeTargetId = (target: string): number | null => {
    if (!target.startsWith('glitchMode:')) return null;
    const id = Number(target.slice('glitchMode:'.length));
    return isValidGlitchModeId(id) ? id : null;
};

export type GlitchInput =
    | { kind: 'button'; pressed: boolean }
    | { kind: 'fader'; value01: number; mapped: number };

type MappingLike = {
    buttonMode?: 'toggle' | 'momentary';
    min: number;
    max: number;
};

/** Settings-level glitch changes (the extension writes these to storage). */
export interface GlitchSettingsHooks {
    /** Flip automatic audio-driven bursts (extension: applyShaderAmpGlitchLayer). */
    toggleAuto(): void;
    /** Glitch tier/preset (extension: shaderAmpGlitchSize). */
    setSize(size: GlitchLayerSize): void;
}

/**
 * Executes a glitch mapping. Buttons/notes: press + release events; knobs/axes: fader values.
 * `state.lastTierIndex` dedupes tier fader sweeps (the extension keeps it module-global).
 */
export function dispatchGlitchTarget(
    target: string,
    input: GlitchInput,
    mapping: MappingLike,
    glitch: GlitchController | undefined,
    settings: GlitchSettingsHooks,
    state: { lastTierIndex: number } = { lastTierIndex: -1 },
): void {
    const pressed = input.kind === 'button' ? input.pressed : input.value01 > 0.5;
    const isPressEvent = input.kind === 'button' && input.pressed;

    if (target === 'toggleGlitch') {
        if (isPressEvent) settings.toggleAuto();
        return;
    }

    if (target === 'glitchIntensity') {
        if (input.kind !== 'fader') return;
        glitch?.setIntensity(Math.max(0, Math.min(1, input.mapped)));
        return;
    }

    if (target === 'glitchTier') {
        if (input.kind !== 'fader') return;
        const idx = Math.round(Math.max(0, Math.min(1, input.value01)) * (GLITCH_TIER_SIZES.length - 1));
        if (idx === state.lastTierIndex) return;
        state.lastTierIndex = idx;
        settings.setSize(GLITCH_TIER_SIZES[idx]);
        return;
    }

    if (!glitch) return;

    if (target === 'glitchTrigger') {
        if (isPressEvent) glitch.trigger();
        return;
    }

    if (target === 'glitchSelect') {
        if (input.kind === 'fader') {
            glitch.select(input.mapped);
        } else if (isPressEvent) {
            // A button mapped to "select" steps to the next mode.
            glitch.select((glitch.getSelected() + 1) % GLITCH_MODES.length);
        }
        return;
    }

    if (target === 'glitchUnlock') {
        if (isPressEvent || (input.kind === 'fader' && pressed)) glitch.lock(null);
        return;
    }

    if (target === 'glitchLockSelected') {
        if (input.kind === 'button' && mapping.buttonMode === 'toggle') {
            if (input.pressed) glitch.lockSelected(glitch.getManualLock() === null);
            return;
        }
        glitch.lockSelected(pressed);
        return;
    }

    const modeId = glitchModeTargetId(target);
    if (modeId !== null) {
        if (input.kind === 'button' && mapping.buttonMode === 'toggle') {
            if (input.pressed) glitch.lock(glitch.getManualLock() === modeId ? null : modeId);
            return;
        }
        if (pressed) {
            glitch.lock(modeId);
        } else if (glitch.getManualLock() === modeId) {
            glitch.lock(null);
        }
    }
}
