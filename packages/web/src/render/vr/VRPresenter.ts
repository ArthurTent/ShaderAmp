// WebXR presentation (extension: content/index.tsx session handling + the AnalyzerMesh
// "vr" / "cinema" meshes). mainVR() shaders render per eye with VR_VERTEX_SHADER;
// everything else is composed with the usual orthographic stage into a 16:9 target
// shown on a cinema screen 3 m in front of the viewer.
import {
    Mesh,
    PerspectiveCamera,
    PlaneGeometry,
    Scene,
    ShaderMaterial,
    WebGLRenderTarget,
    type Camera,
    type WebGLRenderer,
} from 'three';
import { VERTEX_SHADER } from '../../constants';
import { hasMainVR } from '../../shader/preprocess';
import { CINEMA_ASPECT, cinemaRenderSize, VR_VERTEX_SHADER } from '../../shader/vrShader';

export type VRMode = 'vr' | 'cinema';

const SCREEN_VERTEX = `
varying vec2 vUv;
void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const SCREEN_FRAGMENT = `
uniform sampler2D tSource;
varying vec2 vUv;
void main() { gl_FragColor = texture2D(tSource, vUv); }`;

/** Per-eye framebuffer size of the running session (half the side-by-side base layer). */
export function xrEyeSize(renderer: WebGLRenderer): { width: number; height: number } | null {
    const layer = renderer.xr.getSession?.()?.renderState?.baseLayer;
    if (!layer?.framebufferWidth) return null;
    return { width: Math.max(1, Math.round(layer.framebufferWidth / 2)), height: Math.max(1, Math.round(layer.framebufferHeight)) };
}

/** Is a material running a Shadertoy mainVR() shader? (cached per program source) */
const vrCache = new WeakMap<ShaderMaterial, { src: string; vr: boolean }>();
export function isVRMaterial(material: ShaderMaterial): boolean {
    const hit = vrCache.get(material);
    if (hit && hit.src === material.fragmentShader) return hit.vr;
    const vr = hasMainVR(material.fragmentShader);
    vrCache.set(material, { src: material.fragmentShader, vr });
    return vr;
}

export class VRPresenter {
    readonly camera = new PerspectiveCamera(70, 1, 0.05, 100);
    private scene = new Scene();
    private vrGeometry = new PlaneGeometry(2, 2);
    private vrMesh: Mesh;
    private screenGeometry = new PlaneGeometry(4, 4 / CINEMA_ASPECT);
    private screenMaterial = new ShaderMaterial({
        vertexShader: SCREEN_VERTEX,
        fragmentShader: SCREEN_FRAGMENT,
        uniforms: { tSource: { value: null } },
    });
    private screen: Mesh;
    private cinemaTarget: WebGLRenderTarget | null = null;
    /** Materials whose vertex shader we swapped, restored on exit. */
    private swapped = new Set<ShaderMaterial>();

    constructor() {
        this.vrMesh = new Mesh(this.vrGeometry);
        this.vrMesh.frustumCulled = false;
        this.screen = new Mesh(this.screenGeometry, this.screenMaterial);
        this.screen.position.set(0, 1.6, -3);
        this.scene.add(this.vrMesh, this.screen);
    }

    /** Render mode and pass size for the current main material. */
    modeFor(material: ShaderMaterial | null, renderer: WebGLRenderer): { mode: VRMode; size: { width: number; height: number } | null } {
        const mode: VRMode = material && isVRMaterial(material) ? 'vr' : 'cinema';
        const eye = xrEyeSize(renderer);
        return { mode, size: eye ? (mode === 'vr' ? eye : cinemaRenderSize(eye)) : null };
    }

    /**
     * Draw one XR frame. Call with `renderer.xr.enabled === false` (offscreen passes
     * already rendered); `xrTarget` is the render target WebXRManager bound for this frame.
     */
    render(
        renderer: WebGLRenderer,
        xrTarget: ReturnType<WebGLRenderer['getRenderTarget']>,
        mode: VRMode,
        main: ShaderMaterial | null,
        stage: { scene: Scene; camera: Camera; width: number; height: number },
    ): void {
        if (mode === 'vr' && main) {
            if (main.vertexShader !== VR_VERTEX_SHADER) {
                main.vertexShader = VR_VERTEX_SHADER;
                main.depthTest = false;
                main.depthWrite = false;
                main.needsUpdate = true;
                this.swapped.add(main);
            }
            this.vrMesh.material = main;
            this.vrMesh.visible = true;
            this.screen.visible = false;
        } else {
            const w = Math.max(1, stage.width);
            const h = Math.max(1, stage.height);
            if (!this.cinemaTarget) this.cinemaTarget = new WebGLRenderTarget(w, h, { depthBuffer: false });
            else if (this.cinemaTarget.width !== w || this.cinemaTarget.height !== h) this.cinemaTarget.setSize(w, h);
            renderer.setRenderTarget(this.cinemaTarget);
            renderer.clear();
            renderer.render(stage.scene, stage.camera);
            this.screenMaterial.uniforms.tSource.value = this.cinemaTarget.texture;
            this.vrMesh.visible = false;
            this.screen.visible = true;
        }
        renderer.xr.enabled = true;
        renderer.setRenderTarget(xrTarget);
        renderer.clear();
        renderer.render(this.scene, this.camera);
    }

    /** Put swapped materials back on the flat vertex shader (session end). */
    restore(): void {
        for (const m of this.swapped) {
            m.vertexShader = VERTEX_SHADER;
            m.needsUpdate = true;
        }
        this.swapped.clear();
        this.vrMesh.material = this.screenMaterial;
    }

    dispose(): void {
        this.restore();
        this.cinemaTarget?.dispose();
        this.cinemaTarget = null;
        this.vrGeometry.dispose();
        this.screenGeometry.dispose();
        this.screenMaterial.dispose();
    }
}
