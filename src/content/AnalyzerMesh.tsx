import React, { useCallback, useEffect, useState, useRef, useMemo } from "react";
import browser from "webextension-polyfill";
import { useFrame, useThree } from "@react-three/fiber";
import type { ShaderUniform } from "@src/helpers/types";
import {
    Clock,
    Cache,
    DataTexture,
    DoubleSide,
    LuminanceFormat,
    RGBAFormat,
    RedFormat,
    RepeatWrapping,
    Texture,
    Vector2,
    Vector3,
    Vector4,
    VideoTexture,
    ShaderMaterial,
    Scene,
    PlaneGeometry,
    Mesh,
    LinearFilter,
    NearestFilter,
    FloatType,
    ClampToEdgeWrapping,
    AdditiveBlending,
    NormalBlending,
} from "three";
import { fetchFragmentShader, getShaderLoadIdentity } from "@src/helpers/shaderActions";
import { getEditedShader } from "@src/helpers/shaderStorage";
import { DECR_TIME, INCR_TIME, RESET_TIME, SET_TIME, MEDIA_CONTROL, GLITCH_PREVIEW } from "@src/helpers/constants";
import { interpolatePosition, isSampleUsable, stepSyncedClock } from "@src/helpers/trackSync";
import { wrapTime, wrappedDiff } from "@src/helpers/videoSync";
import { SoundShaderEngine, SoundChannelResolver, ShaderTimeSample } from "./soundShaderEngine";
import {
    KEYBOARD_TEXTURE_HEIGHT,
    KEYBOARD_TEXTURE_WIDTH,
    createKeyboardState,
    updateKeyboardState,
} from "./keyboardTexture";
import { hasMainVR, injectRuntimeWrappers, VR_VERTEX_SHADER, CINEMA_ASPECT, cinemaRenderSize } from "@src/helpers/vrShader";
import { resizeRenderTargetPreserving } from "./renderTargetResize";
import { smoothFrameRate } from "@src/helpers/frameRate";
import { createGamepadUniformValue, fillGamepadUniform, readFirstGamepad } from "@src/helpers/gamepadUniform";
import { ShaderTransitionPass, TransitionEffect, TRANSITION_EFFECT_CONFIGS, BUILTIN_TRANSITION_EFFECTS } from "@src/helpers/ShaderTransitionPass";
import { ShaderGlitchPass } from "@src/helpers/ShaderGlitchPass";
import { glitchTransitionMode } from "@src/helpers/glitchModes";
import { GlitchRuntime } from "./analyzer/glitchRuntime";
import { loadOverlayChannels, OverlayChannelResources } from "./overlayChannels";
import type { MidiMappings, JoystickMappings } from "@src/helpers/types";
import { logger } from "@src/helpers/logger";

import {
    AUDIO_GATE_MIN_AVG,
    AUDIO_GATE_MIN_FRAMES,
    DEFAULT_FFT_SIZE,
    JOYSTICK_TEXTURE_HEIGHT,
    JOYSTICK_TEXTURE_WIDTH,
    MIDI_FFT_DECAY,
    MIDI_TEXTURE_HEIGHT,
    MIDI_TEXTURE_WIDTH,
    TRANSITION_FBO_SCALE,
    default_shader_factor,
    fill_color,
    general_purpose_vertex_shader,
    min_speed,
} from "./analyzer/constants";
import type {
    AnalyzerMeshProps,
    BufferRuntime,
    MaterialProps,
    OverlayRuntime,
    RetiredPassRuntimes,
    SamplerConfig,
    TUniform,
} from "./analyzer/types";
import {
    channelMediaTime,
    getCurrentDateVector,
    injectShadertoyDefines,
    sceneTransitionEffectFor,
} from "./analyzer/shaderCompiler";
import {
    disposeBufferRuntimes,
    disposeFadeMaterial,
    loadMainChannelSlot,
    seekVideoToTime,
    waitForVideoReady,
    type ResourceTracker,
} from "./analyzer/resourceManager";
import { buildMultipassSetup } from "./analyzer/multipassSetup";
import {
    useJoystickSubscription,
    useKeyboardUniform,
    useMidiSubscription,
    usePointerUniform,
    useStorageSettings,
} from "./analyzer/useInputSubscriptions";

Cache.enabled = true;

