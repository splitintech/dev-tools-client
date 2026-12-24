# Dev Tools Client

**Add verification screens to a React app that already depends on another SDK version.**

![Secure business verification dialog showing a pending review and Check status control](docs/screenshots/overview.png)

*The launcher imported through this package in a small React host with a synthetic review state.*

[Local checks](#develop-and-validate) · [Bundled packages](#dependency-provenance) · [Verification SDK](https://github.com/splitintech/chan-ka-kui)

## Choose an import

The package gives your browser build an isolated set of verification components. Import the subpath you need and load the stylesheet once. Your server continues to own the session and the decision.

| Subpath | Use it for |
| --- | --- |
| `/launcher` | Present a check and react to close, resume or refresh events. |
| `/status` and `/retry` | Explain a pending result and offer another attempt where allowed. |
| `/operations` | Build an operator screen backed by your authorized service. |
| `/web` and `/sdk` | Use the browser controller and shared verification contracts. |
| `/styles.css` | Include the component styles in your application bundle. |

## First integration

1. Follow the validation steps below and install the local tarball in a disposable React 18 or 19 application. Use a bundler that handles TypeScript dependencies.
2. Import `VerificationLauncher` from `@splitin/dev-tools-client/launcher`. Pass a session from your host and implement the open, session-change and status-refresh callbacks.
3. Try a pending review first. Close the panel, open it again and check whether refresh reads the latest state. Do the same for an interrupted attempt.
4. Check for duplicate React runtimes if hooks fail. If an import cannot resolve, check the exact subpath and make sure the local tarball includes the bundled packages.

### Package layout

Canonical home of `@splitin/dev-tools-client`, an isolated browser export facade for the [Verification SDK](https://github.com/splitintech/chan-ka-kui). It contains re-exports, not copied implementations. Eleven bundled SDK packages preserve isolation for host applications that use a different SDK major under the same package names.

## Develop and validate

```sh
git clone https://github.com/splitintech/dev-tools-client.git
cd dev-tools-client
npm ci
npm test
python3 scripts/check-migration.py --snapshot
npm pack
```

React and React DOM 18 or 19 are host peer dependencies. Install them in the consuming application.

The public entrypoints remain TypeScript source intended for a TypeScript-aware browser bundler. There is no root export. Use `/web`, `/sdk`, `/launcher`, `/status`, `/retry`, `/operations`, and `/styles.css`.

```ts
import * as verification from '@splitin/dev-tools-client/web';
import '@splitin/dev-tools-client/styles.css';
```

`npm test` packs the actual package, checks all eleven bundled dependencies, installs it offline into a fresh consumer with locked host React fixtures, and bundles every public entrypoint for the browser while rejecting server-package leakage.

## Dependency provenance

The checked-in `vendor/*.tgz` archives and their original bytes are retained from the hub snapshot. Their hashes are recorded in [source-files.json](docs/migration/source-files.json). The SDK now develops in its own repository; regenerate these artifacts only as a deliberate, tested SDK upgrade. Preserve bundled dependency isolation and package names. The migration does not publish npm or replace SplitIn's existing vendor artifact.

See [migration provenance](docs/migration.md), [contributing](CONTRIBUTING.md), and the [MIT license](LICENSE).
