// Transition / glitch scene nodes — mirrors src/workers/sceneController.test.ts in the extension.
import { describe, expect, it } from 'vitest';
import { ScenePlayer } from '../src/scene/ScenePlayer';
import type { ScenePlayerHooks } from '../src/scene/ScenePlayer';
import type { GlitchSceneState, SceneGraph, ShaderObject } from '../src/types';
import { sceneTransitionEffectFor } from '../src/render/transitions/TransitionController';
import { TransitionEffect } from '../src/render/transitions/ShaderTransitionPass';

const shader = (name: string): ShaderObject => ({
    shaderName: name,
    metaData: { author: '', modifiedBy: '', shaderName: name, url: '', license: '', shaderSpeed: 1 } as any,
    inlineCode: 'void main() {}',
});

function makeHooks(refs: Record<string, ShaderObject>) {
    const activated: ShaderObject[] = [];
    const glitch: GlitchSceneState[] = [];
    let currentName = 'initial.frag';
    const hooks: ScenePlayerHooks = {
        resolveShader: (ref) => refs[ref],
        activateShader: (s) => { activated.push(s); currentName = s.shaderName; },
        applyUniforms: () => {},
        getUniform: () => undefined,
        currentShaderName: () => currentName,
        setOverlay: () => {},
        setGlitch: (s) => { glitch.push(s); },
        resetShaderClock: () => {},
    };
    return { hooks, activated, glitch };
}

const node = (id: string, type: any, data: any = {}) => ({ id, type, position: { x: 0, y: 0 }, data });
const timeEdge = (source: string, target: string, durationSeconds = 0) =>
    ({ id: `${source}->${target}`, source, target, trigger: { type: 'time' as const, durationSeconds } });
const scene = (partial: Partial<SceneGraph>): SceneGraph =>
    ({ id: 's1', name: 'Scene', isLooping: false, nodes: [], edges: [], ...partial });

const refs = { A: shader('A.frag'), B: shader('B.frag') };

describe('scene Transition nodes', () => {
    it("attaches a Transition node's effect to the next shader switch only", async () => {
        const { hooks, activated } = makeHooks(refs);
        const p = new ScenePlayer(hooks);
        await p.play(scene({
            nodes: [
                node('start', 'start'),
                node('a', 'scene', { shaderRef: 'A' }),
                node('t', 'transition', { transitionEffect: 'Datamosh', transitionDuration: 3.5 }),
                node('b', 'scene', { shaderRef: 'B' }),
                node('c', 'scene', { shaderRef: 'A' }),
            ],
            edges: [timeEdge('start', 'a'), timeEdge('a', 't', 1), timeEdge('t', 'b'), timeEdge('b', 'c', 1)],
        }));
        await p.tick({ time: 0 });
        await p.tick({ time: 1.5 });
        await p.tick({ time: 3 });
        expect(activated.map((s) => s.shaderName)).toEqual(['A.frag', 'B.frag', 'A.frag']);
        expect(activated[0].transition).toBeUndefined();
        expect(activated[1].transition).toEqual({ effect: 'Datamosh', durationSeconds: 3.5 });
        expect(activated[2].transition).toBeUndefined();
    });

    it('a cut Transition node requests no transition', async () => {
        const { hooks, activated } = makeHooks(refs);
        const p = new ScenePlayer(hooks);
        await p.play(scene({
            nodes: [node('start', 'start'), node('t', 'transition', { transitionEffect: 'cut' }), node('a', 'scene', { shaderRef: 'A' })],
            edges: [timeEdge('start', 't'), timeEdge('t', 'a')],
        }));
        expect(activated[0]).toMatchObject({ shaderName: 'A.frag', transition: { effect: 'cut' } });
    });

    it('maps scene effects to renderer effects (glitch transitions crossfade under the glitch pass)', () => {
        expect(sceneTransitionEffectFor({ effect: 'Datamosh' })).toBe(TransitionEffect.Datamosh);
        expect(sceneTransitionEffectFor({ effect: 'glitch:8' })).toBe(TransitionEffect.FadeSmooth);
        expect(sceneTransitionEffectFor({ effect: 'glitch' })).toBe(TransitionEffect.FadeSmooth);
        expect(sceneTransitionEffectFor({ effect: 'random' })).toBeUndefined();
        expect(sceneTransitionEffectFor(undefined)).toBeUndefined();
    });
});

