# Releasing `shaderamp` to npm

Releases are published by hand. The library has its own version (semver, starting at
0.1.0), independent of the browser extension's version.

## One-time setup

1. Create an npm account at <https://www.npmjs.com/signup> and turn on two-factor
   authentication (Account → Two-Factor Authentication, "Authorization and publishing").
2. Log in on the machine you publish from: `npm login`. Check it with `npm whoami`.

## Each release

1. **Build the extension first** (from the repository root): `npm run build`.
   `scripts/copy-assets.mjs` copies the shaders and images out of the extension's
   `dist/`, so the package's `assets/` comes from that build.
2. **Bump the version** in `packages/web/package.json`, e.g. `npm version patch --no-git-tag-version`.
   The version is baked into the default asset URL
   (`https://cdn.jsdelivr.net/npm/shaderamp@<version>/assets/`), so every release serves
   its own assets.
3. **Check the package** (from `packages/web`):
   ```bash
   npm publish --dry-run          # runs prepublishOnly: typecheck, tests, build
   npx publint
   npx @arethetypeswrong/cli --pack .
   ```
   Look at the file list: expect `dist/` (ES + CJS bundles, `.d.ts` + `.d.cts`), `assets/`
   (shaders, images, `SHADER_LICENSES.md`), `README.md` and `LICENSE`, about 8 MB packed.
4. **Publish**: `npm publish` (asks for the 2FA code). `publishConfig.access` is `public`.
5. **Tag the commit** (optional): `git tag shaderamp-v<version> && git push origin shaderamp-v<version>`.
   Don't use a plain `v*.*.*` tag: that pattern triggers the extension's Chrome Web Store
   upload workflow (`.github/workflows/main.yml`).

## After publishing

- `npm view shaderamp version` shows the new version.
- `https://cdn.jsdelivr.net/npm/shaderamp@<version>/assets/shaders/list.json` loads. This is
  the default `assetBaseUrl`; jsDelivr can take a few minutes to see a new version.
- In an empty folder, `npm i shaderamp three` and import it from a Vite page.

## Fixing a bad release

`npm unpublish shaderamp@<version>` only works within 72 hours and the version number
can never be reused. Usually it's better to publish a fixed patch release and run
`npm deprecate shaderamp@<bad-version> "<reason>"`.
