# dev-tools-client implementation and acceptance plan

30 December 2026 · Proposed work · [Functional readiness audit](https://github.com/splitintech/dev-tools-client/blob/c3542137357660a8a9885c7522118d76faeb3090/docs/audits/2026-12-30-functional-readiness.md) · [Planning baseline](https://github.com/splitintech/dev-tools-client/commit/c3542137357660a8a9885c7522118d76faeb3090).

**Starting point.** Packed browser client verified. Backend ownership sits with the embedding application.

**Accountable roles.** The browser package maintainer owns bundling. An integrating host team owns sessions and authoritative case state.

**Prepare before starting.** Use the exact vendored SDK artifacts expected by the package and a fixture host that can also depend on another supported SDK version. Prepare two scoped host sessions and an expiring test case.

## Remaining audit items

| Audited workflow | Open work recorded in the audit | Steps |
| --- | --- | --- |
| Install the built artifact | Install the exact artifact in each supported host with its actual React and bundler versions. | 1, 3, 4 |
| Show and update a case | Exercise a real authenticated host session through refresh, retry and terminal state. This repository cannot certify the host's provider. | 2, 3, 4 |

The public version queries returned [@splitin/dev-tools-client@0.1.0](https://registry.npmjs.org/@splitin%2Fdev-tools-client/0.1.0) (HTTP 404). The release steps below use those results as the starting point.

## Implementation sequence

### 1. Inventory the public imports

Trace launcher, operations, retry, status and stylesheet entry points to their vendored artifacts and peer requirements. Record which host supplies session, refresh callback and server result.

**Acceptance.** A small host can install the packed facade and independently resolve its other SDK version without duplicate context or missing styles.

### 2. Exercise the authenticated host journey

Mount the launcher, open a pending case, refresh it, perform an allowed retry and follow the case to its terminal state. Have a second session request the same case and check that the host enforces ownership.

**Acceptance.** The browser shows the server-issued state after a reload. An expired session requires reauthentication and the second session does not receive another user’s case.

### 3. Correct integration defects at the owning boundary

Reproduce any subpath, styling or event problem in the packed consumer. Fix it in the facade. Route session or decision bugs to the host and include the request/response contract in the integration check.

**Acceptance.** Repeating the host journey with the exact packed artifact succeeds for the supported bundlers and React versions. Repeated retry clicks follow the server decision.

### 4. Close packaging and support

Check the declared npm version against its intended channel. If releasing, publish the verified tarball under the owned scope, then install it with an empty dependency cache. If source remains the channel, document the reviewed install procedure and artifact provenance.

**Acceptance.** The documented path installs on a clean host and the release record names the compatible vendored packages and tested host configurations.

## Verification

- Install the pinned consumer facade and checked-in vendor packages. `npm ci`.
- Exercise the packed-artifact consumer checks. `npm test`.

## Recovery and handoff

Keep the prior facade and its vendored dependencies paired for rollback. Disable the failing retry/launcher path in the host if its authoritative status contract changes.

## Source and test references

- [launcher.ts](https://github.com/splitintech/dev-tools-client/blob/c3542137357660a8a9885c7522118d76faeb3090/launcher.ts)
- [status.ts](https://github.com/splitintech/dev-tools-client/blob/c3542137357660a8a9885c7522118d76faeb3090/status.ts)
- [retry.ts](https://github.com/splitintech/dev-tools-client/blob/c3542137357660a8a9885c7522118d76faeb3090/retry.ts)
- [operations.ts](https://github.com/splitintech/dev-tools-client/blob/c3542137357660a8a9885c7522118d76faeb3090/operations.ts)
- [scripts/check-packed.mjs](https://github.com/splitintech/dev-tools-client/blob/c3542137357660a8a9885c7522118d76faeb3090/scripts/check-packed.mjs)
