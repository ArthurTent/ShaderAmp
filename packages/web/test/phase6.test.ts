import { afterEach, describe, expect, it, vi } from 'vitest';
import { Blob as NodeBlob } from 'node:buffer';
import { stepSyncedClock } from '../src/audio/trackSync';
import { collectSceneCredits, formatCredits } from '../src/scene/sceneCredits';
import { buildScenePackage } from '../src/scene/sceneExport';
import { MediaRegistry } from '../src/media/MediaRegistry';
import { importScenePackage } from '../src/scene/scenePackage';
import type { SceneGraph, ShaderObject } from '../src/types';

const sceneGraph: SceneGraph = {
    id: 'sc', name: 'Export me', isLooping: true,
    nodes: [
        { id: 'start', type: 'start', position: { x: 0, y: 0 }, data: {} },
        { id: 'a', type: 'scene', position: { x: 0, y: 0 }, data: { shaderRef: 'custom_abc' } },
        { id: 'b', type: 'scene', position: { x: 0, y: 0 }, data: { shaderRef: 'Builtin.frag' } },
        { id: 'o', type: 'overlay', position: { x: 0, y: 0 }, data: { shaderRef: 'gone' } },
    ] as any,
    edges: [],
};
const custom: ShaderObject = {
    shaderName: 'Mine.frag',
    metaData: { shaderName: 'Mine', author: 'me', modifiedBy: '', url: '', license: 'CC0', aiDisclosure: 'none', shaderSpeed: 1,
        iChannel0: { type: 'image', path: 'custom_images/img1' } } as any,
    inlineCode: 'void main(){ gl_FragColor = vec4(1.0); }',
};

describe('track sync clock', () => {
    it('snaps on large error, slews on small, holds when paused', () => {
        expect(stepSyncedClock(0, 10, 1 / 60, 1)).toBe(10);
        const next = stepSyncedClock(10, 10.1, 1 / 60, 1);
        expect(next).toBeGreaterThan(10 + 1 / 60);
        expect(stepSyncedClock(10, 12, 1 / 60, 1, 'exact', true)).toBe(12);
    });
});

describe('scene credits', () => {
    it('collects one credit per shader ref', () => {
        const credits = collectSceneCredits(sceneGraph.nodes, (ref) =>
            ref === 'custom_abc' ? { meta: custom.metaData!, label: 'x' } : { meta: null, label: ref });
        expect(credits.map((c) => c.name)).toEqual(['Mine', 'Builtin.frag', 'gone']);
        expect(formatCredits(credits.slice(0, 1))).toBe('"Mine" by me\nLicense: CC0\nAI use: none');
    });
});

describe('scene export', () => {
    // jsdom's Blob lacks arrayBuffer(); use node's like scenePackage.test.ts
    afterEach(() => vi.unstubAllGlobals());
    it('round-trips through importScenePackage with media', async () => {
        vi.stubGlobal('Blob', NodeBlob);
        (URL as any).createObjectURL ??= vi.fn((b: Blob) => `blob:mock-${b.size}`);
        const media = new MediaRegistry();
        media.set('custom_images/img1', { kind: 'image', url: 'blob:fake' });
        const png = new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' });
        const { blob, manifest, missing } = await buildScenePackage(sceneGraph, {
            shaders: new Map([['custom_abc', custom]]),
            isBuiltin: (ref) => ref === 'Builtin.frag',
            media,
            fetchBlob: async () => png,
        });
        expect(missing).toEqual(['gone']);
        expect(manifest.shaders.map((s) => [s.ref, s.kind])).toEqual([['custom_abc', 'custom']]);
        expect(manifest.media.map((m) => [m.ref, m.kind])).toEqual([['custom_images/img1', 'image']]);

        const imported = await importScenePackage(blob);
        expect(imported.scene.name).toBe('Export me');
        expect(imported.shaders.get('custom_abc')?.inlineCode).toBe(custom.inlineCode);
        expect(imported.media.has('custom_images/img1')).toBe(true);
        expect(imported.missingRefs).toEqual([]);
    });
});
