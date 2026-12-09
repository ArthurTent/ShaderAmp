import { Mesh, PlaneGeometry } from 'three';
import type { Camera, Scene, ShaderMaterial, Texture, WebGLRenderer } from 'three';
import type { GlitchSceneState } from '../../types';
import { ShaderTransitionPass } from '../transitions/ShaderTransitionPass';
import type { GlitchLayerSize } from './glitchModes';
import { DEFAULT_GLITCH_PERCENTAGE, ShaderGlitchPass } from './ShaderGlitchPass';
import type { GlitchAudioMetrics } from './ShaderGlitchPass';
import { DEFAULT_GLITCH_INTENSITY, GlitchRuntime } from './glitchRuntime';
import type { GlitchController } from './glitchRuntime';

export interface GlitchOptions {
    /** Random audio-driven glitch bursts. Default `true` (extension: applyShaderAmpGlitchLayer). */
    auto?: boolean;
    /** Tier/preset: 'small' | 'large' | 'xl' | 'dathor' | 'random' | a category. Default 'random'. */
    size?: GlitchLayerSize;
    /** Mode ids allowed in random bursts (`null` = the tier's preset pool). */
    pool?: number[] | null;
    /** Master intensity 0..1. Default 0.22. */
    intensity?: number;
    /** FFT reactivity 0..100. Default 65. */
    percentage?: number;
    /** Random shader transitions may also pick a glitch transition. Default `false`. */
    inTransitions?: boolean;
}

/**
 * Bass / mid / high energy (0..1) from the FFT bins, as the extension feeds the glitch pass
 * (AnalyzerMesh: 0–10 %, 10–45 %, 45–85 % of the bins).
 */
export function glitchAudioMetrics(fft: ArrayLike<number>): GlitchAudioMetrics {
    const n = fft.length;
    const bassEnd = Math.max(1, Math.floor(n * 0.1));
    const midEnd = Math.max(bassEnd + 1, Math.floor(n * 0.45));
    const highEnd = Math.max(midEnd + 1, Math.floor(n * 0.85));
    const avg = (from: number, to: number) => {
        let sum = 0;
        for (let i = from; i < to; i++) sum += fft[i] ?? 0;
        return sum / Math.max(1, to - from) / 255;
    };
    return { bass: avg(0, bassEnd), mid: avg(bassEnd, midEnd), high: avg(midEnd, highEnd) };
}

/**
 * The extension's glitch layer for ShaderAmp: a ShaderGlitchPass post-processing the
 * main stage (current shader or running transition), driven by a GlitchRuntime that
 * resolves options < scene Glitch node < manual (MIDI/API) input.
 */
export class GlitchLayer {
    readonly runtime = new GlitchRuntime();
    private pass: ShaderGlitchPass | null = null;
    private display: Mesh | null = null;
    private enabled = false;
    private opts: GlitchOptions = {};
    private percentage = DEFAULT_GLITCH_PERCENTAGE;
    private size = { width: 1, height: 1 };
    private audioTexture: Texture | null = null;

    constructor(
        private renderer: WebGLRenderer,
        private camera: Camera,
        private scene: Scene,
    ) {
        this.runtime.updateSettings({ auto: false });
    }

    get isEnabled(): boolean {
        return this.enabled;
    }

    get options(): Readonly<GlitchOptions> {
        return this.opts;
    }

    get glitchPass(): ShaderGlitchPass | null {
        return this.pass;
    }

    /** Whether random shader transitions may roll a glitch transition. */
    get inTransitions(): boolean {
        return this.runtime.getSettings().inTransitions && this.percentage > 0;
    }

    /** Apply the `glitch` option (`null` = off: no automatic bursts; scene/manual input still works). */
    configure(opts: GlitchOptions | null): void {
        this.enabled = opts !== null;
        this.opts = opts ? { ...opts } : {};
        const o = this.opts;
        if (o.percentage !== undefined && isFinite(o.percentage)) this.percentage = Math.max(0, Math.min(100, o.percentage));
        this.runtime.updateSettings({
            auto: this.enabled ? (o.auto ?? true) : false,
            pool: o.pool ?? null,
            intensity: o.intensity ?? DEFAULT_GLITCH_INTENSITY,
            size: o.size ?? 'random',
            inTransitions: this.enabled && !!o.inTransitions,
        });
        this.pass?.setGlitchPercentage(this.percentage);
        if (this.enabled) this.ensurePass();
    }

