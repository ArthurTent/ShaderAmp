// State keys
export const STATE_SHADERLIST = 'state.shaderlist';
export const STATE_SHADERINDEX = 'state.shaderindex';
export const STATE_SHADERNAME = 'state.shadername';
export const STATE_SHOWPREVIEW = 'state.showpreview';
export const STATE_CURRENT_SHADER = 'state.currentshader'
export const STATE_SHOWSHADERCREDITS = 'state.showshadercredits';
export const STATE_IMPORTED_SHADERS = 'state.importedshaders';

// Scene graph keys
export const STATE_SCENES = 'state.scenes';
export const STATE_ACTIVE_SCENE_ID = 'state.activeSceneId';
export const STATE_SCENE_PLAYING = 'state.scenePlaying';
// 'reset' = reset shader time (iTime/iAmplifiedTime) to 0 when playback starts; 'keep' = continue from current shader time
export const STATE_SCENE_PLAY_MODE = 'state.scenePlayMode';
export const STATE_SCENE_CURRENT_NODE_ID = 'state.sceneCurrentNodeId';
export const STATE_SCENE_GRAPH_BEAT_COUNT = 'state.sceneGraphBeatCount';
export const STATE_SCENE_NODE_START_TIME = 'state.sceneNodeStartTime';
export const STATE_SCENE_NODE_BEAT_COUNT = 'state.sceneNodeBeatCount';
// Editor transport: freeze the shader clock (video-style pause)
export const STATE_SCENE_CLOCK_PAUSED = 'state.sceneClockPaused';
// Freeze scene graph switching while the shader clock keeps running
export const STATE_SCENE_HOLD = 'state.sceneHold';
// Overlay shader rendered on top of the current shader: OverlayState | null
export const STATE_OVERLAY = 'state.overlay';
// Glitch layer override written by the scene controller: GlitchSceneState | null
export const STATE_GLITCH = 'state.glitch';

// Setting keys
export const SETTINGS_SPEEDDIVIDER = 'settings.speedDivider';
export const SETTINGS_RANDOMIZE_SHADERS = 'settings.randomizeShaders';
export const SETTINGS_RANDOMIZE_TIME = 'settings.randomizeTime';
export const SETTINGS_RANDOMIZE_VARIATION = 'settings.randomizeVariation';
export const SETTINGS_RANDOMIZE_BEAT = 'settings.randomizeBeat';
export const SETTINGS_RANDOMIZE_BEAT_INTERVAL = 'settings.randomizeBeatInterval';
export const SETTINGS_WEBCAM = 'settings.useWebcam';
export const SETTINGS_WEBCAM_AUDIO = 'settings.useWebcamAudio';
export const SETTINGS_SHADEROPTIONS = 'settings.shaderOptions';
export const SETTINGS_VOLUME_AMPLIFIER = 'settings.volumeAmplifier';
export const SETTINGS_EQ_GAINS = 'settings.eqGains';
export const SETTINGS_EQ_APPLY_TO_OUTPUT = 'settings.eqApplyToOutput';
export const SETTINGS_EQ_MODE_ONLY = 'settings.eqModeOnly';
export const SETTINGS_SOUND_BUFFER = 'settings.soundBuffer';
export const STATE_EQ_MODE_ACTIVE = 'state.eqModeActive';
export const STATE_EQ_TARGET_TAB_ID = 'state.eqTargetTabId';
export const SETTINGS_SHOW_TAB_TITLE = 'settings.showTabTitle';
export const SETTINGS_SHOW_FPS = 'settings.showFps';
export const SETTINGS_SHADER_FADE = 'settings.shaderFade';
export const SETTINGS_RENDER_SCALE = 'settings.renderScale';
export const SETTINGS_VR_RENDER_SCALE = 'settings.vrRenderScale';
export const SETTINGS_VR_ENABLED = 'settings.vrEnabled';
export const SETTINGS_USE_IAMPLIFIED_TIME = 'settings.useIAmplifiedTime';
export const SETTINGS_ENABLE_IAMPLIFIED_TIME = 'settings.enableIAmplifiedTime';
export const SETTINGS_WAIT_FOR_AUDIO = 'settings.waitForAudioStart';
export const SETTINGS_TRACK_SYNC = 'settings.trackSync';
export const SETTINGS_VIDEO_FOLLOW_TIME = 'settings.videoFollowTime';
export const SETTINGS_SCENE_HIGHLIGHT_ACTIVE = 'settings.sceneHighlightActiveNode';
export const SETTINGS_DISPLAY_CAPTURE = 'settings.useDisplayCapture';
export const SETTINGS_DOWNLOAD_SHADERTOY_ASSETS = 'settings.downloadShadertoyAssets';
export const SETTINGS_DOWNLOAD_SHADERTOY_ASSETS_CONFIRMED = 'settings.downloadShadertoyAssetsConfirmed';
export const SETTINGS_AI_AUTO_APPLY = 'settings.aiAutoApply';
/** Sites (scheme://hostname) where the user enabled the ShaderAmp virtual camera. */
export const SETTINGS_VCAM_SITES = 'settings.vcamSites';

