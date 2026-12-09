// Emit CommonJS-flavoured declarations next to the ESM ones: dist/types/**/*.d.ts -> *.d.cts.
// Under "type": "module" a .d.ts is ESM-typed, so `require('shaderamp')` consumers would get
// types that only work via dynamic import (publint / arethetypeswrong "masquerading as ESM").
// Relative specifiers get explicit extensions: `.js` in the ESM .d.ts (required by
// moduleResolution node16/nodenext) and `.cjs` in the .d.cts copies, which TypeScript maps
// back to the matching declaration file.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const typesDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist', 'types');

const walk = (dir) =>
    readdirSync(dir).flatMap((name) => {
        const p = path.join(dir, name);
        return statSync(p).isDirectory() ? walk(p) : p.endsWith('.d.ts') ? [p] : [];
    });

const withExt = (file, source, ext) =>
    source.replace(/((?:from|import\()\s*)(['"])(\.{1,2}\/[^'"]+?)(?:\.js)?\2/g, (match, lead, quote, spec) => {
        if (!existsSync(path.join(path.dirname(file), `${spec}.d.ts`))) {
            throw new Error(`cts-types: ${path.relative(typesDir, file)} imports '${spec}', which is not a file`);
        }
        return `${lead}${quote}${spec}${ext}${quote}`;
    });

let count = 0;
for (const file of walk(typesDir)) {
    const source = readFileSync(file, 'utf8');
    writeFileSync(file, withExt(file, source, '.js'));
    writeFileSync(file.replace(/\.d\.ts$/, '.d.cts'), withExt(file, source, '.cjs'));
    count++;
}
console.log(`cts-types: wrote ${count} .d.cts files`);
