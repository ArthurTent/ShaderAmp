import { describe, expect, it, vi } from 'vitest';
import { Randomizer } from '../src/scene/Randomizer';
import { MidiMapper } from '../src/midi/MidiMapper';
import type { MidiMapperHooks } from '../src/midi/MidiMapper';
import type { MidiEvent, MidiMapping } from '../src/types';
import { isOverlayShader } from '../src/scene/overlayShaders';

describe('Randomizer (extension ClassTimer + beat counter)', () => {
    it('fires after interval - variation/2 + variation*random seconds and reschedules', () => {
        const r = new Randomizer(() => 0.5);
        r.configure({ interval: 5, variation: 2 }, 0);
        expect(r.tick(4999)).toBe(false);
        expect(r.tick(5000)).toBe(true);
        expect(r.tick(9999)).toBe(false);
        expect(r.tick(10000)).toBe(true);
    });

    it('uses the variation spread', () => {
        const lo = new Randomizer(() => 0);
        lo.configure({ interval: 5, variation: 2 }, 0);
        expect(lo.tick(4000)).toBe(true);
        const hi = new Randomizer(() => 0.999999);
        hi.configure({ interval: 5, variation: 2 }, 0);
        expect(hi.tick(5990)).toBe(false);
        expect(hi.tick(6000)).toBe(true);
    });

    it('counts beats when everyBeats is set, timer off', () => {
        const r = new Randomizer();
        r.configure({ timer: false, everyBeats: 3 }, 0);
        expect(r.tick(1e9)).toBe(false);
        expect([r.beat(), r.beat(), r.beat(), r.beat(), r.beat(), r.beat()]).toEqual([false, false, true, false, false, true]);
    });

    it('is inert when unconfigured', () => {
        const r = new Randomizer();
        r.configure(null, 0);
        expect(r.tick(1e9)).toBe(false);
        expect(r.beat()).toBe(false);
    });
});

describe('MIDI settings targets', () => {
    const hooks = () => ({
        prevShader: vi.fn(), nextShader: vi.fn(), resetTime: vi.fn(),
        setOption: vi.fn(), getOption: vi.fn(), setUniform: vi.fn(), getUniform: vi.fn(),
        selectShader: vi.fn(), playScene: vi.fn(), stopScene: vi.fn(), toggleScenePause: vi.fn(),
        overlay: vi.fn(), injectFft: vi.fn(), frequencyBins: () => 512,
        midiState: new Uint8Array(512), toggleSetting: vi.fn(), setSetting: vi.fn(),
    }) satisfies MidiMapperHooks;
    const ev = (type: MidiEvent['type'], number: number, value: number): MidiEvent => ({ type, channel: 0, number, value, inputId: 'i', inputName: 'I' });
    const map = (target: any, type: 'noteon' | 'cc', number: number, min = 0, max = 1): MidiMapping =>
        ({ id: target, target, source: { type, channel: 0, number }, min, max });

    it('toggles randomize/credits/fps/amplifiedTime on note-on only', () => {
        const h = hooks();
        const m = new MidiMapper(h);
        const maps = [map('randomizeBeat', 'noteon', 1), map('toggleFps', 'noteon', 2)];
        m.handleEvent(ev('noteon', 1, 100), maps);
        m.handleEvent(ev('noteoff', 1, 0), maps);
        m.handleEvent(ev('noteon', 2, 100), maps);
        expect(h.toggleSetting.mock.calls).toEqual([['randomizeBeat'], ['toggleFps']]);
    });

    it('sets randomize timings and EQ bands from knobs', () => {
        const h = hooks();
        const m = new MidiMapper(h);
        m.handleEvent(ev('cc', 10, 127), [map('randomizeTime', 'cc', 10, 1, 60)]);
        m.handleEvent(ev('cc', 11, 0), [map('eqBand:3', 'cc', 11, -12, 12)]);
        expect(h.setSetting.mock.calls).toEqual([['randomizeTime', 60], ['eqBand:3', -12]]);
    });
});

describe('isOverlayShader', () => {
    it('user flag wins over metadata', () => {
        expect(isOverlayShader('a', { overlay: true } as any, {})).toBe(true);
        expect(isOverlayShader('a', { overlay: true } as any, { a: { isHidden: false, isOverlay: false } })).toBe(false);
        expect(isOverlayShader('a', {} as any, { a: { isHidden: false, isOverlay: true } })).toBe(true);
    });
});
