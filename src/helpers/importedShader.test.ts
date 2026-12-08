import { importedShaderToShaderObject } from './importedShader';

describe('importedShaderToShaderObject', () => {
    const imp: any = {
        id: 'x', shadertoyId: 'x', name: 'X', author: 'a', importDate: '', previewImage: 'data:img',
        mainShader: { filename: 'X.frag', code: 'main', meta: { shaderName: 'X', soundShader: 'XSound.frag' } },
        bufferShaders: [{ filename: 'XBufferA.frag', code: 'bufA', meta: {} }],
        soundShader: { filename: 'XSound.frag', code: 'sound', meta: {} },
    };

    it('keeps inline buffer and sound-pass code', () => {
        const so = importedShaderToShaderObject(imp);
        expect(so.inlineCode).toBe('main');
        expect(so.inlineBuffers).toEqual({ 'XBufferA.frag': 'bufA' });
        expect(so.inlineSound).toBe('sound');
        expect((so.metaData as any).previewImage).toBeUndefined();
    });

    it('optionally adds the preview image without touching the stored meta', () => {
        const so = importedShaderToShaderObject(imp, { withPreviewImage: true });
        expect((so.metaData as any).previewImage).toBe('data:img');
        expect(imp.mainShader.meta.previewImage).toBeUndefined();
    });
});
