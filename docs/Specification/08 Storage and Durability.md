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
  - "[[09 Consumer Guidelines]]"
  - "[[10 Export and Outside Tools]]"
  - "[[11 Structure and Source Map]]"
  - "[[12 Tests]]"
  - "[[13 Documentation]]"
  - "[[14 Spike and Prototype Findings]]"
  - "[[15 Feature Map]]"
  - "[[Appendix - 01 Open Items]]"
  - "[[Appendix - 03 Glossary]]"
tags:
  - reliquary-spec
---
> Strong cryptography is great at protecting information from prying eyes, but using cryptography is a matter of risk management rather than finding panaceas.
> —Michael Goldstein, _Meditations on Cypherpunk Nightmares_, 2014

## Contents

```toc
```

## Files

- The engine is the inline `sql.js` build, loaded on first use. Its Node-only imports (`node:fs`, `node:crypto`) are replaced with stubs at build time, so `main.js` loads no Node module. The licence text is written into `main.js`.
- Databases live in Reliquary's `.reliquary/databases/` tree ([[reliquary-05-databases-and-ownership#5.3 Placement and registry|5.3]]), never in a plugin folder, because uninstalling a plugin wipes its folder.
- Every read and write of a database file goes through the vault file adapter. The files are plain SQLite. Before any bytes reach `sql.js`, `detectFormat` identifies the file from its first bytes ([[reliquary-10-storage-and-durability#10.3 Unusable files|10.3]]). A later file format, such as encryption ([[reliquary-19-5-encryption|19.5]]), would add its transform to the adapter.
- The device id is a random string kept with `app.saveLocalStorage` and `app.loadLocalStorage`. It is created at first use.
- A device's local storage is separate for each vault. Moving, renaming or copying a vault gives the device a new id, and so a new file. The old file stays, is pulled like any other, and old files accumulate.
- A device-local record kept by a plugin is lost with the old id. This includes a consumer's journal.
- An unreadable file from another device is left untouched and left out, and reported by `sources()` and a `source-skipped` event.

## Writing

- The database is held in memory and written whole through the vault adapter.
- A write goes to `<file>.tmp`, then the old file is removed, then the temporary file is renamed, because neither the desktop nor the phone adapter renames onto an existing file.
- At startup a leftover `.tmp` is deleted when the database file exists, and used when it is missing. A stranded `.tmp` is never written over.
- Writes, pulls, exports and compaction run one at a time through one queue per database.
- Writes are debounced, and flushed when the app goes to the background, at quit and in `onunload`. No flush is guaranteed to finish.
- A write that has not finished after 15 seconds counts as failed, so that it cannot block the writes behind it. A failed write rejects `flush()`, sends a `write-failed` event and is retried at the next scheduled write. The in-memory database is kept.
- A step of an abandoned write that finishes later is followed at once by a new write. A write during which that happens is not counted as saved.
- A reloaded plugin touches no file until the previous instance's last write has finished or been abandoned.
- Once Obsidian starts quitting, the one write handed to its quit tasks is the last.

## Unusable files

- `detectFormat` runs on every file, this device's and other devices', before it is loaded. A file that begins with the SQLite header is plain. A file that begins with a Reliquary header this version does not know is left untouched and reported: another device's file is skipped and `sources()` shows why, and this device's file makes calls on that handle reject. It is never renamed, because it may be a newer format or one that needs a key. In the first release no Reliquary header is known. A file with neither header is unusable, as below.
- This device's file, when it is not a readable SQLite database, is renamed `<name>.corrupt-<epoch ms>` and a `file-set-aside` event names it. A new database starts, from another device's file if there is one.
- This device's file, when its `user_version` is newer than the consumer's migrations or a migration fails, is left untouched. Calls on that handle reject with the cause.

## Reports and notices

The consumer raises notices. Reliquary gives the consumer what it needs to run its operations and to troubleshoot, and the consumer decides what the user sees and how it is worded.

- A failed call rejects with the cause. This covers `open`, `query`, `transaction`, `flush`, `resolve`, `compact` and `export`.
- `sources()` reports the state of every other device file: pulled, or left out and why.
- A registry entry that names a different consumer than the files' `reliquary_meta` is corrected from the files, which are the authority. See [[03 Databases and Ownership#Placement and registry|03 Placement and Registry]]. The details go to the console, and Reliquary raises a Notice. Not prototyped.
- Problems that happen with no call waiting, such as a scheduled write that fails or a file left out of a pull, are sent as events to the listeners of the handle (`onEvent`, [[reliquary-06-api|section 6]]): `write-failed`, `source-skipped` and `file-set-aside`.
- Reliquary raises one notice itself: when a plugin tries to open a database that another plugin owns ([[reliquary-05-databases-and-ownership#5.4 Threat model|5.4]]). The plugin making the attempt is the one that cannot be trusted to report it.

## Migrations

- The schema version is held in `PRAGMA user_version`. Each migration runs in a transaction.
- `views` are dropped and recreated on every open.
- Migrations must give the same result on every device. A migration creates no version.
- A content hash is a label for a version's content under the schema it was made with, kept in `reliquary_versions`. A migration can change content, so after it runs Reliquary re-derives the labels, in the same transaction:
  - For each record's shown version, the label is the hash of the migrated rows in the data tables.
  - Each version that is not shown keeps its rows as JSON. Reliquary migrates those rows by running the same migration statements on a scratch copy that holds only that version, then re-hashes them.
- Kept copies in `reliquary_resolved` are migrated the same way as stored versions, so a restore after a migration gives rows in the current schema.
- Because stored versions are migrated one at a time, migration statements must be row-local: what a statement does to a record depends only on that record's own rows, not on other records or other tables. Reliquary does not check this.
- Without this step the data tables and the stored label of the shown version disagree, and a pull fails ([[reliquary-16-spike-and-prototype-findings#16.5 Migration prototype|16.5]]).
- A migration that fails is rolled back and leaves the file at its earlier version ([[reliquary-10-storage-and-durability#10.3 Unusable files|10.3]]).
- After a migration, versions of one record with exactly equal `newestBy` values may be shown in a different order, because the tie-break uses the hash. Every device that has migrated shows the same one.
- Pulling an older file runs the migration on the in-memory copy each time ([[reliquary-08-device-copies-and-pulling#8.3 How a pull works|8.3]]). That costs about as much as migrating the file ([[reliquary-16-spike-and-prototype-findings#16.5 Migration prototype|16.5]]).