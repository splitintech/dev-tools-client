# dev-tools-client functional readiness audit

30 December 2026 · Reviewed `main` at [34d98076ff](https://github.com/splitintech/dev-tools-client/commit/34d98076fff5ae848deb5a015f0fa85044e52538).

**Packed browser client verified. Backend ownership sits with the embedding application.**

The npm facade vendors verification dependencies so a React app can import launcher, retry, status and operations views beside another SDK version. It has no API, queue, database or provider credentials.

## User workflows and backend coverage

| Workflow | Evidence at this revision | Remaining boundary |
| --- | --- | --- |
| Install the built artifact | The repository's package test built the isolated facade and checked packed imports. This exercises the distribution layout and peer dependency boundary. | Install the exact artifact in each supported host with its actual React and bundler versions. |
| Show and update a case | Launcher, status and retry exports render and dispatch browser-side events. The host supplies sessions, case state and server decisions. | Exercise a real authenticated host session through refresh, retry and terminal state. This repository cannot certify the host's provider. |

## Verification record

| Check | Entry point | Observed result |
| --- | --- | --- |
| packed | `npm test` | Passed |

GitHub reported **success** on the reviewed commit.

- [check (22)](https://github.com/splitintech/dev-tools-client/actions/runs/51585192476/job/159436763165) — success.
- [check (24)](https://github.com/splitintech/dev-tools-client/actions/runs/51585192476/job/159436763491) — success.

## Distribution and hosted evidence

GitHub listed no published release for this repository at the time of review. The source revision is identified above.

| Exact package checked | Registry response |
| --- | --- |
| [@splitin/dev-tools-client@0.1.0](https://registry.npmjs.org/@splitin%2Fdev-tools-client/0.1.0) | HTTP 404 · version unavailable from the public registry |

The [public engineering page](https://www.splitin.net/engineering/open-internal-tools/dev-tools-client) returned HTTP 200 with Vercel’s `react-request-ssr` response header and a heading in the original HTML. This checks the product page. The workflow results above describe the executable itself.

## Acceptance still open

Capture one authenticated host integration including a retry, server decision and final status. Decide separately whether to publish the checked package version.

## Reviewed source

- [launcher.ts](https://github.com/splitintech/dev-tools-client/blob/34d98076fff5ae848deb5a015f0fa85044e52538/launcher.ts)
- [status.ts](https://github.com/splitintech/dev-tools-client/blob/34d98076fff5ae848deb5a015f0fa85044e52538/status.ts)
- [retry.ts](https://github.com/splitintech/dev-tools-client/blob/34d98076fff5ae848deb5a015f0fa85044e52538/retry.ts)
- [operations.ts](https://github.com/splitintech/dev-tools-client/blob/34d98076fff5ae848deb5a015f0fa85044e52538/operations.ts)
- [scripts/check-packed.mjs](https://github.com/splitintech/dev-tools-client/blob/34d98076fff5ae848deb5a015f0fa85044e52538/scripts/check-packed.mjs)
