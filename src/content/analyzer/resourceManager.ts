import browser from "webextension-polyfill";
import {
    BufferGeometry,
    ClampToEdgeWrapping,
    CubeTexture,
    CubeTextureLoader,
    Data3DTexture,
    LinearFilter,
    LinearMipmapLinearFilter,
    Mesh,
    NearestFilter,
    RedFormat,
    RepeatWrapping,
    RGBAFormat,
    ShaderMaterial,
    Texture,
    TextureLoader,
    UnsignedByteType,
    VideoTexture,
} from "three";
import { getImageBlobDB, getVideoBlobDB, getCubemapFacesDB, getVolumeDB } from "@src/storage/shaderDB";
import { channelRefToImageId, isCustomImageRef } from "@src/helpers/customImageStorage";
import { channelRefToVideoId, isCustomVideoRef, isBundledVideoRef } from "@src/helpers/customVideoStorage";
import { channelRefToCubemapId, isCustomCubemapRef } from "@src/helpers/customCubemapStorage";
import { channelRefToVolumeId, isCustomVolumeRef } from "@src/helpers/customVolumeStorage";
import { getGreyNoise3DTexture, getRGBANoise3DTexture } from "@src/helpers/volumeNoiseGenerator";
import { wrapTime } from "@src/helpers/videoSync";
import { logger } from "@src/helpers/logger";
import { KEYBOARD_TEXTURE_HEIGHT, KEYBOARD_TEXTURE_WIDTH } from "../keyboardTexture";
import { applySamplerToTexture } from "./shaderCompiler";
import type {
    BufferRuntime,
    ChannelSlotKey,
    CubemapRuntime,
    SamplerConfig,
    TUniform,
    VolumeRuntime,
} from "./types";

export type ResourceTracker = {
    track: <T extends Texture>(t: T) => T;
    customImageUrls: string[];
    customVideoElements: HTMLVideoElement[];
    customVideoUrls: string[];
};

export function disposeBufferRuntimes(
    buffers?: BufferRuntime[],
    cubemaps?: CubemapRuntime[],
    volumes?: VolumeRuntime[]
) {
    const geometries = new Set<BufferGeometry>();
    for (const br of buffers || []) {
        if (!br) continue;
        br.targets?.[0]?.dispose();
        br.targets?.[1]?.dispose();
        br.material?.dispose();
        const geom = (br.scene?.children?.[0] as Mesh | undefined)?.geometry;
        if (geom) geometries.add(geom);
    }
    for (const cm of cubemaps || []) {
        if (!cm) continue;
        cm.targets?.[0]?.dispose();
        cm.targets?.[1]?.dispose();
        cm.material?.dispose();
        const geom = (cm.scene?.children?.[0] as Mesh | undefined)?.geometry;
        if (geom) geometries.add(geom);
    }
    for (const vr of volumes || []) {
        if (!vr) continue;
        vr.targets?.[0]?.dispose();
        if (vr.targets?.[1] !== vr.targets?.[0]) vr.targets?.[1]?.dispose();
        vr.material?.dispose();
        const geom = (vr.scene?.children?.[0] as Mesh | undefined)?.geometry;
        if (geom) geometries.add(geom);
    }
    geometries.forEach((g) => g.dispose());
}

export function disposeFadeMaterial(mat: ShaderMaterial | null) {
    if (!mat) return;
    for (const key of ["iChannel0", "iChannel1", "iChannel2", "iChannel3"] as const) {
        const v = (mat.uniforms as any)[key]?.value;
        if (v?.isTexture && !v.isRenderTargetTexture) {
            v.dispose();
        }
    }
    mat.dispose();
}

export const waitForVideoReady = (video: HTMLVideoElement) =>
    new Promise<void>((resolve) => {
        if (video.readyState >= 2) {
            resolve();
            return;
        }
        const onReady = () => {
            video.removeEventListener("loadeddata", onReady);
            video.removeEventListener("canplay", onReady);
            resolve();
        };
        video.addEventListener("loadeddata", onReady);
        video.addEventListener("canplay", onReady);
    });

