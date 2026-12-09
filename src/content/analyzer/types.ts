import type {
    Clock,
    IUniform,
    OrthographicCamera,
    PixelFormat,
    Scene,
    ShaderMaterial,
    WebGL3DRenderTarget,
    WebGLCubeRenderTarget,
    WebGLRenderTarget,
} from "three";
import type { ShaderObject, OverlayState, GlitchSceneState } from "@src/helpers/types";
import type { TransitionEffect } from "@src/helpers/ShaderTransitionPass";
import type { GlitchLayerSize } from "@src/helpers/ShaderGlitchPass";
import type { TrackPositionSample } from "@src/helpers/trackSync";
import type { OverlayChannelResources } from "../overlayChannels";

export type SamplerConfig = {
    filter?: string;
    wrap?: string;
    vflip?: boolean;
};

export type ChannelSlotKey = "iChannel0" | "iChannel1" | "iChannel2" | "iChannel3";

export type ChannelMetaMap = {
    iChannel0?: string;
    iChannel1?: string;
    iChannel2?: string;
    iChannel3?: string;
};

export type ChannelSamplerMap = {
    iChannel0?: SamplerConfig;
    iChannel1?: SamplerConfig;
    iChannel2?: SamplerConfig;
    iChannel3?: SamplerConfig;
};

export type ChannelPreloadedMap = {
    iChannel0?: any;
    iChannel1?: any;
    iChannel2?: any;
    iChannel3?: any;
};

export type AnalyzerMeshProps = {
    analyser: AnalyserNode | undefined;
    canvas: HTMLCanvasElement | null;
    videoElement: HTMLVideoElement | null;
    shaderObject: ShaderObject;
    nextShaderObject?: ShaderObject;
    speedDivider: number;
    randomizeBeat?: boolean;
    randomizeBeatInterval?: number;
    shaderFade?: boolean;
    transitionEffect?: TransitionEffect;
    transitionDuration?: number;
    customTransitionShader?: string;
    /** TransitionEffect ids the random transition may pick (SETTINGS_TRANSITION_POOL); null = all. */
    transitionPool?: number[] | null;
    renderScale?: number;
    soundBufferEnabled?: boolean;
    applyShaderAmpGlitchLayer?: boolean;
    shaderAmpGlitchSize?: GlitchLayerSize;
    /** Glitch override from the scene controller (STATE_GLITCH); null = user settings. */
    glitchSceneState?: GlitchSceneState;
    onShaderChangeRequested?: () => void;
    sceneBeatEnabled?: boolean;
    onSceneBeat?: () => void;
    sceneAudioEnabled?: boolean;
    onSceneAudioLevel?: (level: number) => void;
    trackSampleRef?: { current: (TrackPositionSample & { receivedAt?: number }) | null };
    vrActive?: boolean;
    overlay?: OverlayState | null;
};

export type TUniform = { [uniform: string]: IUniform };

export type BufferMeta = {
    shaderName: string;
    output: number;
    iChannel0?: string;
    iChannel1?: string;
    iChannel2?: string;
    iChannel3?: string;
    cubemaps?: string[];
};

export type BufferRuntime = {
    material: ShaderMaterial;
    scene: Scene;
    targets: [WebGLRenderTarget, WebGLRenderTarget];
    readIndex: number;
    writeIndex: number;
    channelMeta: ChannelMetaMap;
    channelSamplers: ChannelSamplerMap;
    preloaded: ChannelPreloadedMap;
};

export type CubemapPassMeta = {
    shaderName: string;
    letter: string;
    iChannel0?: string;
    iChannel1?: string;
    iChannel2?: string;
    iChannel3?: string;
    cubemaps?: string[];
};

export type CubemapRuntime = {
    material: ShaderMaterial;
    scene: Scene;
    targets: [WebGLCubeRenderTarget, WebGLCubeRenderTarget];
    readIndex: number;
    writeIndex: number;
    letter: string;
    channelMeta: ChannelMetaMap;
    channelSamplers: ChannelSamplerMap;
    preloaded: ChannelPreloadedMap;
};

export type VolumePassMeta = {
    shaderName: string;
    letter: string;
    resolution?: number;
    iChannel0?: string;
    iChannel1?: string;
    iChannel2?: string;
    iChannel3?: string;
    cubemaps?: string[];
};

export type VolumeRuntime = {
    material: ShaderMaterial;
    scene: Scene;
    targets: [WebGL3DRenderTarget, WebGL3DRenderTarget];
    readIndex: number;
    writeIndex: number;
    letter: string;
    resolution: number;
    isStatic: boolean;
    baked: boolean;
    channelMeta: ChannelMetaMap;
    channelSamplers: ChannelSamplerMap;
    preloaded: ChannelPreloadedMap;
};

export type OverlayRuntime = {
    key: string;
    material: ShaderMaterial;
    channels: OverlayChannelResources;
    channelLoadTimes: number[];
};

export type MaterialProps = {
    clock: Clock;
    format: PixelFormat;
    tuniform: TUniform;
    bufferCamera?: OrthographicCamera;
    buffers?: BufferRuntime[];
    cubemaps?: CubemapRuntime[];
    volumes?: VolumeRuntime[];
    finalChannels?: ChannelMetaMap;
    finalPreloaded?: ChannelPreloadedMap;
};

export type RetiredPassRuntimes = {
    buffers?: BufferRuntime[];
    cubemaps?: CubemapRuntime[];
    volumes?: VolumeRuntime[];
};
