import { describe, expect, it, vi } from 'vitest';
import { MidiMapper } from '../src/midi/MidiMapper';
import type { MidiMapperHooks } from '../src/midi/MidiMapper';
import { GlitchRuntime } from '../src/render/glitch/glitchRuntime';
import type { MidiEvent, MidiMapping } from '../src/types';

function setup() {
    const rt = new GlitchRuntime();
    const settings = { toggleAuto: vi.fn(), setSize: vi.fn() };
    const hooks: MidiMapperHooks = {
        prevShader: vi.fn(), nextShader: vi.fn(), resetTime: vi.fn(),
        setOption: vi.fn(), getOption: vi.fn(), setUniform: vi.fn(), getUniform: vi.fn(),
        selectShader: vi.fn(), playScene: vi.fn(), stopScene: vi.fn(), toggleScenePause: vi.fn(),
        overlay: vi.fn(), injectFft: vi.fn(), frequencyBins: () => 512,
        midiState: new Uint8Array(128 * 4),
        glitch: () => rt,
        glitchSettings: settings,
    };
    return { mapper: new MidiMapper(hooks), rt, settings };
}
const note = (type: 'noteon' | 'noteoff', number: number, value = 100): MidiEvent =>
    ({ type, channel: 0, number, value, inputId: 'in', inputName: 'In' });
const cc = (number: number, value: number): MidiEvent => ({ type: 'cc', channel: 0, number, value, inputId: 'in', inputName: 'In' });
const map = (target: any, source: 'noteon' | 'cc', number: number, extra: Partial<MidiMapping> = {}): MidiMapping =>
    ({ id: target, target, source: { type: source, channel: 0, number }, min: 0, max: 1, ...extra });

describe('MIDI glitch targets', () => {
    it('glitchMode:N holds the mode while the pad is down (momentary)', () => {
        const { mapper, rt } = setup();
        const m = [map('glitchMode:8', 'noteon', 36)];
        mapper.handleEvent(note('noteon', 36), m);
        expect(rt.getManualLock()).toBe(8);
        mapper.handleEvent(note('noteoff', 36, 0), m);
        expect(rt.getManualLock()).toBeNull();
    });

    it('toggle button mode latches the lock', () => {
        const { mapper, rt } = setup();
        const m = [map('glitchMode:3', 'noteon', 40, { buttonMode: 'toggle' })];
        mapper.handleEvent(note('noteon', 40), m);
        mapper.handleEvent(note('noteoff', 40, 0), m);
        expect(rt.getManualLock()).toBe(3);
        mapper.handleEvent(note('noteon', 40), m);
        expect(rt.getManualLock()).toBeNull();
    });

    it('toggleGlitch and glitchTier go through the settings hooks', () => {
        const { mapper, settings } = setup();
        mapper.handleEvent(note('noteon', 1), [map('toggleGlitch', 'noteon', 1)]);
        expect(settings.toggleAuto).toHaveBeenCalledTimes(1);
        const tier = [map('glitchTier', 'cc', 7)];
        mapper.handleEvent(cc(7, 127), tier);
        mapper.handleEvent(cc(7, 126), tier); // same tier index: deduped
        expect(settings.setSize).toHaveBeenCalledTimes(1);
        expect(settings.setSize).toHaveBeenLastCalledWith('random');
    });

    it('glitchIntensity knob sets the live intensity', () => {
        const { mapper, rt } = setup();
        mapper.handleEvent(cc(9, 127), [map('glitchIntensity', 'cc', 9)]);
        expect(rt.getEffective().intensity).toBe(1);
    });
});
