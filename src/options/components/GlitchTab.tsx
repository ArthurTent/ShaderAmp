import React, { useMemo } from "react";
import browser from "webextension-polyfill";
import { useChromeStorageLocal } from "@eamonwoortman/use-chrome-storage";
import Toggle from "@src/components/Toggle";
import {
    SETTINGS_APPLY_GLITCH_LAYER,
    SETTINGS_GLITCH_LAYER_SIZE,
    SETTINGS_GLITCH_POOL,
    SETTINGS_GLITCH_INTENSITY,
    SETTINGS_GLITCH_IN_TRANSITIONS,
} from "@src/storage/storageConstants";
import { GLITCH_PREVIEW } from "@src/helpers/constants";
import {
    GLITCH_CATEGORIES,
    GLITCH_CATEGORY_LABELS,
    GLITCH_MODES,
    GLITCH_TIER_SIZES,
    MODE_POOLS,
    normalizeGlitchPool,
    poolForPreset,
    type GlitchLayerSize,
} from "@src/helpers/glitchModes";
import { DEFAULT_GLITCH_INTENSITY } from "@src/content/analyzer/glitchRuntime";

const TIER_LABELS: Record<string, string> = {
    small: "Small (subtle, slow bursts)",
    medium: "Medium",
    large: "Large",
    xl: "XL",
    dathor: "Dathor (maximum)",
    random: "Random (varies per burst)",
};

const PRESETS: { label: string; size: GlitchLayerSize }[] = [
    { label: "Small", size: "small" },
    { label: "Medium", size: "medium" },
    { label: "Large", size: "large" },
    { label: "XL", size: "xl" },
    { label: "All", size: "dathor" },
];

