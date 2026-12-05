---
class: archive
category: specification
affiliations:
created: 2026-12-04
modified:
context:
  - "[[00 Index]]"
  - "[[01 Scope and Principles]]"
  - "[[02 Lifecycle and Readiness]]"
  - "[[03 Databases and Ownership]]"
  - "[[04 API]]"
  - "[[05 Reading and Writing]]"
  - "[[06 Device Copies and Pulling]]"
  - "[[07 Versions and Conflicts]]"
  - "[[08 Storage and Durability]]"
  - "[[09 Consumer Guidelines]]"
  - "[[10 Export and Outside Tools]]"
  - "[[12 Tests]]"
  - "[[13 Documentation]]"
  - "[[14 Spike and Prototype Findings]]"
  - "[[15 Feature Map]]"
  - "[[Appendix - Open Items]]"
tags:
  - reliquary-spec
---

## Contents

```toc
```

## Structure

Follows the template's Code Style Guide. `main.ts` holds lifecycle only and `src/runtime.ts` is the one place that registers and wires. Every exported type, including the API in [[reliquary-06-api|section 6]], is in `src/types.ts`, or in `src/types/` with a barrel if it grows. One class per file.

The files themselves are listed in [[reliquary-17-source-map|section 17]].

Each feature has a model (pure functions and types, no `obsidian` import, no I/O), a controller (subscriptions and actions, with the app, vault, clock and timers injected) and, where it touches Obsidian, an adapter in `src/obsidian/`.

| Feature | Model | Controller | Adapter (`src/obsidian/`) |
| --- | --- | --- | --- |
| Engine | Query guard, statement checks | Loads `sql.js` lazily, opens and exports databases | none. The engine is a dependency |
| Placement | Name check, paths under `.reliquary/`, device file names, `detectFormat` | Registry read, write and rebuild, leftover `.tmp` recovery, the corrupt-file rule | Vault file adapter: write, remove, rename, list. Device id in local storage |
| Durability | Write state: debounce, timeout, retry | One queue per database, with an injected clock. Flush and quit handling | Quit tasks, visibility change |
| Versions | Key text, canonical form, hashing, version vectors, which version is shown | Triggers, conflicts, resolve | none |
| Pull | Comparing and merging version lists | Applies each device file in a transaction, change detection | File size and modification time |
| Migrations | Planning which migrations run | Runs them, re-derives labels, recreates views | none |
| Readiness | `status` | `whenReady`, engine load, the ready event | Event emission |
| API | none | `createApiV1` over the shared core | Registers `api` on the plugin |

Pure logic has no Obsidian import, so the prototype's tests port to the model layer with little change.

## Source Map

Where each piece of Reliquary lives in the repository. It follows the template's Code Style Guide: `main.ts` holds lifecycle only, `src/runtime.ts` is the one wiring point, every exported type is in `src/types.ts`, one class per file. The map extends the table in [[reliquary-13-structure|section 13]], which groups the same pieces by feature.

**Naming.** A module that exports a class is PascalCase (`EngineLoader.ts`, `WriteQueue.ts`). Every other module is kebab-case (`write-state.ts`, `model.ts`). Models import nothing from `obsidian` and do no I/O. Controllers take the vault, clock and timers as injected dependencies. Adapters are the only files under `src/obsidian/`.

**Status** is as of the engine and build stubs. File names for pieces not yet written are proposals, and the build session may change them and report back.

### Map

```
reliquary/
├── main.ts                          lifecycle only
├── manifest.json
├── package.json
├── esbuild.config.js                plugins, licence banner, non-zero exit on Node require
├── build/
│   ├── node-stubs.js                inline sql.js, node:fs and node:crypto stubs
│   ├── licences.js                  licence banner for bundled packages
│   ├── verify-bundle.js             fails the build if main.js requires a Node module
│   └── check-engine.js              runs the bundled engine with no Node present
├── docs/
│   ├── Code Style Guide.md
│   ├── LVNACY Testing Philosophy.md
│   └── TESTING.md                   load-bearing behaviors, known gaps
├── src/
│   ├── runtime.ts                   the one wiring point
│   ├── types.ts                     every exported type, including the API
│   ├── api/
│   │   └── createApiV1.ts           builds api.v1, databases(), openReadOnly()
│   ├── database/
│   │   ├── model.ts                 which migrations run, views list, records rule check
│   │   ├── Database.ts              open, query, transaction, owner checks, export
│   │   └── Migrator.ts              (M2) migrations over versions
│   ├── durability/
│   │   ├── write-state.ts           debounce, 15 s timeout, retry
│   │   └── WriteQueue.ts            one queue per database, flush, quit, .tmp recovery
│   ├── engine/
│   │   └── EngineLoader.ts          lazy sql.js load, starting / ready / failed
│   ├── events/
│   │   └── EventHub.ts              onEvent listeners and delivery
│   ├── obsidian/                    adapters only
│   │   ├── VaultFileAdapter.ts      write, remove, rename, list, read bytes
│   │   ├── DeviceIdStore.ts         device id in local storage
│   │   ├── QuitHandlers.ts          quit task, visibilitychange, onunload
│   │   ├── ReadyEvent.ts            triggers reliquary:ready on the workspace
│   │   └── FileStatSource.ts        (M2) file size and modification time
│   ├── placement/
│   │   ├── model.ts                 name check, paths, device file names
│   │   ├── detect-format.ts         detectFormat(bytes)
│   │   └── Registry.ts              read, write, rebuild registry.json
│   ├── pull/                        (M2)
│   │   ├── model.ts                 compare and merge version lists
│   │   └── Puller.ts                apply each device file, change detection
│   ├── query/
│   │   └── query-guard.ts           one SELECT or WITH statement only
│   ├── readiness/
│   │   └── Readiness.ts             status, whenReady(), engine load on demand
│   ├── settings/                    template: store, defaults, normalization
│   ├── utils/
│   └── versions/                    (M2)
│       ├── model.ts                 key text, canonical form, hashing, vectors, shown version
│       └── VersionTracker.ts        triggers, conflicts, resolve, kept copies, pruning
└── test/                            integration tests
    └── engine-bundle.test.ts
```

