---
class: archive
category: specification
affiliations:
created: 2026-12-04
modified:
context:
  - "[[00 Index]]"
  - "[[03 Databases and Ownership]]"
  - "[[04 API]]"
  - "[[07 Versions and Conflicts]]"
  - "[[08 Storage and Durability]]"
  - "[[09 Consumer Guidelines]]"
  - "[[10 Export and Outside Tools]]"
  - "[[15 Feature Map]]"
  - "[[Appendix - 03 Glossary]]"
tags:
  - reliquary-spec
---

> Privacy is part of the conditions under which human beings deliberate, exchange, save, coordinate, and live unobserved when they choose to.
> —Max Hildebrand, [_The Praxeology of Privacy_](https://www.cypherpunklibrary.com/books/the-praxeology-of-privacy.pdf), 2026

## Contents

```toc
```

## Definitions

Terms defined in an earlier document are not repeated here. The [[Appendix - 03 Glossary|glossary]] lists every defined term.

- **Engine**: `sql.js`, the SQLite build Reliquary runs in memory. It is bundled in `main.js` in its inline build, so loading it needs no file and no Node module. It is loaded on first use. Loading is asynchronous, and every call into it after that is synchronous.
- **Flush**: Writing a database's pending changes to its file on disk. A consumer's handle has a `flush()` that resolves once they are there. See [[04 API]].
- **Handle**: What the API gives a caller to work with one database. The consumer's handle comes from `open()` and can write. A read handle comes from `openReadOnly()` and cannot. See [[04 API]].
- **Kept copy**: The rows of a version that `resolve()` discarded, held for the retention so that the user can bring them back with the Restore a kept copy command. See [[07 Versions and Conflicts#Restoring a kept copy]].
- **Migration**: A numbered list of SQL statements that a consumer gives `open()`. Reliquary runs the ones a database has not yet had, to bring its schema to the current version. See [[08 Storage and Durability#Migrations|08 Migrations]].
- **Notice**: A message Obsidian shows the user. The details of what it reports go to the console.
- **Readiness**: Two separate things. Reliquary is ready when the engine is loaded and the registry is read. A database is ready when its `open()` resolves, after its migrations and first pull.
- **Ready event**: `reliquary:ready`, triggered on `app.workspace` with the API object as its payload. It announces that the API object exists. It does not mean that Reliquary is ready.
- **Retention**: The number of days a kept copy is held. The consumer sets it with `open()` and can change it with `setRetention()`. See [[07 Versions and Conflicts#Resolving|07 Resolving]].
- **Status**: `api.v1.status`, which says whether Reliquary as a whole is `"starting"`, `"ready"` or `"failed"`. It says nothing about any one database.

## Plugin and Lifecycle

- `name` is `Reliquary` and `id` is `reliquary`.

### API

- The API is `app.plugins.plugins.reliquary?.api`. `api.versions` lists the exposed versions, for example `["v1"]`, and `api.v1` is version 1. Access to plugins via `app.plugins.plugins` is conventional, but is an undocumented internal.
- Reliquary announces itself by triggering `reliquary:ready` on `app.workspace`, with the API object (`ReliquaryApi`) as the event's payload, so a consumer's listener receives the API directly. The call is `app.workspace.trigger("reliquary:ready", api)`. Consumers also check `app.plugins.plugins.reliquary?.api` when they load. The event fires again when Reliquary reloads. The event has not been run on a device (untested).
- The API object exists as soon as Reliquary loads. The engine loads later, on first use or when a consumer asks for readiness. See [[#Readiness]] below.
- Each API version is built by its own factory, so a later version is added beside an earlier one. A version's method signatures, return shapes and documented behavior stay as they are for as long as that version is exposed.

| Case | Expected behavior  |
| ---- | ------------------ |
| Reliquary missing or disabled           | It's recommended the consumer works as normal, with appropriate fallback behavior when Reliquary is unavailable |
| Reliquary disabled while a consumer is running | It flushes on unload, old handles reject with `reliquary-reloaded`, and the consumer falls back until `reliquary:ready` fires again |
| Reliquary loads after the consumer | The ready event fires and the consumer opens its database |
| Reliquary reloads                               | Old handles reject with `reliquary-reloaded`, the event fires again, the consumer reopens and resends |
| Reliquary too old                                | The consumer checks `api.versions` and says an update is needed |
| A consumer unloads                         | The consumer closes its handles, which flushes them. Reliquary cannot tell that a consumer has unloaded. A handle left open is flushed when Reliquary unloads, and until then it keeps pulling |
| Reliquary loaded, engine not yet ready | `status` is `starting`. Calls wait for readiness. `whenReady()` resolves when they can run |
| The engine fails to load                    | `status` is `failed`. `whenReady()` and every call that waits for readiness reject with `engine-failed`, whose `cause` is the original error. Reliquary shows a Notice, with the details in the console |

The codes are listed in [[04 API#Errors|04 Errors]].

## Settings and commands

Reliquary has one command, [[07 Versions and Conflicts#Restoring a kept copy|Restore a kept copy]], which lets the user pick a database, a record, and a kept copy for restoration. The settings tab, and every other tool belong to the [[15 Feature Map#1.1.0 Management suite|management suite]]: listing, inspecting, exporting, resolving conflicts and running operations over databases, plus retention and other database options.

### Management Suite

The suite is the only way to point Reliquary at a database file outside its tree. The file must be in the vault. This is available to the user, because a user should have ease of access to and control over their own data. No API call reaches it, and a consumer cannot hand Reliquary a file.

Guidance for Reliquary-managed databases is part of the suite's purpose. For a Reliquary database, it shows the owner, the device files, conflicts, the state of the last pull, and what a write from outside does before the user makes one. See [[10 Export and Outside Tools#Outside tools|10 Outside Tools]].

## Readiness

- `api.v1.status` is `"starting"`, `"ready"`, or `"failed"`, read without waiting. It is `"starting"` from the moment Reliquary loads until the engine is loaded and the registry is read. Nothing starts that work by itself: it begins on the first call that needs the engine, or on `whenReady()`. A consumer that sees `"starting"` and needs Reliquary calls `whenReady()`.
- `api.v1.whenReady()` loads the engine if it is not loaded, reads the registry, and resolves when `open`, `databases` and `openReadOnly` can run. It rejects with `engine-failed` when the engine fails to load. It may be called any number of times and always returns the same result.
- Every other call waits for readiness itself. A consumer that must not wait, such as one drawing its interface, checks `status` first.
- `status` and `whenReady()` describe Reliquary as a whole: the engine is loaded and the registry is read. They say nothing about any one database. A database is ready when its `open()` resolves, after its migrations and first pull.
- Loading the engine is asynchronous: `initSqlJs()` returns a promise, which the pull prototype awaited once before any device was made. In the SQLite spike the inline build's first use took 26 ms on macOS and 58 ms on an iPhone. The `failed` state has never been produced on a device (untested).
- A consumer that loads before Reliquary does has no API to ask. It listens for `reliquary:ready`, which fires once the API object exists and hands the consumer that object. The consumer then calls `whenReady()`.
- A failed load is not retried. Reloading Reliquary starts a fresh attempt. `reliquary:ready` fires before the engine is ready, so the consumer must still call `whenReady()`.

## Handle lifecycle

A consumer has one handle on a database at a time. Any number of read handles may be open on it as well.

1. The consumer calls `open()`. It waits for readiness, runs migrations, recreates views, registers the database, pulls, and resolves with a handle. This brings the database into memory. If `open()` fails and the error is marked for a Notice in [[04 API#Errors|04 Errors]], the Notice is shown at once, because no handle exists to collect it under. A second `open()` while the consumer's handle is open rejects with `already-open`.
2. The consumer works through the handle. While it is open, Reliquary keeps the database in step: pulling, saving. Read handles on the same device share the consumer's in-memory copy. See [[03 Databases and Ownership#Ownership|03 Ownership]]. A Reliquary problem found in that time is collected for the database, not shown. A problem with the same database, file and reason as one already collected is counted, not added again.
3. The consumer calls `close()`. The handle flushes, which writes its pending changes to disk, then closes. Read handles are not affected and keep querying. If any are still open, Reliquary keeps the copy in memory until the last one closes. Pulls still update it, and nothing saves it. A read handle opened while the consumer has no handle open has its own copy, and that copy is never saved either.
4. After `close()` the consumer may call `open()` again. That is a new handle, and its `revision` starts at 0.
5. When the last handle on a database closes, Reliquary shows one Notice for what was collected and writes the details to the console as one group.

Reliquary unloading closes every open handle, so it delivers what was collected. See [[09 Consumer Guidelines]] for how long a handle should stay open.

[[#Contents|Back to Contents]] 
[[00 Index|Back to Index]] 
