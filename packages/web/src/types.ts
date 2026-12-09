import type { RandomizeOptions } from './scene/Randomizer';
import type { GlitchOptions } from './render/glitch/GlitchLayer';
import type { TransitionOptions } from './render/transitions/TransitionController';
// Types copied from ShaderAmp/src/helpers/types.ts (see plan §0).

export type TextureSampler = {
    filter: 'mipmap' | 'linear' | 'nearest';
    wrap: 'clamp' | 'repeat';
    vflip: boolean;
};

export type ShaderMetaData = {
    author: string;
    modifiedBy: string;
    shaderName: string;
    url: string;
    license: string;
    licenseURL?: string;
    /** Shadertoy imports: license identifier (e.g. "CC-BY-NC-SA-4.0"). */
    licenseId?: string;
    /** Shadertoy imports: "No AI" | "AI assisted" | "Mostly AI", as declared by the author. */
    aiDisclosure?: string;

    shaderSpeed: number;
    description?: string;

    iChannel0?: string;
    iChannel1?: string;
    iChannel2?: string;
    iChannel3?: string;
    iChannel0Sampler?: TextureSampler;
    iChannel1Sampler?: TextureSampler;
    iChannel2Sampler?: TextureSampler;
    iChannel3Sampler?: TextureSampler;
    iChannel0Type?: 'texture' | 'cubemap' | 'video' | 'volume' | 'keyboard';
    iChannel1Type?: 'texture' | 'cubemap' | 'video' | 'volume' | 'keyboard';
    iChannel2Type?: 'texture' | 'cubemap' | 'video' | 'volume' | 'keyboard';
    iChannel3Type?: 'texture' | 'cubemap' | 'video' | 'volume' | 'keyboard';
    video?: string;
    usesWebcam?: boolean;
    /** FFT size; iAudioData is fftSize/2 wide (default 1024). */
    fftSize?: number;
    /** Lowest render scale (0..1) this shader runs at, e.g. 1 for fixed-size buffer layouts. */
    minRenderScale?: number;
    useMidi?: boolean;

    customUniforms?: ShaderUniform[];

    buffers?: BufferConfig[];
    cubemaps?: string[];
    /** Shadertoy cubemap passes ("Cube A"): rendered into 1024² cube targets, read as `cubemapX`. */
    cubemapPasses?: PassConfig[];
    /** Volume passes ("Volume A"): rendered into res³ 3D targets, read as `volumeX`. */
    volumePasses?: (PassConfig & { resolution?: number })[];
    hidden?: boolean;
    vr?: boolean;
    soundShader?: string;
    /** Channel bindings of the sound pass (e.g. iChannel0: "buffer0", "keyboard"). */
    soundChannels?: {
        iChannel0?: string;
        iChannel1?: string;
        iChannel2?: string;
        iChannel3?: string;
        iChannel0Sampler?: TextureSampler;
        iChannel1Sampler?: TextureSampler;
        iChannel2Sampler?: TextureSampler;
        iChannel3Sampler?: TextureSampler;
    };
    overlay?: boolean;
};

/** Cubemap / volume pass entry (same channel keys as a buffer, identified by `letter`). */
export type PassConfig = Omit<BufferConfig, 'output'> & { letter: string };

export type BufferConfig = {
    shaderName: string;
    output: number;
    iChannel0?: string;
    iChannel1?: string;
    iChannel2?: string;
    iChannel3?: string;
    iChannel0Sampler?: TextureSampler;
    iChannel1Sampler?: TextureSampler;
    iChannel2Sampler?: TextureSampler;
    iChannel3Sampler?: TextureSampler;
    iChannel0Type?: 'texture' | 'cubemap' | 'video' | 'volume' | 'keyboard';
    iChannel1Type?: 'texture' | 'cubemap' | 'video' | 'volume' | 'keyboard';
    iChannel2Type?: 'texture' | 'cubemap' | 'video' | 'volume' | 'keyboard';
    iChannel3Type?: 'texture' | 'cubemap' | 'video' | 'volume' | 'keyboard';
    cubemaps?: string[];
};

