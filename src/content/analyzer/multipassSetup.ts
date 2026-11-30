import browser from "webextension-polyfill";
import {
    ClampToEdgeWrapping,
    CubeTextureLoader,
    FloatType,
    HalfFloatType,
    LinearFilter,
    LinearMipmapLinearFilter,
    Mesh,
    OrthographicCamera,
    PlaneGeometry,
    RepeatWrapping,
    Scene,
    ShaderMaterial,
    TextureLoader,
    Vector3,
    VideoTexture,
    WebGL3DRenderTarget,
    WebGLCubeRenderTarget,
    WebGLRenderer,
    WebGLRenderTarget,
} from "three";
import type { ShaderObject } from "@src/helpers/types";
import { fetchFragmentShader } from "@src/helpers/shaderActions";
import { getEditedShader } from "@src/helpers/shaderStorage";
import { isCustomImageRef } from "@src/helpers/customImageStorage";
import { isCustomVideoRef, isBundledVideoRef } from "@src/helpers/customVideoStorage";
import { isCustomCubemapRef } from "@src/helpers/customCubemapStorage";
import { isCustomVolumeRef } from "@src/helpers/customVolumeStorage";
import { getGreyNoise3DTexture, getRGBANoise3DTexture } from "@src/helpers/volumeNoiseGenerator";
import { logger } from "@src/helpers/logger";
import { CUBEMAP_PASS_SIZE, general_purpose_vertex_shader } from "./constants";
import { applySamplerToTexture, injectShadertoyDefines } from "./shaderCompiler";
import {
    loadBundledVideoAsset,
    loadCustomCubemapAsset,
    loadCustomImageAsset,
    loadCustomVideoAsset,
    loadCustomVolumeAsset,
    type ResourceTracker,
} from "./resourceManager";
import type {
    BufferMeta,
    BufferRuntime,
    ChannelPreloadedMap,
    ChannelSlotKey,
    CubemapPassMeta,
    CubemapRuntime,
    MaterialProps,
    SamplerConfig,
    TUniform,
    VolumePassMeta,
    VolumeRuntime,
} from "./types";

export function makePassUniforms(shared: TUniform): TUniform {
    const base: TUniform = {
        iAmplifiedTime: shared.iAmplifiedTime,
        iTime: shared.iTime,
        iTimeDelta: shared.iTimeDelta,
        iDate: shared.iDate,
        iAudioData: shared.iAudioData,
        iResolution: shared.iResolution,
        iVideo: shared.iVideo,
        iMouse: shared.iMouse,
        iKeyboard: shared.iKeyboard,
        iMidi: shared.iMidi,
        iJoystick: shared.iJoystick,
        iGamepad: shared.iGamepad,
        iFrame: shared.iFrame,
        iFrameRate: shared.iFrameRate,
        iChannelTime: shared.iChannelTime,
        iSampleRate: shared.iSampleRate,
        iChannelResolution: {
            value: [new Vector3(0, 0, 1), new Vector3(0, 0, 1), new Vector3(0, 0, 1), new Vector3(0, 0, 1)],
        },
        iChannel0: { value: undefined },
        iChannel1: { value: undefined },
        iChannel2: { value: undefined },
        iChannel3: { value: undefined },
    } as TUniform;
    const knownKeys = new Set(Object.keys(base));
    for (const key of Object.keys(shared)) {
        if (!knownKeys.has(key)) {
            (base as any)[key] = shared[key];
        }
    }
    return base;
}

async function resolvePassShaderCode(shaderObject: ShaderObject, passShaderName: string): Promise<string> {
    if (shaderObject.inlineBuffers?.[passShaderName]) {
        return shaderObject.inlineBuffers[passShaderName];
    }
    const editedShader = await getEditedShader(shaderObject.shaderName);
    if (editedShader?.inlineBuffers?.[passShaderName]) {
        return editedShader.inlineBuffers[passShaderName];
    }
    return fetchFragmentShader(passShaderName);
}