const GlitchTab: React.FC = () => {
    const [autoEnabled, setAutoEnabled] = useChromeStorageLocal<boolean>(
        SETTINGS_APPLY_GLITCH_LAYER,
        true,
    );
    const [tier, setTier] = useChromeStorageLocal<GlitchLayerSize>(
        SETTINGS_GLITCH_LAYER_SIZE,
        "random",
    );
    const [storedPool, setStoredPool] = useChromeStorageLocal<number[] | null>(
        SETTINGS_GLITCH_POOL,
        null,
    );
    const [intensity, setIntensity] = useChromeStorageLocal<number>(
        SETTINGS_GLITCH_INTENSITY,
        DEFAULT_GLITCH_INTENSITY,
    );
    const [inTransitions, setInTransitions] = useChromeStorageLocal<boolean>(
        SETTINGS_GLITCH_IN_TRANSITIONS,
        false,
    );

    // No custom pool stored → the tier's preset pool is in effect.
    const customPool = normalizeGlitchPool(storedPool);
    const effectivePool = useMemo(
        () =>
            new Set<number>(
                customPool ?? MODE_POOLS[tier] ?? MODE_POOLS.random,
            ),
        [customPool?.join(","), tier],
    );

    const writePool = (ids: Iterable<number>) =>
        setStoredPool(normalizeGlitchPool(Array.from(ids)) ?? []);

    const toggleMode = (id: number) => {
        const next = new Set(effectivePool);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        writePool(next);
    };

    const setCategory = (cat: string, on: boolean) => {
        const next = new Set(effectivePool);
        GLITCH_MODES.filter((m) => m.category === cat).forEach((m) =>
            on ? next.add(m.id) : next.delete(m.id),
        );
        writePool(next);
    };

    const preview = (modeId: number) => {
        browser.runtime
            .sendMessage({ command: GLITCH_PREVIEW, modeId })
            .catch(() => {});
    };

    const poolEmpty = effectivePool.size === 0;

    return (
        <div className="w-full max-w-6xl px-4 pb-8 text-gray-200">
            <section className="mb-6 rounded-lg border border-gray-700 bg-gray-800/60 p-4">
                <h3 className="mb-3 text-lg font-semibold text-indigo-300">
                    Glitch layer
                </h3>
                <div className="grid gap-4 md:grid-cols-2">
                    <div className="flex flex-col gap-3">
                        <Toggle
                            label="Automatic random glitches (audio-driven bursts)"
                            checked={autoEnabled}
                            updateValue={(v) => setAutoEnabled(Boolean(v))}
                        />
                        <p className="text-xs text-gray-400">
                            Turns off only the automatic bursts. MIDI/joystick
                            mappings, glitch transitions and scene Glitch nodes
                            keep working.
                        </p>
                        {autoEnabled && poolEmpty && (
                            <p className="text-xs text-amber-400">
                                No effects selected: automatic bursts won&apos;t
                                fire.
                            </p>
                        )}
                        <Toggle
                            label="Include glitch transitions in random shader transitions"
                            checked={inTransitions}
                            updateValue={(v) => setInTransitions(Boolean(v))}
                        />
                    </div>
                    <div className="flex flex-col gap-3">
                        <label className="text-sm">
                            <span className="mb-1 block text-gray-300">
                                Tier (strength &amp; burst timing)
                            </span>
                            <select
                                aria-label="Glitch tier"
                                className="w-full rounded bg-gray-700 px-2 py-1 text-sm"
                                value={tier}
                                onChange={(e) =>
                                    setTier(e.target.value as GlitchLayerSize)
                                }
                            >
                                {GLITCH_TIER_SIZES.map((s) => (
                                    <option key={s} value={s}>
                                        {TIER_LABELS[s] ?? s}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <label className="text-sm">
                            <span className="mb-1 block text-gray-300">
                                Intensity: {Math.round(intensity * 100)}%
                            </span>
                            <input
                                aria-label="Glitch intensity"
                                type="range"
                                min={0}
                                max={1}
                                step={0.01}
                                value={intensity}
                                onChange={(e) =>
                                    setIntensity(e.currentTarget.valueAsNumber)
                                }
                                className="w-full accent-indigo-600"
                            />
                        </label>
                    </div>
                </div>
            </section>

            <section className="rounded-lg border border-gray-700 bg-gray-800/60 p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-lg font-semibold text-indigo-300">
                        Effects in the random pool{" "}
                        <span className="text-sm font-normal text-gray-400">
                            ({effectivePool.size}/{GLITCH_MODES.length}
                            {customPool ? "" : ", from tier preset"})
                        </span>
                    </h3>
                    <div className="flex flex-wrap gap-1 text-xs">
                        {PRESETS.map((p) => (
                            <button
                                key={p.size}
                                className="rounded bg-gray-700 px-2 py-1 hover:bg-gray-600"
                                onClick={() => writePool(poolForPreset(p.size))}
                            >
                                {p.label}
                            </button>
                        ))}
                        <button
                            className="rounded bg-gray-700 px-2 py-1 hover:bg-gray-600"
                            onClick={() => writePool([])}
                        >
                            None
                        </button>
                        <button
                            className="rounded bg-gray-700 px-2 py-1 hover:bg-gray-600"
                            title="Forget the custom selection and follow the tier preset"
                            onClick={() => setStoredPool(null)}
                        >
                            Use tier preset
                        </button>
                    </div>
                </div>

                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {GLITCH_CATEGORIES.map((cat) => {
                        const modes = GLITCH_MODES.filter(
                            (m) => m.category === cat,
                        );
                        const selected = modes.filter((m) =>
                            effectivePool.has(m.id),
                        ).length;
                        return (
                            <div
                                key={cat}
                                className="rounded border border-gray-700 p-3"
                            >
                                <div className="mb-2 flex items-center justify-between">
                                    <span className="font-medium">
                                        {GLITCH_CATEGORY_LABELS[cat]}{" "}
                                        <span className="text-xs text-gray-400">
                                            {selected}/{modes.length}
                                        </span>
                                    </span>
                                    <span className="flex gap-1 text-xs">
                                        <button
                                            className="rounded bg-gray-700 px-1.5 hover:bg-gray-600"
                                            onClick={() =>
                                                setCategory(cat, true)
                                            }
                                        >
                                            all
                                        </button>
                                        <button
                                            className="rounded bg-gray-700 px-1.5 hover:bg-gray-600"
                                            onClick={() =>
                                                setCategory(cat, false)
                                            }
                                        >
                                            none
                                        </button>
                                    </span>
                                </div>
                                <ul className="flex flex-col gap-1">
                                    {modes.map((m) => (
                                        <li
                                            key={m.id}
                                            className="flex items-center gap-2 text-sm"
                                        >
                                            <input
                                                type="checkbox"
                                                aria-label={`Include ${m.name}`}
                                                checked={effectivePool.has(
                                                    m.id,
                                                )}
                                                onChange={() =>
                                                    toggleMode(m.id)
                                                }
                                                className="accent-indigo-600"
                                            />
                                            <span
                                                className="flex-1 truncate"
                                                title={`${m.name} (tier ${m.minTier})`}
                                            >
                                                <span className="text-gray-500">
                                                    #{m.id}
                                                </span>{" "}
                                                {m.name}
                                            </span>
                                            <button
                                                className="rounded px-1.5 text-xs text-indigo-300 hover:bg-gray-700"
                                                title="Preview on the visualizer"
                                                onClick={() => preview(m.id)}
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
                <p className="mt-3 text-xs text-gray-400">
                    Tip: map these effects to MIDI notes or knobs in the MIDI
                    &amp; Joystick tab (&quot;Glitch&quot; targets), or place
                    Glitch nodes in a scene.
                </p>
            </section>
        </div>
    );
};

export default GlitchTab;
