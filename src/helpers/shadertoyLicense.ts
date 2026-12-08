/**
 * Shadertoy license and AI-disclosure codes, as offered by the shadertoy.com
 * shader editor (`<select id="license">` / `<select id="aiDisclosure">`).
 * The API exposes them as numeric strings in `info.license` / `info.ai_disclosure`.
 * Shadertoy marks the license field as informational only.
 */

type LicenseEntry = { id: string; name: string; spdx: boolean };

const L = (id: string, name: string, spdx = true): LicenseEntry => ({ id, name, spdx });

export const SHADERTOY_LICENSES: Readonly<Record<number, LicenseEntry>> = {
    // Public domain & minimal
    0: L("0BSD", "BSD Zero-Clause license"),
    1: L("CC0-1.0", "Creative Commons Zero v1.0 Universal"),
    2: L("Unlicense", "The Unlicense"),
    3: L("WTFPL", "Do What The F*ck You Want To Public License"),
    // Simple & permissive
    10: L("MIT", "MIT"),
    11: L("BSD-2-Clause", "BSD 2-clause Simplified license"),
    12: L("BSD-3-Clause", "BSD 3-clause New or Revised license"),
    13: L("BSD-4-Clause", "BSD 4-clause Original or Old license"),
    14: L("BSL-1.0", "Boost Software License 1.0"),
    15: L("PostgreSQL", "PostgreSQL License"),
    16: L("Zlib", "zLib License"),
    17: L("ISC", "ISC"),
    18: L("ECL-2.0", "Educational Community License v2.0"),
    // Permissive with patent terms
    30: L("Apache-2.0", "Apache license 2.0"),
    31: L("BSD-3-Clause-Clear", "BSD 3-clause Clear license"),
    32: L("AFL-3.0", "Academic Free License v3.0"),
    33: L("OSL-3.0", "Open Software License 3.0"),
    // Weak copyleft
    40: L("MPL-2.0", "Mozilla Public License 2.0"),
    41: L("EPL-1.0", "Eclipse Public License 1.0"),
    42: L("EPL-2.0", "Eclipse Public License 2.0"),
    43: L("LGPL-2.1", "GNU Lesser General Public License v2.1"),
    44: L("LGPL-3.0", "GNU Lesser General Public License v3.0"),
    45: L("MS-PL", "Microsoft Public License"),
    46: L("EUPL-1.1", "European Union Public License 1.1"),
    // Strong copyleft
    60: L("GPL", "GNU General Public License family", false),
    61: L("GPL-2.0", "GNU General Public License v2.0"),
    62: L("GPL-3.0", "GNU General Public License v3.0"),
    63: L("AGPL-3.0", "GNU Affero General Public License v3.0"),
    // Content & artwork
    70: L("CC-BY-4.0", "Creative Commons Attribution"),
    71: L("CC-BY-SA-4.0", "Creative Commons Attribution ShareAlike"),
    72: L("CC-BY-ND-4.0", "Creative Commons Attribution NoDerivatives"),
    73: L("CC-BY-NC-4.0", "Creative Commons Attribution Non-Commercial"),
    74: L("CC-BY-NC-SA-4.0", "Creative Commons Attribution Non-Commercial ShareAlike"),
    75: L("CC-BY-NC-ND-4.0", "Creative Commons Attribution Non-Commercial NoDerivatives"),
    76: L("Artistic-2.0", "Artistic license 2.0"),
    // Non-AI licenses (not SPDX identifiers)
    80: L("NON-AI-MIT", "MIT with restrictions on AI use", false),
    81: L("NON-AI-APACHE2", "Apache 2.0 style license with restrictions on AI use", false),
    82: L("NON-AI-BSD1", "1-Clause BSD style license with restrictions on AI use", false),
    83: L("NON-AI-BSD2", "2-Clause BSD style license with restrictions on AI use", false),
    84: L("NON-AI-BSD3", "3-Clause BSD style license with restrictions on AI use", false),
    85: L("NON-AI-UPL", "UPL style license with restrictions on AI use", false),
    86: L("NON-AI-ISC", "ISC style license with restrictions on AI use", false),
    87: L("NON-AI-CC0", "CC0 style license with restrictions on AI use", false),
    88: L("NON-AI-MPL-2.0", "MPL-2.0 style license with restrictions on AI use", false),
    89: L("NON-AI-BSL-1.0", "BSL-1.0 style license with restrictions on AI use", false),
    90: L("NON-AI-UNLICENSE", "Unlicense style license with restrictions on AI use", false),
    91: L("NON-AI-ZLIB", "zlib style license with restrictions on AI use", false),
    // Copyright
    100: L("COPYRIGHT", "Copyright style license", false),
};

export const SHADERTOY_AI_DISCLOSURE: Readonly<Record<number, string>> = {
    0: "No AI",
    1: "AI assisted",
    2: "Mostly AI",
};

const toCode = (v: unknown): number | null => {
    if (v === null || v === undefined || v === "") return null;
    const n = typeof v === "number" ? v : Number(String(v).trim());
    return Number.isInteger(n) ? n : null;
};

export type ShadertoyLicenseInfo = {
    /** Short identifier, e.g. "CC-BY-NC-SA-4.0" */
    id: string;
    /** Display text, e.g. "CC-BY-NC-SA-4.0 (Creative Commons Attribution Non-Commercial ShareAlike)" */
    label: string;
    /** SPDX page for real SPDX identifiers; undefined otherwise */
    url?: string;
};

/** Resolve Shadertoy's numeric license code; null when missing or unknown. */
export function resolveShadertoyLicense(code: unknown): ShadertoyLicenseInfo | null {
    const n = toCode(code);
    const entry = n === null ? undefined : SHADERTOY_LICENSES[n];
    if (!entry) return null;
    return {
        id: entry.id,
        label: entry.name === entry.id ? entry.id : `${entry.id} (${entry.name})`,
        url: entry.spdx ? `https://spdx.org/licenses/${entry.id}.html` : undefined,
    };
}

/** Resolve Shadertoy's numeric AI-disclosure code; null when missing or unknown. */
export function resolveShadertoyAiDisclosure(code: unknown): string | null {
    const n = toCode(code);
    return n === null ? null : SHADERTOY_AI_DISCLOSURE[n] ?? null;
}