function populateAsyncPassChannels(params: {
    entries: [ChannelSlotKey, string | undefined, SamplerConfig | undefined, string | undefined, 0 | 1 | 2 | 3][];
    targetPreloaded: ChannelPreloadedMap;
    getChannelResArray: () => Vector3[] | undefined;
    videoElement: HTMLVideoElement | null;
    tracker: ResourceTracker;
    fallbackWrap: number;
    fallbackFlipY: boolean;
    followTime: boolean;
    getTime: () => number;
    label: string;
}) {
    const {
        entries,
        targetPreloaded,
        getChannelResArray,
        videoElement,
        tracker,
        fallbackWrap,
        fallbackFlipY,
        followTime,
        getTime,
        label,
    } = params;

    for (const [key, src, sampler, chType, idx] of entries) {
        if (isBundledVideoRef(src)) {
            targetPreloaded[key] = loadBundledVideoAsset(
                src!,
                tracker,
                sampler,
                fallbackWrap,
                fallbackFlipY,
                followTime,
                getTime
            );
        } else if (chType === "video" && !isCustomVideoRef(src)) {
            const vtex = tracker.track(new VideoTexture(videoElement as HTMLVideoElement));
            vtex.generateMipmaps = false;
            applySamplerToTexture(vtex, sampler, fallbackWrap, fallbackFlipY);
            targetPreloaded[key] = vtex;
        } else if (chType === "volume" && isCustomVolumeRef(src)) {
            loadCustomVolumeAsset(src!, tracker, sampler, (tex, w, h, d) => {
                targetPreloaded[key] = tex;
                getChannelResArray()?.[idx]?.set(w, h, d);
            });
        } else if (chType === "volume") {
            targetPreloaded[key] = src === "rgbaNoise3D" ? getRGBANoise3DTexture() : getGreyNoise3DTexture();
            getChannelResArray()?.[idx]?.set(32, 32, 32);
        } else if (isCustomImageRef(src)) {
            loadCustomImageAsset(src!, tracker, sampler, fallbackWrap, fallbackFlipY, (tex) => {
                targetPreloaded[key] = tex;
            });
        } else if (isCustomVideoRef(src)) {
            loadCustomVideoAsset(src!, tracker, sampler, fallbackWrap, fallbackFlipY, followTime, getTime(), (vtex) => {
                targetPreloaded[key] = vtex;
            });
        } else if (isCustomCubemapRef(src)) {
            loadCustomCubemapAsset(src!, tracker, (cubeTex) => {
                targetPreloaded[key] = cubeTex;
            });
        } else if (isCustomVolumeRef(src)) {
            loadCustomVolumeAsset(src!, tracker, sampler, (tex, w, h, d) => {
                targetPreloaded[key] = tex;
                getChannelResArray()?.[idx]?.set(w, h, d);
            }).catch((err) => logger.renderer.error("ShaderAmp", "Failed volume load in %s %s: %s", label, key, err));
        }
    }
}

