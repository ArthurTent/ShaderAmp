/**
 * Scene package (.zip) export — the library-side counterpart of the extension's
 * buildScenePackage (src/helpers/scenePackage.ts). Shaders registered by scene
 * imports / addScene are packaged as `custom` shaders; catalog shaders stay refs;
 * custom_* media are read back from the MediaRegistry (blob/object URLs are
 * fetched, volume textures serialized). The result imports in the extension's
 * scene editor and via ShaderAmp.importScene.
 */
import { Data3DTexture, RedFormat } from 'three';
import type { MediaRegistry } from '../media/MediaRegistry';
import type { CubemapFaceName, PackagedMedia, PackagedShader, SceneGraph, ScenePackageManifest, ShaderObject } from '../types';
import { SCENE_PACKAGE_VERSION } from './scenePackage';

const CUSTOM_IMAGE_PREFIX = 'custom_images/';
const CUSTOM_VIDEO_PREFIX = 'custom_videos/';
const CUSTOM_CUBEMAP_PREFIX = 'custom_cubemaps/';
const CUSTOM_VOLUME_PREFIX = 'custom_volumes/';
const MEDIA_PREFIXES = [CUSTOM_IMAGE_PREFIX, CUSTOM_VIDEO_PREFIX, CUSTOM_CUBEMAP_PREFIX, CUSTOM_VOLUME_PREFIX];
const CUBEMAP_FACES: CubemapFaceName[] = ['px', 'nx', 'py', 'ny', 'pz', 'nz'];

/** Scene node shader refs (incl. uniform-condition refs), deduped (extension: collectShaderRefs). */
export function collectShaderRefs(scene: SceneGraph): string[] {
    const refs = new Set<string>();
    for (const node of scene.nodes) {
        const data = node.data as any;
        const ref = data?.shaderRef;
        if (typeof ref === 'string' && ref) refs.add(ref);
        const condRef = data?.condition?.kind === 'uniform' ? data.condition.shaderRef : undefined;
        if (typeof condRef === 'string' && condRef) refs.add(condRef);
    }
    return Array.from(refs);
}

/** Every custom_* media ref anywhere inside `value` (extension: collectMediaRefs). */
export function collectMediaRefs(value: unknown): string[] {
    const refs = new Set<string>();
    const walk = (v: any) => {
        if (typeof v === 'string') {
            if (MEDIA_PREFIXES.some((p) => v.startsWith(p))) refs.add(v);
        } else if (Array.isArray(v)) {
            v.forEach(walk);
        } else if (v && typeof v === 'object') {
            for (const key of Object.keys(v)) walk(v[key]);
        }
    };
    walk(value);
    return Array.from(refs);
}

const MIME_TO_EXT: Record<string, string> = {
    'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif',
    'video/mp4': 'mp4', 'video/webm': 'webm',
};
const extFor = (mime: string, fallback: string) => MIME_TO_EXT[mime] ?? fallback;

function blobBytes(blob: Blob): Promise<ArrayBuffer> {
    if (typeof blob.arrayBuffer === 'function') return blob.arrayBuffer();
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as ArrayBuffer);
        reader.onerror = () => reject(reader.error);
        reader.readAsArrayBuffer(blob);
    });
}

export interface SceneExportSources {
    /** Non-catalog shaders by ref (ShaderAmp's scene shader registry). */
    shaders: Map<string, ShaderObject>;
    /** Is `ref` a bundled catalog shader (left as a plain ref)? */
    isBuiltin(ref: string): boolean;
    media: MediaRegistry;
    /** Blob fetcher for media URLs (default: fetch). */
    fetchBlob?(url: string): Promise<Blob>;
}

export async function buildScenePackage(
    scene: SceneGraph,
    sources: SceneExportSources,
): Promise<{ blob: Blob; manifest: ScenePackageManifest; missing: string[] }> {
    const JSZipImpl = (await import('jszip')).default;
    const zip = new JSZipImpl();
    const fetchBlob = sources.fetchBlob ?? (async (url: string) => (await fetch(url)).blob());
    const now = Date.now();

    const shaders: PackagedShader[] = [];
    const missing: string[] = [];
    for (const ref of collectShaderRefs(scene)) {
        const shader = sources.shaders.get(ref);
        if (shader) {
            shaders.push({ ref, kind: 'custom', custom: { ...shader, id: ref, createdAt: now, updatedAt: now } as ShaderObject & { id: string } });
        } else if (!sources.isBuiltin(ref)) {
            missing.push(ref);
        }
    }

    const mediaRefs = new Set<string>();
    for (const s of shaders) for (const ref of collectMediaRefs(s)) mediaRefs.add(ref);

    const media: PackagedMedia[] = [];
    for (const ref of mediaRefs) {
        const entry = sources.media.get(ref);
        if (!entry) { missing.push(ref); continue; }
        try {
            if (entry.kind === 'image' || entry.kind === 'video') {
                const prefix = entry.kind === 'image' ? CUSTOM_IMAGE_PREFIX : CUSTOM_VIDEO_PREFIX;
                const id = ref.slice(prefix.length);
                const blob = await fetchBlob(entry.url);
                const mimeType = blob.type || (entry.kind === 'image' ? 'image/png' : 'video/mp4');
                const path = `media/${entry.kind}s/${id}.${extFor(mimeType, entry.kind === 'image' ? 'png' : 'mp4')}`;
                zip.file(path, await blobBytes(blob), { binary: true, compression: 'STORE' });
                media.push({ ref, kind: entry.kind, id, name: id, mimeType, size: blob.size, path });
            } else if (entry.kind === 'cubemap') {
                const id = ref.slice(CUSTOM_CUBEMAP_PREFIX.length);
                const faces = {} as Record<CubemapFaceName, string>;
                let size = 0;
                for (let i = 0; i < CUBEMAP_FACES.length; i++) {
                    const blob = await fetchBlob(entry.faceUrls[i]);
                    const path = `media/cubemaps/${id}/${CUBEMAP_FACES[i]}.${extFor(blob.type, 'png')}`;
                    faces[CUBEMAP_FACES[i]] = path;
                    size += blob.size;
                    zip.file(path, await blobBytes(blob), { binary: true, compression: 'STORE' });
                }
                media.push({ ref, kind: 'cubemap', id, name: id, size, faces });
            } else if (entry.kind === 'volume') {
                const id = ref.slice(CUSTOM_VOLUME_PREFIX.length);
                const tex = entry.texture as Data3DTexture;
                const img = tex.image as unknown as { data: Uint8Array; width: number; height: number; depth: number };
                if (!img?.data) { missing.push(ref); continue; }
                const path = `media/volumes/${id}.bin`;
                zip.file(path, img.data, { binary: true, compression: 'STORE' });
                media.push({
                    ref, kind: 'volume', id, name: id, size: img.data.byteLength,
                    width: img.width, height: img.height, depth: img.depth, channels: tex.format === RedFormat ? 1 : 4, path,
                });
            }
        } catch {
            missing.push(ref);
        }
    }

    const manifest: ScenePackageManifest = { version: SCENE_PACKAGE_VERSION, exportedAt: new Date().toISOString(), scene, shaders, media };
    zip.file('scene.json', JSON.stringify(manifest, null, 2));
    const buffer = await zip.generateAsync({ type: 'arraybuffer' });
    return { blob: new Blob([buffer], { type: 'application/zip' }), manifest, missing };
}
