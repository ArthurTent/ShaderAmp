import React from "react";
import {
    GLITCH_CATEGORIES,
    GLITCH_CATEGORY_LABELS,
    GLITCH_MODES,
    glitchModeLabel,
} from "@src/helpers/glitchModes";

/** Glitch mapping targets (shared by the MIDI and joystick sections). */
export const GLITCH_ACTION_TARGET_OPTIONS: { value: string; label: string }[] =
    [
        { value: "toggleGlitch", label: "Glitch: Toggle random bursts" },
        { value: "glitchIntensity", label: "Glitch: Intensity (knob, 0–1)" },
        {
            value: "glitchTier",
            label: "Glitch: Tier (knob → small…dathor/random)",
        },
        { value: "glitchTrigger", label: "Glitch: Trigger burst (from pool)" },
        {
            value: "glitchSelect",
            label: "Glitch: Select effect (knob 0–47; button = next)",
        },
        {
            value: "glitchLockSelected",
            label: "Glitch: Hold selected effect (button)",
        },
        { value: "glitchUnlock", label: "Glitch: Release held effect" },
    ];

export const isGlitchMappingTarget = (t: string) =>
    GLITCH_ACTION_TARGET_OPTIONS.some((o) => o.value === t) ||
    t.startsWith("glitchMode:");

/** Targets whose min/max range is meaningful. */
export const glitchTargetHasRange = (t: string) =>
    t === "glitchIntensity" || t === "glitchSelect";

/** Default range applied when the user picks a glitch target. */
export const glitchTargetDefaults = (
    t: string,
): { min: number; max: number; step?: number } | null => {
    if (t === "glitchIntensity") return { min: 0, max: 1 };
    if (t === "glitchSelect")
        return { min: 0, max: GLITCH_MODES.length - 1, step: 1 };
    if (isGlitchMappingTarget(t)) return { min: 0, max: 1 };
    return null;
};

export const glitchTargetLabel = (t: string): string | null => {
    const action = GLITCH_ACTION_TARGET_OPTIONS.find((o) => o.value === t);
    if (action) return action.label;
    if (t.startsWith("glitchMode:")) {
        const id = Number(t.slice("glitchMode:".length));
        return `Glitch: Hold ${glitchModeLabel(id)}`;
    }
    return null;
};

/** <optgroup>s listing the glitch actions and every glitch effect, grouped by category. */
export const GlitchTargetOptgroups: React.FC = () => (
    <>
        <optgroup label="Glitch">
            {GLITCH_ACTION_TARGET_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                    {o.label}
                </option>
            ))}
        </optgroup>
        {GLITCH_CATEGORIES.map((cat) => (
            <optgroup
                key={cat}
                label={`Glitch effect: ${GLITCH_CATEGORY_LABELS[cat]}`}
            >
                {GLITCH_MODES.filter((m) => m.category === cat).map((m) => (
                    <option key={m.id} value={`glitchMode:${m.id}`}>
                        Hold {glitchModeLabel(m.id)}
                    </option>
                ))}
            </optgroup>
        ))}
    </>
);
