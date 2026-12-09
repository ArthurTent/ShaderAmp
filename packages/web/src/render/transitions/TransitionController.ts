import { Mesh, PlaneGeometry } from 'three';
import type { Camera, Material, Scene, ShaderMaterial, Texture, WebGLRenderer } from 'three';
import type { ShaderTransitionSpec } from '../../types';
import { glitchTransitionMode } from '../glitch/glitchModes';
import {
    normalizeTransitionPool,
    resolveTransitionEffect,
    ShaderTransitionPass,
    TRANSITION_EFFECT_CONFIGS,
    TransitionEffect,
} from './ShaderTransitionPass';

/** Default transition length in seconds (extension: AnalyzerMesh `transitionDuration`). */
export const DEFAULT_TRANSITION_DURATION = 2;

export interface TransitionOptions {
    /**
     * Effect for every shader switch: a `TransitionEffect` id or name (e.g. `'WipeH'`,
     * `'SlowShutter'`), or `'random'` (default) for a random pick from `pool`.
     */
    effect?: TransitionEffect | string | 'random';
    /** Random-pick pool (built-in effect ids). `null`/unset = all built-ins, `[]` = smooth fade only. */
    pool?: readonly (TransitionEffect | number)[] | null;
    /** Length in seconds. Default 2. A scene Transition node's duration overrides it. */
    duration?: number;
    /**
     * Custom transition GLSL (extension's custom transition shader): samples
     * `iChannelFrom`/`iChannelTo` with `uProgress` (0..1). Used when `effect` is unset.
     */
    customShader?: string;
}

/**
 * Lenient effect lookup: enum value, enum key ('WipeH'), transition id ('wipe_h'),
 * or display name ('Horizontal Wipe'). Returns undefined when unknown.
 */
export function transitionEffectFromName(value: TransitionEffect | string | number | null | undefined): TransitionEffect | undefined {
    if (value === null || value === undefined) return undefined;
    if (typeof value === 'number') return value in TRANSITION_EFFECT_CONFIGS ? (value as TransitionEffect) : undefined;
    const byId = resolveTransitionEffect(value);
    if (byId !== null && byId !== undefined) return byId;
    const key = value.trim().toLowerCase();
    for (const [name, v] of Object.entries(TransitionEffect)) {
        if (typeof v === 'number' && name.toLowerCase() === key) return v;
    }
    return Object.values(TRANSITION_EFFECT_CONFIGS).find((c) => c.name.toLowerCase() === key || c.id === key)?.effect;
}

/**
 * Scene transition spec -> renderer effect (extension: analyzer/shaderCompiler.ts
 * sceneTransitionEffectFor). Glitch transitions run a smooth crossfade under the glitch pass.
 * Display names ("Datamosh Melt"), enum keys as stored by scene nodes ('Datamosh') and
 * transition ids all resolve.
 */
export function sceneTransitionEffectFor(spec: ShaderTransitionSpec | undefined): TransitionEffect | undefined {
    if (!spec) return undefined;
    if (glitchTransitionMode(spec.effect) !== undefined) return TransitionEffect.FadeSmooth;
    const cfg = Object.values(TRANSITION_EFFECT_CONFIGS).find(
        (c) => c.name === spec.effect && c.effect !== TransitionEffect.CustomShader,
    );
    if (cfg) return cfg.effect;
    const resolved = transitionEffectFromName(spec.effect);
    return resolved !== TransitionEffect.CustomShader ? resolved : undefined;
}

export type ArmedTransition = {
    effect: TransitionEffect;
    duration: number;
    /** undefined = no glitch, null = glitch mode from the pool, number = that glitch mode. */
    glitchMode: number | null | undefined;
};

/**
 * Drives the extension's ShaderTransitionPass for ShaderAmp: snapshots the outgoing
 * shader once, renders the incoming main pass into `rtTo` every frame and shows the
 * transition material in place of the incoming shader's mesh until progress reaches 1.
 */
export class TransitionController {
    private pass: ShaderTransitionPass | null = null;
    private display: Mesh | null = null;
    private opts: TransitionOptions = {};
    private progress = 0;
    private armed: ArmedTransition | null = null;
    private hiddenMesh: Mesh | null = null;
    /** Phase-2 hook: roll a glitch transition given the random pool size. */
    rollGlitch: ((poolSize: number) => boolean) | null = null;

    constructor(
        private renderer: WebGLRenderer,
        private camera: Camera,
        private scene: Scene,
    ) {}

    get active(): boolean {
        return this.armed !== null;
    }

    get current(): ArmedTransition | null {
        return this.armed;
    }

    /** Progress 0..1 of the running transition (0 when idle). */
    get currentProgress(): number {
        return this.armed ? this.progress : 0;
    }

    /** The transition pass (created on demand). */
    get transitionPass(): ShaderTransitionPass | null {
        return this.pass;
    }

    /** Whether the composited transition output is on screen this frame. */
    get showing(): boolean {
        return !!this.display?.visible;
    }

    configure(opts: TransitionOptions): void {
        this.opts = { ...opts };
        if (this.pass) this.applyOptions(this.pass);
    }

    private applyOptions(pass: ShaderTransitionPass): void {
        pass.setRandomPool(this.opts.pool === undefined ? null : normalizeTransitionPool(this.opts.pool));
        if (this.opts.customShader) {
            pass.setCustomTransitionShader(this.opts.customShader);
            void ShaderTransitionPass.precompileShaders(this.renderer, this.camera, [pass.activeMaterial], undefined, undefined, 'CustomTransitionShader');
        }
    }

