# Known issues

What is known not to work, or not to be guaranteed, in the current tree, and every verification
failure seen since `check:all` existed, with what caused it and what was done. The README's
[Known limitations](../README.md#known-limitations) list the product's limits; this page keeps the
verification history and the tooling's limits visible. Run folders named here are kept under
`.run/check-all/<run id>/` on the machine that ran them (ignored by Git).

## Open issues

### Verification tooling (`check:all`, M6 Phase 1)

- **Only recorded applications are stopped.** When the `check:all` worker does not complete, the
  supervisor stops this run's four reviewer applications, each confirmed by its record, its token,
  as the only listener on its port and by its identity. It stops nothing else. Short-lived
  children of the worker (vitest, npm, the build, Chrome for the UI checks and benchmarks, the tests
  of failure detection's copies) are listed, never signalled: the supervisor names every process
  whose command line mentions the run's folder, its failure-detection copies or the UI benchmark's
  browser profile, with how to stop it by hand, and never reports child-process clean-up as
  complete.
- **Platform behaviour is not a guarantee.** On Windows, Node.js 22.21.0 was seen to end a child
  that is not detached, and that child's own child, when the parent ended by an uncaught exception
  (one experiment, on one machine). Nothing relies on it. On Linux and macOS such a child can outlive
  the worker; it is then listed as above.
- **A supervisor that is itself killed cleans up nothing.** The applications' records stay in the
  run's folder, so `npm run app:stop` with `TRADE_BLOTTER_RUN_DIR` set to the pair's folder still
  stops them after checking their tokens.
- **Failure detection's copies from a run that did not complete are kept.** A copy
  (`server/.test-build-check-<run>-<check>` or `client/.test-build-check-<run>-<check>`) may still be in use when the worker ends, so the
  supervisor names the run's copies and deletes none; another run's are never touched. Remove them
  by hand once nothing uses them.
- **Client failure detection uses the frontend's unit tests, not the browser.** The six client
  checks (M6 Phase 2) are detected by Vitest and jsdom tests with the real stores and a scripted
  API, after `vue-tsc` type-checks the changed copy. A defect that only layout, real input or the
  real API would reveal is caught by `check:ui` in `check:all`, which runs on the working source,
  not on mutated copies.
- **Ctrl+C and SIGTERM are tested through a stand-in signal source**, not a real console: Windows
  cannot send Ctrl+C to one process, and the tests' own process must not receive it.
- **Node.js 22.13.0 to 22.17.x can pass the version gate and still fail to run the TypeScript tools.**
  The supported range is `>=22.13.0 <23`, and `review:01` reports PASS for every 22.x release in
  that range. The npm commands run `.ts` sources directly (`node --import … server/scripts/review.ts`).
  Node enables type stripping by default from 22.18.0; 22.13 through 22.17 need
  `--experimental-strip-types`. The verified runtimes, 22.21.0 and 22.23.5, are not affected.

### Application

The product's limits are in the README's [Known limitations](../README.md#known-limitations):
among them, there is no authentication (the actors are labels the server assigns), a booking cannot
give an execution time, Pending exposure is not shown by default, filtered counts are not faster,
`GET /trades` returns every matching logical trade at once, and the two dependency advisories are not assessed.

- **Notional sort is in memory.** Sorting Trade History or Trade Details by Notional reads every
  matching trade and sorts them in memory, because notional is quantity × price and is not a
  stored column. No migration was added. In `check:all` run `20261220T020616.163Z-2e91f7` on
  25,000 trades, a Notional page took 814–889 ms and `GET /trades` sorted by Notional 1450 ms
  ascending and 1593 ms descending.

## Verification failures and their resolutions

Every `check:all` run that did not pass, in order. No failed run's evidence was removed or
overwritten, and no failure was retried without a specific correction.

| Run | Milestone | What failed | Cause | Resolution |
| --- | --- | --- | --- | --- |
| `20261120T185222.175Z-1e7ad1` | M0 | `eslint-config.test.ts`, 5 s timeout (`review:05`) | The ESLint-ignore test ran past Vitest's default limit once | The server tests passed in the next run (`20261120T185832.606Z-0b344d`) |
| `20261120T185832.606Z-0b344d` | M0 | Documentation consistency | The Performance section did not name the application source fingerprint it was measured on | The fingerprint was added; `check:docs` compares it with the current source |
| `20261120T221728.906Z-a65767` | M3 | `trade-data.test.ts` (clearing: booking-sequence record 1000 where 500 was expected); the UI benchmark | The test's expected sequence record did not match what clearing kept; the benchmark failed once opening Chrome's `DevToolsActivePort` file (`EBUSY`) while another test run used the machine | Corrected before the next run (`20261120T222548.536Z-b8caaf`), where both passed; the `EBUSY` failure is intermittent and not ruled out |
| `20261120T232631.269Z-5cd9e3` | M4 | Four `docs-check.test.ts` tests | Their fixtures listed the routes before M4's `POST /trades/{id}/cancellation` | Fixtures updated for the new route |
| `20261120T234553.962Z-c96300` | M4 | `perf-api.test.ts` process-probe test, 5 s timeout | A PowerShell port probe slower than the default test timeout | The probe uses `netstat`; that one test allows 20 s |
| `20261121T004638.158Z-671c9a` | M4 | `test-isolation.test.ts` | `perf-api.test.ts` imported `node:child_process` directly | It goes through the isolating helper |
| `20261121T052103.723Z-1d7ea2` | M5 | The UI benchmark; the run itself | `perf-ui.ts` looked for Trade History's sort headers at their pre-M5 positions; a CDP request nothing awaited was rejected when Chrome's connection closed, and the unhandled rejection ended `check:all` with no summary and the four reviewer applications running | They were stopped by their tokens; header positions corrected |
| `20261121T053052.700Z-2d2689` | M5 | As above | As above | As above; M5 then passed (`20261121T132704.604Z-f85d41`) |
| `20261121T135702.791Z-877964` | M6 | A new `check-all-failures.test.ts` test | It checked a process by its bare id after a token-confirmed stop (`EPERM` while the process ended) | The test checks by token (`processStatus`) |
| `20261121T144350.160Z-af960e` | M6 | Failure detection's control for `audit-update-recorded-as-update` | `trade-audit.test.ts`'s trigger test exceeded 5 s in the unmodified copy: the first server composition in a process loads 241 CommonJS modules synchronously, and the machine's file access was slow at the time (imports 18.7 s instead of 1.3 s) | That test alone allows 15 s; its assertions and every other limit are unchanged |
| (no run folder) | M6 | `npm run check:all` exited at once with code 13, "unsettled top-level await" | Launcher import cycle: `check-all.ts`'s `main` imported the supervisor, which imports `check-all.ts` while it was still being evaluated, so each waited for the other | The entry point is `check-all-main.ts`, which nothing imports; `check-all.ts` starts nothing; `check-all-main.test.ts` runs the real entry point and npm in processes of their own |
| `20261121T185909.262Z-f3f411` | M6 | `test-isolation.test.ts`; the npm launcher test, 5 s timeout | The new supervisor and launcher tests and the stand-in worker imported `node:child_process` directly; npm starting under the full suite took over 5 s | Process creation goes through `test/support/child-process.ts` (new `finished`, `runCommand`, `npmCommand`, `startDetachedNode`), with no new exception to the isolation rule; the launcher tests allow 60 s each |
| `20261219T233132.649Z-35702d` | M5 UI Usability | `check-all-supervisor.test.ts` (process 12232 expected stopped or reused, reported unverified); failure detection's control for `exact-symbol-match` | After a token-confirmed stop, `processStatuses` used `commandLinesOf`, which drops an empty or unreadable command line and reports unverified even when the occupying process is not Node; `waitForExit` / `identify` already treat a non-Node occupant as reused. The exact-symbol control's first `beforeEach` `createTestServer` timed out at 10 s on a cold copy (10,084 ms; later hooks 200–1,300 ms) | `processStatuses` now uses `describeProcesses` and `statusOfListedProcess`, matching `identify`: a living non-Node process with an unreadable command line is reused. The API test hooks in `symbol-match.test.ts` and `api/lifecycle.test.ts` allow 30 s. Isolated reruns passed; the later `check:all` runs (`20261220T004857.538Z-d7c9b6` and `20261220T020616.163Z-2e91f7`) passed |

Earlier intermittent failure, outside these runs: on 2026-11-20, on Node.js 22.23.1, a reviewer
test's clean-up failed with `kill EPERM` after its own checks had passed; the clean-up was replaced
by confirmed termination and it has not recurred.

`npm run verify` on Node.js 22.23.5 after the M5 UI Usability `check:all` also failed once, on
2026-12-20, outside `check:all`: six server tests timed out or hit `EBUSY` removing a supervisor
test folder (`migrate-command.test.ts`, three `perf-api.test.ts` process probes, one
`perf-ui.test.ts` test, one `check-all-supervisor.test.ts` test). The process-probe log showed
`netstat` taking 14.8 s; the same four files then passed in isolation (66 passed, 1 skipped) in
244 s. The assertions were not changed. A later `npm run verify` on Node.js 22.23.5 passed
(2,357 server tests passed, 1 skipped, and 493 frontend tests).