export type ShaderUniform = {
    name: string;
    label: string;
    type: 'int' | 'float' | 'vec2' | 'vec3' | 'vec4' | 'bool';
    default: number | number[] | boolean;
    min?: number;
    max?: number;
    step?: number;
    options?: { label: string; value: number }[];
};

export type ShaderObject = {
    shaderName: string;
    metaData: ShaderMetaData;
    inlineCode?: string;
    inlineBuffers?: { [filename: string]: string };
    inlineSound?: string;
    /** Transition requested for switching TO this shader (scene Transition node); overrides the default for one switch. */
    transition?: ShaderTransitionSpec;
};

/**
 * Scene transition effect names: 'random' = random built-in effect, 'cut' = no transition,
 * 'glitch' = crossfade through a mode from the glitch pool, `glitch:<id>` = through that mode;
 * the rest match TRANSITION_EFFECT_CONFIGS names.
 */
export type SceneTransitionEffect =
    | 'random' | 'cut' | 'FadeSmooth' | 'SlowShutter' | 'Datamosh' | 'WhipPan' | 'GlitchCut' | 'FilmFlash'
    | 'glitch' | `glitch:${number}`;
export type ShaderTransitionSpec = { effect: SceneTransitionEffect; durationSeconds?: number };

export type ShaderCatalog = {
    shaders: ShaderObject[];
    lastModified: Date;
};

// Public API types (plan §4.1)

export type AudioSourceInput =
    | HTMLMediaElement
    | MediaStream
    | { node: AudioNode }
    | null;

export type ShaderInput =
    | string
    | ShaderObject
    | CustomShader;

export interface CustomShader {
    code: string;
    name?: string;
    buffers?: { code: string; output: 0 | 1 | 2 | 3; channels?: ChannelMap }[];
    channels?: ChannelMap;
    shaderSpeed?: number;
    customUniforms?: ShaderUniform[];
}

export type ChannelMap = Partial<Record<'iChannel0' | 'iChannel1' | 'iChannel2' | 'iChannel3', string>>;

// ---- Scene graph types (copied from ShaderAmp/src/helpers/types.ts) ----

export type SceneTriggerType = 'time' | 'beat' | 'audio' | 'manual';

export type SceneTrigger = {
    type: 'time';
    durationSeconds: number;
} | {
    type: 'beat';
    beatCount: number;
} | {
    type: 'audio';
    threshold: number;
    holdSeconds?: number;
} | {
    type: 'manual';
};

export type SceneCondition =
    | { kind: 'audio'; operator: '>' | '>=' | '<' | '<='; value: number }
    | { kind: 'time'; seconds: number }
    | { kind: 'beat'; count: number }
    | { kind: 'uniform'; shaderRef?: string; name: string; operator: '==' | '!=' | '>' | '<' | '>=' | '<='; value: any }
    | { kind: 'random'; probability: number };

export type SceneNode = {
    id: string;
    type: 'start' | 'scene' | 'uniform' | 'condition' | 'overlay' | 'transition' | 'glitch';
    position: { x: number; y: number };
    data: {
        label?: string;
        shaderRef?: string;
        uniformOverrides?: Record<string, any>;
        durationSeconds?: number;
        condition?: SceneCondition;
        overlayAction?: 'show' | 'hide';
        overlayOpacity?: number;
        overlayBlendMode?: 'additive' | 'normal';
        /** Transition nodes: effect + length used for the next shader switch. */
        transitionEffect?: SceneTransitionEffect;
        transitionDuration?: number;
        /** Glitch nodes: what happens to the glitch layer from here on. */
        glitchAction?: GlitchNodeAction;
        glitchModeId?: number;
        glitchCategory?: GlitchNodeCategory;
        glitchIntensity?: number;
    };
};

