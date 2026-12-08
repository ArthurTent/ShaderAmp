import type { ImportedShader, ShaderObject } from "./types";

/**
 * Build the ShaderObject used for playback from a stored Shadertoy import.
 * Single place for this mapping so inline buffer and sound-pass code are never
 * dropped (a missing inlineSound makes the renderer fetch `shaders/<name>Sound.frag`,
 * which does not exist for imports).
 */
export function importedShaderToShaderObject(
    imp: ImportedShader,
    opts: { withPreviewImage?: boolean } = {}
): ShaderObject {
    const inlineBuffers: { [filename: string]: string } = {};
    for (const buffer of imp.bufferShaders || []) {
        inlineBuffers[buffer.filename] = buffer.code;
    }
    const metaData = opts.withPreviewImage
        ? ({ ...imp.mainShader.meta, previewImage: imp.previewImage } as any)
        : imp.mainShader.meta;
    return {
        shaderName: imp.mainShader.filename,
        metaData,
        inlineCode: imp.mainShader.code,
        inlineBuffers: Object.keys(inlineBuffers).length > 0 ? inlineBuffers : undefined,
        inlineSound: imp.soundShader?.code,
    };
}
