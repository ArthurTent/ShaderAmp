import {
    GLITCH_MODES,
    buildGlitchSceneState,
    glitchTransitionMode,
    normalizeGlitchPool,
    poolForPreset,
} from "./glitchModes";

describe("glitchModes", () => {
    it("has 48 modes with sequential ids", () => {
        expect(GLITCH_MODES).toHaveLength(48);
        GLITCH_MODES.forEach((m, i) => expect(m.id).toBe(i));
    });

    it("normalizes pools", () => {
        expect(normalizeGlitchPool(undefined)).toBeNull();
        expect(normalizeGlitchPool("x")).toBeNull();
        expect(normalizeGlitchPool([])).toEqual([]);
        expect(normalizeGlitchPool([5, 2, 5, 99, -1, 1.5, "3"])).toEqual([
            2, 5,
        ]);
    });

    it("preset pools grow with the tier", () => {
        expect(poolForPreset("small").length).toBeLessThan(
            poolForPreset("medium").length,
        );
        expect(poolForPreset("dathor")).toHaveLength(48);
        expect(
            poolForPreset("color").every(
                (id) => GLITCH_MODES[id].category === "color",
            ),
        ).toBe(true);
    });

    it("parses glitch transition effects", () => {
        expect(glitchTransitionMode("glitch")).toBeNull();
        expect(glitchTransitionMode("glitch:12")).toBe(12);
        expect(glitchTransitionMode("glitch:48")).toBeUndefined();
        expect(glitchTransitionMode("FadeSmooth")).toBeUndefined();
        expect(glitchTransitionMode(undefined)).toBeUndefined();
    });

    it("builds the scene state for each glitch node action", () => {
        expect(buildGlitchSceneState({})).toEqual({
            auto: true,
            lockedMode: null,
            pool: null,
        });
        expect(buildGlitchSceneState({ glitchAction: "release" })).toBeNull();
        expect(buildGlitchSceneState({ glitchAction: "off" })).toEqual({
            auto: false,
            lockedMode: null,
            pool: null,
        });
        expect(
            buildGlitchSceneState({
                glitchAction: "lock",
                glitchModeId: 31,
                glitchIntensity: 2,
            }),
        ).toEqual({
            auto: false,
            lockedMode: 31,
            pool: null,
            intensity: 1,
        });
        expect(
            buildGlitchSceneState({ glitchAction: "lock", glitchModeId: 999 })!
                .lockedMode,
        ).toBe(0);
        expect(
            buildGlitchSceneState({
                glitchAction: "auto",
                glitchCategory: "all",
            })!.pool,
        ).toHaveLength(48);
        const tears = buildGlitchSceneState({
            glitchAction: "auto",
            glitchCategory: "tears",
        })!;
        expect(
            tears.pool!.every((id) => GLITCH_MODES[id].category === "tears"),
        ).toBe(true);
        expect(
            buildGlitchSceneState({
                glitchAction: "auto",
                glitchCategory: "pool",
            })!.pool,
        ).toBeNull();
    });
});