/** 'auto' = audio-driven bursts, 'lock' = hold one mode, 'off' = none, 'release' = back to user settings. */
export type GlitchNodeAction = 'auto' | 'lock' | 'off' | 'release';
export type GlitchNodeCategory = 'pool' | 'all' | 'tears' | 'camera' | 'color' | 'geometry' | 'stage';

/** Glitch override from the scene player. null = options/user settings apply. */
export type GlitchSceneState = {
    auto: boolean;
    lockedMode: number | null;
    pool: number[] | null;
    intensity?: number;
} | null;

export type OverlayBlendMode = 'additive' | 'normal';
export type OverlayState = { shader: ShaderObject; opacity: number; blendMode: OverlayBlendMode };

export type SceneEdge = {
    id: string;
    source: string;
    target: string;
    trigger: SceneTrigger;
    sourceHandle?: string;
    targetHandle?: string;
};

export type SceneTimeSource = 'auto' | 'iTime' | 'iAmplifiedTime';

export type SceneGraph = {
    id: string;
    name: string;
    isLooping: boolean;
    timeSource?: SceneTimeSource;
    timelineSeconds?: number;
    nodes: SceneNode[];
    edges: SceneEdge[];
};

export type ScenePlayMode = 'reset' | 'keep';

// ---- Imported shader + scene package manifest types ----

export interface ImportedShader {
    id: string;
    shadertoyId: string;
    name: string;
    author: string;
    description?: string;
    tags?: string[];
    importDate: string;
    previewImage?: string;
    mainShader: { filename: string; code: string; meta: ShaderMetaData };
    bufferShaders?: { filename: string; code: string; meta: ShaderMetaData }[];
    soundShader?: { filename: string; code: string; meta: ShaderMetaData };
}

export type PackagedShader =
    | { ref: string; kind: 'imported'; imported: ImportedShader; edited?: ShaderObject }
    | { ref: string; kind: 'custom'; custom: ShaderObject & { id: string } }
    | { ref: string; kind: 'builtin-edited'; shaderName: string; edited: ShaderObject };

export type CubemapFaceName = 'px' | 'nx' | 'py' | 'ny' | 'pz' | 'nz';

export type PackagedMedia =
    | { ref: string; kind: 'image' | 'video'; id: string; name: string; mimeType: string; size: number; path: string }
    | { ref: string; kind: 'cubemap'; id: string; name: string; size: number; faces: Record<CubemapFaceName, string> }
    | { ref: string; kind: 'volume'; id: string; name: string; size: number; width: number; height: number; depth: number; channels: number; path: string };

export type ScenePackageManifest = {
    version: number;
    exportedAt: string;
    scene: SceneGraph;
    shaders: PackagedShader[];
    media: PackagedMedia[];
};

// ---- MIDI mapping types (copied from ShaderAmp/src/helpers/types.ts) ----

export type MidiTarget =
    | 'none'
    | 'prevShader'
    | 'nextShader'
    | 'resetTime'
    | 'randomizeBeat'
    | 'toggleRandomizeShaders'
    | 'randomizeTime'
    | 'randomizeVariation'
    | 'randomizeBeatInterval'
    | 'toggleShaderCredits'
    | 'toggleTabTitle'
    | 'toggleFps'
    | 'toggleShaderFade'
    | 'toggleWebcam'
    | 'toggleWebcamAudio'
    | 'toggleDisplayCapture'
    | 'toggleEnableIAmplifiedTime'
    | 'renderScale'
    | 'speedDivider'
    | 'volumeAmplifier'
    | 'fftInject'
    | `eqBand:${number}`
    | `uniform:${string}`
    | `selectShader:${string}`
    | 'sceneStop'
    | 'sceneTogglePause'
    | `playScene:${string}`
    | `overlay:${string}`
    | 'overlayHide'
    | 'toggleGlitch'
    | 'glitchIntensity'
    | 'glitchTier'
    | 'glitchTrigger'
    | 'glitchSelect'
    | 'glitchLockSelected'
    | 'glitchUnlock'
    | `glitchMode:${number}`;