export const seekVideoToTime = (el: HTMLVideoElement, t: number) => {
    try {
        if (isFinite(el.duration) && el.duration > 0 && !el.seeking) {
            el.currentTime = wrapTime(t, el.duration);
        }
    } catch (_) {
        /* ignore */
    }
};

export const isBufferRef = (s?: string) => !!s && (/^buffer(\d+)$/.test(s) || /^cubemap[A-Z]$/.test(s));

export function loadCubemapFromPath(
    basePath: string,
    tracker: ResourceTracker,
    onLoaded?: (tex: CubeTexture) => void
): CubeTexture {
    const cubeLoader = new CubeTextureLoader();
    const isDirectional = /\/(px|nx|py|ny|pz|nz)\.[a-z]+$/i.test(basePath);
    let faceUrls: string[];

    if (isDirectional) {
        const dirMatch = basePath.match(/^(.*)\/(px|nx|py|ny|pz|nz)(\.[a-z]+)$/i);
        if (dirMatch) {
            const baseDir = dirMatch[1];
            const ext = dirMatch[3];
            faceUrls = [
                browser.runtime.getURL(`${baseDir}/px${ext}`),
                browser.runtime.getURL(`${baseDir}/nx${ext}`),
                browser.runtime.getURL(`${baseDir}/py${ext}`),
                browser.runtime.getURL(`${baseDir}/ny${ext}`),
                browser.runtime.getURL(`${baseDir}/pz${ext}`),
                browser.runtime.getURL(`${baseDir}/nz${ext}`),
            ];
        } else {
            faceUrls = [basePath, basePath, basePath, basePath, basePath, basePath];
        }
    } else {
        const extMatch = basePath.match(/(\.[a-z]+)$/i);
        const ext = extMatch ? extMatch[1] : ".jpg";
        const baseWithoutExt = extMatch ? basePath.slice(0, -ext.length) : basePath;
        faceUrls = [
            browser.runtime.getURL(`${baseWithoutExt}${ext}`),
            browser.runtime.getURL(`${baseWithoutExt}_1${ext}`),
            browser.runtime.getURL(`${baseWithoutExt}_2${ext}`),
            browser.runtime.getURL(`${baseWithoutExt}_3${ext}`),
            browser.runtime.getURL(`${baseWithoutExt}_4${ext}`),
            browser.runtime.getURL(`${baseWithoutExt}_5${ext}`),
        ];
    }

    return tracker.track(
        cubeLoader.load(
            faceUrls,
            (tex) => onLoaded?.(tex),
            undefined,
            (err) => logger.renderer.warn("ShaderAmp", "Cubemap load error: %s", err)
        )
    );
}

export async function loadCustomImageAsset(
    channelRef: string,
    tracker: ResourceTracker,
    sampler: SamplerConfig | undefined,
    fallbackWrap: number,
    fallbackFlipY: boolean,
    onLoaded: (tex: Texture) => void
) {
    const imageId = channelRefToImageId(channelRef);
    if (!imageId) return;
    try {
        const blob = await getImageBlobDB(imageId);
        if (!blob) {
            logger.renderer.warn("ShaderAmp", "Custom image not found in IndexedDB: %s", imageId);
            return;
        }
        const objectUrl = URL.createObjectURL(blob);
        tracker.customImageUrls.push(objectUrl);
        const tex = tracker.track(
            new TextureLoader().load(objectUrl, (t) => {
                URL.revokeObjectURL(objectUrl);
                const idx = tracker.customImageUrls.indexOf(objectUrl);
                if (idx >= 0) tracker.customImageUrls.splice(idx, 1);
                onLoaded(t);
            })
        );
        applySamplerToTexture(tex, sampler, fallbackWrap, fallbackFlipY);
        onLoaded(tex);
    } catch (err) {
        logger.renderer.error("ShaderAmp", "Failed to load custom image %s: %s", imageId, err);
    }
}