describe('scene Glitch nodes', () => {
    it('sends a lock state when a lock glitch node is entered', async () => {
        const { hooks, activated, glitch } = makeHooks(refs);
        const p = new ScenePlayer(hooks);
        await p.play(scene({
            nodes: [node('start', 'start'), node('g', 'glitch', { glitchAction: 'lock', glitchModeId: 8, glitchIntensity: 0.6 }), node('a', 'scene', { shaderRef: 'A' })],
            edges: [timeEdge('start', 'g'), timeEdge('g', 'a')],
        }));
        expect(glitch[glitch.length - 1]).toEqual({ auto: false, lockedMode: 8, pool: null, intensity: 0.6 });
        expect(activated[0].shaderName).toBe('A.frag');
        expect(p.glitchState).toEqual({ auto: false, lockedMode: 8, pool: null, intensity: 0.6 });
    });

    it('a release node hands control back (null); the state persists across scene nodes until then', async () => {
        const { hooks, glitch } = makeHooks(refs);
        const p = new ScenePlayer(hooks);
        await p.play(scene({
            nodes: [
                node('start', 'start'),
                node('g1', 'glitch', { glitchAction: 'auto', glitchCategory: 'color' }),
                node('a', 'scene', { shaderRef: 'A' }),
                node('g2', 'glitch', { glitchAction: 'release' }),
                node('b', 'scene', { shaderRef: 'B' }),
            ],
            edges: [timeEdge('start', 'g1'), timeEdge('g1', 'a'), timeEdge('a', 'g2', 1), timeEdge('g2', 'b')],
        }));
        await p.tick({ time: 0 });
        const first = glitch[glitch.length - 1]!;
        expect(first.auto).toBe(true);
        expect(first.lockedMode).toBeNull();
        expect(first.pool!.length).toBeGreaterThan(0);
        await p.tick({ time: 1.5 });
        expect(glitch[glitch.length - 1]).toBeNull();
    });

    it('stopping the scene clears the glitch override', async () => {
        const { hooks, glitch } = makeHooks(refs);
        const p = new ScenePlayer(hooks);
        await p.play(scene({
            nodes: [node('start', 'start'), node('g', 'glitch', { glitchAction: 'off' }), node('a', 'scene', { shaderRef: 'A' })],
            edges: [timeEdge('start', 'g'), timeEdge('g', 'a')],
        }));
        expect(glitch[glitch.length - 1]).toEqual({ auto: false, lockedMode: null, pool: null });
        await p.stop();
        expect(glitch[glitch.length - 1]).toBeNull();
    });
});

describe('transitionEffectFromName', async () => {
    const { transitionEffectFromName } = await import('../src/render/transitions/TransitionController');
    it('accepts enum values, enum keys, ids and display names', () => {
        expect(transitionEffectFromName(TransitionEffect.WipeV)).toBe(TransitionEffect.WipeV);
        expect(transitionEffectFromName('WipeH')).toBe(TransitionEffect.WipeH);
        expect(transitionEffectFromName('wipe_h')).toBe(TransitionEffect.WipeH);
        expect(transitionEffectFromName('Horizontal Wipe')).toBe(TransitionEffect.WipeH);
        expect(transitionEffectFromName('Datamosh')).toBe(TransitionEffect.Datamosh);
        expect(transitionEffectFromName('nope')).toBeUndefined();
        expect(transitionEffectFromName(999)).toBeUndefined();
    });
});