    setSceneState(state: GlitchSceneState): void {
        this.runtime.setSceneState(state);
        if (state) this.ensurePass();
    }

    /** Live controls (MIDI / joystick / API); creates the pass on first use. */
    get controller(): GlitchController {
        const rt = this.runtime;
        const ensure = () => this.ensurePass();
        return {
            lock: (id) => { ensure(); rt.lock(id); },
            getManualLock: () => rt.getManualLock(),
            select: (id) => rt.select(id),
            getSelected: () => rt.getSelected(),
            lockSelected: (on) => { ensure(); rt.lockSelected(on); },
            trigger: () => { ensure(); rt.trigger(); },
            setIntensity: (v) => rt.setIntensity(v),
        };
    }

    /** One burst: a specific mode (extension's options-page preview) or a pick from the active pool. */
    trigger(modeId?: number | null, durationSec?: number): void {
        this.ensurePass();
        if (modeId === undefined || modeId === null) this.runtime.trigger();
        else this.runtime.preview(modeId, durationSec);
    }

    ensurePass(): ShaderGlitchPass {
        if (!this.pass) {
            const pass = new ShaderGlitchPass(
                this.size.width,
                this.size.height,
                (this.audioTexture ?? undefined) as any,
                this.runtime.getSettings().size,
                this.percentage,
            );
            this.pass = pass;
            this.runtime.attach(pass);
            void ShaderTransitionPass.precompileShaders(this.renderer, this.camera, [pass.material], undefined, undefined, 'Adaptive48GlitchShader');
        }
        return this.pass;
    }

    resize(width: number, height: number): void {
        this.size = { width: Math.max(1, width), height: Math.max(1, height) };
        this.pass?.resize(this.size.width, this.size.height);
    }

    /**
     * Per frame, after the stage (shader or transition) is ready to draw. Returns true when the
     * glitch output should replace the stage this frame (show `displayMaterial`).
     */
    update(args: {
        stage: ShaderMaterial | null;
        iTime: number;
        iAmplifiedTime: number;
        audioTexture: Texture;
        fft: ArrayLike<number>;
        /** Running transition: envelope sin(π·progress) through `glitchMode` (null = pool pick). */
        transition?: { progress: number; glitchMode: number | null | undefined } | null;
    }): boolean {
        this.audioTexture = args.audioTexture;
        const pass = this.pass;
        if (!pass || !args.stage) {
            this.showDisplay(false);
            return false;
        }
        const t = args.transition;
        if (t && t.glitchMode !== undefined) pass.setExternalEnvelope(Math.sin(Math.PI * t.progress), t.glitchMode);
        else pass.setExternalEnvelope(null);
        if (pass.isIdle()) {
            // Only show output rendered this frame: an idle pass skips render() and never
            // refreshes lastFftEnvelope, so isVisuallyActive() would keep a frozen glitch
            // frame on screen (extension AnalyzerMesh gates on !isIdle() the same way).
            return false;
        }
        pass.render(this.renderer, args.stage, args.iTime, args.iAmplifiedTime, args.audioTexture, glitchAudioMetrics(args.fft));
        return pass.isVisuallyActive();
    }

    /** Show/hide the glitch output mesh (when no transition mesh is showing it). */
    showDisplay(visible: boolean): void {
        if (!visible) {
            if (this.display) this.display.visible = false;
            return;
        }
        if (!this.pass) return;
        if (!this.display) {
            const mesh = new Mesh(new PlaneGeometry(2, 2), this.pass.displayMaterial);
            mesh.frustumCulled = false;
            mesh.renderOrder = 0;
            this.scene.add(mesh);
            this.display = mesh;
        }
        this.display.material = this.pass.displayMaterial;
        this.display.visible = true;
    }

    dispose(): void {
        this.runtime.attach(null);
        if (this.display) {
            this.display.removeFromParent();
            this.display.geometry.dispose();
            this.display = null;
        }
        this.pass?.dispose();
        this.pass = null;
    }
}