Unit tests sit beside the file they test (WriteQueue.test.ts next to WriteQueue.ts).
Runtime output: .reliquary/ at the vault root (registry.json, databases/, exports/).

### Table

| File | Layer | Holds | Spec | Milestone | Status |
| --- | --- | --- | --- | --- | --- |
| `main.ts` | Plugin shell | Lifecycle only: `onload` starts the runtime, `onunload` stops it | [[reliquary-04-lifecycle-and-readiness\|4]] | M1 | Template |
| `src/runtime.ts` | Wiring | The one place that builds adapters, passes them to controllers and registers the API, the ready event and the quit handlers | [[reliquary-04-lifecycle-and-readiness\|4]], [[reliquary-13-structure\|13]] | M1 | Template, extended |
| `src/types.ts` | Types | Every exported type, including the API block | [[reliquary-06-api\|6]] | M1 | Started (engine types) |
| `esbuild.config.js` | Build | Plugin list, banner with licences, non-zero exit when the bundle loads a Node module | [[reliquary-10-storage-and-durability#10.1 Files\|10.1]] | M1 | Written |
| `build/node-stubs.js` | Build | Points `sql.js` at the inline build and gives `node:fs` and `node:crypto` stubs | [[reliquary-10-storage-and-durability#10.1 Files\|10.1]] | M1 | Written, tested |
| `build/licences.js` | Build | Builds the licence banner for bundled packages. M2 adds `@noble/hashes` | [[reliquary-10-storage-and-durability#10.1 Files\|10.1]] | M1 | Written, tested |
| `build/verify-bundle.js` | Build | Fails the build when `main.js` requires a Node built-in | [[reliquary-10-storage-and-durability#10.1 Files\|10.1]] | M1 | Written, tested |
| `build/check-engine.js` | Build | Bundles the engine, runs it with no Node present, prints the result for the test | [[reliquary-10-storage-and-durability#10.1 Files\|10.1]] | M1 | Written |
| `src/engine/EngineLoader.ts` | Controller | Loads `sql.js` once, on first use, and reports `starting`, `ready` or `failed`. Holds `importSqlEngine` | [[reliquary-04-lifecycle-and-readiness#4.2 Readiness\|4.2]], [[reliquary-10-storage-and-durability#10.1 Files\|10.1]] | M1 | Written, tested |
| `src/query/query-guard.ts` | Model | Accepts one `SELECT` or `WITH` statement and rejects everything else, including trailing statements | [[reliquary-06-api\|6]] | M1 | To do |
| `src/placement/model.ts` | Model | Name check, paths under `.reliquary/`, device file names, `.tmp` and `.corrupt-<epoch ms>` names | [[reliquary-05-databases-and-ownership#5.3 Placement and registry\|5.3]], [[reliquary-10-storage-and-durability#10.2 Writing\|10.2]], [[reliquary-10-storage-and-durability#10.3 Unusable files\|10.3]] | M1 | To do |
| `src/placement/detect-format.ts` | Model | `detectFormat(bytes)`: plain, unknown Reliquary header, or unusable | [[reliquary-10-storage-and-durability#10.1 Files\|10.1]], [[reliquary-10-storage-and-durability#10.3 Unusable files\|10.3]] | M1 | To do |
| `src/placement/Registry.ts` | Controller | Reads, writes and rebuilds `registry.json` from the `databases/` tree | [[reliquary-05-databases-and-ownership#5.3 Placement and registry\|5.3]] | M1 | To do |
| `src/durability/write-state.ts` | Model | Debounce, 15 second timeout and retry state, with time passed in | [[reliquary-10-storage-and-durability#10.2 Writing\|10.2]] | M1 | To do |
| `src/durability/WriteQueue.ts` | Controller | One queue per database: writes, exports and compaction in order, flush, quit handling, leftover `.tmp` recovery, the corrupt-file rule. Clock injected | [[reliquary-10-storage-and-durability#10.2 Writing\|10.2]], [[reliquary-10-storage-and-durability#10.3 Unusable files\|10.3]] | M1 | To do |
| `src/database/model.ts` | Model | Which migrations run, the `views` recreate list, the `records` rule check | [[reliquary-10-storage-and-durability#10.5 Migrations\|10.5]], [[reliquary-11-rules-for-consumers\|11]] | M1 | To do |
| `src/database/Database.ts` | Controller | Opens or creates a database for its owner, runs migrations, runs `query` and `transaction`, owner checks, `export()` | [[reliquary-05-databases-and-ownership#5.2 Ownership\|5.2]], [[reliquary-05-databases-and-ownership#5.4 Threat model\|5.4]], [[reliquary-06-api\|6]], [[reliquary-10-storage-and-durability#10.5 Migrations\|10.5]], [[reliquary-12-export-and-outside-tools#12.2 Export\|12.2]] | M1 | To do |
| `src/readiness/Readiness.ts` | Controller | `status`, `whenReady()`, engine load on demand, the `reliquary:ready` event | [[reliquary-04-lifecycle-and-readiness#4.2 Readiness\|4.2]] | M1 | To do |
| `src/events/EventHub.ts` | Controller | `onEvent` listeners per handle and delivery of `write-failed`, `source-skipped`, `file-set-aside` | [[reliquary-10-storage-and-durability#10.4 Reports and notices\|10.4]] | M1 | To do |
| `src/api/createApiV1.ts` | Controller | Builds `api.v1` over the shared core, `databases()`, `openReadOnly()` | [[reliquary-06-api\|6]] | M1 | To do |
| `src/obsidian/VaultFileAdapter.ts` | Adapter | Write, remove, rename, list, read bytes through the vault adapter | [[reliquary-10-storage-and-durability#10.2 Writing\|10.2]] | M1 | To do |
| `src/obsidian/DeviceIdStore.ts` | Adapter | Device id in `app.saveLocalStorage` and `app.loadLocalStorage` | [[reliquary-10-storage-and-durability#10.1 Files\|10.1]] | M1 | To do |
| `src/obsidian/QuitHandlers.ts` | Adapter | `workspace` `quit` task, `visibilitychange` save, `onunload` | [[reliquary-10-storage-and-durability#10.2 Writing\|10.2]] | M1 | To do |
| `src/obsidian/ReadyEvent.ts` | Adapter | Triggers `reliquary:ready` on `app.workspace` with the API | [[reliquary-04-lifecycle-and-readiness\|4]] | M1 | To do |
| `src/versions/model.ts` | Model | Key text, canonical form, hashing, version vectors, which version is shown | [[reliquary-09-versions-and-conflicts#9.2 Tracking\|9.2]], [[reliquary-09-versions-and-conflicts#9.4 Which version is shown\|9.4]] | M2 | To do |
| `src/versions/VersionTracker.ts` | Controller | Triggers, conflicts, `resolve`, kept copies and pruning | [[reliquary-09-versions-and-conflicts#9.2 Tracking\|9.2]], [[reliquary-09-versions-and-conflicts#9.5 Resolving\|9.5]] | M2 | To do |
| `src/pull/model.ts` | Model | Comparing and merging version lists | [[reliquary-08-device-copies-and-pulling#8.3 How a pull works\|8.3]] | M2 | To do |
| `src/pull/Puller.ts` | Controller | Applies each device file in a transaction, change detection, schema skipping | [[reliquary-08-device-copies-and-pulling#8.2 When Reliquary pulls\|8.2]], [[reliquary-08-device-copies-and-pulling#8.3 How a pull works\|8.3]] | M2 | To do |
| `src/obsidian/FileStatSource.ts` | Adapter | File size and modification time | [[reliquary-08-device-copies-and-pulling#8.2 When Reliquary pulls\|8.2]] | M2 | To do |
| `src/database/Migrator.ts` | Controller | Migrations over versions: label re-derivation, stored versions and kept copies | [[reliquary-10-storage-and-durability#10.5 Migrations\|10.5]] | M2 | To do |
| `test/` | Integration tests | Tests that connect more than one piece: engine bundle, queue with adapter, two devices | [[reliquary-14-tests\|14]] | M1, M2 | Started |
| `docs/TESTING.md` | Docs | Load-bearing behaviors with status, known gaps | [[reliquary-14-tests\|14]] | M1 | Template, to fill |

Tests sit beside the file they test (`WriteQueue.test.ts`), except the ones in `test/`.

### Dependency direction

- `types.ts` imports nothing.
- Models import only `types.ts` and other models.
- Controllers import models, `types.ts` and the interfaces of what they are given. They never import `obsidian` or another controller's class. `runtime.ts` passes one to another.
- Adapters implement the interfaces that controllers declare.
- `runtime.ts` imports everything and is imported only by `main.ts`.