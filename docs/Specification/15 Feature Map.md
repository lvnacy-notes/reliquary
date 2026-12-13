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
  - "[[11 Structure and Source Map]]"
  - "[[12 Tests]]"
  - "[[13 Documentation]]"
  - "[[14 Spike and Prototype Findings]]"
  - "[[Appendix - 01 Open Items]]"
  - "[[Appendix - 03 Glossary]]"
tags:
  - reliquary-spec
---

This document and the principles in [[01 Scope and Principles]] stay in the final spec. Each feature set below gets its own spec, drafted when its development is being planned. The other documents of this specification (see [[00 Index]]) are the detail that moves into those specs.

## Roadmap

Consumers get Reliquary at 1.0.0. The management suite and encryption are later releases and nothing waits for them.

| Release | Name | Feature sets | What exists after it | Effort (days) | Cumulative |
| --- | --- | --- | --- | --- | --- |
| 1.0.0 | Stable API | Core, Device copies, Release hardening | Plugins open databases that work across devices, with durable writes, versions and conflicts, read access for any plugin that is current and tells readers when data changed, including changes that arrive from other devices, export, and the Restore a kept copy command. The API is stable | 35 to 53 | 35 to 53 |
| 1.1.0 | Management suite | Management suite | A settings tab, commands and database tools for the user, and a catalog of listed views | 12 to 20 | 47 to 73 |
| 1.2.0 | Encryption | Encryption | Encrypted database files, if key management can be solved. It may not ship | not estimated | not estimated |

Effort is in focused working days for one developer, with tests and documentation. The template already carries the linting, testing, coverage ratchet, CI and release workflow, so Core has no tooling work beyond the rename, the `sql.js` build stubs and the licence text. The ranges are my judgment. They rest on the spikes and prototypes for the parts they covered, and on reasoning for the rest.

## 1.0.0 Stable API

Three feature sets, built in order. Nothing is released before the third, because a release has to work across devices ([[01 Scope and Principles|principle 1]]).

From 1.0.0 the signatures, return shapes and documented behavior of `api.v1` stay as they are for as long as the version is exposed. The API does not leave experimental status until the load-bearing behaviors in [[12 Tests]] are covered, so Release hardening is what makes it stable.

**Milestones.** M1 and M2 are build stages inside 1.0.0. They are never shipped alone.

| Milestone | Feature set | Needs | What exists after it |
| --- | --- | --- | --- |
| M1 | Core | none | A loadable plugin that holds durable databases for an owner in this device's own file, with readiness, registry and read access that shares the owner's in-memory copy on the device |
| M2 | Device copies | Core | Full copies per device, pulling, conflicts, resolve, migrations, several tables, composite keys, change notice, a timer that pulls other devices' changes, the Restore a kept copy command |
| 1.0.0 | Release hardening | Device copies | Tested on devices, documented, API stable |

**Core.** Plugin shell from the template, engine and build stubs, device id, placement and registry, ownership, durable writes (queue, timeout, recovery, quit), readiness, query guard, this device's database file, plain migrations, events, read handles on the same device sharing the owner's in-memory copy so readers see the freshest data, and a change event for local changes.

**Device copies.** Record rules over several tables with composite keys, versions and hashing, pulling, conflicts, `resolve` and its kept copies with retention, migrations over versions, schema skipping, file-change detection, export, a change event after a pull, a timer that brings in other devices' changes, and the Restore a kept copy command. While a handle is open on a database, the timer checks the size and modification time of the other device files about every 30 seconds and once when the app returns to the foreground, and pulls when one changed. Obsidian's documented API has no event for changes inside `.reliquary/`, so the check is a poll. The interval is fixed in 1.0.0. The management suite can offer it as an option.

**Restore a kept copy.** The first command Reliquary raises, and the only one in 1.0.0. The user picks a database, a record, and one of its kept copies, and the kept rows become a new version. There is no settings tab and no other command until the management suite.

**Release hardening.** The remaining tests in [[12 Tests]], platform checks, the documentation in [[13 Documentation]].

**Where the larger sets break down**

| Core | Days | Device copies | Days |
| --- | --- | --- | --- |
| Rename, `sql.js` build stubs, licence text | 1 to 2 | Versions, hashing, vectors, triggers | 3 to 4 |
| Files, queue and durability | 4 to 6 | Pulling and conflicts, including several tables and composite keys | 3 to 4 |
| Placement, registry, ownership | 2 to 3 | `resolve`, kept copies, their migration and pruning | 2 to 3 |
| API, readiness, query guard, plain migrations | 3 to 4 | Migrations over versions | 2 to 3 |
| Events and tests across the set | 1 to 2 | File-change detection, schema skipping, batching, export | 2 to 3 |
| Readers share the owner's in-memory copy, change event for local changes | 2 to 3 | Device testing | 1 to 2 |
| | | Change event after a pull | 1 |
| | | Timer that checks other device files and pulls | 1 to 2 |
| | | Restore command and its picker | 2 to 3 |

