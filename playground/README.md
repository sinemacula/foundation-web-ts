# Playground

The reference application and development harness for [`@sinemacula/foundation-web`](../README.md).

This workspace is a complete Vue 3 SPA built on the kernel. It serves as:

- The reference consumer. It depends on the kernel through the real package name and exports map, so every
  import specifier here is what an external consumer writes.
- The integration harness. The Playwright suite (`e2e/` at the repository root) and the size-limit budgets
  run against it, exercising the kernel through a real boot sequence, router and production build.
- The development surface served by `npm run dev` at the repository root.

The package is private and never published.

## Running it

All scripts run from the repository root; `dev`, `build`, `preview` and `size` proxy to this workspace.

| Script (repo root) | Purpose                                                |
|--------------------|--------------------------------------------------------|
| `npm run dev`      | Vite dev server for this app                           |
| `npm run build`    | Production build and error pages to `playground/dist/` |
| `npm run preview`  | Serve the production build locally                     |
| `npm run test:e2e` | Playwright end-to-end suite against this app           |
| `npm run size`     | Gzip budgets: first paint, login route, whole build    |

The root `typecheck`, `test`, `test:coverage`, `test:mutation`, `check` and `deadcode` scripts cover this
workspace's source alongside the kernel's.

```bash
nvm use                              # Node 24
npm install                          # from the repo root
cp playground/.env.example playground/.env
npm run dev
```

## How it consumes the kernel

`package.json` declares `"@sinemacula/foundation-web": "file:.."`. npm links the repository root as a real
dependency, and `vite.config.ts` maps each kernel subpath export to its source file, so imports
here are what a consuming app writes and need no package build:

```ts
import { createFoundationWebApp } from '@sinemacula/foundation-web/app/create-foundation-web-app';
```

There are no barrel files - every kernel import is a subpath. The `@/*` alias resolves to this app's own
`src/` only (`vite.config.ts`).

## Layout

```text
index.html                  Vite entry document
public/                     Static assets copied verbatim into the artifact
scripts/
  generate-error-pages.mjs  Writes static HTTP error pages to dist/errors/ after each build
  generate-runtime-env.mjs  Renders runtime-env.json at deploy time
src/
  main.ts                   Entry point - boots the app with the build's env and mounts it, or renders the failure
  boot.ts                   Composition root - one createFoundationWebApp call - and the boot failure notice
  App.vue                   Application root: router outlet, progress, error panel, notification hosts
  assets/                   Global styles (theme tokens + app layer)
  config/                   Laravel-style typed configuration definitions
  composables/              App-level composables (the fatal error boundary)
  errors/                   The application's own error type
  services/                 App-typed wrappers over the kernel service accessors: config(), api(), ...
  modules/                  Feature modules: routes + views + stores + services + locales
  layouts/                  Page chrome
  locales/                  Shared translations (lazy-loaded)
  components/               App-level hosts and switchers (toasts, confirm, progress, locale, theme), ui/ primitives
  forms/                    Zod-to-vee-validate schema adapter and server-error mapping
  test-support/             Unit-test fakes and seams: HTTP client, network guard, session-context installer
```

For what lives in the kernel itself, see the [root README](../README.md).

## Boot sequence

