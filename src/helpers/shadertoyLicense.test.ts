import { resolveShadertoyAiDisclosure, resolveShadertoyLicense } from './shadertoyLicense';

describe('resolveShadertoyLicense', () => {
    it('maps numeric codes (string or number) to id, label and SPDX url', () => {
        expect(resolveShadertoyLicense('74')).toEqual({
            id: 'CC-BY-NC-SA-4.0',
            label: 'CC-BY-NC-SA-4.0 (Creative Commons Attribution Non-Commercial ShareAlike)',
            url: 'https://spdx.org/licenses/CC-BY-NC-SA-4.0.html',
        });
        expect(resolveShadertoyLicense(10)).toEqual({ id: 'MIT', label: 'MIT', url: 'https://spdx.org/licenses/MIT.html' });
        expect(resolveShadertoyLicense('0')?.id).toBe('0BSD');
    });

    it('has no SPDX url for non-SPDX licenses', () => {
        expect(resolveShadertoyLicense('80')?.url).toBeUndefined();
        expect(resolveShadertoyLicense('100')?.id).toBe('COPYRIGHT');
    });

    it('returns null for missing or unknown codes', () => {
        for (const v of [undefined, null, '', 'abc', '5', 999]) expect(resolveShadertoyLicense(v)).toBeNull();
    });
});

describe('resolveShadertoyAiDisclosure', () => {
    it('maps 0/1/2 and rejects anything else', () => {
        expect(resolveShadertoyAiDisclosure('0')).toBe('No AI');
        expect(resolveShadertoyAiDisclosure('1')).toBe('AI assisted');
        expect(resolveShadertoyAiDisclosure(2)).toBe('Mostly AI');
        expect(resolveShadertoyAiDisclosure('3')).toBeNull();
        expect(resolveShadertoyAiDisclosure(undefined)).toBeNull();
    });
});
