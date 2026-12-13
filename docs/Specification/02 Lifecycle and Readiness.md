---
class: archive
category: specification
affiliations:
created: 2026-12-04
modified:
context:
  - "[[00 Index]]"
  - "[[01 Scope and Principles]]"
  - "[[03 Databases and Ownership]]"
  - "[[04 API]]"
  - "[[05 Reading and Writing]]"
  - "[[06 Device Copies and Pulling]]"
  - "[[07 Versions and Conflicts]]"
  - "[[08 Storage and Durability]]"
  - "[[09 Consumer Guidelines]]"
  - "[[10 Export and Outside Tools]]"
  - "[[11 Structure and Source Map]]"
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

## Plugin and lifecycle

- `name` is `Reliquary` and `id` is `reliquary`.
- The API is `app.plugins.plugins.reliquary?.api`. `api.versions` lists the exposed versions, for example `["v1"]`, and `api.v1` is version 1.
- Reliquary announces itself by triggering `reliquary:ready` on `app.workspace`, with the API object (`ReliquaryApi`) as the event's payload, so a consumer's listener receives the API directly. Consumers also check `app.plugins.plugins.reliquary?.api` when they load. The event fires again when Reliquary reloads.
- The API object exists as soon as Reliquary loads. The engine loads later, on first use or when a consumer asks for readiness ([[reliquary-04-lifecycle-and-readiness#4.2 Readiness|4.2]]).
- Each version is built by its own factory, so a later version is added beside an earlier one. A version's method signatures, return shapes and documented behavior stay as they are for as long as that version is exposed.

| Case | Expected behavior |
| --- | --- |
| Reliquary missing or disabled | The consumer keeps working and says what needs the plugin |
| Reliquary loads after the consumer | The ready event fires and the consumer opens its database |
| Reliquary reloads | Old handles reject, the event fires again, the consumer reopens and resends |
| Reliquary too old | The consumer checks `api.versions` and says an update is needed |
| A consumer unloads | Its handles are flushed and closed |
| Reliquary loaded, engine not yet ready | `status` is `starting`. Calls wait for readiness. `whenReady()` resolves when they can run |
| The engine fails to load | `status` is `failed` and `whenReady()` rejects with the cause. Every call rejects with it |

## Settings and commands

The first release is database management for consumers only: no settings tab, no commands and no view. The management suite ships in the release after it ([[reliquary-19-feature-map|section 19]]). It will hold the tools for the databases Reliquary holds: listing them, inspecting, running operations, exporting, resolving conflicts, and restoring a kept copy ([[reliquary-09-versions-and-conflicts#9.6 Restoring a kept copy|9.6]]). The suite will also offer retention and other database options. These tools act for the user. Restoring a kept copy works on any Reliquary database, whoever owns it, because the data is the user's. Whether the other tools may change a database that another plugin owns is open ([[reliquary-later-open-items|later open items]]).

- The suite is the only way to point Reliquary at a database file outside its tree. The file must be in the vault. The user does it, because a user should have ease of access to and control over their own data. No API call reaches it, and a consumer cannot hand Reliquary a file.
- Guidance is part of its purpose, so that people use it over other tools for Reliquary databases. For a Reliquary database it shows the owner, the device files, conflicts and the state of the last pull, and says what a write from outside does ([[reliquary-12-export-and-outside-tools#12.1 Outside tools|12.1]]) before the user makes one.

## Readiness

- `api.v1.status` is `"starting"`, `"ready"` or `"failed"`, read without waiting.
- `api.v1.whenReady()` loads the engine if it is not loaded, reads the registry, and resolves when `open`, `databases` and `openReadOnly` can run. It rejects when the engine fails to load. It may be called any number of times and always returns the same result.
- Every other call waits for readiness itself. A consumer that must not wait, such as one drawing a view, checks `status` first.
- Readiness is per Reliquary. A database is ready when its `open()` resolves, which is after its migrations and first pull.
- A consumer that loads before Reliquary does has no API to ask. It listens for `reliquary:ready`, which fires once the API object exists and hands the consumer that object. The consumer then calls `whenReady()`.