Core is 13 to 20 days, Device copies 17 to 25 and Release hardening 5 to 8. The shared in-memory copy and the change event are my estimates, not measured.

Several parent tables and composite keys are inside the Device copies range. The pull prototype grew by 30 lines for them ([[14 Spike and Prototype Findings#Several parent tables and composite keys|findings]]). I estimate 2 to 3 days of the production work.

## 1.1.0 Management suite

Needs 1.0.0. The user's tools for the databases Reliquary holds: a settings tab, commands, a view of the databases, running operations over them, an export command, conflict resolution, retention and other database options, opening SQLite files in the vault that the user points it to, and guidance for Reliquary databases.

The estimate assumes the suite opens outside files with the same viewer it uses for Reliquary databases. Writing to them, or guidance beyond warnings, could add days.

A file's modified time alone doesn't prove another device pulled a retiring device's file. For that, the suite would have to show what each device file holds from each of the other devices.

**Catalog of listed views.** An owner marks each view it creates through `open()` as listed or unlisted, and a call lists the listed views of a database. The catalog is for discovery. It is not access control: any plugin or tool can already read every table and view in any Reliquary database, and unlisted means only that the view is not advertised. The documentation says so in those words. The flags are stored in the database, so they travel with its device copies and an export. The suite's database viewer is the catalog's first user, and it still lets the user open anything.

## 1.2.0 Encryption

Needs 1.0.0. Whole-file encryption of database files, so outside tools work through the API or an export. It ships only if key management has a design that cannot lose data. It has no estimate until it does. See [[#Encryption (may not ship)]].

## Calendar

Divide by how many focused days a week go to Reliquary.

| Release | Days | 2 a week | 3 a week | 5 a week |
| --- | --- | --- | --- | --- |
| 1.0.0 | 35 to 53 | 18 to 27 weeks | 12 to 18 weeks | 7 to 11 weeks |
| 1.1.0 | 47 to 73 | 24 to 37 weeks | 16 to 25 weeks | 10 to 15 weeks |

## What moves the dates

- Untested items in [[Appendix - 01 Open Items]] could each add 2 to 5 days if they go badly: file-change detection by size and modification time, half-written synced files, phone pull time and memory, and phone write time at full-copy sizes. If size and modification time are unreliable, Device copies needs another way to notice changes.
- A pull on the timer can run while the user is using the app, and phone pull time and memory are untested.
- The catalog of listed views is not in the 1.1.0 range. I expect it to add 1 to 2 days.
- Encryption is not in these figures, and has no estimate until its key management has a design.
- Android, Windows and Linux are not available for testing. Problems there appear only after release.
- The work of consuming plugins, the Tab Candy blocks and the Archivist companion plugin are not in these figures.
- Each set's own spec takes time before its development starts, and is not counted.

## Encryption

**Purpose.** To control what outside tools can do with database files. With encrypted files, a tool outside Reliquary works through the API or through an export, which is decrypted. The user holds the key and gets their data in the clear whenever they ask. It does not limit plugins, which run in the same process.

**Needs from earlier documents.** `detectFormat` and the rule that an unknown Reliquary header is left alone, both in [[08 Storage and Durability]]. Both are in 1.0.0. The transform itself would be added to the file adapter.

**What a design must answer**

- Key management. Every device holds a full copy and must decrypt every other device's file, so all devices need the same key. Obsidian's secret storage is local to the vault, and its documentation does not say that it syncs. It reportedly differs between desktop and mobile.
- A lost key means lost data. Moving, renaming or copying a vault resets a device's local storage.
- A wrong key must not look like a corrupt file. The corrupt-file rule would otherwise set aside good data.
- A locked state, and what `whenReady()` and calls on a locked database do. A passphrase makes readiness depend on a person.
- Time and memory of whole-file encryption on a phone, which are unmeasured, and whether Web Crypto's AES is available on Android.
- `sql.js` has no SQLCipher, so encryption is of the whole file.

**Directions to explore.** These are ideas, not decisions.

- A random data key wrapped by a key derived from a passphrase, with the wrapped key in the file's header. The header syncs with the file, so the passphrase is the only thing a user enters on a new device. Changing the passphrase rewraps the data key and does not re-encrypt the files. `@noble/hashes` 2.4.0 includes scrypt, PBKDF2 and Argon2.
- A recovery key shown once at setup.
- Caching the derived key per device in secret storage, so the passphrase is asked for once per device.
- An authenticated header, so a wrong key and a damaged file can be told apart.
- A decrypted export through the management suite, and the Restore a kept copy command working on decrypted data.
- Opt-in per database, or one vault-wide setting.

**Needs before it is scheduled.** A key management design that cannot lose data, a spike on the devices for key storage and timing, and its own spec.