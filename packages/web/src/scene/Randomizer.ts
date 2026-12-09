// Shader randomizer (extension: workers/randomizeShaderWorker.ts + helpers/timer.ts ClassTimer,
// and the beat counter in content/AnalyzerMesh.tsx). Pure timing logic, driven by the render loop.

export interface RandomizeOptions {
    /** Switch shaders on a timer (extension: settings.randomizeShaders). Default `true`. */
    timer?: boolean;
    /** Seconds between switches (extension: settings.randomizeTime). Default 5. */
    interval?: number;
    /** Spread in seconds: each wait is `interval - variation/2 + variation·random` (settings.randomizeVariation). Default 2. */
    variation?: number;
    /** Also switch every N beat frames (settings.randomizeBeat + randomizeBeatInterval). 0/unset = off. */
    everyBeats?: number;
}

export const DEFAULT_RANDOMIZE_INTERVAL = 5;
export const DEFAULT_RANDOMIZE_VARIATION = 2;

export class Randomizer {
    private opts: Required<RandomizeOptions> | null = null;
    private nextAtMs: number | null = null;
    private beatCounter = 0;

    constructor(private random: () => number = Math.random) {}

    get options(): Readonly<Required<RandomizeOptions>> | null {
        return this.opts;
    }

    configure(opts: RandomizeOptions | null, nowMs: number): void {
        if (!opts) {
            this.opts = null;
            this.nextAtMs = null;
            this.beatCounter = 0;
            return;
        }
        const prev = this.opts;
        this.opts = {
            timer: opts.timer ?? true,
            interval: Math.max(0, opts.interval ?? DEFAULT_RANDOMIZE_INTERVAL),
            variation: Math.max(0, opts.variation ?? DEFAULT_RANDOMIZE_VARIATION),
            everyBeats: Math.max(0, Math.round(opts.everyBeats ?? 0)),
        };
        // Like ClassTimer.setDuration: a changed duration restarts the running timer.
        const timingChanged = !prev || prev.interval !== this.opts.interval || prev.variation !== this.opts.variation || !prev.timer;
        if (!this.opts.timer) this.nextAtMs = null;
        else if (timingChanged || this.nextAtMs === null) this.schedule(nowMs);
    }

    /** ClassTimer.getRandomDuration, in ms. */
    private schedule(nowMs: number): void {
        const o = this.opts!;
        const seconds = Math.max(0, o.interval - o.variation / 2 + o.variation * this.random());
        this.nextAtMs = nowMs + seconds * 1000;
    }

    /** Per frame: true when the timer fired (the next wait is scheduled right away). */
    tick(nowMs: number): boolean {
        if (!this.opts?.timer || this.nextAtMs === null) return false;
        if (nowMs < this.nextAtMs) return false;
        this.schedule(nowMs);
        return true;
    }

    /** Per beat frame: true every `everyBeats` beats. */
    beat(): boolean {
        if (!this.opts || this.opts.everyBeats <= 0) return false;
        this.beatCounter++;
        if (this.beatCounter >= this.opts.everyBeats) {
            this.beatCounter = 0;
            return true;
        }
        return false;
    }
}