    /** Create the pass (and start compiling its shader) if needed. */
    ensurePass(width: number, height: number, audioTexture?: Texture): ShaderTransitionPass {
        if (!this.pass) {
            const pass = new ShaderTransitionPass(width, height, audioTexture);
            this.pass = pass;
            void ShaderTransitionPass.precompileShaders(this.renderer, this.camera, [pass.activeMaterial], undefined, undefined, 'BuiltinTransitionShader');
            this.applyOptions(pass);
        }
        return this.pass;
    }

    /** Pick the effect for this switch (extension: AnalyzerMesh armTransitionPass). */
    private chooseEffect(pass: ShaderTransitionPass, spec: ShaderTransitionSpec | undefined): { effect: TransitionEffect; glitchMode: number | null | undefined } {
        const roll = () => !!this.rollGlitch?.(pass.getRandomPoolSize());
        let glitchMode = glitchTransitionMode(spec?.effect);
        const sceneEffect = sceneTransitionEffectFor(spec);
        if (sceneEffect !== undefined) {
            pass.setTransitionType(sceneEffect);
            return { effect: sceneEffect, glitchMode };
        }
        const pickRandom = () => {
            if (roll()) {
                pass.setTransitionType(TransitionEffect.FadeSmooth);
                return { effect: TransitionEffect.FadeSmooth, glitchMode: null };
            }
            return { effect: pass.pickRandomTransition(), glitchMode };
        };
        if (spec?.effect === 'random') return pickRandom();
        const configured = this.opts.effect;
        if (configured !== undefined && configured !== 'random') {
            const effect = transitionEffectFromName(configured);
            if (effect !== undefined) {
                pass.setTransitionType(effect);
                return { effect, glitchMode };
            }
        }
        if (configured === undefined && this.opts.customShader) {
            pass.setTransitionType(TransitionEffect.CustomShader);
            return { effect: TransitionEffect.CustomShader, glitchMode };
        }
        return pickRandom();
    }

    /**
     * Snapshot the outgoing shader and arm a transition to the next one.
     * Call before the outgoing program is disposed.
     */
    begin(args: {
        outgoing: ShaderMaterial;
        spec?: ShaderTransitionSpec;
        size: { width: number; height: number };
        audioTexture?: Texture;
    }): ArmedTransition {
        const pass = this.ensurePass(args.size.width, args.size.height, args.audioTexture);
        if (pass.rtFrom.width !== args.size.width || pass.rtFrom.height !== args.size.height) {
            pass.resize(args.size.width, args.size.height);
        }
        // The library's camera spans [-1, 1]: a 2x2 viewport covers the screen.
        pass.captureOutgoingFrame(this.renderer, this.camera, 2, 2, args.outgoing);
        const { effect, glitchMode } = this.chooseEffect(pass, args.spec);
        const d = args.spec?.durationSeconds ?? this.opts.duration ?? DEFAULT_TRANSITION_DURATION;
        this.armed = { effect, duration: Math.max(0.1, isFinite(d) ? d : DEFAULT_TRANSITION_DURATION), glitchMode };
        this.progress = 0;
        return this.armed;
    }

    /**
     * Per frame, after the incoming program rendered its buffer passes: advance the
     * progress, render the incoming main pass into rtTo and swap the displayed mesh.
     * Returns true when the transition finished this frame.
     */
    update(args: { delta: number; incoming: Mesh; iTime: number; audioTexture?: Texture }): boolean {
        const armed = this.armed;
        const pass = this.pass;
        if (!armed || !pass) return false;
        this.progress = Math.min(this.progress + Math.min(args.delta, 1 / 30) / armed.duration, 1);
        const toMaterial = args.incoming.material as ShaderMaterial;
        pass.updateOffscreenTargets(this.renderer, this.camera, 2, 2, toMaterial, this.progress, args.iTime, args.audioTexture);
        const ready = pass.isTransitionShaderReady(this.renderer);
        const display = this.ensureDisplay();
        display.material = pass.activeMaterial;
        display.visible = ready;
        if (this.hiddenMesh && this.hiddenMesh !== args.incoming) this.hiddenMesh.visible = true;
        this.hiddenMesh = args.incoming;
        args.incoming.visible = !ready;
        if (this.progress >= 1) {
            this.end();
            return true;
        }
        return false;
    }

    /** Stop the running transition and show the incoming shader. */
    end(): void {
        this.armed = null;
        this.progress = 0;
        if (this.display) this.display.visible = false;
        if (this.hiddenMesh) this.hiddenMesh.visible = true;
        this.hiddenMesh = null;
        this.pass?.resetTransitionCapture();
    }

    private ensureDisplay(): Mesh {
        if (!this.display) {
            const mesh = new Mesh(new PlaneGeometry(2, 2));
            mesh.frustumCulled = false;
            mesh.renderOrder = 0;
            mesh.visible = false;
            this.scene.add(mesh);
            this.display = mesh;
        }
        return this.display;
    }

    /** Use another material (e.g. the glitch layer) for the composited output this frame. */
    setDisplayMaterial(material: Material): void {
        if (this.display) this.display.material = material;
    }

    resize(width: number, height: number): void {
        this.pass?.resize(width, height);
    }

    dispose(): void {
        this.end();
        if (this.display) {
            this.display.removeFromParent();
            this.display.geometry.dispose();
            this.display = null;
        }
        this.pass?.dispose();
        this.pass = null;
    }
}