`src/boot.ts` is the whole composition root: one `createFoundationWebApp` call, which `src/main.ts` makes with the
build's `import.meta.env` before `app.start('#app')`. The phase sequence is kernel-owned and documented in the
[root README](../README.md#bootstrapping-an-application); this app supplies only its own inputs:

- Configuration: `createWebEnvironment` over the fetched `/runtime-env.json`. In development, `VITE_*`
  variables are chained behind the runtime document as a fallback; in production the document must contain
  every key in `REQUIRED_RUNTIME_KEYS` (`src/config/runtime.ts`) or boot throws a `ConfigurationError`.
  `defineConfiguration` (`src/config/*`) shapes the frozen tree read back through `config()`.
- Modules: `[createSessionModule(), ...modules]`, the kernel session module with every default ahead of the
  explicit module list in `src/modules/index.ts`.
- Locales: the shared loaders and datetime/number formats from `src/locales/`.
- Application copy: the two toast keys the kernel never defaults, `common.states.error` for unexpected HTTP
  failures and `common.updates.available` for the update monitor.

A failed boot renders a static message into the mount node instead of mounting, with the reference the failure was
reported under when there is one, and the error's message only in development. `src/boot.test.ts` drives the same
composition through the kernel's platform seams (fake fetch, memory storage, memory history) to pin what is app-specific
about it; the phase machinery is covered by the kernel's own suite.

## Configuration (runtime, not build time)

Deployed artifacts are environment-agnostic. The app fetches `/runtime-env.json` before mounting; the deploy
pipeline renders that file per environment (`scripts/generate-runtime-env.mjs`) and uploads it next to the
artifact with `Cache-Control: no-store`. Locally, Vite's `.env` (`VITE_*`, see `.env.example`) fills the same
keys through the environment chain. Application code never reads either directly - it reads `config()`:

```ts
import { config, configValue } from '@/services/config';

config().app.urls.api;       // fully typed
configValue('app.urls.api'); // dot-notation, for dynamic access
```

Only the keys allow-listed in `generate-runtime-env.mjs` (or named in `RUNTIME_ENV_KEYS`) are exposed.
`APP_VERSION` must change on every release (derive it from the commit), because the update monitor diffs it
to detect new deployments; a constant value silently disables update detection.

## Adding a feature module

1. Create `src/modules/<name>/` with `module.ts`, `routes.ts`, `route-names.ts`, and `views/`.
2. Declare middleware on routes via `meta.middleware` (`authenticated()`, `guestOnly()`, `authorize(...)`).
3. Add translations under `locales/` and register their loaders in `module.ts` - messages are namespaced
   under the module name automatically.
4. Register the module in `src/modules/index.ts`, the only registration step. Declaration order is the
   effective order, except that the module marked `fallback: true` (the errors module, which owns the
   catch-all route) is always ordered last by the registry.
5. Modules that need more than routes and translations declare it on the definition: `guards` for global
   navigation middleware, `stores` for eagerly-instantiated pinia stores, `register` to contribute HTTP
   machinery, `boot` for runtime effects with a teardown. See the module contract in the
   [root README](../README.md#modules).
6. Cross-module imports go through a module's public surface (`<module>/index.ts`), never into its internals.

## What is demo material

The `auth` module is the reference login flow: the login view, form composable and locale copy over the kernel
session module, whose store and guards it re-exports through `auth/index.ts` as `useAuthStore`,
`authenticated` and `authorize`. The `errors` module is the reference forbidden and not-found handling, owning
the application catch-all through its `fallback` marker. The `dashboard` and `users` modules are demonstration
content (an authenticated landing view and a query-backed list) that give the end-to-end suite realistic pages
to exercise. A real application would adapt `auth` and `errors` and replace the rest.

## End-to-end tests

`e2e/` at the repository root drives this app with Playwright (`npm run test:e2e`). Locally the suite runs
against the Vite dev server; in CI it runs against a production build served by `vite preview` with a rendered
`runtime-env.json`, so it exercises the same artifact that ships. The API is never assumed to exist: specs
stub the network at the browser boundary (`e2e/support/api-mock.ts`).

## Size budgets

Budgets are defined in this workspace's `.size-limit.mjs` and measured over the built output, so run
`npm run build` before `npm run size`. The first-paint set is read from the built `index.html`:

| Budget                 | Limit  |
|------------------------|--------|
| first-paint js (gzip)  | 100 KB |
| first-paint css (gzip) | 3 KB   |
| login route js (gzip)  | 40 KB  |
| application js (gzip)  | 150 KB |
| application css (gzip) | 6 KB   |

## Deployment

Guidance for applications built on the framework; the playground itself is not deployed anywhere.

`npm run build` produces a static, environment-agnostic artifact in `dist/` that is promoted unchanged
between environments - for example S3 behind CloudFront. Requirements on the distribution:

- SPA fallback: 403/404 rewritten to `/index.html` (history-mode routing).
- `/runtime-env.json` and `index.html` served with no caching; hashed `/assets/*` cached immutable.

Per environment, the pipeline renders and uploads the runtime document next to the artifact:

```bash
npm run build
APP_VERSION=$(git rev-parse --short HEAD) \
  node scripts/generate-runtime-env.mjs > runtime-env.json
aws s3 cp runtime-env.json "s3://${BUCKET}/runtime-env.json" --cache-control no-store
```

Source maps are disabled (`build.sourcemap: false`): even a hidden map writes readable source into the promoted
artifact, so they stay off until an error reporter both uploads and strips them. The build pins Vite's
`baseline-widely-available` target (Chrome 111, Edge 111, Firefox 114, Safari 16.4, iOS 16.4) and otherwise
keeps Vite 8's defaults. Do not add `manualChunks`: Rolldown deprecates it in favour of `output.codeSplitting`
and rejects its object form.