export type MidiMappingSource = {
    type: 'cc' | 'noteon';
    channel: number;
    number: number;
    inputId?: string;
};

export type MidiMapping = {
    id: string;
    label?: string;
    source: MidiMappingSource;
    target: MidiTarget;
    min: number;
    max: number;
    encoderMode?: 'absolute' | 'relative';
    buttonMode?: 'toggle' | 'momentary';
    step?: number;
    overlayOpacity?: number;
    overlayBlendMode?: OverlayBlendMode;
};

export type MidiMappings = MidiMapping[];

/** Joystick mapping target: same actions as MIDI, plus mouse emulation. */
export type JoystickTarget =
    | 'prevShader'
    | 'nextShader'
    | 'resetTime'
    | 'randomizeBeat'
    | 'toggleShaderFade'
    | 'speedDivider'
    | 'volumeAmplifier'
    | 'fftInject'
    | 'mouseX'
    | 'mouseY'
    | 'mouseButton'
    | `uniform:${string}`
    | `selectShader:${string}`
    | 'sceneStop'
    | 'sceneTogglePause'
    | `playScene:${string}`
    | `overlay:${string}`
    | 'overlayHide'
    | 'toggleGlitch'
    | 'glitchIntensity'
    | 'glitchTier'
    | 'glitchTrigger'
    | 'glitchSelect'
    | 'glitchLockSelected'
    | 'glitchUnlock'
    | `glitchMode:${number}`;

export type JoystickMappingSource = {
    type: 'axis' | 'button';
    gamepadIndex: number;
    index: number;
    gamepadId?: string;
};

export type JoystickMapping = {
    id: string;
    label?: string;
    source: JoystickMappingSource;
    target: JoystickTarget;
    min: number;
    max: number;
    buttonMode?: 'toggle' | 'momentary';
    overlayOpacity?: number;
    overlayBlendMode?: OverlayBlendMode;
};

export type JoystickMappings = JoystickMapping[];

export type MidiEventType = 'noteon' | 'noteoff' | 'cc';

export type MidiEvent = {
    type: MidiEventType;
    channel: number;
    number: number;
    value: number;
    inputId: string;
    inputName: string;
};

export type MidiInputInfo = {
    id: string;
    name: string;
};

