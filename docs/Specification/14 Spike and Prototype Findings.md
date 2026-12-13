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
  - "[[15 Feature Map]]"
  - "[[Appendix - 01 Open Items]]"
  - "[[Appendix - 03 Glossary]]"
tags:
  - reliquary-spec
---


## Pull prototype

30 November, `sql.js` 1.17.0, Node 22 in a Linux container, not a device. Code: `reliquary-pull-prototype.mjs` and `reliquary-pull-test.mjs`, plain ES modules with `sql.js` and `@noble/hashes` installed beside them.

**Behavior** (one parent table with one child table)

- The scripted cases in [[reliquary-14-tests|section 14]] marked P passed.
- 300 random histories on 3 devices and 2 records included edits, deletes, resolves, out-of-date copies and restored files. In 108,000 checks, the stored versions matched an independent model.
- The prototype and the model chose the shown version with the same rule, so that rule is checked only for consistency.
- After a full exchange every device held identical data, and further pulls changed nothing.

**Timing** (a parent table with a child table, 8 child rows per parent row, 4 runs, disk reads and writes excluded, code not optimized)

| Operation | 35,040 child rows | 175,200 child rows |
| --- | --- | --- |
| First pull into an empty database | 2.6 to 2.8 s | 13.9 to 17.1 s |
| Pull with 10 new parent rows | 23 to 37 ms | 118 to 199 ms |
| Pull with nothing new | 15 to 23 ms | 110 to 167 ms |
| One parent-row write, tracked (untracked) | 0.8 to 1.3 ms (0.1 to 0.3) | 1.4 to 2.0 ms (0.2) |
| Serializing the whole file | 4.0 to 4.3 ms | 19 to 44 ms |
| File size, tracked (untracked) | 5.6 MB (4.2) | 27.9 MB (20.9) |

- Pull times are per file read.
- Opening another device's file as a starting copy took 1 to 25 ms at 35,040 child rows.
- Python's SQLite 3.53.1 opened an exported database read-only. The integrity check passed, the views were readable and a write was refused. The Archivist CLI is untested.

**Hash options** (1 December, SHA-256 over 3.8 KB records, Node 22 in a container, not a device)

| Option | 4,380 records | One record | Bundle |
| --- | --- | --- | --- |
| Node `crypto` (reference, unusable in the plugin) | 18 to 27 ms | 5 µs | none |
| `@noble/hashes` 2.4.0 | 121 to 220 ms | 31 µs | 5.8 KB |
| crypto-js 4.2.0 (discontinued) | 502 to 607 ms | 125 µs | 6.4 KB |

