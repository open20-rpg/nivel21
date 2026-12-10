# Nivel21

Browser extension (MV3, TypeScript + esbuild) that adds tools to [Nivel20](https://nivel20.com) tables. Part of [Open20](https://open20.app).

**Golden rule: keep it simple.** No layers on top of layers. Dead code is deleted.

## Architecture: adapter → SDK → features

- `src/adapters/nivel20/` — the only code that knows Nivel20. Implements `VttAdapter` (`src/sdk/adapter.ts`), one file per area. Methods not done yet are `notYet("area.method")` and throw `NotImplementedError`.
  - Use Nivel20's extensions API whenever it can do the job. Every method declares how it's implemented (`src/sdk/implementation.ts`): `api(uses, fn)`, `page(uses, fn)` (DOM, globals), `patch(uses, fn)` (wraps a Nivel20 function), `local(fn)` or `notYet(name)`, with what of Nivel20 it uses. The debug panel's _Adapter_ tab lists it (and copies a report of what the extensions API could cover); the contract test fails if a method doesn't declare it.
- `src/sdk/` — generic. Builds each feature's `api` (`api.ts`): isolates callbacks, prefixes ids, undoes everything when the feature stops.
- `src/features/` — `defineFeature({ id, settings, start(api) })`, listed in `src/features/index.ts`. They only use `api`.

The adapter never gives a feature what the user can't see.

## Commands

- `npm run build` / `npm run dev`
- `npm run reload` — reloads the extension and the Nivel20 tabs in the browser with CDP on :9333 (never restart the browser)
- `npm run check` — tsc + Prettier
- `npm test` — Vitest (includes the adapter contract test)

Debug panel, hidden unless debug mode is on (`O20.debug()` in the console turns it on in that browser and adds Nivel21 menu › Debug and Ctrl+Shift+D; `O20.debug(false)` turns it off): every call feature → SDK → adapter → VTT and the events back, call counters, Nivel20's integrity checks and the features' state. Nothing is logged to the console.

## Git

- Never work on `main`: every push to `main` publishes a version (`.github/workflows/release.yml`, with the shared [open20-release](https://github.com/open20-rpg/open20-release) actions): tag and GitHub Release, the Discord announcement, the zip uploaded to the Chrome Web Store and Firefox Add-ons. When each store publishes it, an external watcher runs `store-status.yml`, which reacts on Discord with the store's emoji. Never change the version, tags or releases by hand.
- [Conventional Commits](https://www.conventionalcommits.org): `feat`, `fix`, `perf` release; the rest don't. User-facing subjects in Spanish.