export interface ShaderAmpOptions {
    container?: HTMLElement;
    canvas?: HTMLCanvasElement;
    source?: AudioSourceInput;
    shader?: ShaderInput;
    assetBaseUrl?: string;
    mediaBaseUrl?: string;
    audioContext?: AudioContext;
    connectToDestination?: boolean;
    renderScale?: number;
    maxPixelRatio?: number;
    speedDivider?: number;
    volumeAmplifier?: number;
    fade?: boolean | { duration?: number };
    videoTexture?: 'auto' | 'none' | HTMLVideoElement | string;
    mouse?: boolean;
    keyboard?: 'canvas' | 'window' | false;
    controls?: boolean | ControlsOptions;
    autoStart?: boolean;
    pauseWhenHidden?: boolean;
    scenes?: SceneGraph[];
    midi?: boolean | { mappings?: MidiMappings };
    /**
     * Drive `iTime` from the bound media element's `currentTime` (requires a
     * media-element `source`). Seeks and pauses keep the shader clock — and
     * therefore scene `time` conditions — aligned to the track. Default `false`.
     */
    trackSync?: boolean;
    /**
     * When `false`, `iAmplifiedTime` mirrors `iTime` instead of accumulating at
     * the audio-reactive rate (matches the extension's enableIAmplifiedTime=off).
     * Scene `'auto'` timeSource follows whichever clock is displayed.
     * Default `true`.
     */
    amplifiedTime?: boolean;
    /**
     * Fixed output size in pixels. Ignores the element's CSS size and
     * `maxPixelRatio` — use it for off-DOM canvases whose output is consumed
     * elsewhere (e.g. `canvas.captureStream()`). The shader renders at
     * `size × renderScale` and is upscaled; a foreground stays at full size.
     */
    size?: { width: number; height: number };
    /**
     * `'raf'` (default) renders on requestAnimationFrame. `'timer'` renders on a
     * timer at `frameRate`, which keeps running in background tabs — needed when
     * the canvas feeds a MediaStream rather than the screen.
     */
    frameLoop?: 'raf' | 'timer';
    /** Target frames per second for `frameLoop: 'timer'`. Default 30. */
    frameRate?: number;
    /**
     * Lower `renderScale` automatically while frames take too long, and raise it
     * again (up to the configured `renderScale`) when there's headroom. Resets
     * to the configured scale on every shader change. Default `false`.
     */
    adaptiveScale?: boolean | { min?: number };
    /** Composite a video over the shader output using an alpha mask. See `setForeground()`. */
    foreground?: ForegroundOptions | null;
    /**
     * Draw "shader by author" bottom-left into the rendered image (works in
     * canvas mode and ends up in `captureStream()`). Extension:
     * `state.showshadercredits`. Default `false`.
     */
    showCredits?: boolean;
    /** Draw a frames-per-second counter top-left into the image. Extension: `settings.showFps`. Default `false`. */
    showFps?: boolean;
    /**
     * 10-band EQ gains in dB (31 Hz … 16 kHz, see `EQ_FREQUENCIES`) applied to
     * the analysed signal only. Extension: `settings.eqGains`. Default all 0.
     */
    eqGains?: number[];
    /**
     * Also apply the EQ (and `volumeAmplifier`) to the audible output of sources
     * routed to the speakers. Extension: `settings.eqApplyToOutput`. Default false.
     */
    eqApplyToOutput?: boolean;
    /**
     * Run a shader's sound pass (`metaData.soundShader` / `inlineSound`,
     * Shadertoy "Sound" tab) on the GPU. Its output feeds the analyser.
     * Extension: `settings.soundBuffer`. Default `true`.
     */
    soundBuffer?: boolean;
    /** Also play the sound pass through the speakers. Default `true`. */
    soundOutput?: boolean;
    /**
     * Hold iTime/iAmplifiedTime at 0 until the audio level stays above a small
     * threshold for 3 frames. Extension: `settings.waitForAudioStart`. Default `false`.
     */
    waitForAudio?: boolean;
    /**
     * Keep the iVideo element's position on iTime (mod duration) instead of
     * scaling its playback rate with the audio. Extension: `settings.videoFollowTime`.
     * Default `false`.
     */
    videoFollowTime?: boolean;
    /**
     * Shader-switch transitions using the extension's transition library (31 effects,
     * random pool, custom transition shader). `true` = random built-in effect, 2 s.
     * Unset/`false` = the simple opacity crossfade configured by `fade`. `fade: false`
     * disables switch effects either way; a scene Transition node or
     * `loadShader(x, { transition })` still applies. Extension: `settings.shaderFade`
     * + `transitionPool`.
     */
    transition?: boolean | TransitionOptions;
    /**
     * The extension's glitch layer: 51 audio-reactive glitch modes in tiers, random
     * bursts from a pool, intensity, glitch transitions. `true` = defaults (auto bursts,
     * random tier, intensity 0.22). Unset/`false` = no automatic bursts; scene Glitch
     * nodes, `triggerGlitch()`/`lockGlitch()` and MIDI glitch targets still work.
     * Extension: `applyShaderAmpGlitchLayer`, `shaderAmpGlitchSize`, `settings.glitch*`.
     */
    glitch?: boolean | GlitchOptions;
    /**
     * Switch to a random shader on a timer and/or every N beat frames. `true` = every
     * 5 ± 1 s (extension defaults). Paused while a scene plays. Extension:
     * `settings.randomizeShaders`, `randomizeTime`, `randomizeVariation`, `randomizeBeat`,
     * `randomizeBeatInterval`.
     */
    randomize?: boolean | RandomizeOptions;
    /**
     * Per-shader user flags keyed by shader name (or scene-package ref), same shape as the
     * extension's `settings.shaderOptions`: `isHidden` removes a shader from
     * next/prev/random; `isOverlay` marks it as an overlay shader (see `isOverlayShader`).
     */
    shaderOptions?: ShaderOptions;
    /**
     * Gamepad input: fills the `iJoystick` texture and runs joystick mappings
     * (extension format: axes/buttons → shader nav, uniforms, mouse, overlays,
     * scenes, glitch). `iGamepad` is filled regardless. Extension:
     * `settings.joystickEnabled`, `joystickMappings`.
     */
    joystick?: boolean | { mappings?: JoystickMappings };
    /** Framebuffer scale for WebXR sessions (extension: settings.vrRenderScale). Default 1. */
    vrRenderScale?: number;
}

