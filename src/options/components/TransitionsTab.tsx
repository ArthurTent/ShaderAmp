import React, { useMemo } from "react";
import browser from "webextension-polyfill";
import { useChromeStorageLocal } from "@eamonwoortman/use-chrome-storage";
import Toggle from "@src/components/Toggle";
import {
    SETTINGS_GLITCH_IN_TRANSITIONS,
    SETTINGS_SHADER_FADE,
    SETTINGS_TRANSITION_POOL,
} from "@src/storage/storageConstants";
import { TRANSITION_PREVIEW } from "@src/helpers/constants";
import {
    POOL_TRANSITIONS,
    TRANSITION_CATEGORIES,
    TRANSITION_EFFECT_CONFIGS,
    normalizeTransitionPool,
    type TransitionEffect,
} from "@src/helpers/ShaderTransitionPass";

const ALL_EFFECTS = POOL_TRANSITIONS.map((t) => t.effect);

const TransitionsTab: React.FC = () => {
    const [storedPool, setStoredPool] = useChromeStorageLocal<number[] | null>(
        SETTINGS_TRANSITION_POOL,
        null,
    );
    const [inTransitions, setInTransitions] = useChromeStorageLocal<boolean>(
        SETTINGS_GLITCH_IN_TRANSITIONS,
        false,
    );
    const [shaderFade] = useChromeStorageLocal<boolean>(SETTINGS_SHADER_FADE, true);

    // No stored pool -> every built-in transition is in the random pool.
    const normalized = normalizeTransitionPool(storedPool);
    const effectivePool = useMemo(
        () => new Set<number>(normalized ?? ALL_EFFECTS),
        [normalized?.join(",")],
    );

    const writePool = (ids: Iterable<number>) => {
        const list = ALL_EFFECTS.filter((e) => new Set(ids).has(e));
        // Store null for "all" so transitions added in future versions are included automatically.
        setStoredPool(list.length === ALL_EFFECTS.length ? null : list);
    };

    const toggleEffect = (effect: TransitionEffect) => {
        const next = new Set(effectivePool);
        if (next.has(effect)) next.delete(effect);
        else next.add(effect);
        writePool(next);
    };

    const setCategory = (cat: string, on: boolean) => {
        const next = new Set(effectivePool);
        POOL_TRANSITIONS.filter((t) => t.category === cat).forEach((t) =>
            on ? next.add(t.effect) : next.delete(t.effect),
        );
        writePool(next);
    };

    const onlyCategory = (cat: string) =>
        writePool(POOL_TRANSITIONS.filter((t) => t.category === cat).map((t) => t.effect));

    const preview = (effect: TransitionEffect) => {
        browser.runtime
            .sendMessage({ command: TRANSITION_PREVIEW, effect })
            .catch(() => {});
    };

    const poolEmpty = effectivePool.size === 0;

    return (
        <div className="w-full max-w-6xl px-4 pb-8 text-gray-200">
            <section className="mb-6 rounded-lg border border-gray-700 bg-gray-800/60 p-4">
                <h3 className="mb-3 text-lg font-semibold text-indigo-300">
                    Shader transitions
                </h3>
                <div className="flex flex-col gap-3">
                    <p className="text-sm text-gray-300">
                        When ShaderAmp switches shaders with a random transition, it
                        picks one of the transitions selected below. Scene
                        Transition nodes set to &quot;Random&quot; use this pool too;
                        a transition chosen explicitly in a scene always plays.
                    </p>
                    {!shaderFade && (
                        <p className="text-xs text-amber-400">
                            &quot;Fade shader transitions&quot; is off in the sidebar:
                            shader switches cut directly, so this pool is only used
                            by scenes and by the ▶ previews.
                        </p>
                    )}
                    <Toggle
                        label="Include glitch transitions in random shader transitions"
                        checked={inTransitions}
                        updateValue={(v) => setInTransitions(Boolean(v))}
                    />
                    <p className="text-xs text-gray-400">
                        Same setting as in the Glitch tab: occasionally plays a
                        glitch burst from the glitch pool instead of one of these
                        transitions.
                    </p>
                </div>
            </section>

            <section className="rounded-lg border border-gray-700 bg-gray-800/60 p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-lg font-semibold text-indigo-300">
                        Transitions in the random pool{" "}
                        <span className="text-sm font-normal text-gray-400">
                            ({effectivePool.size}/{ALL_EFFECTS.length})
                        </span>
                    </h3>
                    <div className="flex flex-wrap gap-1 text-xs">
                        <button
                            className="rounded bg-gray-700 px-2 py-1 hover:bg-gray-600"
                            onClick={() => setStoredPool(null)}
                        >
                            All
                        </button>
                        {TRANSITION_CATEGORIES.map((cat) => (
                            <button
                                key={cat}
                                className="rounded bg-gray-700 px-2 py-1 hover:bg-gray-600"
                                title={`Only ${cat} transitions`}
                                onClick={() => onlyCategory(cat)}
                            >
                                {cat}
                            </button>
                        ))}
                        <button
                            className="rounded bg-gray-700 px-2 py-1 hover:bg-gray-600"
                            onClick={() => writePool([])}
                        >
                            None
                        </button>
                    </div>
                </div>

                {poolEmpty && (
                    <p className="mb-3 text-xs text-amber-400">
                        No transitions selected: random switches use Smooth
                        Dissolve.
                    </p>
                )}

                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                    {TRANSITION_CATEGORIES.map((cat) => {
                        const items = POOL_TRANSITIONS.filter((t) => t.category === cat);
                        const selected = items.filter((t) => effectivePool.has(t.effect)).length;
                        return (
                            <div key={cat} className="rounded border border-gray-700 p-3">
                                <div className="mb-2 flex items-center justify-between">
                                    <span className="font-medium">
                                        {cat}{" "}
                                        <span className="text-xs text-gray-400">
                                            {selected}/{items.length}
                                        </span>
                                    </span>
                                    <span className="flex gap-1 text-xs">
                                        <button
                                            className="rounded bg-gray-700 px-1.5 hover:bg-gray-600"
                                            onClick={() => setCategory(cat, true)}
                                        >
                                            all
                                        </button>
                                        <button
                                            className="rounded bg-gray-700 px-1.5 hover:bg-gray-600"
                                            onClick={() => setCategory(cat, false)}
                                        >
                                            none
                                        </button>
                                    </span>
                                </div>
                                <ul className="flex flex-col gap-1">
                                    {items.map((t) => (
                                        <li key={t.id} className="flex items-center gap-2 text-sm">
                                            <input
                                                type="checkbox"
                                                aria-label={`Include ${t.name}`}
                                                checked={effectivePool.has(t.effect)}
                                                onChange={() => toggleEffect(t.effect)}
                                                className="accent-indigo-600"
                                            />
                                            <span
                                                className="flex-1 truncate"
                                                title={TRANSITION_EFFECT_CONFIGS[t.effect]?.description ?? t.name}
                                            >
                                                {t.name}
                                            </span>
                                            <button
                                                className="rounded px-1.5 text-xs text-indigo-300 hover:bg-gray-700"
                                                title="Preview: switch to the next shader with this transition"
                                                onClick={() => preview(t.effect)}
                                            >
                                                ▶
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        );
                    })}
                </div>
            </section>
        </div>
    );
};

export default TransitionsTab;
