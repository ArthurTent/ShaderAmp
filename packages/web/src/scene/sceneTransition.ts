// Ported from src/helpers/sceneTransition.ts — keep in sync (checked by test/extensionSync.test.ts).
import type { SceneTransitionEffect, ShaderTransitionSpec } from '../types';
import { GLITCH_CATEGORIES, GLITCH_CATEGORY_LABELS, GLITCH_MODES, glitchModeLabel, glitchTransitionMode } from '../render/glitch/glitchModes';

export const DEFAULT_SCENE_TRANSITION_DURATION = 2;

/** Choices offered by the scene editor's Transition node (value = stored name). */
export const SCENE_TRANSITION_OPTIONS: { value: SceneTransitionEffect; label: string }[] = [
    { value: 'random', label: 'Random' },
    { value: 'FadeSmooth', label: 'Smooth fade' },
    { value: 'SlowShutter', label: 'Slow shutter' },
    { value: 'Datamosh', label: 'Datamosh' },
    { value: 'WhipPan', label: 'Whip pan' },
    { value: 'GlitchCut', label: 'Glitch cut' },
    { value: 'FilmFlash', label: 'Film flash' },
    { value: 'glitch', label: 'Glitch (from glitch pool)' },
    { value: 'cut', label: 'Cut (no transition)' },
];

/** Per-mode glitch transitions, grouped by glitch category (for <optgroup>s). */
export const GLITCH_TRANSITION_OPTION_GROUPS: { label: string; options: { value: SceneTransitionEffect; label: string }[] }[] =
    GLITCH_CATEGORIES.map(cat => ({
        label: `Glitch: ${GLITCH_CATEGORY_LABELS[cat]}`,
        options: GLITCH_MODES.filter(m => m.category === cat).map(m => ({
            value: `glitch:${m.id}` as SceneTransitionEffect,
            label: glitchModeLabel(m.id),
        })),
    }));

const KNOWN = new Set<string>(SCENE_TRANSITION_OPTIONS.map(o => o.value));

const isKnownEffect = (effect: unknown): effect is SceneTransitionEffect =>
    typeof effect === 'string' && (KNOWN.has(effect) || typeof glitchTransitionMode(effect) === 'number');

export function sceneTransitionLabel(effect: string | undefined): string {
    const glitchMode = glitchTransitionMode(effect);
    if (typeof glitchMode === 'number') return `Glitch ${glitchModeLabel(glitchMode)}`;
    return SCENE_TRANSITION_OPTIONS.find(o => o.value === effect)?.label ?? 'Random';
}

/** Normalize Transition-node data into the spec attached to the next shader switch. */
export function buildTransitionSpec(effect: unknown, durationSeconds: unknown): ShaderTransitionSpec {
    const e = isKnownEffect(effect) ? effect : 'random';
    const d = typeof durationSeconds === 'number' && isFinite(durationSeconds) && durationSeconds > 0
        ? Math.min(30, durationSeconds)
        : DEFAULT_SCENE_TRANSITION_DURATION;
    return e === 'cut' ? { effect: 'cut' } : { effect: e, durationSeconds: d };
}
