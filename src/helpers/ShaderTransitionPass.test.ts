import {
    BUILTIN_TRANSITION_EFFECTS,
    POOL_TRANSITIONS,
    ShaderTransitionPass,
    TransitionEffect,
    normalizeTransitionPool,
} from './ShaderTransitionPass';

describe('normalizeTransitionPool', () => {
    it('passes null / non-arrays through as null (= all)', () => {
        expect(normalizeTransitionPool(null)).toBeNull();
        expect(normalizeTransitionPool(undefined)).toBeNull();
        expect(normalizeTransitionPool('7')).toBeNull();
    });

    it('keeps valid built-in ids once, drops unknown ones and CustomShader', () => {
        expect(normalizeTransitionPool([7, 7, '8', 999, TransitionEffect.CustomShader, -1, 1.5])).toEqual([7, 8]);
        expect(normalizeTransitionPool([])).toEqual([]);
    });
});

describe('POOL_TRANSITIONS', () => {
    it('lists every built-in effect exactly once', () => {
        expect(POOL_TRANSITIONS.map((t) => t.effect).sort((a, b) => a - b)).toEqual(
            [...BUILTIN_TRANSITION_EFFECTS].sort((a, b) => a - b)
        );
    });
});

describe('ShaderTransitionPass random pool', () => {
    const pass = new ShaderTransitionPass(8, 8);
    afterAll(() => pass.dispose());

    it('picks only from the pool and never repeats the last effect', () => {
        const pool = [TransitionEffect.WipeH, TransitionEffect.IrisCircle, TransitionEffect.VhsRewind];
        pass.setRandomPool(pool);
        expect(pass.getRandomPoolSize()).toBe(3);
        let last = pass.pickRandomTransition();
        for (let i = 0; i < 50; i++) {
            const next = pass.pickRandomTransition();
            expect(pool).toContain(next);
            expect(next).not.toBe(last);
            last = next;
        }
    });

    it('repeats a single-entry pool', () => {
        pass.setRandomPool([TransitionEffect.Datamosh]);
        expect(pass.pickRandomTransition()).toBe(TransitionEffect.Datamosh);
        expect(pass.pickRandomTransition()).toBe(TransitionEffect.Datamosh);
    });

    it('falls back to Smooth Dissolve for an empty pool', () => {
        pass.setRandomPool([]);
        expect(pass.getRandomPoolSize()).toBe(1);
        expect(pass.pickRandomTransition()).toBe(TransitionEffect.FadeSmooth);
    });

    it('uses all built-ins when the pool is null', () => {
        pass.setRandomPool(null);
        expect(pass.getRandomPoolSize()).toBe(BUILTIN_TRANSITION_EFFECTS.length);
        expect(BUILTIN_TRANSITION_EFFECTS).toContain(pass.pickRandomTransition());
    });
});
