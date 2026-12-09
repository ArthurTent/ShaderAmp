// Ported from src/content/analyzer/glitchRuntime.ts — keep in sync (checked by test/extensionSync.test.ts).
import {
    GLITCH_MODES,
    GLITCH_TIER_SIZES,
    isValidGlitchModeId,
    normalizeGlitchPool,
    type GlitchLayerSize,
} from "./glitchModes";
import type { GlitchSceneState } from "../../types";

export const DEFAULT_GLITCH_INTENSITY = 0.22;

/** The subset of ShaderGlitchPass the runtime drives (kept minimal so it can be faked in tests). */
export interface GlitchPassLike {
    setAutoEnabled(enabled: boolean): void;
    setModePool(pool: readonly number[] | null): void;
    setIntensity(intensity: number): void;
    setLockedMode(modeId: number | null): void;
    setSize(size: GlitchLayerSize): void;
    triggerBurst(modeId?: number | null, durationSec?: number): void;
}

export type GlitchUserSettings = {
    auto: boolean;
    pool: number[] | null;
    intensity: number;
    size: GlitchLayerSize;
    inTransitions: boolean;
};

/** Live controls exposed to MIDI / joystick mappings. */
export interface GlitchController {
    /** Lock a mode (null = release the manual lock). */
    lock(modeId: number | null): void;
    /** Currently manually locked mode, or null. */
    getManualLock(): number | null;
    /** Set the "selected" mode (0..47); if a manual lock is held it follows the selection. */
    select(modeId: number): void;
    getSelected(): number;
    /** Lock / release the selected mode. */
    lockSelected(on: boolean): void;
    /** One-shot burst from the active pool. */
    trigger(): void;
    /** Live intensity (0..1); overrides scene intensity until the stored setting changes. */
    setIntensity(value: number): void;
}

const isTierSize = (v: unknown): v is GlitchLayerSize =>
    typeof v === "string" &&
    (GLITCH_TIER_SIZES as readonly string[])
        .concat(["tears", "camera", "color", "geometry", "stage"])
        .includes(v);

/**
 * Resolves the effective glitch state from user settings, the scene controller override
 * (STATE_GLITCH) and live manual input, and pushes it into the glitch pass.
 * Precedence: manual (MIDI/joystick) > scene override > user settings.
 */
export class GlitchRuntime implements GlitchController {
    private settings: GlitchUserSettings = {
        auto: true,
        pool: null,
        intensity: DEFAULT_GLITCH_INTENSITY,
        size: "random",
        inTransitions: false,
    };
    private scene: GlitchSceneState = null;
    private manualLock: number | null = null;
    private manualIntensity: number | null = null;
    private selected = 0;
    private pass: GlitchPassLike | null = null;
    private appliedSize: GlitchLayerSize | null = null;

    attach(pass: GlitchPassLike | null) {
        this.pass = pass;
        this.appliedSize = null;
        this.apply();
    }

    getSettings(): Readonly<GlitchUserSettings> {
        return this.settings;
    }

    updateSettings(partial: Partial<GlitchUserSettings>) {
        const next = { ...this.settings };
        if (partial.auto !== undefined) next.auto = Boolean(partial.auto);
        if (partial.pool !== undefined)
            next.pool = normalizeGlitchPool(partial.pool);
        if (
            partial.intensity !== undefined &&
            Number.isFinite(partial.intensity)
        ) {
            next.intensity = Math.max(0, Math.min(1, partial.intensity));
            // A stored change (options slider or the persisted MIDI value) becomes the source of truth again.
            this.manualIntensity = null;
        }
        if (partial.size !== undefined)
            next.size = isTierSize(partial.size) ? partial.size : "random";
        if (partial.inTransitions !== undefined)
            next.inTransitions = Boolean(partial.inTransitions);
        this.settings = next;
        this.apply();
    }

    setSceneState(state: GlitchSceneState | undefined) {
        this.scene = state ?? null;
        this.apply();
    }

    // --- GlitchController ---

    lock(modeId: number | null) {
        this.manualLock = isValidGlitchModeId(modeId) ? modeId : null;
        if (this.manualLock !== null) this.selected = this.manualLock;
        this.apply();
    }

    getManualLock() {
        return this.manualLock;
    }

    select(modeId: number) {
        const clamped = Math.max(
            0,
            Math.min(GLITCH_MODES.length - 1, Math.round(modeId)),
        );
        if (!Number.isFinite(clamped)) return;
        this.selected = clamped;
        if (this.manualLock !== null && this.manualLock !== clamped) {
            this.manualLock = clamped;
            this.apply();
        }
    }

    getSelected() {
        return this.selected;
    }

    lockSelected(on: boolean) {
        this.lock(on ? this.selected : null);
    }

    trigger() {
        this.pass?.triggerBurst(null);
    }

    /** Options-page preview: a short burst of one specific mode. */
    preview(modeId: number, durationSec = 2.5) {
        if (isValidGlitchModeId(modeId))
            this.pass?.triggerBurst(modeId, durationSec);
    }

    setIntensity(value: number) {
        if (!Number.isFinite(value)) return;
        this.manualIntensity = Math.max(0, Math.min(1, value));
        this.apply();
    }

    // --- resolution ---

    getEffective() {
        const scene = this.scene;
        return {
            auto: scene ? scene.auto : this.settings.auto,
            pool: scene?.pool ?? this.settings.pool,
            intensity:
                this.manualIntensity ??
                scene?.intensity ??
                this.settings.intensity,
            lockedMode: this.manualLock ?? scene?.lockedMode ?? null,
            size: this.settings.size,
        };
    }

    private apply() {
        const pass = this.pass;
        if (!pass) return;
        const eff = this.getEffective();
        if (this.appliedSize !== eff.size) {
            pass.setSize(eff.size);
            this.appliedSize = eff.size;
        }
        pass.setModePool(eff.pool);
        pass.setAutoEnabled(eff.auto);
        pass.setIntensity(eff.intensity);
        pass.setLockedMode(eff.lockedMode);
    }
}