export async function loadCustomVideoAsset(
    channelRef: string,
    tracker: ResourceTracker,
    sampler: SamplerConfig | undefined,
    fallbackWrap: number,
    fallbackFlipY: boolean,
    followTime: boolean,
    currentTime: number,
    onLoaded: (tex: VideoTexture) => void
) {
    const videoId = channelRefToVideoId(channelRef);
    if (!videoId) return;
    try {
        const blob = await getVideoBlobDB(videoId);
        if (!blob) {
            logger.renderer.warn("ShaderAmp", "Custom video not found in IndexedDB: %s", videoId);
            return;
        }
        const objectUrl = URL.createObjectURL(blob);
        tracker.customVideoUrls.push(objectUrl);
        const videoEl = document.createElement("video");
        videoEl.src = objectUrl;
        videoEl.muted = true;
        videoEl.loop = true;
        videoEl.playsInline = true;
        videoEl.crossOrigin = "anonymous";
        tracker.customVideoElements.push(videoEl);
        await waitForVideoReady(videoEl);
        try {
            await videoEl.play();
        } catch (_e) {
            /* ignore autoplay errors */
        }
        if (followTime) seekVideoToTime(videoEl, currentTime);
        const vtex = tracker.track(new VideoTexture(videoEl));
        vtex.generateMipmaps = false;
        applySamplerToTexture(vtex, sampler, fallbackWrap, fallbackFlipY);
        onLoaded(vtex);
    } catch (err) {
        logger.renderer.error("ShaderAmp", "Failed to load custom video %s: %s", videoId, err);
    }
}

export function loadBundledVideoAsset(
    channelRef: string,
    tracker: ResourceTracker,
    sampler: SamplerConfig | undefined,
    fallbackWrap: number,
    fallbackFlipY: boolean,
    followTime: boolean,
    getTime: () => number
): VideoTexture {
    const videoEl = document.createElement("video");
    videoEl.src = browser.runtime.getURL(channelRef);
    videoEl.muted = true;
    videoEl.loop = true;
    videoEl.playsInline = true;
    videoEl.crossOrigin = "anonymous";
    tracker.customVideoElements.push(videoEl);
    videoEl.addEventListener(
        "loadedmetadata",
        () => {
            if (followTime) seekVideoToTime(videoEl, getTime());
        },
        { once: true }
    );
    videoEl.play().catch(() => {});
    const vtex = tracker.track(new VideoTexture(videoEl));
    vtex.generateMipmaps = false;
    applySamplerToTexture(vtex, sampler, fallbackWrap, fallbackFlipY);
    return vtex;
}

export async function loadCustomCubemapAsset(
    channelRef: string,
    tracker: ResourceTracker,
    onLoaded: (tex: CubeTexture) => void
) {
    const cubemapId = channelRefToCubemapId(channelRef);
    if (!cubemapId) return;
    try {
        const faces = await getCubemapFacesDB(cubemapId);
        if (!faces) {
            logger.renderer.warn("ShaderAmp", "Custom cubemap not found in IndexedDB: %s", cubemapId);
            return;
        }
        const faceMap: Record<string, Blob> = {};
        for (const face of faces) {
            faceMap[face.name] = face.blob;
        }
        const faceOrder: ("px" | "nx" | "py" | "ny" | "pz" | "nz")[] = ["px", "nx", "py", "ny", "pz", "nz"];
        const faceUrls: string[] = [];
        for (const faceName of faceOrder) {
            const blob = faceMap[faceName];
            if (!blob) {
                logger.renderer.warn("ShaderAmp", "Missing cubemap face: %s", faceName);
                return;
            }
            const url = URL.createObjectURL(blob);
            tracker.customImageUrls.push(url);
            faceUrls.push(url);
        }
        const cubeLoader = new CubeTextureLoader();
        const cubeTex = tracker.track(
            cubeLoader.load(faceUrls, (tex) => {
                faceUrls.forEach((url) => {
                    URL.revokeObjectURL(url);
                    const idx = tracker.customImageUrls.indexOf(url);
                    if (idx >= 0) tracker.customImageUrls.splice(idx, 1);
                });
                onLoaded(tex);
            })
        );
        onLoaded(cubeTex);
    } catch (err) {
        logger.renderer.error("ShaderAmp", "Failed to load custom cubemap %s: %s", cubemapId, err);
    }
}

