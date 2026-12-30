# Dev Tools Client

**Add verification screens to a React app that already depends on another SDK version.**

![Secure business verification dialog showing a pending review and Check status control](docs/screenshots/overview.png)

*The launcher imported through this package in a small React host with a synthetic review state.*

[Local checks](#develop-and-validate) · [Bundled packages](#dependency-provenance) · [Verification SDK](https://github.com/splitintech/chan-ka-kui)

## Choose an import

Load the stylesheet once in your browser entrypoint. React and React DOM 18 or 19 are host peer dependencies. The entrypoints are TypeScript for a TypeScript-aware browser bundler.

| Subpath | Bundled module | Host responsibility |
| --- | --- | --- |
| `/launcher` | `@splitin/verification-react/launcher` | Provide the current envelope and implement open, refresh, session update, and any enabled action callbacks. |
| `/status` | `@splitin/verification-react/status` | Pass the latest server-issued envelope. |
| `/retry` | `@splitin/verification-react/retry` | Set availability from the envelope, track pending requests and call the authorized retry endpoint. |
| `/operations` | `@splitin/verification-react/operations` | Pass an operator-authorized client for its reads and mutations. |
| `/web` | `@splitin/verification-web` | Supply browser controller callbacks and launcher plugins when used. |
| `/sdk` | `@splitin/verification-adapter-sdk` | Use the facade's contracts for envelopes crossing this UI boundary. |
| `/styles.css` | `@splitin/verification-react/styles.css` | Import once so launcher and status component styles reach the browser. |

```ts
import { VerificationLauncher } from '@splitin/dev-tools-client/launcher';
import '@splitin/dev-tools-client/styles.css';
```

The host establishes the signed-in session, authorizes every case read and retry, and returns the complete status envelope. Pass that envelope as `session`, replace it in `onSessionChange`, and make `onStatusRefresh` read fresh server state. Clear the displayed envelope and prompt for sign-in when the service returns 401. The fixture uses a server-issued case ID, returns a generic 404 when the case is unavailable to the current account, and sends an `Idempotency-Key` with each retry. The server checks `canRetry` and applies a retry once per key. A fresh retry against a terminal case returns 409. See the [fixture host](scripts/fixtures/host.mjs) and [consumer](scripts/fixtures/consumer/app.tsx) for the complete request and callback sequence.

## Install from reviewed source

Set `DEV_TOOLS_REVIEWED_COMMIT` to the reviewed commit SHA. Build the package and retain the resulting tarball with the commit SHA and integrity printed by `npm pack --json`.

```sh
git clone https://github.com/splitintech/dev-tools-client.git
cd dev-tools-client
git checkout --detach "$DEV_TOOLS_REVIEWED_COMMIT"
npm ci
npx --no-install playwright install chromium
npm test
python3 scripts/check-migration.py
npm pack --json
```

In a clean disposable host, install the tarball and provide a matching React and React DOM version. Install your host SDK as a separate dependency.

```sh
npm install --strict-peer-deps --save-exact react@18.3.1 react-dom@18.3.1 \
  @splitin/verification-adapter-sdk@0.1.0-beta.0 /absolute/path/to/splitin-dev-tools-client-0.1.0.tgz
npm ls --all
```

`npm test` uses a fresh consumer for each React version. It installs the packed artifact and a genuine same-name SDK via normal npm peer resolution, builds all seven public subpaths, and runs the authenticated Chromium journey in both esbuild and Vite. The browser check covers computed styles, refresh, retry across tabs, terminal state after reload, case expiry, reauthentication and cross-account access denial. The default matrix uses React 18.3.1 and 19.2.8, esbuild 0.27.2, Vite 7.3.8 and host SDK 0.1.0-beta.0. To repeat the matrix with a different host SDK, set `DEV_TOOLS_HOST_SDK_TARBALL` to its local tarball. Set `DEV_TOOLS_CHROMIUM_PATH` to use an installed Chromium executable.

## Dependency provenance

The checked-in `vendor/*.tgz` archives retain the original bytes and hashes in [source-files.json](docs/migration/source-files.json). The lockfile resolves all eleven bundled SDK packages to those archives. The packed manifest declares their exact package versions so npm can validate an installed bundle alongside the host SDK. Keep the client tarball and vendored dependencies paired for rollback. Regenerate both only as a deliberate, tested SDK upgrade.

The reviewed Git revision and locally packed artifact are the supported distribution channel. The exact public npm registry version and qualified host configurations are recorded in the [readiness plan](docs/plans/2026-12-30-functional-readiness-implementation.md).

See [migration provenance](docs/migration.md), [contributing](CONTRIBUTING.md), and the [MIT license](LICENSE).