export const AnalyzerMesh = ({
    analyser,
    canvas,
    videoElement,
    shaderObject,
    nextShaderObject,
    speedDivider,
    randomizeBeat = false,
    randomizeBeatInterval = 4,
    shaderFade = false,
    transitionEffect,
    transitionDuration = 2.0,
    customTransitionShader,
    renderScale = 1.0,
    soundBufferEnabled = true,
    applyShaderAmpGlitchLayer,
    shaderAmpGlitchSize,
    onShaderChangeRequested,
    sceneBeatEnabled = false,
    onSceneBeat,
    sceneAudioEnabled = false,
    onSceneAudioLevel,
    trackSampleRef,
    vrActive = false,
    overlay = null,
    glitchSceneState = null,
}: AnalyzerMeshProps) => {
    const fftSize = shaderObject.metaData?.fftSize || DEFAULT_FFT_SIZE;
    const frequencyBinCount = fftSize / 2;
    const fbcArrayRef = useRef<Uint8Array>(new Uint8Array(new ArrayBuffer(frequencyBinCount)));
    const waveformArrayRef = useRef<Uint8Array>(new Uint8Array(frequencyBinCount));
    const matRef = useRef<ShaderMaterial>(null);
    const previousMatRef = useRef<ShaderMaterial>(null);
    const transitionPassRef = useRef<ShaderTransitionPass | null>(null);
    const glitchPassRef = useRef<ShaderGlitchPass | null>(null);

    // Effective glitch state: user settings < scene override < live MIDI/joystick input.
    const glitchRuntimeRef = useRef<GlitchRuntime>(new GlitchRuntime());
    const glitchRuntime = glitchRuntimeRef.current;
    // Whether the glitch material is currently on screen (flips when the pass goes idle/active).
    const [glitchLayerShown, setGlitchLayerShown] = useState<boolean>(false);
    const glitchLayerShownRef = useRef<boolean>(false);
    glitchLayerShownRef.current = glitchLayerShown;
    // Glitch transition armed for the running shader transition: undefined = none, null = pool pick, n = mode.
    const glitchTransitionRef = useRef<number | null | undefined>(undefined);

    const onGlitchSettings = useCallback(
        (partial: Parameters<GlitchRuntime["updateSettings"]>[0]) => {
            // Explicit props (embedding hosts) win over stored settings.
            if (applyShaderAmpGlitchLayer !== undefined) partial = { ...partial, auto: applyShaderAmpGlitchLayer };
            if (shaderAmpGlitchSize !== undefined) partial = { ...partial, size: shaderAmpGlitchSize };
            glitchRuntime.updateSettings(partial);
        },
        [glitchRuntime, applyShaderAmpGlitchLayer, shaderAmpGlitchSize]
    );

    useEffect(() => {
        const partial: Parameters<GlitchRuntime["updateSettings"]>[0] = {};
        if (applyShaderAmpGlitchLayer !== undefined) partial.auto = applyShaderAmpGlitchLayer;
        if (shaderAmpGlitchSize !== undefined) partial.size = shaderAmpGlitchSize;
        if (Object.keys(partial).length > 0) glitchRuntime.updateSettings(partial);
    }, [glitchRuntime, applyShaderAmpGlitchLayer, shaderAmpGlitchSize]);

    useEffect(() => {
        glitchRuntime.setSceneState(glitchSceneState);
    }, [glitchRuntime, glitchSceneState]);

    useEffect(() => {
        const handler = (msg: any) => {
            if (msg?.command === GLITCH_PREVIEW && typeof msg.modeId === "number") {
                glitchRuntime.preview(msg.modeId);
            }
        };
        browser.runtime.onMessage.addListener(handler);
        return () => browser.runtime.onMessage.removeListener(handler);
    }, [glitchRuntime]);

    const activeTransitionDurationRef = useRef<number>(transitionDuration);
    const [isPreparingTransition, setIsPreparingTransition] = useState<boolean>(false);
    const prewarmedRef = useRef<{ identity: string; fragmentShader: string; material: ShaderMaterial } | null>(null);
    const consumedPrewarmRef = useRef<ShaderMaterial | null>(null);
    const [draw_analyzer] = useState(true);
    const [threeProps, setThreeProps] = useState<MaterialProps>();
    const [loadedShaderName, setLoadedShaderName] = useState<string>("");
    const [shaderIsVR, setShaderIsVR] = useState<boolean>(false);
    const shaderIsVRCalcRef = useRef<boolean>(false);
    const [loadedShaderIdentity, setLoadedShaderIdentity] = useState<string>("");
    const shaderLoadIdentity = useMemo(() => getShaderLoadIdentity(shaderObject), [shaderObject]);
    const [loadedRenderScale, setLoadedRenderScale] = useState<number>(renderScale);
    const [loadedVrActive, setLoadedVrActive] = useState<boolean>(vrActive);
    const [, setPreviousShaderName] = useState<string>("");
    const [fadeProgress, setFadeProgress] = useState<number>(1.0);
    const [isTransitioning, setIsTransitioning] = useState<boolean>(false);
    const [previousBuffers, setPreviousBuffers] = useState<BufferRuntime[] | undefined>();
    const { gl, viewport, size, camera } = useThree();
    const stopVideoFrameRef = useRef<boolean>(false);
    const soundEngineRef = useRef<SoundShaderEngine | null>(null);
    const soundChannelTexturesRef = useRef<{
        buffers: (Texture | undefined)[];
        cube: Record<string, Texture>;
        vol: Record<string, Texture>;
        keyboard?: Texture;
        time?: ShaderTimeSample;
    }>({ buffers: [], cube: {}, vol: {} });
    const [overlayRuntime, setOverlayRuntime] = useState<OverlayRuntime | null>(null);
    const overlayRuntimeRef = useRef<OverlayRuntime | null>(null);

    const beatCounterRef = useRef<number>(0);
    const sceneBeatCounterRef = useRef<number>(0);
    const timeDomainArrayRef = useRef<Uint8Array<ArrayBuffer>>(new Uint8Array(2048));
    const lastSceneAudioSendRef = useRef<number>(0);
    const lastSceneTickSendRef = useRef<number>(0);
    const sceneTickNonFiniteWarnedRef = useRef<boolean>(false);
    const trackSyncEnabledRef = useRef<boolean>(false);
    const lastCoarseSampleRef = useRef<any>(null);
    const coarseStalledRef = useRef<boolean>(false);
    const videoFollowTimeRef = useRef<boolean>(false);
    const lastVideoSyncRef = useRef<number>(0);

    const keyboardStateRef = useRef(createKeyboardState());
    const midiStateRef = useRef<Uint8Array>(new Uint8Array(MIDI_TEXTURE_WIDTH * MIDI_TEXTURE_HEIGHT));
    const midiFftInjectionRef = useRef<Float32Array>(new Float32Array(512));
    const midiMappingsRef = useRef<MidiMappings>([]);
    const midiEnabledRef = useRef<boolean>(false);
    const midiRelativeAccRef = useRef(new Map<string, number>());
    const eqGainsRef = useRef<number[]>([0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);

    const joystickStateRef = useRef<Uint8Array>(new Uint8Array(JOYSTICK_TEXTURE_WIDTH * JOYSTICK_TEXTURE_HEIGHT));
    const joystickMappingsRef = useRef<JoystickMappings>([]);
    const joystickEnabledRef = useRef<boolean>(false);
    const joystickDirectActiveRef = useRef<boolean>(false);
    const relayedGamepadRef = useRef<{ axes: number[]; buttons: number[]; at: number }>({ axes: [], buttons: [], at: 0 });
    const enableIAmplifiedTimeRef = useRef<boolean>(true);
    const waitForAudioRef = useRef<boolean>(false);
    const audioDetectedRef = useRef<boolean>(false);
    const audioGateFramesRef = useRef<number>(0);
    const sceneGateOpenedPendingRef = useRef<boolean>(false);
    const wasTimeGatedRef = useRef<boolean>(false);
    const clockPausedRef = useRef<boolean>(false);
    const wasClockPausedRef = useRef<boolean>(false);
    const mouseClickFrameRef = useRef<boolean>(false);

    const channelLoadTimeRef = useRef<[number, number, number, number]>([0, 0, 0, 0]);
    const customImageUrlsRef = useRef<string[]>([]);
    const customVideoElementsRef = useRef<HTMLVideoElement[]>([]);
    const customVideoUrlsRef = useRef<string[]>([]);
    const loadDisposablesRef = useRef<Texture[]>([]);
    const buffersHandedToFadeRef = useRef<boolean>(false);
    const fadeResourcesRef = useRef<{
        textures: Texture[];
        videoElements: HTMLVideoElement[];
        videoUrls: string[];
        imageUrls: string[];
    } | null>(null);
    const retiredPassRuntimesRef = useRef<RetiredPassRuntimes | null>(null);
    const loadingIdentityRef = useRef<string | null>(null);
    const bufferWarmupRef = useRef<number>(0);

    const trackerRef = useRef<ResourceTracker>({
        track: <T extends Texture>(t: T): T => {
            loadDisposablesRef.current.push(t);
            return t;
        },
        get customImageUrls() {
            return customImageUrlsRef.current;
        },
        get customVideoElements() {
            return customVideoElementsRef.current;
        },
        get customVideoUrls() {
            return customVideoUrlsRef.current;
        },
    });

    const getXrEyeSize = (): { width: number; height: number } | null => {
        const cams = (gl.xr.getCamera() as any)?.cameras;
        const vp = cams?.[0]?.viewport;
        if (vp && vp.z > 0) return { width: vp.z, height: vp.w };
        const layer = gl.xr.getSession?.()?.renderState?.baseLayer;
        if (layer?.framebufferWidth) return { width: layer.framebufferWidth / 2, height: layer.framebufferHeight };
        return null;
    };

    const getXrRenderSize = (isVRShader: boolean): { width: number; height: number } | null => {
        const eye = getXrEyeSize();
        if (!eye) return null;
        return isVRShader ? eye : cinemaRenderSize(eye);
    };

    const getPassSize = (isVRShader: boolean): { width: number; height: number } => {
        const eye = vrActive ? getXrRenderSize(isVRShader) : null;
        return {
            width: Math.max(1, Math.round(eye ? eye.width : size.width * renderScale)),
            height: Math.max(1, Math.round(eye ? eye.height : size.height * renderScale)),
        };
    };

    const resetTime = (tuniform: TUniform) => {
        tuniform.iAmplifiedTime.value = 0.1;
        tuniform.iTime.value = 0.1;
        tuniform.iFrame.value = 0;
    };

    const incrementTime = (tuniform: TUniform, increment: number) => {
        tuniform.iAmplifiedTime.value += increment;
        tuniform.iTime.value += increment;
    };

    usePointerUniform(threeProps, gl, renderScale, mouseClickFrameRef);
    useKeyboardUniform(threeProps, keyboardStateRef);
    useStorageSettings({
        onGlitchSettings,
        joystickEnabledRef,
        joystickMappingsRef,
        midiEnabledRef,
        midiMappingsRef,
        eqGainsRef,
        enableIAmplifiedTimeRef,
        waitForAudioRef,
        audioDetectedRef,
        audioGateFramesRef,
        clockPausedRef,
        trackSyncEnabledRef,
        videoFollowTimeRef,
    });
    useJoystickSubscription({
        threeProps,
        joystickEnabledRef,
        joystickMappingsRef,
        joystickDirectActiveRef,
        relayedGamepadRef,
        fbcArrayRef,
        midiFftInjectionRef,
        joystickStateRef,
        getMainUniforms: () => matRef.current?.uniforms as TUniform | undefined,
        resetTime,
        glitch: glitchRuntime,
    });
    useMidiSubscription({
        threeProps,
        shaderName: shaderObject.shaderName,
        midiEnabledRef,
        midiMappingsRef,
        fbcArrayRef,
        midiFftInjectionRef,
        midiStateRef,
        midiRelativeAccRef,
        eqGainsRef,
        getMainUniforms: () => matRef.current?.uniforms as TUniform | undefined,
        resetTime,
        glitch: glitchRuntime,
    });

    useEffect(() => {
        const { width, height } = getPassSize(false);
        const w = Math.max(1, Math.round(width * TRANSITION_FBO_SCALE));
        const h = Math.max(1, Math.round(height * TRANSITION_FBO_SCALE));
        if (!transitionPassRef.current) {
            const pass = new ShaderTransitionPass(w, h, threeProps?.tuniform?.iAudioData?.value);
            transitionPassRef.current = pass;
            if (customTransitionShader) pass.setCustomTransitionShader(customTransitionShader);
            ShaderTransitionPass.precompileShaders(gl, camera, [pass.activeMaterial]);
        } else {
            transitionPassRef.current.resize(w, h);
        }
    }, [size.width, size.height, renderScale, threeProps, gl, camera]);

    useEffect(() => {
        const { width, height } = getPassSize(false);
        if (!glitchPassRef.current) {
            const pass = new ShaderGlitchPass(
                width,
                height,
                threeProps?.tuniform?.iAudioData?.value,
                glitchRuntime.getSettings().size
            );
            glitchPassRef.current = pass;
            glitchRuntime.attach(pass);
            ShaderTransitionPass.precompileShaders(gl, camera, [pass.material]);
        } else {
            glitchPassRef.current.resize(width, height);
        }
    }, [size.width, size.height, renderScale, threeProps, gl, camera]);

    useEffect(() => {
        if (customTransitionShader && transitionPassRef.current) {
            transitionPassRef.current.setCustomTransitionShader(customTransitionShader);
            ShaderTransitionPass.precompileShaders(gl, camera, [transitionPassRef.current.activeMaterial]);
        }
    }, [customTransitionShader, gl, camera]);

    useEffect(() => {
        return () => {
            transitionPassRef.current?.dispose();
            transitionPassRef.current = null;
            glitchRuntime.attach(null);
            glitchPassRef.current?.dispose();
            glitchPassRef.current = null;
            prewarmedRef.current?.material.dispose();
            prewarmedRef.current = null;
            consumedPrewarmRef.current?.dispose();
            consumedPrewarmRef.current = null;
        };
    }, []);

    useEffect(() => {
        if (!nextShaderObject || !threeProps) return;
        const nextIdentity = getShaderLoadIdentity(nextShaderObject);
        if (nextIdentity === shaderLoadIdentity || prewarmedRef.current?.identity === nextIdentity) return;

        let cancelled = false;
        const timer = setTimeout(async () => {
            if (cancelled) return;
            try {
                let code = nextShaderObject.inlineCode;
                if (!code) {
                    const edited = await getEditedShader(nextShaderObject.shaderName);
                    code = edited?.inlineCode ?? (await fetchFragmentShader(nextShaderObject.shaderName));
                }
                if (cancelled || !code) return;

                const processed = injectRuntimeWrappers(injectShadertoyDefines(code));
                const warmMat = new ShaderMaterial({
                    vertexShader: general_purpose_vertex_shader,
                    fragmentShader: processed,
                    uniforms: threeProps.tuniform,
                    side: DoubleSide,
                });
                const ms = await ShaderTransitionPass.precompileShaders(gl, camera, [warmMat]);
                if (cancelled) {
                    warmMat.dispose();
                    return;
                }
                prewarmedRef.current?.material.dispose();
                prewarmedRef.current = { identity: nextIdentity, fragmentShader: processed, material: warmMat };
                logger.renderer.log(
                    "ShaderTransitionPass",
                    'Background pre-warmed "%s" in %s ms',
                    nextShaderObject.shaderName,
                    ms.toFixed(1)
                );
            } catch (err) {
                logger.renderer.warn("ShaderTransitionPass", "Background prewarm skipped: %s", err);
            }
        }, 400);

        return () => {
            cancelled = true;
            clearTimeout(timer);
        };
    }, [nextShaderObject, shaderLoadIdentity, Boolean(threeProps), gl, camera]);

    useEffect(() => {
        let cancelled = false;
        const disposeEngine = () => {
            soundEngineRef.current?.dispose();
            soundEngineRef.current = null;
        };

        const resolveSoundCode = async (): Promise<string | undefined> => {
            const filename = shaderObject.metaData?.soundShader;
            if (!filename) return undefined;
            if (shaderObject.inlineSound) return shaderObject.inlineSound;
            const editedShader = await getEditedShader(shaderObject.shaderName);
            const editedSound = (editedShader as any)?.inlineSound;
            if (editedSound) return editedSound;
            return fetchFragmentShader(filename);
        };

        if (!soundBufferEnabled || !analyser || !shaderObject.metaData?.soundShader) {
            disposeEngine();
            return;
        }

        resolveSoundCode()
            .then((code) => {
                if (cancelled || !code) return;
                disposeEngine();
                const soundChannels = shaderObject.metaData?.soundChannels;
                const channelResolver: SoundChannelResolver | undefined = soundChannels
                    ? (uniform) => {
                          const snap = soundChannelTexturesRef.current;
                          if (uniform === "iKeyboard") return snap.keyboard;
                          const src = soundChannels[uniform];
                          if (!src) return undefined;
                          if (src === "keyboard") return snap.keyboard;
                          const m = src.match(/^buffer(\d+)$/);
                          if (m) return snap.buffers[parseInt(m[1], 10)];
                          const mc = src.match(/^cubemap([A-Z])$/);
                          if (mc) return snap.cube[mc[1]];
                          const mv = src.match(/^volume([A-Z])$/);
                          if (mv) return snap.vol[mv[1]];
                          return undefined;
                      }
                    : undefined;
                const engine = new SoundShaderEngine(
                    gl,
                    analyser.context as AudioContext,
                    analyser,
                    injectShadertoyDefines(code),
                    channelResolver,
                    channelResolver ? () => soundChannelTexturesRef.current.time : undefined
                );
                soundEngineRef.current = engine;
                engine.start();
            })
            .catch((e) => logger.renderer.error("AnalyzerMesh", "Failed to init sound pass: %s", e));

        return () => {
            cancelled = true;
            disposeEngine();
        };
    }, [shaderLoadIdentity, analyser, soundBufferEnabled, gl]);

    const releaseCustomMedia = () => {
        customImageUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
        customImageUrlsRef.current = [];
        customVideoElementsRef.current.forEach((v) => {
            v.pause();
            v.src = "";
            v.load();
        });
        customVideoElementsRef.current = [];
        customVideoUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
        customVideoUrlsRef.current = [];
    };

    const disposeFadeResources = () => {
        const fade = fadeResourcesRef.current;
        if (!fade) return;
        fadeResourcesRef.current = null;
        fade.textures.forEach((t) => t.dispose());
        fade.imageUrls.forEach((url) => URL.revokeObjectURL(url));
        fade.videoUrls.forEach((url) => URL.revokeObjectURL(url));
        fade.videoElements.forEach((v) => {
            v.pause();
            v.src = "";
            v.load();
        });
    };

    const releaseLoadResources = () => {
        const fade = fadeResourcesRef.current;
        if (fade) {
            fade.textures.push(...loadDisposablesRef.current);
            fade.imageUrls.push(...customImageUrlsRef.current);
            fade.videoUrls.push(...customVideoUrlsRef.current);
            fade.videoElements.push(...customVideoElementsRef.current);
        } else {
            loadDisposablesRef.current.forEach((t) => t.dispose());
            releaseCustomMedia();
        }
        loadDisposablesRef.current = [];
        customImageUrlsRef.current = [];
        customVideoElementsRef.current = [];
        customVideoUrlsRef.current = [];
    };

    const snapshotOutgoingMaterial = (): boolean => {
        const material = matRef.current;
        if (!material?.fragmentShader) return false;
        const clonedMaterial = material.clone();
        if (clonedMaterial.uniforms.iAmplifiedTime) {
            clonedMaterial.uniforms.iAmplifiedTime.value = material.uniforms.iAmplifiedTime?.value || 0.1;
        }
        if (clonedMaterial.uniforms.iTime) {
            clonedMaterial.uniforms.iTime.value = material.uniforms.iTime?.value || 0.1;
        }
        if (clonedMaterial.uniforms.iTransitionOpacity) {
            clonedMaterial.uniforms.iTransitionOpacity.value = 1.0;
        }
        if (previousMatRef.current) disposeFadeMaterial(previousMatRef.current);
        (previousMatRef.current as any) = clonedMaterial;
        return true;
    };

    const armTransitionPass = () => {
        const pass = transitionPassRef.current;
        if (!pass) return;
        pass.resetTransitionCapture();
        const sceneEffect = sceneTransitionEffectFor(shaderObject?.transition);
        let glitchMode = glitchTransitionMode(shaderObject?.transition?.effect);
        // "Random" transitions can also roll a glitch transition when the user opted in.
        const rollGlitch = () =>
            glitchRuntime.getSettings().inTransitions && Math.random() < 1 / (BUILTIN_TRANSITION_EFFECTS.length + 1);
        let chosen: TransitionEffect = TransitionEffect.CustomShader;
        if (sceneEffect !== undefined) {
            pass.setTransitionType(sceneEffect);
            chosen = sceneEffect;
        } else if (shaderObject?.transition?.effect === "random") {
            if (rollGlitch()) {
                glitchMode = null;
                chosen = TransitionEffect.FadeSmooth;
                pass.setTransitionType(chosen);
            } else {
                chosen = pass.pickRandomTransition();
            }
        } else if (!customTransitionShader) {
            if (transitionEffect !== undefined) {
                pass.setTransitionType(transitionEffect);
                chosen = transitionEffect;
            } else if (rollGlitch()) {
                glitchMode = null;
                chosen = TransitionEffect.FadeSmooth;
                pass.setTransitionType(chosen);
            } else {
                chosen = pass.pickRandomTransition();
            }
        }
        glitchTransitionRef.current = glitchMode;
        glitchPassRef.current?.setExternalEnvelope(null);
        const cfg = TRANSITION_EFFECT_CONFIGS[chosen];
        logger.renderer.log(
            "ShaderTransitionPass",
            "Transition started: %s (%s) | freezeOutgoing=%s | glitch=%s",
            cfg.name,
            chosen,
            cfg.freezeOutgoing,
            glitchMode === undefined ? "none" : glitchMode === null ? "pool" : glitchMode
        );
    };

    const loadFragmentShader = async () => {
        releaseLoadResources();
        const meta = shaderObject.metaData as any;
        const fallbackWrap = meta?.textureWrap === "repeat" ? RepeatWrapping : ClampToEdgeWrapping;
        const fallbackFlipY = meta?.textureFlipY !== false;

        const video = videoElement!;
        (video as any).crossOrigin = "anonymous";
        video.muted = true;
        (video as any).playsInline = true;
        video.loop = true;
        const targetSrc = shaderObject.metaData?.video ?? browser.runtime.getURL("media/SpaceTravel1Min.mp4");
        if (video.getAttribute("src") !== targetSrc && video.src !== targetSrc) {
            video.src = targetSrc;
            await waitForVideoReady(video);
        }
        try {
            await video.play();
        } catch (_e) {
        }
        if (videoFollowTimeRef.current) {
            seekVideoToTime(video, threeProps!.tuniform.iTime.value);
        }

        const tuniform = threeProps!.tuniform;
        const vtex = new VideoTexture(video);
        vtex.generateMipmaps = false;
        vtex.minFilter = LinearFilter;
        vtex.magFilter = LinearFilter;
        vtex.wrapS = ClampToEdgeWrapping;
        vtex.wrapT = ClampToEdgeWrapping;
        const prevVideoTex = tuniform.iVideo.value;
        if (prevVideoTex && prevVideoTex !== vtex && prevVideoTex.isTexture) {
            prevVideoTex.dispose();
        }
        tuniform.iVideo.value = vtex;

        const anyVideo: any = video;
        stopVideoFrameRef.current = false;
        if (typeof anyVideo.requestVideoFrameCallback === "function") {
            const cb = () => {
                if (stopVideoFrameRef.current) return;
                ShaderTransitionPass.syncVideoTexture(tuniform.iVideo.value as VideoTexture, video);
                anyVideo.requestVideoFrameCallback(cb);
            };
            anyVideo.requestVideoFrameCallback(cb);
        } else {
            const onTimeUpdate = () => {
                ShaderTransitionPass.syncVideoTexture(tuniform.iVideo.value as VideoTexture, video);
            };
            video.addEventListener("timeupdate", onTimeUpdate);
            (video as any).__onTimeUpdateShaderAmp = onTimeUpdate;
        }

        const defaultPaths = [
            "images/sky-night-milky-way-star-a7d722848f56c2013568902945ea7c1b.jpg",
            "images/beton_3_pexels-photo-5622880.jpeg",
            "images/NyanCatSprite.png",
            "images/NyanCatSprite.png",
        ];

        for (const index of [0, 1, 2, 3] as const) {
            const slot = `iChannel${index}` as const;
            loadMainChannelSlot({
                slot,
                index,
                channelSrc: (shaderObject.metaData as any)?.[slot],
                channelType: meta?.[`${slot}Type`],
                sampler: meta?.[`${slot}Sampler`],
                defaultTexturePath: defaultPaths[index],
                tuniform,
                videoElement,
                tracker: trackerRef.current,
                fallbackWrap,
                fallbackFlipY,
                followTime: videoFollowTimeRef.current,
                channelLoadTimes: channelLoadTimeRef.current,
            });
        }

        const material = matRef.current as ShaderMaterial;
        const cachedPrewarm = prewarmedRef.current?.identity === shaderLoadIdentity ? prewarmedRef.current : null;
        if (cachedPrewarm) {
            consumedPrewarmRef.current?.dispose();
            consumedPrewarmRef.current = cachedPrewarm.material;
            prewarmedRef.current = null;
        }

        let editedShaderCode: string | undefined;
        if (!cachedPrewarm && !shaderObject.inlineCode) {
            const editedShader = await getEditedShader(shaderObject.shaderName);
            if (editedShader?.inlineCode) editedShaderCode = editedShader.inlineCode;
        }

        const processedShader = cachedPrewarm
            ? cachedPrewarm.fragmentShader
            : injectRuntimeWrappers(
                  injectShadertoyDefines(
                      shaderObject.inlineCode ?? editedShaderCode ?? (await fetchFragmentShader(shaderObject.shaderName))
                  )
              );
        const isVRShaderLocal = hasMainVR(processedShader);
        shaderIsVRCalcRef.current = isVRShaderLocal;
        setShaderIsVR(isVRShaderLocal);

        material.fragmentShader = processedShader;
        material.needsUpdate = true;
    };

    const setupMultipassBuffers = async () => {
        if (!threeProps) return [];
        const buffersInFade = buffersHandedToFadeRef.current || threeProps.buffers === previousBuffers;
        buffersHandedToFadeRef.current = false;
        if (!buffersInFade) {
            const retired = retiredPassRuntimesRef.current;
            retiredPassRuntimesRef.current = {
                buffers: threeProps.buffers,
                cubemaps: threeProps.cubemaps,
                volumes: threeProps.volumes,
            };
            if (retired) disposeBufferRuntimes(retired.buffers, retired.cubemaps, retired.volumes);
        }

        const { width, height } = getPassSize(shaderIsVRCalcRef.current);
        const { nextProps, extraPasses, warmupCount } = await buildMultipassSetup({
            gl,
            threeProps,
            shaderObject,
            passWidth: width,
            passHeight: height,
            videoElement,
            tracker: trackerRef.current,
            followTime: videoFollowTimeRef.current,
        });
        bufferWarmupRef.current = warmupCount;
        setThreeProps(nextProps);
        return extraPasses;
    };

    useEffect(() => {
        const format = gl.capabilities.isWebGL2 ? RedFormat : LuminanceFormat;
        const dataTexture = new DataTexture(new Uint8Array(frequencyBinCount * 2), frequencyBinCount, 2, format);
        const video_texture = new VideoTexture(videoElement as HTMLVideoElement);
        const clock = new Clock();

        const tuniform: any = {
            iAmplifiedTime: { type: "f", value: 0.1 },
            iTime: { type: "f", value: 0.1 },
            iTimeDelta: { type: "f", value: 0.0 },
            iFrameRate: { type: "f", value: 60.0 },
            iDate: { value: getCurrentDateVector() },
            iChannel0: { value: undefined },
            iChannel1: { value: undefined },
            iChannel2: { value: undefined },
            iChannel3: { value: undefined },
            iChannelResolution: {
                value: [new Vector3(0, 0, 1), new Vector3(0, 0, 1), new Vector3(0, 0, 1), new Vector3(0, 0, 1)],
            },
            iChannelTime: { value: [0.0, 0.0, 0.0, 0.0] },
            iAudioData: { value: dataTexture },
            iSampleRate: { type: "f", value: analyser?.context?.sampleRate ?? 44100.0 },
            iResolution: { value: new Vector3(window.innerWidth, window.innerHeight, 1.0) },
            iVideo: { value: video_texture },
            iMouse: { value: new Vector4(window.innerWidth / 2, window.innerHeight / 2, 0, 0), type: "v4" },
            iFrame: { type: "i", value: 0 },
            iKeyboard: {
                value: (() => {
                    const t = new DataTexture(
                        keyboardStateRef.current.data,
                        KEYBOARD_TEXTURE_WIDTH,
                        KEYBOARD_TEXTURE_HEIGHT,
                        RGBAFormat,
                        FloatType
                    );
                    t.minFilter = NearestFilter;
                    t.magFilter = NearestFilter;
                    t.needsUpdate = true;
                    return t;
                })(),
            },
            iMidi: { value: new DataTexture(midiStateRef.current as any, MIDI_TEXTURE_WIDTH, MIDI_TEXTURE_HEIGHT, RedFormat) },
            iJoystick: {
                value: new DataTexture(joystickStateRef.current as any, JOYSTICK_TEXTURE_WIDTH, JOYSTICK_TEXTURE_HEIGHT, RedFormat),
            },
            iGamepad: { value: createGamepadUniformValue() },
            iTransitionOpacity: { type: "f", value: 1.0 },
            iVRMode: { type: "i", value: 0 },
        };

        shaderObject.metaData?.customUniforms?.forEach((uniform: ShaderUniform) => {
            let value: any = uniform.default;
            switch (uniform.type) {
                case "int":
                    value = Math.floor(uniform.default as number);
                    break;
                case "float":
                    value = uniform.default as number;
                    break;
                case "bool":
                    value = uniform.default ? 1.0 : 0.0;
                    break;
                case "vec2":
                    value = new Vector2(...(uniform.default as number[]));
                    break;
                case "vec3":
                    value = new Vector3(...(uniform.default as number[]));
                    break;
                case "vec4":
                    value = new Vector4(...(uniform.default as number[]));
                    break;
            }
            tuniform[uniform.name] = { value };
        });

        setThreeProps({ clock, format, tuniform });

        return () => {
            stopVideoFrameRef.current = true;
            const v: any = videoElement;
            if (v && v.__onTimeUpdateShaderAmp) {
                v.removeEventListener("timeupdate", v.__onTimeUpdateShaderAmp);
                delete v.__onTimeUpdateShaderAmp;
            }
            releaseLoadResources();
            disposeFadeResources();
            if (previousMatRef.current) {
                disposeFadeMaterial(previousMatRef.current);
                (previousMatRef.current as any) = null;
            }
            const retired = retiredPassRuntimesRef.current;
            retiredPassRuntimesRef.current = null;
            if (retired) disposeBufferRuntimes(retired.buffers, retired.cubemaps, retired.volumes);
            const ov = overlayRuntimeRef.current;
            overlayRuntimeRef.current = null;
            if (ov) {
                ov.channels.dispose();
                ov.material.dispose();
            }
        };
    }, []);

    useEffect(() => {
        if (!shaderObject?.metaData?.customUniforms || !threeProps?.tuniform) return;
        const applySavedValues = (savedValues: Record<string, any> | undefined) => {
            if (!savedValues) return;
            shaderObject.metaData?.customUniforms!.forEach((uniform: ShaderUniform) => {
                if (savedValues[uniform.name] !== undefined && threeProps.tuniform[uniform.name]) {
                    let value = savedValues[uniform.name];
                    switch (uniform.type) {
                        case "bool":
                            value = value ? 1.0 : 0.0;
                            break;
                        case "vec2":
                            value = new Vector2(...(Array.isArray(value) ? value : [value, value]));
                            break;
                        case "vec3":
                            value = new Vector3(...(Array.isArray(value) ? value : [value, value, value]));
                            break;
                        case "vec4":
                            value = new Vector4(...(Array.isArray(value) ? value : [value, value, value, value]));
                            break;
                    }
                    threeProps.tuniform[uniform.name].value = value;
                }
            });
        };

        const storageKey = `customUniforms_${shaderObject.shaderName}`;
        browser.storage.local.get(storageKey).then((result) => applySavedValues(result[storageKey]));
        const listener = (changes: any) => {
            if (changes[storageKey]) applySavedValues(changes[storageKey].newValue);
        };
        browser.storage.onChanged.addListener(listener);
        return () => browser.storage.onChanged.removeListener(listener);
    }, [shaderObject, threeProps]);

    useEffect(() => {
        if (!threeProps) return;
        const key = overlay ? getShaderLoadIdentity(overlay.shader) + "|" + overlay.blendMode : "";
        if (overlay && key === overlayRuntimeRef.current?.key) {
            overlayRuntimeRef.current.material.uniforms.iTransitionOpacity.value = overlay.opacity;
            return;
        }
        if (overlayRuntimeRef.current) {
            overlayRuntimeRef.current.channels.dispose();
            overlayRuntimeRef.current.material.dispose();
            overlayRuntimeRef.current = null;
            setOverlayRuntime(null);
        }
        if (!overlay) return;

        let cancelled = false;
        const built: { material?: ShaderMaterial; channels?: OverlayChannelResources } = {};
        const shaderName = overlay.shader.shaderName;
        (async () => {
            try {
                const code =
                    overlay.shader.inlineCode ??
                    (await getEditedShader(shaderName))?.inlineCode ??
                    (await fetchFragmentShader(shaderName));
                if (cancelled || !code) return;
                const fragmentShader = injectRuntimeWrappers(injectShadertoyDefines(code));

                const tuniform = threeProps.tuniform;
                const uniforms: TUniform = {
                    iAmplifiedTime: tuniform.iAmplifiedTime,
                    iTime: tuniform.iTime,
                    iTimeDelta: tuniform.iTimeDelta,
                    iDate: tuniform.iDate,
                    iAudioData: tuniform.iAudioData,
                    iResolution: tuniform.iResolution,
                    iVideo: tuniform.iVideo,
                    iMouse: tuniform.iMouse,
                    iKeyboard: tuniform.iKeyboard,
                    iMidi: tuniform.iMidi,
                    iJoystick: tuniform.iJoystick,
                    iGamepad: tuniform.iGamepad,
                    iFrame: tuniform.iFrame,
                    iFrameRate: tuniform.iFrameRate,
                    iSampleRate: tuniform.iSampleRate,
                    iChannel0: { value: null },
                    iChannel1: { value: null },
                    iChannel2: { value: null },
                    iChannel3: { value: null },
                    iChannelResolution: {
                        value: [new Vector3(0, 0, 1), new Vector3(0, 0, 1), new Vector3(0, 0, 1), new Vector3(0, 0, 1)],
                    },
                    iChannelTime: { value: [0, 0, 0, 0] },
                    iTransitionOpacity: { value: overlay.opacity },
                    iVRMode: { value: 0 },
                } as TUniform;

                overlay.shader.metaData?.customUniforms?.forEach((uniform: ShaderUniform) => {
                    let value: any = uniform.default;
                    switch (uniform.type) {
                        case "int":
                            value = Math.floor(uniform.default as number);
                            break;
                        case "float":
                            value = uniform.default as number;
                            break;
                        case "bool":
                            value = uniform.default ? 1.0 : 0.0;
                            break;
                        case "vec2":
                            value = new Vector2(...(uniform.default as number[]));
                            break;
                        case "vec3":
                            value = new Vector3(...(uniform.default as number[]));
                            break;
                        case "vec4":
                            value = new Vector4(...(uniform.default as number[]));
                            break;
                    }
                    uniforms[uniform.name] = { value };
                });

                const material = new ShaderMaterial({
                    vertexShader: general_purpose_vertex_shader,
                    fragmentShader,
                    uniforms,
                    transparent: true,
                    depthTest: false,
                    depthWrite: false,
                    blending: overlay.blendMode === "normal" ? NormalBlending : AdditiveBlending,
                });
                built.material = material;

                const channelLoadTimes = [0, 0, 0, 0];
                const channels = loadOverlayChannels({
                    meta: overlay.shader.metaData,
                    uniforms,
                    shared: {
                        iAudioData: tuniform.iAudioData,
                        iVideo: tuniform.iVideo,
                        iKeyboard: tuniform.iKeyboard,
                        iMidi: tuniform.iMidi,
                    },
                    videoElement,
                    channelLoadTimes,
                    iTime: tuniform.iTime.value,
                });
                built.channels = channels;

                let compileOk = true;
                const tmpScene = new Scene();
                const tmpGeom = new PlaneGeometry(2, 2);
                tmpScene.add(new Mesh(tmpGeom, material));
                const dbg: any = (gl as any).debug;
                const prevOnShaderError = dbg?.onShaderError;
                if (dbg) {
                    dbg.onShaderError = (...args: any[]) => {
                        compileOk = false;
                        if (prevOnShaderError) prevOnShaderError(...args);
                    };
                }
                try {
                    gl.compile(tmpScene, camera);
                } finally {
                    if (dbg) dbg.onShaderError = prevOnShaderError;
                    tmpGeom.dispose();
                }
                if (cancelled) return;
                if (!compileOk) {
                    channels.dispose();
                    material.dispose();
                    return;
                }
                const runtime: OverlayRuntime = { key, material, channels, channelLoadTimes };
                built.material = undefined;
                built.channels = undefined;
                overlayRuntimeRef.current = runtime;
                setOverlayRuntime(runtime);
            } catch (_e) {
                built.channels?.dispose();
                built.material?.dispose();
            }
        })();

        return () => {
            cancelled = true;
            built.channels?.dispose();
            built.material?.dispose();
        };
    }, [overlay, threeProps]);

    useEffect(() => {
        const retired = retiredPassRuntimesRef.current;
        if (!retired) return;
        retiredPassRuntimesRef.current = null;
        requestAnimationFrame(() => disposeBufferRuntimes(retired.buffers, retired.cubemaps, retired.volumes));
    }, [threeProps]);

    useEffect(() => {
        if (!analyser) return;
        const messageHandler = (msg: any) => {
            if (!msg.command || !matRef.current) return;
            const defaultIncrement = 0.5;
            const tuniform = matRef.current.uniforms as TUniform;
            const sendMediaSeekIfSynced = () => {
                try {
                    const s = trackSampleRef?.current;
                    if (
                        s &&
                        trackSyncEnabledRef.current &&
                        isSampleUsable({ ...s, sampledAt: s.receivedAt ?? s.sampledAt }, performance.now())
                    ) {
                        browser.runtime.sendMessage({ type: MEDIA_CONTROL, action: "seek", time: tuniform.iTime.value }).catch(() => {});
                    }
                } catch (_) {
                }
            };
            if (msg.command === RESET_TIME) {
                resetTime(tuniform);
                sendMediaSeekIfSynced();
            } else if (msg.command === SET_TIME && typeof msg.time === "number" && isFinite(msg.time)) {
                const t = Math.max(0, msg.time);
                tuniform.iTime.value = t;
                tuniform.iAmplifiedTime.value = t;
                if (waitForAudioRef.current && !audioDetectedRef.current) audioDetectedRef.current = true;
                lastSceneTickSendRef.current = 0;
                sendMediaSeekIfSynced();
            } else if (msg.command == INCR_TIME) {
                incrementTime(tuniform, defaultIncrement);
                sendMediaSeekIfSynced();
            } else if (msg.command == DECR_TIME) {
                incrementTime(tuniform, -defaultIncrement);
                sendMediaSeekIfSynced();
            }
        };
        browser.runtime.onMessage.addListener(messageHandler);
        return () => browser.runtime.onMessage.removeListener(messageHandler);
    }, [analyser]);

    useEffect(() => {
        if (!threeProps) return;
        if (loadedShaderIdentity === shaderLoadIdentity && loadedRenderScale === renderScale && loadedVrActive === vrActive) return;
        if (isPreparingTransition) return;
        const loadKey = `${shaderLoadIdentity}|${renderScale}|${vrActive}`;
        if (loadingIdentityRef.current === loadKey) return;
        loadingIdentityRef.current = loadKey;

        const sceneTransition = shaderObject?.transition;
        const fadeRequested = sceneTransition ? sceneTransition.effect !== "cut" : shaderFade;
        if (
            fadeRequested &&
            loadedShaderName &&
            loadedShaderIdentity !== shaderLoadIdentity &&
            !isTransitioning &&
            snapshotOutgoingMaterial()
        ) {
            activeTransitionDurationRef.current = sceneTransition?.durationSeconds ?? transitionDuration;
            setPreviousShaderName(loadedShaderName);
            setIsPreparingTransition(true);
            setFadeProgress(0.0);
            setPreviousBuffers(threeProps?.buffers);
            buffersHandedToFadeRef.current = true;
            fadeResourcesRef.current = { textures: [], videoElements: [], videoUrls: [], imageUrls: [] };

            (async () => {
                try {
                    await loadFragmentShader();
                    const extraPasses = await setupMultipassBuffers();
                    await ShaderTransitionPass.precompileShaders(gl, camera, [matRef.current], extraPasses);
                    consumedPrewarmRef.current?.dispose();
                    consumedPrewarmRef.current = null;
                    armTransitionPass();
                    setFadeProgress(0.0);
                    setIsTransitioning(true);
                    setLoadedShaderName(shaderObject.shaderName);
                    setLoadedShaderIdentity(shaderLoadIdentity);
                    setLoadedRenderScale(renderScale);
                    setLoadedVrActive(vrActive);
                } catch (e) {
                    loadingIdentityRef.current = null;
                    logger.renderer.error("AnalyzerMesh", "Shader load failed: %s", e);
                    setIsTransitioning(true);
                } finally {
                    setIsPreparingTransition(false);
                }
            })();
        } else {
            (async () => {
                try {
                    await loadFragmentShader();
                    await setupMultipassBuffers();
                    setLoadedShaderName(shaderObject.shaderName);
                    setLoadedShaderIdentity(shaderLoadIdentity);
                    setLoadedRenderScale(renderScale);
                    setLoadedVrActive(vrActive);
                } catch (e) {
                    loadingIdentityRef.current = null;
                    logger.renderer.error("AnalyzerMesh", "Shader load failed: %s", e);
                }
            })();
        }
    }, [
        threeProps,
        shaderObject,
        shaderLoadIdentity,
        loadedShaderName,
        loadedShaderIdentity,
        loadedRenderScale,
        renderScale,
        shaderFade,
        isTransitioning,
        isPreparingTransition,
        vrActive,
        loadedVrActive,
    ]);

    useEffect(() => {
        if (!threeProps) return;
        const { width, height } = getPassSize(shaderIsVR);
        threeProps.tuniform.iResolution.value.set(width, height, 1.0);
        for (const br of threeProps.buffers || []) {
            if (!br) continue;
            for (const t of br.targets) {
                if (t.width !== width || t.height !== height) resizeRenderTargetPreserving(gl, t, width, height);
            }
        }
    }, [threeProps, renderScale, vrActive, size.width, size.height, shaderIsVR]);

    const compositeTransition = !(vrActive || (gl?.xr?.isPresenting ?? false));

    useFrame((_state, delta) => {
        if (!analyser || !canvas || !threeProps) return;

        const transitionPass = compositeTransition ? transitionPassRef.current : null;
        const outgoingFrozen = Boolean(
            isTransitioning && transitionPass?.shouldFreezeOutgoing && transitionPass.hasCapturedOutgoingFrame
        );
        const outgoingLive = (isTransitioning || isPreparingTransition) && !outgoingFrozen;

        let currentFadeProgress = fadeProgress;
        if (isTransitioning) {
            const safeDelta = Math.min(delta, 1 / 30);
            const newFadeProgress = Math.min(fadeProgress + safeDelta / Math.max(0.1, activeTransitionDurationRef.current), 1.0);
            setFadeProgress(newFadeProgress);
            currentFadeProgress = newFadeProgress;

            if (threeProps.tuniform?.iTransitionOpacity) {
                threeProps.tuniform.iTransitionOpacity.value = newFadeProgress;
            }
            if (previousMatRef.current?.uniforms.iTransitionOpacity) {
                previousMatRef.current.uniforms.iTransitionOpacity.value = 1.0 - newFadeProgress;
            }

            if (newFadeProgress >= 1.0) {
                glitchTransitionRef.current = undefined;
                setIsTransitioning(false);
                setPreviousShaderName("");
                if (previousMatRef.current) {
                    disposeFadeMaterial(previousMatRef.current);
                    (previousMatRef.current as any) = null;
                }
                if (previousBuffers) {
                    disposeBufferRuntimes(previousBuffers);
                    setPreviousBuffers(undefined);
                }
                disposeFadeResources();
            }
        } else if (threeProps.tuniform?.iTransitionOpacity) {
            threeProps.tuniform.iTransitionOpacity.value = 1.0;
        }

        const fbcArray = fbcArrayRef.current as any;
        analyser.getByteFrequencyData(fbcArray);

        const bassEnd = Math.max(1, Math.floor(frequencyBinCount * 0.1));
        let bassSum = 0;
        for (let i = 0; i < bassEnd; i++) bassSum += fbcArray[i];
        const bassAverage = bassSum / bassEnd;
        const normalizedBass = bassAverage / 255.0;

        if (randomizeBeat && bassAverage > 200) {
            beatCounterRef.current++;
            if (beatCounterRef.current >= randomizeBeatInterval) {
                onShaderChangeRequested?.();
                beatCounterRef.current = 0;
            }
        }

        if (sceneBeatEnabled && bassAverage > 200) {
            sceneBeatCounterRef.current++;
            if (sceneBeatCounterRef.current >= 1) {
                onSceneBeat?.();
                sceneBeatCounterRef.current = 0;
            }
        }

        if (sceneAudioEnabled && onSceneAudioLevel) {
            const now = performance.now();
            if (now - lastSceneAudioSendRef.current > 100) {
                if (timeDomainArrayRef.current.length !== analyser.fftSize) {
                    timeDomainArrayRef.current = new Uint8Array(analyser.fftSize);
                }
                analyser.getByteTimeDomainData(timeDomainArrayRef.current);
                let sum = 0;
                for (let i = 0; i < timeDomainArrayRef.current.length; i++) {
                    const v = timeDomainArrayRef.current[i] - 128;
                    sum += v * v;
                }
                onSceneAudioLevel(Math.sqrt(sum / timeDomainArrayRef.current.length));
                lastSceneAudioSendRef.current = now;
            }
        }

        if (sceneAudioEnabled) {
            const now = performance.now();
            if (now - lastSceneTickSendRef.current > 100) {
                const tuniform = threeProps.tuniform;
                const shaderTime = enableIAmplifiedTimeRef.current
                    ? tuniform?.iAmplifiedTime?.value
                    : tuniform?.iTime?.value;
                const iTimeVal = Number(tuniform?.iTime?.value);
                const iAmpVal = Number(tuniform?.iAmplifiedTime?.value);
                if ((!isFinite(iTimeVal) || !isFinite(iAmpVal)) && !sceneTickNonFiniteWarnedRef.current) {
                    sceneTickNonFiniteWarnedRef.current = true;
                    logger.content.warn(
                        "ShaderAmp",
                        "SCENE_TICK clock not finite: iTime=%s iAmplifiedTime=%s",
                        tuniform?.iTime?.value,
                        tuniform?.iAmplifiedTime?.value
                    );
                }
                const gateOpened = sceneGateOpenedPendingRef.current;
                sceneGateOpenedPendingRef.current = false;
                browser.runtime
                    .sendMessage({
                        command: "SCENE_TICK",
                        time: shaderTime,
                        iTime: isFinite(iTimeVal) ? iTimeVal : undefined,
                        iAmplifiedTime: isFinite(iAmpVal) ? iAmpVal : undefined,
                        gateOpened,
                    })
                    .catch(() => {});
                lastSceneTickSendRef.current = now;
            }
        }

        const ctx = canvas.getContext("2d");
        if (ctx && draw_analyzer) {
            const bar_count = window.innerWidth / 2;
            ctx.fillStyle = fill_color;
            for (let i = 0; i < bar_count; i++) {
                ctx.fillRect(i * 4, canvas.height, 2, -(fbcArray[i] / 2));
            }
        }

        const sum = fbcArray.reduce((a: number, b: number) => a + b, 0);
        const avgLevel = sum / fbcArray.length;

        if (waitForAudioRef.current && !audioDetectedRef.current) {
            audioGateFramesRef.current = avgLevel >= AUDIO_GATE_MIN_AVG ? audioGateFramesRef.current + 1 : 0;
            if (audioGateFramesRef.current >= AUDIO_GATE_MIN_FRAMES) {
                audioDetectedRef.current = true;
                sceneGateOpenedPendingRef.current = true;
            }
        }

        const trackSample = trackSampleRef?.current ?? null;
        const frameNow = performance.now();
        const trackSynced =
            !!trackSyncEnabledRef.current &&
            !!trackSample &&
            isSampleUsable({ ...trackSample, sampledAt: trackSample.receivedAt ?? trackSample.sampledAt }, frameNow);
        if (trackSynced) audioDetectedRef.current = true;

        if (trackSample?.precision === "coarse" && trackSample !== lastCoarseSampleRef.current) {
            const prev = lastCoarseSampleRef.current;
            lastCoarseSampleRef.current = trackSample;
            coarseStalledRef.current = !!(
                prev &&
                !trackSample.paused &&
                prev.position === trackSample.position &&
                (trackSample.receivedAt ?? 0) - (prev.receivedAt ?? 0) > 1000
            );
        }
        if (!trackSample || trackSample.precision !== "coarse") coarseStalledRef.current = false;
        const trackPaused = !!trackSample && (trackSample.paused || coarseStalledRef.current);

        const timeGated = waitForAudioRef.current && !audioDetectedRef.current;
        const gatedVideoElements = [videoElement as HTMLVideoElement, ...customVideoElementsRef.current].filter(
            (v): v is HTMLVideoElement => !!v
        );
        if (timeGated) {
            for (const v of gatedVideoElements) {
                if (!v.paused) v.pause();
                if (v.currentTime > 0) v.currentTime = 0;
            }
        } else if (wasTimeGatedRef.current) {
            for (const v of gatedVideoElements) {
                v.currentTime = 0;
                v.play().catch(() => {});
            }
        }
        wasTimeGatedRef.current = timeGated;

        const clockPaused = clockPausedRef.current && !timeGated;
        if (clockPaused) {
            for (const v of gatedVideoElements) {
                if (!v.paused) v.pause();
            }
        } else if (wasClockPausedRef.current) {
            for (const v of gatedVideoElements) {
                v.play().catch(() => {});
            }
        }
        wasClockPausedRef.current = clockPaused;

        const avg = avgLevel || 0.1;
        const rate = Math.min(Math.max(min_speed + avg / (speedDivider == 0 ? 0.1 : speedDivider), 0.25), 3.0);

        const clockDelta = threeProps.clock.getDelta();
        const shaderFactor = shaderObject.metaData?.shaderSpeed ?? default_shader_factor;
        const tuniform = threeProps.tuniform;
        if (timeGated) {
            tuniform.iAmplifiedTime.value = 0.0;
            tuniform.iTime.value = 0.0;
            tuniform.iTimeDelta.value = 0.0;
        } else if (clockPaused) {
            tuniform.iTimeDelta.value = 0.0;
        } else if (trackSynced && trackSample) {
            const target = interpolatePosition(trackSample, frameNow, trackSample.receivedAt ?? trackSample.sampledAt);
            const next = stepSyncedClock(
                tuniform.iTime.value,
                target,
                clockDelta,
                trackSample.playbackRate,
                trackSample.precision ?? "exact",
                trackPaused
            );
            tuniform.iTimeDelta.value = Math.max(0, next - tuniform.iTime.value);
            tuniform.iTime.value = next;
            if (!trackPaused) {
                tuniform.iAmplifiedTime.value = enableIAmplifiedTimeRef.current
                    ? tuniform.iAmplifiedTime.value + clockDelta * rate * shaderFactor
                    : tuniform.iTime.value;
            }
        } else {
            tuniform.iAmplifiedTime.value = enableIAmplifiedTimeRef.current
                ? tuniform.iAmplifiedTime.value + clockDelta * rate * shaderFactor
                : tuniform.iTime.value;
            tuniform.iTime.value += clockDelta;
            tuniform.iTimeDelta.value = clockDelta;
        }
        tuniform.iFrameRate.value = smoothFrameRate(tuniform.iFrameRate.value, clockDelta);
        tuniform.iDate.value = getCurrentDateVector();

        const xrOn = vrActive || gl.xr.isPresenting;
        if (tuniform.iVRMode) tuniform.iVRMode.value = xrOn && shaderIsVR ? 1 : 0;
        if (xrOn) {
            const eye = getXrRenderSize(shaderIsVR);
            if (eye) tuniform.iResolution.value.set(Math.max(1, Math.round(eye.width)), Math.max(1, Math.round(eye.height)), 1.0);
        }

        const currentTime = tuniform.iTime.value;
        for (let ch = 0; ch < 4; ch++) {
            const mediaTime = channelMediaTime((tuniform as any)[`iChannel${ch}`]?.value);
            const loadTime = channelLoadTimeRef.current[ch];
            tuniform.iChannelTime.value[ch] =
                mediaTime !== null ? mediaTime : loadTime > 0 ? currentTime - loadTime : 0.0;
        }
        const ov = overlayRuntimeRef.current;
        if (ov) {
            const times = ov.material.uniforms.iChannelTime.value as number[];
            for (let ch = 0; ch < 4; ch++) {
                const mediaTime = channelMediaTime((ov.material.uniforms as any)[`iChannel${ch}`]?.value);
                times[ch] =
                    mediaTime !== null ? mediaTime : ov.channelLoadTimes[ch] > 0 ? currentTime - ov.channelLoadTimes[ch] : 0;
            }
        }

        updateKeyboardState(keyboardStateRef.current, tuniform.iTime.value);
        soundChannelTexturesRef.current.time = { iTime: tuniform.iTime.value, audioTime: analyser.context.currentTime };
        tuniform.iKeyboard.value.needsUpdate = true;

        if (tuniform.iGamepad) {
            const pad = readFirstGamepad();
            const rg = relayedGamepadRef.current;
            if (pad) fillGamepadUniform(tuniform.iGamepad.value, pad.axes, pad.buttons);
            else if (rg.at > 0) fillGamepadUniform(tuniform.iGamepad.value, rg.axes, rg.buttons);
            else fillGamepadUniform(tuniform.iGamepad.value, [], null);
        }

        if (midiEnabledRef.current) {
            const injBins = midiFftInjectionRef.current;
            for (let i = 0; i < Math.min(injBins.length, fbcArray.length); i++) {
                if (injBins[i] > 0) {
                    fbcArray[i] = Math.min(255, fbcArray[i] + injBins[i]);
                    injBins[i] = injBins[i] * MIDI_FFT_DECAY;
                    if (injBins[i] < 1) injBins[i] = 0;
                }
            }
            for (let i = 0; i < MIDI_TEXTURE_WIDTH; i++) {
                midiStateRef.current[MIDI_TEXTURE_WIDTH + i] = 0;
                midiStateRef.current[MIDI_TEXTURE_WIDTH * 2 + i] = 0;
            }
            if (tuniform.iMidi) tuniform.iMidi.value.needsUpdate = true;
        }

        for (let i = 0; i < JOYSTICK_TEXTURE_WIDTH; i++) {
            joystickStateRef.current[JOYSTICK_TEXTURE_WIDTH * 2 + i] = 0;
            joystickStateRef.current[JOYSTICK_TEXTURE_WIDTH * 3 + i] = 0;
        }
        if (tuniform.iJoystick) tuniform.iJoystick.value.needsUpdate = true;

        const img = tuniform.iAudioData.value.image as { data: Uint8Array; width: number };
        const bins = img.width;
        img.data.set(fbcArray.subarray(0, bins), 0);
        if (waveformArrayRef.current.length !== bins) waveformArrayRef.current = new Uint8Array(bins);
        analyser.getByteTimeDomainData(waveformArrayRef.current as Uint8Array<ArrayBuffer>);
        img.data.set(waveformArrayRef.current, bins);
        tuniform.iAudioData.value.needsUpdate = true;

        if (outgoingLive && previousMatRef.current && matRef.current) {
            const currentUniforms = matRef.current.uniforms;
            const previousUniforms = previousMatRef.current.uniforms;
            if (timeGated) {
                if (previousUniforms.iAmplifiedTime) previousUniforms.iAmplifiedTime.value = 0.0;
                if (previousUniforms.iTime) previousUniforms.iTime.value = 0.0;
                if (previousUniforms.iTimeDelta) previousUniforms.iTimeDelta.value = 0.0;
            } else if (clockPaused) {
                if (previousUniforms.iTimeDelta) previousUniforms.iTimeDelta.value = 0.0;
            } else if (trackSynced && trackSample) {
                if (previousUniforms.iTime && currentUniforms.iTime) previousUniforms.iTime.value = currentUniforms.iTime.value;
                if (previousUniforms.iTimeDelta && currentUniforms.iTimeDelta)
                    previousUniforms.iTimeDelta.value = currentUniforms.iTimeDelta.value;
                if (!trackPaused && previousUniforms.iAmplifiedTime && currentUniforms.iTime) {
                    previousUniforms.iAmplifiedTime.value = enableIAmplifiedTimeRef.current
                        ? previousUniforms.iAmplifiedTime.value + clockDelta * rate * shaderFactor
                        : currentUniforms.iTime.value;
                }
            } else {
                if (previousUniforms.iAmplifiedTime && currentUniforms.iTime) {
                    previousUniforms.iAmplifiedTime.value = enableIAmplifiedTimeRef.current
                        ? previousUniforms.iAmplifiedTime.value + clockDelta * rate * shaderFactor
                        : currentUniforms.iTime.value;
                }
                if (previousUniforms.iTime) previousUniforms.iTime.value += clockDelta;
                if (previousUniforms.iTimeDelta) previousUniforms.iTimeDelta.value = clockDelta;
            }
            if (previousUniforms.iDate) previousUniforms.iDate.value = getCurrentDateVector();
            if (previousUniforms.iFrame && currentUniforms.iFrame) previousUniforms.iFrame.value = currentUniforms.iFrame.value;
            if (previousUniforms.iAudioData && currentUniforms.iAudioData)
                previousUniforms.iAudioData.value = currentUniforms.iAudioData.value;
            if (previousUniforms.iVideo && currentUniforms.iVideo) previousUniforms.iVideo.value = currentUniforms.iVideo.value;
            if (previousUniforms.iKeyboard && currentUniforms.iKeyboard)
                previousUniforms.iKeyboard.value = currentUniforms.iKeyboard.value;
            if (previousUniforms.iGamepad && currentUniforms.iGamepad)
                previousUniforms.iGamepad.value = currentUniforms.iGamepad.value;
            if (previousUniforms.iMouse && currentUniforms.iMouse) previousUniforms.iMouse.value = currentUniforms.iMouse.value;
            if (previousUniforms.iResolution && currentUniforms.iResolution)
                previousUniforms.iResolution.value = currentUniforms.iResolution.value;
        }

        const videoTex = threeProps.tuniform.iVideo.value as VideoTexture;
        if (videoTex) videoTex.needsUpdate = true;

        const video = videoElement as HTMLVideoElement;
        if (videoFollowTimeRef.current) {
            if (!timeGated && !clockPaused && frameNow - lastVideoSyncRef.current > 250) {
                lastVideoSyncRef.current = frameNow;
                const iTime = tuniform.iTime.value;
                for (const el of [video, ...customVideoElementsRef.current]) {
                    if (!el) continue;
                    try {
                        const dur = el.duration;
                        if (!isFinite(dur) || dur <= 0 || el.seeking || el.readyState < 2) continue;
                        const target = wrapTime(iTime, dur);
                        const drift = wrappedDiff(target, el.currentTime, dur);
                        if (Math.abs(drift) > 0.3) {
                            el.currentTime = target;
                            el.playbackRate = 1;
                        } else {
                            el.playbackRate = Math.abs(drift) > 0.05 ? 1 + Math.sign(drift) * 0.1 : 1;
                        }
                        if (el.paused) el.play().catch(() => {});
                    } catch (_) {
                    }
                }
            }
        } else if (video && !timeGated && !clockPaused) {
            const smoothed = video.playbackRate * 0.85 + rate * 0.15;
            if (Math.abs(video.playbackRate - smoothed) > 0.01) video.playbackRate = smoothed;
            if (video.paused) video.play().catch(() => {});
        }

        const passBuffers = threeProps.buffers || [];
        const passCubemaps = threeProps.cubemaps || [];
        const passVolumes = threeProps.volumes || [];
        soundChannelTexturesRef.current.keyboard = tuniform.iKeyboard?.value;

        const xrWasEnabled = gl.xr.enabled;
        if (xrWasEnabled) gl.xr.enabled = false;
        const autoClearWas = gl.autoClear;
        gl.autoClear = false;

        if (outgoingLive && previousBuffers && previousMatRef.current && threeProps.bufferCamera) {
            const prevTarget = gl.getRenderTarget();
            const prevReadTextures = previousBuffers.map((br) => (br ? br.targets[br.readIndex].texture : undefined));
            for (const br of previousBuffers) {
                if (!br) continue;
                const u = br.material.uniforms as TUniform;
                const meta = br.channelMeta;
                const samplers = br.channelSamplers || {};
                const pre = br.preloaded;
                for (const slot of ["iChannel0", "iChannel1", "iChannel2", "iChannel3"] as const) {
                    const src = meta[slot];
                    if (src === "audio") (u[slot] as any).value = tuniform.iAudioData.value;
                    else if (src === "video") (u[slot] as any).value = tuniform.iVideo.value;
                    else if (src === "keyboard") (u[slot] as any).value = tuniform.iKeyboard.value;
                    else if (src === "midi") (u[slot] as any).value = tuniform.iMidi.value;
                    else {
                        const m = src?.match(/^buffer(\d+)$/);
                        const val = m ? prevReadTextures[parseInt(m[1], 10)] : pre?.[slot];
                        if (val) {
                            (u[slot] as any).value = val;
                            if (!(val as any).isCubeTexture) {
                                const wrap = samplers[slot]?.wrap === "repeat" ? RepeatWrapping : ClampToEdgeWrapping;
                                (u[slot] as any).value.wrapS = (u[slot] as any).value.wrapT = wrap;
                            }
                        }
                    }
                }
                gl.setRenderTarget(br.targets[br.writeIndex]);
                gl.render(br.scene, threeProps.bufferCamera);
                const tmp = br.readIndex;
                br.readIndex = br.writeIndex;
                br.writeIndex = tmp;
            }
            gl.setRenderTarget(prevTarget);
        }

        if ((passBuffers.length > 0 || passCubemaps.length > 0 || passVolumes.length > 0) && threeProps.bufferCamera) {
            const warmupIterations = bufferWarmupRef.current;
            if (warmupIterations > 0) bufferWarmupRef.current = 0;
            const fallbackWrap = (shaderObject.metaData as any)?.textureWrap === "repeat" ? RepeatWrapping : ClampToEdgeWrapping;
            const prevTarget = gl.getRenderTarget();

            const updateChannelResolution = (u: TUniform, slot: string, val: any) => {
                const chIdx = parseInt(slot.charAt(8), 10);
                const arr = (u.iChannelResolution as any)?.value;
                if (!arr || !arr[chIdx]) return;
                if ((val as any).isData3DTexture) {
                    const img = (val as any).image;
                    if (img) arr[chIdx].set(img.width || 1, img.height || 1, img.depth || 1);
                    return;
                }
                let img = (val as any).image;
                if (Array.isArray(img)) img = img[0];
                if (img && img.width) arr[chIdx].set(img.width, img.height, 1);
            };

            const snapshotCubeReads = (): Record<string, any> => {
                const cm: Record<string, any> = {};
                for (const cr of passCubemaps) cm[cr.letter] = cr.targets[cr.readIndex].texture;
                return cm;
            };

            const volReads: Record<string, any> = {};
            for (const vr of passVolumes) volReads[vr.letter] = vr.targets[vr.readIndex].texture;

            const bindChannel = (
                u: TUniform,
                slot: "iChannel0" | "iChannel1" | "iChannel2" | "iChannel3",
                src: string | undefined,
                preVal: any,
                bufReads: (any | undefined)[],
                cubeReads: Record<string, any>,
                sampler?: SamplerConfig,
                applyWrap = false
            ) => {
                if (src === "audio") {
                    (u[slot] as any).value = tuniform.iAudioData.value;
                    return;
                }
                if (src === "video") {
                    (u[slot] as any).value = tuniform.iVideo.value;
                    return;
                }
                if (src === "keyboard") {
                    (u[slot] as any).value = tuniform.iKeyboard.value;
                    return;
                }
                if (src === "midi") {
                    (u[slot] as any).value = tuniform.iMidi.value;
                    return;
                }
                const mb = src?.match(/^buffer(\d+)$/);
                const mc = src?.match(/^cubemap([A-Z])$/);
                const mv = src?.match(/^volume([A-Z])$/);
                const val = mb
                    ? bufReads[parseInt(mb[1], 10)]
                    : mc
                    ? cubeReads[mc[1]]
                    : mv
                    ? volReads[mv[1]]
                    : preVal;
                if (val) {
                    (u[slot] as any).value = val;
                    updateChannelResolution(u, slot, val);
                    if (applyWrap && !(val as any).isCubeTexture) {
                        const wrap =
                            sampler?.wrap === "repeat"
                                ? RepeatWrapping
                                : sampler?.wrap === "clamp"
                                ? ClampToEdgeWrapping
                                : fallbackWrap;
                        (u[slot] as any).value.wrapS = (u[slot] as any).value.wrapT = wrap;
                    }
                }
            };

            const renderVolumePasses = (bufReads: (any | undefined)[], cubeReads: Record<string, any>) => {
                for (const vr of passVolumes) {
                    if (vr.isStatic && vr.baked) continue;
                    const vu = vr.material.uniforms as TUniform;
                    for (const slot of ["iChannel0", "iChannel1", "iChannel2", "iChannel3"] as const) {
                        bindChannel(vu, slot, vr.channelMeta[slot], vr.preloaded?.[slot], bufReads, cubeReads);
                    }
                    const volWriteTarget = vr.targets[vr.writeIndex];
                    for (let z = 0; z < vr.resolution; z++) {
                        ((vu as any).iVolumeSlice as any).value = z + 0.5;
                        gl.setRenderTarget(volWriteTarget, z);
                        gl.render(vr.scene, threeProps.bufferCamera!);
                    }
                    vr.baked = true;
                    const vt = vr.readIndex;
                    vr.readIndex = vr.writeIndex;
                    vr.writeIndex = vt;
                    volReads[vr.letter] = vr.targets[vr.readIndex].texture;
                }
            };

            const renderCubemapPasses = (bufReads: (any | undefined)[], cubeReads: Record<string, any>) => {
                for (const cr of passCubemaps) {
                    const cu = cr.material.uniforms as TUniform;
                    for (const slot of ["iChannel0", "iChannel1", "iChannel2", "iChannel3"] as const) {
                        bindChannel(cu, slot, cr.channelMeta[slot], cr.preloaded?.[slot], bufReads, cubeReads);
                    }
                    const cubeWriteTarget = cr.targets[cr.writeIndex];
                    for (let face = 0; face < 6; face++) {
                        ((cu as any).iCubeFace as any).value = face;
                        gl.setRenderTarget(cubeWriteTarget, face);
                        gl.clear(true, true, false);
                        gl.render(cr.scene, threeProps.bufferCamera!);
                    }
                    const ct = cr.readIndex;
                    cr.readIndex = cr.writeIndex;
                    cr.writeIndex = ct;
                }
            };

            const stepBufferPasses = () => {
                const bufReads = passBuffers.map((br) => (br ? br.targets[br.readIndex].texture : undefined));
                renderVolumePasses(bufReads, snapshotCubeReads());
                renderCubemapPasses(bufReads, snapshotCubeReads());
                const cubeReads = snapshotCubeReads();

                for (const br of passBuffers) {
                    if (!br) continue;
                    const u = br.material.uniforms as TUniform;
                    for (const slot of ["iChannel0", "iChannel1", "iChannel2", "iChannel3"] as const) {
                        bindChannel(
                            u,
                            slot,
                            br.channelMeta[slot],
                            br.preloaded?.[slot],
                            bufReads,
                            cubeReads,
                            br.channelSamplers?.[slot],
                            true
                        );
                    }
                    gl.setRenderTarget(br.targets[br.writeIndex]);
                    gl.render(br.scene, threeProps.bufferCamera!);
                    const tmp = br.readIndex;
                    br.readIndex = br.writeIndex;
                    br.writeIndex = tmp;
                }
                return cubeReads;
            };

            for (let w = 0; w < warmupIterations; w++) {
                stepBufferPasses();
            }
            const cubeReadTextures = stepBufferPasses();
            const readTextures = passBuffers.map((br) => (br ? br.targets[br.readIndex].texture : undefined));

            soundChannelTexturesRef.current.buffers = readTextures;
            soundChannelTexturesRef.current.cube = cubeReadTextures;
            soundChannelTexturesRef.current.vol = { ...volReads };

            if (threeProps.finalChannels && matRef.current) {
                const finalU = matRef.current.uniforms as TUniform;
                const fc = threeProps.finalChannels;
                const fp = threeProps.finalPreloaded || {};
                const finalMeta = (shaderObject.metaData as any) || {};
                for (const slot of ["iChannel0", "iChannel1", "iChannel2", "iChannel3"] as const) {
                    bindChannel(
                        finalU,
                        slot,
                        fc[slot],
                        fp[slot],
                        readTextures,
                        cubeReadTextures,
                        finalMeta[`${slot}Sampler`],
                        true
                    );
                }
            }

            gl.setRenderTarget(prevTarget);
        }

        gl.autoClear = autoClearWas;
        if (xrWasEnabled) gl.xr.enabled = true;

        if (outgoingLive && previousBuffers && previousMatRef.current) {
            const prevU = previousMatRef.current.uniforms as TUniform;
            previousBuffers.forEach((br, idx) => {
                if (br && prevU[`iChannel${idx}`]) {
                    (prevU[`iChannel${idx}`] as any).value = br.targets[br.readIndex].texture;
                }
            });
        }

        if (mouseClickFrameRef.current) {
            mouseClickFrameRef.current = false;
        } else if (tuniform.iMouse.value.w > 0) {
            tuniform.iMouse.value.w = -Math.abs(tuniform.iMouse.value.w);
        }

        if (isTransitioning && transitionPass && matRef.current) {
            transitionPass.updateOffscreenTargets(
                gl,
                camera,
                viewport.width,
                viewport.height,
                outgoingFrozen ? null : previousMatRef.current,
                matRef.current,
                currentFadeProgress,
                tuniform.iTime.value,
                tuniform.iAudioData.value
            );
        }

        const activeStageMaterial: ShaderMaterial | null =
            isTransitioning && transitionPass ? transitionPass.activeMaterial : matRef.current;
        const glitchPass = glitchPassRef.current;
        if (glitchPass) {
            // Glitch transition: drive the glitch from the transition progress (peaks mid-way).
            if (isTransitioning && transitionPass && glitchTransitionRef.current !== undefined) {
                glitchPass.setExternalEnvelope(Math.sin(Math.PI * currentFadeProgress), glitchTransitionRef.current);
            } else {
                glitchPass.setExternalEnvelope(null);
            }
        }
        // Flat mode always presents through the glitch pass (an idle pass is a clean passthrough).
        // Skipping it while idle showed the main mesh directly, which renders black on this branch.
        const glitchNeeded = compositeTransition && !!glitchPass;
        if (glitchNeeded !== glitchLayerShownRef.current) {
            glitchLayerShownRef.current = glitchNeeded;
            setGlitchLayerShown(glitchNeeded);
        }
        // Keep rendering while the glitch material is still on screen so it never shows a stale frame.
        if (compositeTransition && glitchPass && activeStageMaterial && (glitchNeeded || glitchLayerShown)) {
            glitchPass.render(
                gl,
                activeStageMaterial,
                tuniform.iTime.value,
                tuniform.iAmplifiedTime.value,
                tuniform.iAudioData.value,
                normalizedBass
            );
        }

        if (!timeGated && !clockPaused) {
            threeProps.tuniform.iFrame.value += 1;
        }
    });

    const xrPresenting = vrActive || (gl?.xr?.isPresenting ?? false);
    const currentMode: "flat" | "vr" | "cinema" = !xrPresenting ? "flat" : shaderIsVR ? "vr" : "cinema";
    const previousIsVR = !!previousMatRef.current?.fragmentShader?.includes("iVRMode");
    const previousMode: "flat" | "vr" | "cinema" = !xrPresenting ? "flat" : previousIsVR ? "vr" : "cinema";
    const transitionComposite = isTransitioning && compositeTransition ? transitionPassRef.current : null;
    const glitchActive = compositeTransition && glitchLayerShown && !!glitchPassRef.current;
    const showPreviousMesh = !!previousMatRef.current && (isPreparingTransition || (isTransitioning && !transitionComposite));
    const showCurrentMesh = !isPreparingTransition && !transitionComposite;

    useEffect(() => {
        if (matRef.current) matRef.current.needsUpdate = true;
    }, [currentMode]);

    return (
        <>
            {showPreviousMesh && previousMatRef.current && (
                <mesh
                    visible
                    key={previousMode}
                    frustumCulled={previousMode !== "vr"}
                    position={previousMode === "cinema" ? [0, 1.6, -3] : [0, 0, 0]}
                >
                    {previousMode === "flat" ? (
                        <planeGeometry attach="geometry" args={[viewport.width, viewport.height, 1, 1]} />
                    ) : previousMode === "vr" ? (
                        <planeGeometry attach="geometry" args={[2, 2, 1, 1]} />
                    ) : (
                        <planeGeometry attach="geometry" args={[4, 4 / CINEMA_ASPECT, 1, 1]} />
                    )}
                    <shaderMaterial
                        attach="material"
                        uniforms={previousMatRef.current.uniforms}
                        vertexShader={previousMode === "vr" ? VR_VERTEX_SHADER : general_purpose_vertex_shader}
                        fragmentShader={previousMatRef.current.fragmentShader}
                        side={DoubleSide}
                        transparent={true}
                        depthTest={previousMode !== "vr"}
                        depthWrite={previousMode !== "vr"}
                        opacity={isTransitioning ? 1.0 - fadeProgress : 1.0}
                    />
                </mesh>
            )}
            {transitionComposite && (
                <mesh
                    key={(glitchActive ? glitchPassRef.current!.material : transitionComposite.activeMaterial).uuid}
                    visible
                    frustumCulled={false}
                >
                    <planeGeometry attach="geometry" args={[viewport.width, viewport.height, 1, 1]} />
                    <primitive
                        object={glitchActive ? glitchPassRef.current!.material : transitionComposite.activeMaterial}
                        attach="material"
                    />
                </mesh>
            )}
            {glitchActive && !transitionComposite && showCurrentMesh && (
                <mesh key={glitchPassRef.current!.material.uuid} visible frustumCulled={false}>
                    <planeGeometry attach="geometry" args={[viewport.width, viewport.height, 1, 1]} />
                    <primitive object={glitchPassRef.current!.material} attach="material" />
                </mesh>
            )}
            <mesh
                visible={showCurrentMesh && !(glitchActive && !transitionComposite)}
                frustumCulled={currentMode !== "vr"}
                position={currentMode === "cinema" ? [0, 1.6, -3] : [0, 0, 0]}
            >
                {currentMode === "flat" ? (
                    <planeGeometry attach="geometry" args={[viewport.width, viewport.height, 1, 1]} />
                ) : currentMode === "vr" ? (
                    <planeGeometry attach="geometry" args={[2, 2, 1, 1]} />
                ) : (
                    <planeGeometry attach="geometry" args={[4, 4 / CINEMA_ASPECT, 1, 1]} />
                )}
                <shaderMaterial
                    attach="material"
                    uniforms={threeProps?.tuniform}
                    vertexShader={currentMode === "vr" ? VR_VERTEX_SHADER : general_purpose_vertex_shader}
                    side={DoubleSide}
                    transparent={isTransitioning}
                    depthTest={currentMode !== "vr"}
                    depthWrite={currentMode !== "vr"}
                    opacity={isTransitioning ? fadeProgress : 1.0}
                    ref={matRef}
                />
            </mesh>
            {overlayRuntime && (
                <mesh
                    key={overlayRuntime.key}
                    visible
                    renderOrder={10}
                    frustumCulled={false}
                    position={currentMode === "flat" ? [0, 0, 0] : [0, 1.6, -3]}
                >
                    {currentMode === "flat" ? (
                        <planeGeometry attach="geometry" args={[viewport.width, viewport.height, 1, 1]} />
                    ) : (
                        <planeGeometry attach="geometry" args={[4, 4 / CINEMA_ASPECT, 1, 1]} />
                    )}
                    <primitive object={overlayRuntime.material} attach="material" />
                </mesh>
            )}
        </>
    );
};