export async function loadCustomVolumeAsset(
    channelRef: string,
    tracker: ResourceTracker,
    sampler: SamplerConfig | undefined,
    onLoaded: (tex: Data3DTexture, width: number, height: number, depth: number) => void
) {
    const volumeId = channelRefToVolumeId(channelRef);
    if (!volumeId) return;
    try {
        const record = await getVolumeDB(volumeId);
        if (!record) {
            logger.renderer.warn("ShaderAmp", "Custom volume not found in IndexedDB: %s", volumeId);
            return;
        }
        const { width, height, depth, channels, blob } = record;
        if (!width || !height || !depth || !channels) {
            logger.renderer.warn("ShaderAmp", "Custom volume metadata missing for %s", volumeId);
            return;
        }
        const arrayBuffer = await blob.arrayBuffer();
        const data = new Uint8Array(arrayBuffer);
        const tex = tracker.track(new Data3DTexture(data, width, height, depth));
        tex.format = channels === 1 ? RedFormat : RGBAFormat;
        tex.type = UnsignedByteType;
        tex.minFilter = LinearFilter;
        tex.magFilter = LinearFilter;
        tex.wrapS = ClampToEdgeWrapping;
        tex.wrapT = ClampToEdgeWrapping;
        tex.wrapR = ClampToEdgeWrapping;
        tex.needsUpdate = true;
        if (sampler) {
            tex.minFilter =
                sampler.filter === "nearest"
                    ? NearestFilter
                    : sampler.filter === "mipmap"
                    ? LinearMipmapLinearFilter
                    : LinearFilter;
            tex.magFilter = sampler.filter === "nearest" ? NearestFilter : LinearFilter;
            tex.wrapS = sampler.wrap === "repeat" ? RepeatWrapping : ClampToEdgeWrapping;
            tex.wrapT = sampler.wrap === "repeat" ? RepeatWrapping : ClampToEdgeWrapping;
            tex.wrapR = sampler.wrap === "repeat" ? RepeatWrapping : ClampToEdgeWrapping;
        }
        onLoaded(tex, width, height, depth);
    } catch (err) {
        logger.renderer.error("ShaderAmp", "Failed to load custom volume %s: %s", volumeId, err);
    }
}

/**
 * Deduplicated loader for iChannel0..3 on the main fragment shader.
 */