- All three gave the same digest on a sample record. Neither library pulled in Node's `crypto` when bundled.
- 4,380 records is one 35,040-row file. Re-hashing every record after a migration would take about that long in the container, and about 40 ms on the iPhone ([[reliquary-16-spike-and-prototype-findings#16.4 Hash device test|16.4]]).
- Web Crypto was not chosen: it is asynchronous, and its availability on Android is unconfirmed.

**Known failure, since fixed.** The first version of the prototype failed after a migration that gave a new column a non-empty default, because the stored content hash no longer matched the hash of the migrated rows. The hashes were not held in memory. They were stored, and went stale. The fix is in [[reliquary-10-storage-and-durability#10.5 Migrations|10.5]], tested in [[reliquary-16-spike-and-prototype-findings#16.5 Migration prototype|16.5]].

**Not prototyped.** Detecting file changes, devices on different schema versions, starting a new database from another file and emptying device-local tables, a device with no file and export checks. The prototype hashed with SHA-256 through Node's `crypto`. The plugin uses `@noble/hashes` instead ([[reliquary-09-versions-and-conflicts#9.2 Tracking|9.2]]). The pull prototype now uses `@noble/hashes` and Web Crypto's `getRandomValues` in place of Node's `crypto`. All its tests pass as before, and its timings are unchanged within run-to-run variation: one tracked write took 0.85 to 1.28 ms at 35,040 child rows and 1.3 to 2.7 ms at 175,200. Digests matched Node's for 2,000 random records. Kept copies, retention, restore and the rule that a pull does not take in an expired kept copy were not prototyped, because the prototype has no `reliquary_resolved`. How a blob in a column that is not a key is hashed was not tested. The growth of version vectors over many opens was not measured.

## Device id spike

2 December, Mac and iPhone, iCloud vaults, plugin `reliquary-id-spike`.

- The id persisted across Mac restarts. On the iPhone it persisted across three launches over about 16 minutes. The Mac and iPhone ids differ.
- A second vault on the same Mac got its own id and a first-record verdict, so local storage is separate for each vault.
- Moving, renaming and copying a vault each gave a new id on the Mac. Each also changed `app.appId`, an undocumented value that looks derived from the vault's location. On the iPhone `appId` is `icloud/<vault name>`. That the id follows `appId` is an inference, because they changed together every time.
- Forgetting the id and recording again made a new one. Reinstalling Obsidian or clearing app data removes the stored id and is treated as the same case.
- The iPhone opened a vault renamed on the Mac and made a new id. That iPhone had already run the spike under the old name, so a device that never ran the vault is untested.

## SQLite spike

28 November, macOS (Obsidian 1.14.5) and iPhone (iOS 27, Obsidian 1.15.0). These are the results that bear on Reliquary.

- The inline `sql.js` build loads without Node modules. First use took 26 ms on the Mac and 58 ms on the phone. `main.js` grew from 56,995 to 1,105,855 bytes.
- A whole save of 35,040 child rows (3.89 MB) took a median 8.6 ms on the Mac and 32 ms on the phone. At 219,000 child rows (23.37 MB), 35.8 ms and 138 ms.
- Neither platform renames onto an existing file.
- On the phone, writes started when the app was hidden finished, including after a 10 minute absence in the rerun. Timers all but stop while hidden.
- Force closing from the app switcher at once reported loss of focus only, and no save started. What was stored in device-local storage survived.
- On the Mac, a write handed to the quit tasks finished in both quit runs. A write started during shutdown finished in one run and not the other.
- iCloud carries `.db` files between devices.
- Android, Windows and Linux are untested.

## Hash device test

2 December, plugin `reliquary-hash-spike`. Eleven fixed records, each run twice (on launch and by command) per device.

| Device | Obsidian | Engine | Result | 4,380 records | 1 million characters |
| --- | --- | --- | --- | --- | --- |
| Mac, macOS Tahoe | 1.14.5 | Electron 43.8.3 (Chrome 150) | 11 of 11, both runs | 158 to 166 ms | 36 to 37 ms |
| iPhone, iOS 27 | 1.15.0 | WebKit | 11 of 11, both runs | 38 to 40 ms | 9 to 10 ms |

- Every digest matched the value computed with Node's SHA-256, covering Unicode, a lone surrogate, number formatting, key order, null removal, child-row order and large records.
- The iPhone's user agent reports iPhone OS 18_7, which does not match iOS 27. The OS version is taken from the tester, not from the log.
- Web Crypto: on both devices `crypto.subtle` existed in a secure context, and `digest` returned the right SHA-256. Reliquary does not depend on it.
- The iPad was not run. It has the iPhone's OS version. Android, Windows and Linux were not available.

## Migration prototype

2 December, same prototype and environment as [[reliquary-16-spike-and-prototype-findings#16.1 Pull prototype|16.1]]. Code: `reliquary-pull-prototype.mjs` and `reliquary-migrate-test.mjs`. One parent table with one child table.

**Cause.** The prototype assumed that hashing the data tables always gives the stored content hash of the shown version. A migration that changes content breaks that. The content hashes are stored in `reliquary_versions`, so holding them in memory would not help. The fix is the re-derivation of content hashes in [[reliquary-10-storage-and-durability#10.5 Migrations|10.5]].

**Behavior**

- Nine scripted cases pass: both devices migrate then pull, a write sent again, a newer file skipped then taken, an older file migrated in memory, a value-changing migration with an unresolved conflict and then `resolve` to the stored version, independent migrations that converge, a failed migration, and a deleted record.
- The differential test ran 200 random histories on 3 devices and 2 records. Each ran twice, once with no migration and once with a migration added to every device at a step between 20 and 44 (a column with a default). At every step, every device and record reported the same conflicts and number of versions in both runs, and the shown content hash matched the hash of the data rows. That was 72,000 checks, 22,855 of them on conflicting records. Every run ended with identical data on all devices. All earlier prototype tests still pass.
- The first version of the stored-row step failed on a record with two stored versions. The random test found it, and it is fixed.

**Timing** (a parent table with a child table, 8 child rows per parent row, 4 runs, disk reads and writes excluded, code only partly optimized)

| Migration | 35,040 child rows | 175,200 child rows |
| --- | --- | --- |
| Add a column with a default | 0.80 to 0.89 s | 4.2 to 4.6 s |
| Add a column and update a column | 0.88 to 1.02 s | 4.4 to 4.9 s |

- Reading records in bulk instead of one query per record took the first migration from 1.0 to 1.5 s to 0.8 to 0.9 s at 35,040 child rows. The rest is canonicalizing, hashing and updating each record.
- Hashing alone took about 40 ms for the same number of records on the iPhone ([[reliquary-16-spike-and-prototype-findings#16.4 Hash device test|16.4]]). A migration on a phone is unmeasured.

**Not covered.** Only an added column and an `UPDATE` were tested. Migrations that insert or delete records, migrations that are not row-local, and exact `newestBy` ties (the random test gave every edit a different time).

## Several parent tables and composite keys

2 December, same environment as [[reliquary-16-spike-and-prototype-findings#16.1 Pull prototype|16.1]]. Code: `reliquary-pull-prototype.mjs`, now taking a list of record rules and key columns as lists, and `reliquary-multi-test.mjs`. Test schema: `customers` (key `id`) with `addresses`, and `orders` (key `customer_id, order_no`, declared to refer to `customers`) with `order_lines` (composite foreign key).

**Size of the change.** The pull prototype grew from 207 to 237 lines, with about 156 lines changed. The record key is now a list of values, versions and dirty records are filed by parent table, and every step that read one parent table now loops over the rules. Production code will be larger, with types and tests, but the algorithm did not change. The earlier tests pass unchanged with identical counts (108,000 and 72,000 checks).

**Finding.** A trigger that recorded touched records with `INSERT OR IGNORE` failed with a unique-constraint error when the statement that fired it was an upsert, because the firing statement decides the conflict rule. The trigger now tests with `NOT EXISTS`.

**Behavior**

- 26 scripted cases pass: composite records and their lines pulled, different order numbers of one customer not conflicting, the same key on both devices conflicting and resolving by key, a transaction over two tables making a version in each, an order added for a customer deleted elsewhere, a renumbered order, key text with quotes, commas, brackets and non-ASCII, a migration over both tables with a conflict on a composite record, and an older file migrated in memory.
- 300 random histories on 3 devices and 5 records (2 customers, 3 orders) included edits, paired transactions over a customer and an order, deletes, resolves, out-of-date copies and restored files. In 270,000 checks, of which 36,042 were on conflicting records, the stored versions matched the independent model, and every device converged.
- The migration differential test ran 200 histories with and without a migration partway. In 180,000 checks, 25,686 on conflicting records, conflicts and version counts were identical.
- SQLite's `json_array` rejects a blob with "JSON cannot hold BLOB values", so a blob in a key fails the statement.

**Not covered.** Timing, which was not measured again. The key triggers call `json_array`, and bulk reads use row-value `IN`. More than two parent tables, more than one child table per parent, keys of three or more columns, key types other than text and integer, a migration that changes a key, and any check of references between records.