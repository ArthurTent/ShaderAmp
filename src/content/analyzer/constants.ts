export const maxRate = 15;
export const minRate = 0;
export const DEFAULT_FFT_SIZE = 1024;
export const fill_color = "#4087A0";
export const min_speed = 0.3;
export const default_shader_factor = 1.0;

// Wait-for-audio gate thresholds
export const AUDIO_GATE_MIN_AVG = 2.0;
export const AUDIO_GATE_MIN_FRAMES = 3;

// Offscreen from/to targets of the transition pass, relative to canvas size
export const TRANSITION_FBO_SCALE = 0.65;

// MIDI state texture: 128 notes x 4 rows (held, just-pressed, just-released, velocity)
export const MIDI_TEXTURE_WIDTH = 128;
export const MIDI_TEXTURE_HEIGHT = 4;
export const MIDI_FFT_DECAY = 0.85;

// Joystick state texture: 32 slots x 4 rows
export const JOYSTICK_TEXTURE_WIDTH = 32;
export const JOYSTICK_TEXTURE_HEIGHT = 4;

// Shadertoy cubemap passes render at a fixed 1024x1024 per face
export const CUBEMAP_PASS_SIZE = 1024;

export const general_purpose_vertex_shader = `
varying vec2 vUv;
varying vec3 vRayOri;
varying vec3 vRayDir;
void main()
{
    vUv = uv;
    vRayOri = cameraPosition;
    vRayDir = vec3(0.0, 0.0, -1.0);

    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0 );
    gl_Position = projectionMatrix * mvPosition;
}
`;