export function loadMainChannelSlot(params: {
    slot: ChannelSlotKey;
    index: 0 | 1 | 2 | 3;
    channelSrc: string | undefined;
    channelType: "texture" | "cubemap" | "video" | "volume" | undefined;
    sampler: SamplerConfig | undefined;
    defaultTexturePath: string;
    tuniform: TUniform;
    videoElement: HTMLVideoElement | null;
    tracker: ResourceTracker;
    fallbackWrap: number;
    fallbackFlipY: boolean;
    followTime: boolean;
    channelLoadTimes: [number, number, number, number];
}) {
    const {
        slot,
        index,
        channelSrc,
        channelType,
        sampler,
        defaultTexturePath,
        tuniform,
        videoElement,
        tracker,
        fallbackWrap,
        fallbackFlipY,
        followTime,
        channelLoadTimes,
    } = params;

    if (isBufferRef(channelSrc)) return;

    const currentTime = tuniform.iTime.value;
    const recordChannelLoad = (texture: any) => {
        channelLoadTimes[index] = currentTime;
        if (texture && texture.image) {
            const img = texture.image;
            tuniform.iChannelResolution.value[index].set(img.width || 0, img.height || 0, 1.0);
        }
    };

    if (isCustomImageRef(channelSrc)) {
        loadCustomImageAsset(channelSrc!, tracker, sampler, fallbackWrap, fallbackFlipY, (tex) => {
            tuniform[slot].value = tex;
            recordChannelLoad(tex);
        });
    } else if (isCustomVideoRef(channelSrc)) {
        loadCustomVideoAsset(channelSrc!, tracker, sampler, fallbackWrap, fallbackFlipY, followTime, currentTime, (vtex) => {
            tuniform[slot].value = vtex;
            channelLoadTimes[index] = tuniform.iTime.value;
        });
    } else if (isCustomCubemapRef(channelSrc)) {
        loadCustomCubemapAsset(channelSrc!, tracker, (cubeTex) => {
            tuniform[slot].value = cubeTex;
            recordChannelLoad(cubeTex);
        });
    } else if (isCustomVolumeRef(channelSrc)) {
        loadCustomVolumeAsset(channelSrc!, tracker, sampler, (tex, w, h, d) => {
            tuniform[slot].value = tex;
            tuniform.iChannelResolution.value[index].set(w, h, d);
            channelLoadTimes[index] = tuniform.iTime.value;
        });
    } else if (isBundledVideoRef(channelSrc)) {
        tuniform[slot].value = loadBundledVideoAsset(
            channelSrc!,
            tracker,
            sampler,
            fallbackWrap,
            fallbackFlipY,
            followTime,
            () => tuniform.iTime.value
        );
        channelLoadTimes[index] = tuniform.iTime.value;
    } else if (channelSrc === "video" || channelType === "video") {
        const vtex = tracker.track(new VideoTexture(videoElement as HTMLVideoElement));
        vtex.generateMipmaps = false;
        applySamplerToTexture(vtex, sampler, fallbackWrap, fallbackFlipY);
        tuniform[slot].value = vtex;
        channelLoadTimes[index] = tuniform.iTime.value;
    } else if (channelType === "volume") {
        const volumeTex = channelSrc === "rgbaNoise3D" ? getRGBANoise3DTexture() : getGreyNoise3DTexture();
        tuniform[slot].value = volumeTex;
        tuniform.iChannelResolution.value[index].set(32, 32, 32);
        channelLoadTimes[index] = tuniform.iTime.value;
    } else if (channelSrc === "keyboard") {
        tuniform[slot].value = tuniform.iKeyboard.value;
        tuniform.iChannelResolution.value[index].set(KEYBOARD_TEXTURE_WIDTH, KEYBOARD_TEXTURE_HEIGHT, 1);
        channelLoadTimes[index] = tuniform.iTime.value;
    } else if (channelSrc === "audio") {
        tuniform[slot].value = tuniform.iAudioData.value;
        channelLoadTimes[index] = tuniform.iTime.value;
    } else if (channelSrc === "midi") {
        tuniform[slot].value = tuniform.iMidi.value;
        channelLoadTimes[index] = tuniform.iTime.value;
    } else if (channelType === "cubemap") {
        tuniform[slot].value = loadCubemapFromPath(channelSrc ?? "images/cubemaps/abc.jpg", tracker, recordChannelLoad);
    } else {
        const texturePath = channelSrc ?? defaultTexturePath;
        const tex = tracker.track(
            new TextureLoader().load(browser.runtime.getURL(texturePath), (t) => recordChannelLoad(t))
        );
        applySamplerToTexture(tex, sampler, fallbackWrap, fallbackFlipY);
        tuniform[slot].value = tex;
    }
}
