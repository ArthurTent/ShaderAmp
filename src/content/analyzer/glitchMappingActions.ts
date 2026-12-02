import browser from "webextension-polyfill";
import {
    GLITCH_MODES,
    GLITCH_TIER_SIZES,
    isValidGlitchModeId,
} from "@src/helpers/glitchModes";
import {
    SETTINGS_APPLY_GLITCH_LAYER,
    SETTINGS_GLITCH_INTENSITY,
    SETTINGS_GLITCH_LAYER_SIZE,
} from "@src/storage/storageConstants";
import type { GlitchController } from "./glitchRuntime";

/** Glitch targets shared by MIDI and joystick mappings. */
export const GLITCH_ACTION_TARGETS = [
    "toggleGlitch",
    "glitchIntensity",
    "glitchTier",
    "glitchTrigger",
    "glitchSelect",
    "glitchLockSelected",
    "glitchUnlock",
] as const;

/** Continuous (knob/fader) glitch targets that use the mapping's min/max range. */
export const GLITCH_RANGE_TARGETS: readonly string[] = [
    "glitchIntensity",
    "glitchSelect",
];

export const isGlitchTarget = (target: string): boolean =>
    (GLITCH_ACTION_TARGETS as readonly string[]).includes(target) ||
    target.startsWith("glitchMode:");

export const glitchModeTargetId = (target: string): number | null => {
    if (!target.startsWith("glitchMode:")) return null;
    const id = Number(target.slice("glitchMode:".length));
    return isValidGlitchModeId(id) ? id : null;
};

export type GlitchInput =
    | { kind: "button"; pressed: boolean }
    | { kind: "fader"; value01: number; mapped: number };

type MappingLike = {
    buttonMode?: "toggle" | "momentary";
    min: number;
    max: number;
};

/** Latest-value throttle so knob sweeps don't hammer storage (the live value is applied immediately). */
const pendingWrites = new Map<string, unknown>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;
const PERSIST_DELAY_MS = 150;

function persistThrottled(key: string, value: unknown) {
    pendingWrites.set(key, value);
    if (flushTimer) return;
    flushTimer = setTimeout(() => {
        flushTimer = null;
        const batch = Object.fromEntries(pendingWrites);
        pendingWrites.clear();
        browser.storage.local.set(batch).catch(() => {});
    }, PERSIST_DELAY_MS);
}

let lastTierIndex = -1;

/**
 * Executes a glitch mapping. Buttons/notes: press + release events; knobs/axes: fader values.
 * Locks and triggers are runtime-only so they react instantly; intensity/tier/toggle persist
 * to storage so the options page reflects them.
 */
export function dispatchGlitchTarget(
    target: string,
    input: GlitchInput,
    mapping: MappingLike,
    glitch: GlitchController | undefined,
): void {
    const pressed =
        input.kind === "button" ? input.pressed : input.value01 > 0.5;
    const isPressEvent = input.kind === "button" && input.pressed;

    if (target === "toggleGlitch") {
        if (!isPressEvent) return;
        browser.storage.local.get(SETTINGS_APPLY_GLITCH_LAYER).then((r) => {
            browser.storage.local.set({
                [SETTINGS_APPLY_GLITCH_LAYER]: !(
                    r[SETTINGS_APPLY_GLITCH_LAYER] ?? true
                ),
            });
        });
        return;
    }

    if (target === "glitchIntensity") {
        if (input.kind !== "fader") return;
        const v = Math.max(0, Math.min(1, input.mapped));
        glitch?.setIntensity(v);
        persistThrottled(SETTINGS_GLITCH_INTENSITY, v);
        return;
    }

    if (target === "glitchTier") {
        if (input.kind !== "fader") return;
        const idx = Math.round(
            Math.max(0, Math.min(1, input.value01)) *
                (GLITCH_TIER_SIZES.length - 1),
        );
        if (idx === lastTierIndex) return;
        lastTierIndex = idx;
        persistThrottled(SETTINGS_GLITCH_LAYER_SIZE, GLITCH_TIER_SIZES[idx]);
        return;
    }

    if (!glitch) return;

    if (target === "glitchTrigger") {
        if (isPressEvent) glitch.trigger();
        return;
    }

    if (target === "glitchSelect") {
        if (input.kind === "fader") {
            glitch.select(input.mapped);
        } else if (isPressEvent) {
            // A button mapped to "select" steps to the next mode.
            glitch.select((glitch.getSelected() + 1) % GLITCH_MODES.length);
        }
        return;
    }

    if (target === "glitchUnlock") {
        if (isPressEvent || (input.kind === "fader" && pressed))
            glitch.lock(null);
        return;
    }

    if (target === "glitchLockSelected") {
        if (input.kind === "button" && mapping.buttonMode === "toggle") {
            if (input.pressed)
                glitch.lockSelected(glitch.getManualLock() === null);
            return;
        }
        glitch.lockSelected(pressed);
        return;
    }

    const modeId = glitchModeTargetId(target);
    if (modeId !== null) {
        if (input.kind === "button" && mapping.buttonMode === "toggle") {
            if (input.pressed)
                glitch.lock(glitch.getManualLock() === modeId ? null : modeId);
            return;
        }
        if (pressed) {
            glitch.lock(modeId);
        } else if (glitch.getManualLock() === modeId) {
            glitch.lock(null);
        }
    }
}
