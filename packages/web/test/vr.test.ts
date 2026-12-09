import { describe, expect, it } from 'vitest';
import { ShaderMaterial } from 'three';
import { cinemaRenderSize, eyeRayDirection } from '../src/shader/vrShader';
import { isVRMaterial } from '../src/render/vr/VRPresenter';
import { ShaderAmp } from '../src/ShaderAmp';

describe('VR helpers', () => {
    it('cinema size keeps eye width at 16:9', () => {
        expect(cinemaRenderSize({ width: 1600, height: 1600 })).toEqual({ width: 1600, height: 900 });
    });
    it('identity view looks down -z at the centre', () => {
        const proj = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, -1, 0, 0, 0, 0];
        const view = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
        const [x, y, z] = eyeRayDirection(0, 0, proj, view);
        expect([x, y, z].map((v) => Math.round(v * 1000) / 1000)).toEqual([0, 0, -1]);
    });
    it('detects mainVR materials', () => {
        expect(isVRMaterial(new ShaderMaterial({ fragmentShader: 'void mainVR(out vec4 c, in vec2 f, in vec3 o, in vec3 d){}' }))).toBe(true);
        expect(isVRMaterial(new ShaderMaterial({ fragmentShader: '// void mainVR(\nvoid main(){}' }))).toBe(false);
    });
    it('isVRSupported is false without navigator.xr', async () => {
        expect(await ShaderAmp.isVRSupported()).toBe(false);
    });
});