/** Extension `ShaderOption` (settings.shaderOptions[key]). */
export type ShaderOption = { isHidden?: boolean; isOverlay?: boolean };
export type ShaderOptions = { [key: string]: ShaderOption };

/** Options that `ShaderAmp.setOptions()` can change at runtime. */
export type LiveOptions = Partial<
    Pick<
        ShaderAmpOptions,
        | 'renderScale'
        | 'speedDivider'
        | 'volumeAmplifier'
        | 'fade'
        | 'maxPixelRatio'
        | 'trackSync'
        | 'amplifiedTime'
        | 'videoTexture'
        | 'showCredits'
        | 'showFps'
        | 'eqGains'
        | 'eqApplyToOutput'
        | 'soundBuffer'
        | 'soundOutput'
        | 'waitForAudio'
        | 'videoFollowTime'
        | 'transition'
        | 'glitch'
        | 'vrRenderScale'
        | 'randomize'
        | 'shaderOptions'
    >
>;

export interface ForegroundOptions {
    /** Foreground video (e.g. a webcam). Drawn "cover"-fitted over the shader. */
    video: HTMLVideoElement;
    /**
     * Mask values mapped to opacity via smoothstep(edge[0], edge[1], mask).
     * Default [0.35, 0.65].
     */
    edge?: [number, number];
    /** Mirror the foreground horizontally. Default false. */
    mirror?: boolean;
}

export interface ControlsOptions {
    pip?: boolean;
    fullscreen?: boolean;
    navigation?: boolean;
    credits?: boolean;
}

export interface ShaderAmpEvents {
    ready: void;
    shaderchange: { shader: ShaderObject };
    beat: { energy: number };
    error: { error: Error; phase: 'audio' | 'shader' | 'webgl' | 'pip' | 'scene' | 'midi' };
    pipenter: { mode: 'document' | 'video' };
    pipexit: void;
    scenechange: { scene: SceneGraph | null; playing: boolean };
    scenenode: { scene: SceneGraph; node: SceneNode };
    /**
     * Every rendered frame: the shader clock and scene inputs, so a host can
     * drive an external scene controller (e.g. the extension's virtual camera).
     * `time` is the displayed clock (iAmplifiedTime with amplifiedTime on, else
     * iTime); `level` is the time-domain RMS (0–128) used by audio triggers;
     * `gateOpened` is true on the frame the wait-for-audio gate opened.
     */
    clock: { time: number; iTime: number; iAmplifiedTime: number; level: number; gateOpened: boolean };
    midievent: MidiEvent;
    /** An immersive WebXR session started (enterVR). */
    vrenter: void;
    /** The immersive session ended (exitVR, headset button, or destroy). */
    vrexit: void;
}
