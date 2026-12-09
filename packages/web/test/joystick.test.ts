import { describe, expect, it, vi } from 'vitest';
import { Vector4 } from 'three';
import { JoystickMapper, JoystickService, JOYSTICK_TEXTURE_WIDTH as W } from '../src/input/joystick';
import type { JoystickMapperHooks } from '../src/input/joystick';
import type { JoystickMapping } from '../src/types';

const pad = (axes: number[], pressed: boolean[], index = 0) => ({
    index, id: 'pad', connected: true, axes,
    buttons: pressed.map((p) => ({ pressed: p, value: p ? 1 : 0, touched: p })),
}) as unknown as Gamepad;

describe('JoystickService', () => {
    it('emits axis changes beyond the deadzone and button edges', () => {
        let pads: (Gamepad | null)[] = [pad([0.02, 0], [false])];
        const svc = new JoystickService(() => pads);
        expect(svc.poll()).toEqual([]);
        pads = [pad([0.5, 0], [true])];
        expect(svc.poll().map((e) => [e.type, e.index, e.value])).toEqual([['axis', 0, 0.5], ['button_down', 0, 1]]);
        pads = [pad([0.52, 0], [true])];
        expect(svc.poll()).toEqual([]); // below the deadzone delta, button unchanged
        pads = [pad([0.01, 0], [false])];
        expect(svc.poll().map((e) => [e.type, e.index, e.value])).toEqual([['axis', 0, 0], ['button_up', 0, 0]]);
        expect(svc.getInputs()).toEqual([{ index: 0, id: 'pad', axisCount: 2, buttonCount: 1 }]);
    });
});

describe('JoystickMapper', () => {
    const setup = () => {
        const mouse = new Vector4();
        const state = new Uint8Array(W * 4);
        const hooks = {
            prevShader: vi.fn(), nextShader: vi.fn(), resetTime: vi.fn(),
            setOption: vi.fn(), getOption: vi.fn(), setUniform: vi.fn(), getUniform: vi.fn(),
            selectShader: vi.fn(), playScene: vi.fn(), stopScene: vi.fn(), toggleScenePause: vi.fn(),
            overlay: vi.fn(), injectFft: vi.fn(), frequencyBins: () => 512, toggleSetting: vi.fn(),
            mouse: () => mouse, resolution: () => ({ x: 200, y: 100 }), joystickState: state,
        } satisfies JoystickMapperHooks;
        return { m: new JoystickMapper(hooks), hooks, mouse, state };
    };
    const map = (target: any, type: 'axis' | 'button', index: number, min = 0, max = 1): JoystickMapping =>
        ({ id: `${target}-${index}`, target, source: { type, gamepadIndex: 0, index }, min, max });
    const ev = (type: 'axis' | 'button_down' | 'button_up', index: number, value: number) => ({ type, gamepadIndex: 0, index, value, gamepadId: 'pad' });

    it('fills the iJoystick rows and clears one-frame rows at endFrame', () => {
        const { m, state } = setup();
        m.handleEvent(ev('axis', 1, 1), []);
        m.handleEvent(ev('button_down', 2, 1), []);
        expect(state[1]).toBe(255);
        expect([state[W + 2], state[W * 2 + 2], state[W * 3 + 2]]).toEqual([255, 255, 0]);
        m.endFrame();
        expect([state[W + 2], state[W * 2 + 2]]).toEqual([255, 0]);
        m.handleEvent(ev('button_up', 2, 0), []);
        expect([state[W + 2], state[W * 3 + 2]]).toEqual([0, 255]);
    });

    it('axes trigger discrete targets once per deflection; buttons on press', () => {
        const { m, hooks } = setup();
        const maps = [map('nextShader', 'axis', 0), map('prevShader', 'button', 3)];
        m.handleEvent(ev('axis', 0, 0.8), maps);
        m.handleEvent(ev('axis', 0, 0.9), maps);
        m.handleEvent(ev('axis', 0, 0), maps);
        m.handleEvent(ev('axis', 0, 0.7), maps);
        expect(hooks.nextShader).toHaveBeenCalledTimes(2);
        m.handleEvent(ev('button_down', 3, 1), maps);
        m.handleEvent(ev('button_up', 3, 0), maps);
        expect(hooks.prevShader).toHaveBeenCalledTimes(1);
    });

    it('emulates the mouse and maps axes to uniforms', () => {
        const { m, hooks, mouse } = setup();
        const maps = [map('mouseX', 'axis', 0), map('mouseY', 'axis', 1), map('mouseButton', 'button', 0), map('uniform:iFoo', 'axis', 2, 0, 10)];
        m.handleEvent(ev('axis', 0, 1), maps);
        m.handleEvent(ev('axis', 1, -1), maps);
        expect([mouse.x, mouse.y]).toEqual([200, 0]);
        m.handleEvent(ev('button_down', 0, 1), maps);
        expect([mouse.z, mouse.w]).toEqual([200, 0]);
        m.handleEvent(ev('button_up', 0, 0), maps);
        expect(mouse.z).toBe(-200);
        m.handleEvent(ev('axis', 2, 0), maps);
        expect(hooks.setUniform).toHaveBeenLastCalledWith('iFoo', 5);
    });
});