export async function buildMultipassSetup(params: {
    gl: WebGLRenderer;
    threeProps: MaterialProps;
    shaderObject: ShaderObject;
    passWidth: number;
    passHeight: number;
    videoElement: HTMLVideoElement | null;
    tracker: ResourceTracker;
    followTime: boolean;
}): Promise<{
    nextProps: MaterialProps;
    extraPasses: { scene: Scene; camera: OrthographicCamera }[];
    warmupCount: number;
}> {
    const { gl, threeProps, shaderObject, passWidth, passHeight, videoElement, tracker, followTime } = params;
    const meta: any = shaderObject.metaData || {};
    const fallbackWrap = meta?.textureWrap === "repeat" ? RepeatWrapping : ClampToEdgeWrapping;
    const fallbackFlipY = meta?.textureFlipY !== false;

    let buffersMeta: BufferMeta[] | undefined = meta?.buffers;
    const cubemapPassesMeta: CubemapPassMeta[] = meta?.cubemapPasses || [];
    const volumePassesMeta: VolumePassMeta[] = meta?.volumePasses || [];

    if ((!buffersMeta || buffersMeta.length === 0) && cubemapPassesMeta.length === 0 && volumePassesMeta.length === 0) {
        return {
            nextProps: { ...threeProps, buffers: [], cubemaps: [], volumes: [], bufferCamera: undefined },
            extraPasses: [],
            warmupCount: 0,
        };
    }

    buffersMeta = [...(buffersMeta || [])].sort((a, b) => (a.output ?? 0) - (b.output ?? 0));
    threeProps.tuniform.iResolution.value.set(passWidth, passHeight, 1.0);

    const bufferRuntimes: BufferRuntime[] = [];
    const cubemapRuntimes: CubemapRuntime[] = [];
    const volumeRuntimes: VolumeRuntime[] = [];

    const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const geometry = new PlaneGeometry(2, 2);
    const baseUniforms = threeProps.tuniform;

    const preloadIfPath = (
        src?: string,
        channelName?: string,
        cubemapsList?: string[],
        sampler?: SamplerConfig,
        chType?: string
    ) => {
        if (!src) return undefined;
        if (/^buffer(\d+)$/.test(src) || /^cubemap[A-Z]$/.test(src)) return undefined;
        if (chType === "volume") {
            if (src === "rgbaNoise3D") return getRGBANoise3DTexture();
            if (src === "greyNoise3D") return getGreyNoise3DTexture();
            return undefined;
        }
        if (
            isCustomImageRef(src) ||
            isCustomVideoRef(src) ||
            isCustomCubemapRef(src) ||
            isCustomVolumeRef(src) ||
            isBundledVideoRef(src)
        ) {
            return undefined;
        }
        if (channelName && cubemapsList?.includes(channelName)) {
            const extMatch = src.match(/(\.[a-z]+)$/i);
            const ext = extMatch ? extMatch[1] : ".jpg";
            const baseWithoutExt = extMatch ? src.slice(0, -ext.length) : src;
            const faceUrls = [
                browser.runtime.getURL(`${baseWithoutExt}${ext}`),
                browser.runtime.getURL(`${baseWithoutExt}_1${ext}`),
                browser.runtime.getURL(`${baseWithoutExt}_2${ext}`),
                browser.runtime.getURL(`${baseWithoutExt}_3${ext}`),
                browser.runtime.getURL(`${baseWithoutExt}_4${ext}`),
                browser.runtime.getURL(`${baseWithoutExt}_5${ext}`),
            ];
            return tracker.track(new CubeTextureLoader().load(faceUrls));
        }
        const tex = tracker.track(new TextureLoader().load(browser.runtime.getURL(src)));
        applySamplerToTexture(tex, sampler, fallbackWrap, fallbackFlipY);
        return tex;
    };

    // 1. Buffer Passes
    for (const b of buffersMeta) {
        const makeTarget = () => {
            const t = new WebGLRenderTarget(passWidth, passHeight, {
                depthBuffer: false,
                stencilBuffer: false,
                type: FloatType,
            });
            t.texture.generateMipmaps = false;
            t.texture.minFilter = LinearFilter;
            t.texture.magFilter = LinearFilter;
            return t;
        };

        const bufferCode = await resolvePassShaderCode(shaderObject, b.shaderName);
        const mat = new ShaderMaterial({
            vertexShader: general_purpose_vertex_shader,
            fragmentShader: injectShadertoyDefines(bufferCode),
            uniforms: makePassUniforms(baseUniforms),
        });
        const scene = new Scene();
        scene.add(new Mesh(geometry, mat));

        const br: BufferRuntime = {
            material: mat,
            scene,
            targets: [makeTarget(), makeTarget()],
            readIndex: 0,
            writeIndex: 1,
            channelMeta: { iChannel0: b.iChannel0, iChannel1: b.iChannel1, iChannel2: b.iChannel2, iChannel3: b.iChannel3 },
            channelSamplers: {
                iChannel0: (b as any).iChannel0Sampler,
                iChannel1: (b as any).iChannel1Sampler,
                iChannel2: (b as any).iChannel2Sampler,
                iChannel3: (b as any).iChannel3Sampler,
            },
            preloaded: {
                iChannel0: preloadIfPath(b.iChannel0, "iChannel0", b.cubemaps, (b as any).iChannel0Sampler, (b as any).iChannel0Type),
                iChannel1: preloadIfPath(b.iChannel1, "iChannel1", b.cubemaps, (b as any).iChannel1Sampler, (b as any).iChannel1Type),
                iChannel2: preloadIfPath(b.iChannel2, "iChannel2", b.cubemaps, (b as any).iChannel2Sampler, (b as any).iChannel2Type),
                iChannel3: preloadIfPath(b.iChannel3, "iChannel3", b.cubemaps, (b as any).iChannel3Sampler, (b as any).iChannel3Type),
            },
        };
        bufferRuntimes[b.output] = br;

        populateAsyncPassChannels({
            entries: [
                ["iChannel0", b.iChannel0, (b as any).iChannel0Sampler, (b as any).iChannel0Type, 0],
                ["iChannel1", b.iChannel1, (b as any).iChannel1Sampler, (b as any).iChannel1Type, 1],
                ["iChannel2", b.iChannel2, (b as any).iChannel2Sampler, (b as any).iChannel2Type, 2],
                ["iChannel3", b.iChannel3, (b as any).iChannel3Sampler, (b as any).iChannel3Type, 3],
            ],
            targetPreloaded: br.preloaded,
            getChannelResArray: () => br.material.uniforms.iChannelResolution.value,
            videoElement,
            tracker,
            fallbackWrap,
            fallbackFlipY,
            followTime,
            getTime: () => baseUniforms.iTime.value,
            label: `buffer:${b.shaderName}`,
        });
    }

    // 2. Cubemap Passes
    const cubemapNeedsMipmaps = (letter: string): boolean => {
        const ref = `cubemap${letter}`;
        const consumers: any[] = [...(buffersMeta || []), ...cubemapPassesMeta, meta];
        return consumers.some((c) =>
            [0, 1, 2, 3].some((ch) => c[`iChannel${ch}`] === ref && c[`iChannel${ch}Sampler`]?.filter === "mipmap")
        );
    };

    for (const cp of cubemapPassesMeta) {
        const useMipmaps = cubemapNeedsMipmaps(cp.letter);
        const makeCubeTarget = () => {
            const t = new WebGLCubeRenderTarget(CUBEMAP_PASS_SIZE, {
                depthBuffer: false,
                stencilBuffer: false,
                type: useMipmaps ? HalfFloatType : FloatType,
            });
            t.texture.generateMipmaps = useMipmaps;
            t.texture.minFilter = useMipmaps ? LinearMipmapLinearFilter : LinearFilter;
            t.texture.magFilter = LinearFilter;
            return t;
        };

        const cubeCode = await resolvePassShaderCode(shaderObject, cp.shaderName);
        const cubeUniforms = makePassUniforms(baseUniforms);
        (cubeUniforms as any).iCubeFace = { value: 0 };
        (cubeUniforms as any).iResolution = { value: new Vector3(CUBEMAP_PASS_SIZE, CUBEMAP_PASS_SIZE, 1) };
        const cubeMat = new ShaderMaterial({
            vertexShader: general_purpose_vertex_shader,
            fragmentShader: injectShadertoyDefines(cubeCode),
            uniforms: cubeUniforms,
        });
        const cubeScene = new Scene();
        cubeScene.add(new Mesh(geometry, cubeMat));

        const cubeRuntime: CubemapRuntime = {
            material: cubeMat,
            scene: cubeScene,
            targets: [makeCubeTarget(), makeCubeTarget()],
            readIndex: 0,
            writeIndex: 1,
            letter: cp.letter,
            channelMeta: { iChannel0: cp.iChannel0, iChannel1: cp.iChannel1, iChannel2: cp.iChannel2, iChannel3: cp.iChannel3 },
            channelSamplers: {
                iChannel0: (cp as any).iChannel0Sampler,
                iChannel1: (cp as any).iChannel1Sampler,
                iChannel2: (cp as any).iChannel2Sampler,
                iChannel3: (cp as any).iChannel3Sampler,
            },
            preloaded: {
                iChannel0: preloadIfPath(cp.iChannel0, "iChannel0", cp.cubemaps, (cp as any).iChannel0Sampler, (cp as any).iChannel0Type),
                iChannel1: preloadIfPath(cp.iChannel1, "iChannel1", cp.cubemaps, (cp as any).iChannel1Sampler, (cp as any).iChannel1Type),
                iChannel2: preloadIfPath(cp.iChannel2, "iChannel2", cp.cubemaps, (cp as any).iChannel2Sampler, (cp as any).iChannel2Type),
                iChannel3: preloadIfPath(cp.iChannel3, "iChannel3", cp.cubemaps, (cp as any).iChannel3Sampler, (cp as any).iChannel3Type),
            },
        };
        cubemapRuntimes.push(cubeRuntime);

        populateAsyncPassChannels({
            entries: [
                ["iChannel0", cp.iChannel0, (cp as any).iChannel0Sampler, (cp as any).iChannel0Type, 0],
                ["iChannel1", cp.iChannel1, (cp as any).iChannel1Sampler, (cp as any).iChannel1Type, 1],
                ["iChannel2", cp.iChannel2, (cp as any).iChannel2Sampler, (cp as any).iChannel2Type, 2],
                ["iChannel3", cp.iChannel3, (cp as any).iChannel3Sampler, (cp as any).iChannel3Type, 3],
            ],
            targetPreloaded: cubeRuntime.preloaded,
            getChannelResArray: () => cubeRuntime.material.uniforms.iChannelResolution.value,
            videoElement,
            tracker,
            fallbackWrap,
            fallbackFlipY,
            followTime,
            getTime: () => baseUniforms.iTime.value,
            label: `cubemap:${cp.shaderName}`,
        });
    }

    // 3. Volume Passes
    const volumeNeedsMipmaps = (letter: string): boolean => {
        const ref = `volume${letter}`;
        const consumers: any[] = [...(buffersMeta || []), ...cubemapPassesMeta, meta];
        return consumers.some((c) =>
            [0, 1, 2, 3].some((ch) => c[`iChannel${ch}`] === ref && c[`iChannel${ch}Sampler`]?.filter === "mipmap")
        );
    };

    for (const vp of volumePassesMeta) {
        const res = Math.max(4, Math.min(256, Math.floor(vp.resolution || 128)));
        const useMipmaps = volumeNeedsMipmaps(vp.letter);
        const volType = useMipmaps ? HalfFloatType : FloatType;
        const makeVolTarget = () => {
            const t = new WebGL3DRenderTarget(res, res, res, {
                depthBuffer: false,
                stencilBuffer: false,
                type: volType,
            });
            t.texture.type = volType;
            t.texture.generateMipmaps = useMipmaps;
            t.texture.minFilter = useMipmaps ? LinearMipmapLinearFilter : LinearFilter;
            t.texture.magFilter = LinearFilter;
            t.texture.needsUpdate = true;
            return t;
        };
        if (volType === FloatType && !gl.extensions.has("OES_texture_float_linear")) {
            logger.renderer.warn(
                "ShaderAmp",
                "OES_texture_float_linear unavailable: linear sampling of 32F volume %s may read as zero",
                vp.shaderName
            );
        }
        const selfRef = `volume${vp.letter}`;
        const readsSelf = [vp.iChannel0, vp.iChannel1, vp.iChannel2, vp.iChannel3].includes(selfRef);
        const volTargetA = makeVolTarget();
        const volTargetB = readsSelf ? makeVolTarget() : volTargetA;

        const volCode = await resolvePassShaderCode(shaderObject, vp.shaderName);
        const volUniforms = makePassUniforms(baseUniforms);
        (volUniforms as any).iVolumeSlice = { value: 0 };
        (volUniforms as any).iResolution = { value: new Vector3(res, res, res) };
        const volMat = new ShaderMaterial({
            vertexShader: general_purpose_vertex_shader,
            fragmentShader: injectShadertoyDefines(volCode),
            uniforms: volUniforms,
        });
        const volScene = new Scene();
        volScene.add(new Mesh(geometry, volMat));

        const isStatic = !/\b(iTime|iFrame|iMouse|iAudioData|iAmplifiedTime|iChannelTime|iChannel0|iChannel1|iChannel2|iChannel3)\b/.test(
            volCode
        );

        volumeRuntimes.push({
            material: volMat,
            scene: volScene,
            targets: [volTargetA, volTargetB],
            readIndex: 0,
            writeIndex: readsSelf ? 1 : 0,
            letter: vp.letter,
            resolution: res,
            isStatic,
            baked: false,
            channelMeta: { iChannel0: vp.iChannel0, iChannel1: vp.iChannel1, iChannel2: vp.iChannel2, iChannel3: vp.iChannel3 },
            channelSamplers: {
                iChannel0: (vp as any).iChannel0Sampler,
                iChannel1: (vp as any).iChannel1Sampler,
                iChannel2: (vp as any).iChannel2Sampler,
                iChannel3: (vp as any).iChannel3Sampler,
            },
            preloaded: {
                iChannel0: preloadIfPath(vp.iChannel0, "iChannel0", vp.cubemaps, (vp as any).iChannel0Sampler, (vp as any).iChannel0Type),
                iChannel1: preloadIfPath(vp.iChannel1, "iChannel1", vp.cubemaps, (vp as any).iChannel1Sampler, (vp as any).iChannel1Type),
                iChannel2: preloadIfPath(vp.iChannel2, "iChannel2", vp.cubemaps, (vp as any).iChannel2Sampler, (vp as any).iChannel2Type),
                iChannel3: preloadIfPath(vp.iChannel3, "iChannel3", vp.cubemaps, (vp as any).iChannel3Sampler, (vp as any).iChannel3Type),
            },
        });
    }

    // 4. Final Image Channels
    const finalChannels = {
        iChannel0: meta?.iChannel0,
        iChannel1: meta?.iChannel1,
        iChannel2: meta?.iChannel2,
        iChannel3: meta?.iChannel3,
    };
    const finalPreloaded: ChannelPreloadedMap = {
        iChannel0: preloadIfPath(finalChannels.iChannel0, "iChannel0", meta?.cubemaps, meta?.iChannel0Sampler, meta?.iChannel0Type),
        iChannel1: preloadIfPath(finalChannels.iChannel1, "iChannel1", meta?.cubemaps, meta?.iChannel1Sampler, meta?.iChannel1Type),
        iChannel2: preloadIfPath(finalChannels.iChannel2, "iChannel2", meta?.cubemaps, meta?.iChannel2Sampler, meta?.iChannel2Type),
        iChannel3: preloadIfPath(finalChannels.iChannel3, "iChannel3", meta?.cubemaps, meta?.iChannel3Sampler, meta?.iChannel3Type),
    };

    populateAsyncPassChannels({
        entries: [
            ["iChannel0", finalChannels.iChannel0, meta?.iChannel0Sampler, meta?.iChannel0Type, 0],
            ["iChannel1", finalChannels.iChannel1, meta?.iChannel1Sampler, meta?.iChannel1Type, 1],
            ["iChannel2", finalChannels.iChannel2, meta?.iChannel2Sampler, meta?.iChannel2Type, 2],
            ["iChannel3", finalChannels.iChannel3, meta?.iChannel3Sampler, meta?.iChannel3Type, 3],
        ],
        targetPreloaded: finalPreloaded,
        getChannelResArray: () => baseUniforms.iChannelResolution.value,
        videoElement,
        tracker,
        fallbackWrap,
        fallbackFlipY,
        followTime,
        getTime: () => baseUniforms.iTime.value,
        label: "finalPass",
    });

    const warmupCount = bufferRuntimes.filter(Boolean).length + cubemapRuntimes.length + volumeRuntimes.length;
    const extraPasses = [...bufferRuntimes, ...cubemapRuntimes, ...volumeRuntimes]
        .filter(Boolean)
        .map((r) => ({ scene: r.scene, camera }));

    return {
        nextProps: {
            ...threeProps,
            buffers: bufferRuntimes,
            cubemaps: cubemapRuntimes,
            volumes: volumeRuntimes,
            bufferCamera: camera,
            finalChannels,
            finalPreloaded,
        },
        extraPasses,
        warmupCount,
    };
}
