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
  - "[[Appendix - Open Items]]"
tags:
  - reliquary-spec
---


This document and the principles ([[reliquary-01-scope-and-principles#3. Principles|section 3]]) stay in the final spec. Each feature set below gets its own spec, drafted when its development is being planned. The other documents of this specification (see [[reliquary-00-index]]) are the detail that moves into those specs.

## Feature sets

| Set | Name | Contents | Needs |
| --- | --- | --- | --- |
| F1 | Core | Plugin shell from the template, engine and build stubs, device id, placement and registry, ownership, durable writes (queue, timeout, recovery, quit), readiness, query guard, this device's database file, plain migrations, events | none |
| F2 | Device copies | Record rules over several tables with composite keys, versions and hashing, pulling, conflicts, `resolve` and its kept copies with retention, migrations over versions, schema skipping, file-change detection, export | F1 |
| F3 | Release hardening | The remaining tests in [[reliquary-14-tests\|section 14]], platform checks, the documentation in [[reliquary-15-documentation\|section 15]] | F2 |
| F5 | Management suite | Settings tab, commands, a view of the databases Reliquary holds, the Restore a kept copy command, running operations over them, an export command, conflict resolution, opening SQLite files in the vault that the user points it to, guidance for Reliquary databases | F3 |
| F6 | Shared views and change notice | Views an owner shares, discovery by dashboards, a way for a consumer to learn that data changed, read handles sharing the owner's in-memory copy. Tab Candy dashboard blocks are a consumer | F3 |
| F8 | 1.0 | The API leaves experimental status once two plugins have used it | F3, and two consuming plugins (F6 is one) |
| F9 | Encryption (may not ship) | Whole-file encryption of database files, so outside tools work through the API or an export. Key management, a locked state, decrypted export. Ships only if key management has a design that cannot lose data ([[reliquary-19-5-encryption\|19.5]]). Unscheduled and not estimated | F3 |

## Release order and estimates

Effort is in focused working days for one developer, with tests and documentation. The template already carries the linting, testing, coverage ratchet, CI and release workflow, so F1 has no tooling work beyond the rename, the `sql.js` build stubs and the licence text. The ranges are my judgment. They rest on the spikes and prototypes for the parts they covered, and on reasoning for the rest.

| Release | Set | Effort (days) | Cumulative | What exists after it |
| --- | --- | --- | --- | --- |
| M1 | F1 Core | 11 to 17 | 11 to 17 | Build milestone, not released. A loadable plugin that holds durable databases for an owner in this device's own file, with readiness, registry and read access |
| M2 | F2 Device copies | 13 to 19 | 24 to 36 | Build milestone, not released. Full copies per device, pulling, conflicts, resolve, migrations, several tables, composite keys |
| 0.1 | F3 Release hardening | 5 to 8 | 29 to 44 | **First release.** Experimental API, documented, tested |
| 0.2 | F5 Management suite | 14 to 23 | 43 to 67 | A settings tab, commands, database tools and Restore a kept copy |
| 0.3 | F6 Shared views and change notice | 6 to 10 | 49 to 77 | Dashboards can find and read shared views and refresh |
| 1.0 | F8 | 3 to 5 | 52 to 82 | Stable API |

Nothing is released before F3, because a release has to work across devices ([[reliquary-01-scope-and-principles#3. Principles|principle 1]]). F5 and F6 do not depend on each other and can be reordered. The 1.0 release needs two consuming plugins, so putting F6 first reaches 1.0 after 38 to 59 days in total.

**Where the larger sets break down**

| F1 | Days | F2 | Days |
| --- | --- | --- | --- |
| Rename, `sql.js` build stubs, licence text | 1 to 2 | Versions, hashing, vectors, triggers | 3 to 4 |
| Files, queue and durability | 4 to 6 | Pulling and conflicts, including several tables and composite keys | 3 to 4 |
| Placement, registry, ownership | 2 to 3 | `resolve`, kept copies, their migration and pruning | 2 to 3 |
| API, readiness, query guard, plain migrations | 3 to 4 | Migrations over versions | 2 to 3 |
| Events and tests across the set | 1 to 2 | File-change detection, schema skipping, batching, export | 2 to 3 |
| | | Device testing | 1 to 2 |

Several parent tables and composite keys are inside F2's range. The pull prototype grew by 30 lines for them ([[reliquary-16-spike-and-prototype-findings#16.6 Several parent tables and composite keys|16.6]]). I estimate 2 to 3 days of the production work.

## Calendar

Divide by how many focused days a week go to Reliquary.

| Milestone | Days | 2 a week | 3 a week | 5 a week |
| --- | --- | --- | --- | --- |
| First release (0.1) | 29 to 44 | 15 to 22 weeks | 10 to 15 weeks | 6 to 9 weeks |
| 1.0 | 52 to 82 | 26 to 41 weeks | 18 to 28 weeks | 11 to 17 weeks |

## What moves the dates

- Untested items in [[reliquary-18-open-items|section 18]] could each add 2 to 5 days if they go badly: file-change detection by size and modification time, half-written synced files, phone pull time and memory, and phone write time at full-copy sizes. If size and modification time are unreliable, F2 needs another way to notice changes.
- F5's range assumes the suite opens outside files with the same viewer it uses for Reliquary databases. Writing to them, or guidance beyond warnings, could add days.
- Encryption (F9) is not in these figures, and has no estimate until its key management has a design.
- Android, Windows and Linux are not available for testing. Problems there appear only after release.
- The work of consuming plugins, the Tab Candy blocks and the Archivist companion plugin are not in these figures.
- Each set's own spec takes time before its development starts, and is not counted.

## Encryption (may not ship)

**Purpose.** To control what outside tools can do with database files. With encrypted files, a tool outside Reliquary works through the API or through an export, which is decrypted. The user holds the key and gets their data in the clear whenever they ask. It does not limit plugins, which run in the same process.

**Needs from earlier sections.** `detectFormat` ([[reliquary-10-storage-and-durability#10.1 Files|10.1]]) and the rule that an unknown Reliquary header is left alone ([[reliquary-10-storage-and-durability#10.3 Unusable files|10.3]]). Both are in the first release. The transform itself would be added to the file adapter.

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