import { removeFromStorage, resetSettings } from './storage';
import {
    SETTINGS_GEMINI_API_KEY,
    SETTINGS_JOYSTICK_MAPPINGS,
    SETTINGS_MIDI_MAPPINGS,
    SETTINGS_SHADER_FADE,
    SETTINGS_GLITCH_POOL,
    SETTINGS_UI_THEME,
    SETTINGS_APPLY_GLITCH_LAYER,
} from './storageConstants';

describe('storage reset', () => {
    let store: Record<string, unknown>;

    beforeEach(() => {
        store = {
            [SETTINGS_MIDI_MAPPINGS]: [{ id: 'm1' }],
            [SETTINGS_JOYSTICK_MAPPINGS]: [{ id: 'j1' }],
            [SETTINGS_GEMINI_API_KEY]: 'secret',
            [SETTINGS_UI_THEME]: 'audio',
            [SETTINGS_SHADER_FADE]: false,
            [SETTINGS_GLITCH_POOL]: [1, 2],
            'state.currentShader': { shaderName: 'x' },
            [SETTINGS_APPLY_GLITCH_LAYER]: false,
        };
        (globalThis as any).chrome = {
            storage: {
                local: {
                    get: jest.fn(async () => ({ ...store })),
                    remove: jest.fn(async (keys: string | string[]) => {
                        for (const k of Array.isArray(keys) ? keys : [keys]) delete store[k];
                    }),
                },
            },
        };
    });

    afterEach(() => {
        delete (globalThis as any).chrome;
    });

    it('keeps mappings and user data, clears the other settings', async () => {
        await resetSettings();
        expect(store[SETTINGS_MIDI_MAPPINGS]).toEqual([{ id: 'm1' }]);
        expect(store[SETTINGS_JOYSTICK_MAPPINGS]).toEqual([{ id: 'j1' }]);
        expect(store[SETTINGS_GEMINI_API_KEY]).toBe('secret');
        expect(store[SETTINGS_UI_THEME]).toBe('audio');
        expect(store).not.toHaveProperty(SETTINGS_SHADER_FADE);
        expect(store).not.toHaveProperty(SETTINGS_GLITCH_POOL);
    });

    it('leaves keys outside the settings. prefix untouched', async () => {
        await resetSettings();
        expect(store['state.currentShader']).toEqual({ shaderName: 'x' });
        expect(store[SETTINGS_APPLY_GLITCH_LAYER]).toBe(false);
    });

    it('removes all matching keys in one awaited call', async () => {
        await removeFromStorage('settings.');
        expect((globalThis as any).chrome.storage.local.remove).toHaveBeenCalledTimes(1);
        expect(Object.keys(store).filter(k => k.startsWith('settings.'))).toEqual([]);
    });
});