// Glitch layer settings (legacy key names kept for backward compatibility)
/** Automatic audio-driven random glitch bursts on/off (default true). */
export const SETTINGS_APPLY_GLITCH_LAYER = 'applyShaderAmpGlitchLayer';
/** Glitch tier/preset (GlitchLayerSize), drives strength scaling and burst timing. */
export const SETTINGS_GLITCH_LAYER_SIZE = 'shaderAmpGlitchSize';
/** number[] of glitch mode ids allowed in random bursts; null/undefined = preset pool. */
export const SETTINGS_GLITCH_POOL = 'settings.glitchPool';
/** Glitch master intensity 0..1 (default 0.22). */
export const SETTINGS_GLITCH_INTENSITY = 'settings.glitchIntensity';
/** When true, "random" shader transitions may also pick a glitch transition. */
export const SETTINGS_GLITCH_IN_TRANSITIONS = 'settings.glitchInTransitions';
/** number[] of TransitionEffect ids the random shader transition may pick; null/undefined = all. */
export const SETTINGS_TRANSITION_POOL = 'settings.transitionPool';
/** True once the user unticked "Show again next time" in the store review prompt. */
export const SETTINGS_REVIEW_PROMPT_HIDDEN = 'settings.reviewPromptHidden';

// MIDI settings
export const SETTINGS_MIDI_ENABLED = 'settings.midiEnabled';
export const SETTINGS_MIDI_MAPPINGS = 'settings.midiMappings';

// Joystick settings
export const SETTINGS_JOYSTICK_ENABLED = 'settings.joystickEnabled';
export const SETTINGS_JOYSTICK_MAPPINGS = 'settings.joystickMappings';

// AI settings
export const SETTINGS_AI_PROVIDER = 'settings.aiProvider'; // 'chrome' | 'gemini' | 'openrouter' | 'ollama'
export const SETTINGS_GEMINI_API_KEY = 'settings.geminiApiKey';
export const SETTINGS_GEMINI_MODEL = 'settings.geminiModel'; // 'gemini-1.5-flash' | 'gemini-1.5-pro' | etc.
export const SETTINGS_OPENROUTER_API_KEY = 'settings.openrouterApiKey';
export const SETTINGS_OPENROUTER_MODEL = 'settings.openrouterModel'; // 'openai/gpt-4o' | 'anthropic/claude-3.5-sonnet' | etc.
export const SETTINGS_OLLAMA_BASE_URL = 'settings.ollamaBaseUrl'; // 'http://localhost:11434'
export const SETTINGS_OLLAMA_MODEL = 'settings.ollamaModel'; // 'llama3.2', 'codellama', etc.
export const SETTINGS_AI_PROMPT_FIX = 'settings.aiPromptFix';
export const SETTINGS_AI_PROMPT_GENERATE = 'settings.aiPromptGenerate';

// UI theme
export const SETTINGS_UI_THEME = 'settings.uiTheme'; // 'classic' | 'audio'

// Green skin section open/close state
export const SETTINGS_UI_SPEED_OPEN = 'settings.ui.speedOpen';
export const SETTINGS_UI_RANDOMIZE_OPEN = 'settings.ui.randomizeOpen';

/** settings.* keys that "Reset settings" keeps: input mappings and user data, not visual/behaviour settings. */
export const RESET_PRESERVED_SETTINGS: readonly string[] = [
    SETTINGS_MIDI_MAPPINGS,
    SETTINGS_JOYSTICK_MAPPINGS,
    SETTINGS_AI_PROVIDER,
    SETTINGS_GEMINI_API_KEY,
    SETTINGS_GEMINI_MODEL,
    SETTINGS_OPENROUTER_API_KEY,
    SETTINGS_OPENROUTER_MODEL,
    SETTINGS_OLLAMA_BASE_URL,
    SETTINGS_OLLAMA_MODEL,
    SETTINGS_AI_PROMPT_FIX,
    SETTINGS_AI_PROMPT_GENERATE,
    SETTINGS_AI_AUTO_APPLY,
    SETTINGS_VCAM_SITES,
    SETTINGS_UI_THEME,
    SETTINGS_DOWNLOAD_SHADERTOY_ASSETS_CONFIRMED,
];

// Debug logging
export const SETTINGS_DEBUG_LOGGING = 'settings.debugLogging';
export const STATE_DEBUG_LOGS = 'state.debugLogs';
export const DEBUG_LOGS_MAX_ENTRIES = 500;

export interface DebugLogEntry {
    id: string;
    timestamp: number;
    source: 'background' | 'content' | 'options' | 'renderer' | 'offscreen';
    level: 'log' | 'warn' | 'error' | 'info';
    prefix: string;
    message: string;
    args?: any[];
}
