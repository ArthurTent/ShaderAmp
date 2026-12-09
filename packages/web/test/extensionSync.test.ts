// Drift guard: modules ported verbatim from the extension (../../src) must stay in sync.
// Comparison ignores import statements, the "Ported from" header and whitespace-only
// differences, so only the import paths may differ. When the extension source is not
// present (standalone / published checkout) the suite is skipped.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const pkgRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const extRoot = path.resolve(pkgRoot, '../../src');

/** [library file (packages/web/src), extension file (src)] */
export const VERBATIM_PORTS: [string, string][] = [
    ['input/gamepadUniform.ts', 'helpers/gamepadUniform.ts'],
    ['render/frameRate.ts', 'helpers/frameRate.ts'],
    ['render/renderTargetResize.ts', 'content/renderTargetResize.ts'],
    ['render/transitions/ShaderTransitionPass.ts', 'helpers/ShaderTransitionPass.ts'],
    ['render/glitch/glitchModes.ts', 'helpers/glitchModes.ts'],
    ['scene/sceneTransition.ts', 'helpers/sceneTransition.ts'],
    ['render/glitch/ShaderGlitchPass.ts', 'helpers/ShaderGlitchPass.ts'],
    ['render/glitch/glitchRuntime.ts', 'content/analyzer/glitchRuntime.ts'],
    ['scene/overlayShaders.ts', 'helpers/overlayShaders.ts'],
    ['shader/vrShader.ts', 'helpers/vrShader.ts'],
    ['audio/trackSync.ts', 'helpers/trackSync.ts'],
    ['scene/sceneCredits.ts', 'helpers/sceneCredits.ts'],
];

const normalize = (src: string): string =>
    src
        // multi-line and single-line imports / re-exports-from
        .replace(/^import[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '')
        .replace(/^import\s+['"][^'"]+['"];?\s*$/gm, '')
        .replace(/^export \* from\s+['"][^'"]+['"];?\s*$/gm, '')
        .replace(/^\/\/ Ported from .*$/gm, '')
        .split('\n')
        .map((l) => l.trimEnd())
        .filter((l) => l.trim() !== '')
        .join('\n');

describe.skipIf(!existsSync(extRoot))('extension sync (verbatim ports)', () => {
    for (const [lib, ext] of VERBATIM_PORTS) {
        it(`${lib} matches src/${ext}`, () => {
            const a = normalize(readFileSync(path.join(pkgRoot, 'src', lib), 'utf8'));
            const b = normalize(readFileSync(path.join(extRoot, ext), 'utf8'));
            expect(a, `re-port src/${ext} into packages/web/src/${lib}`).toBe(b);
        });
    }
});
