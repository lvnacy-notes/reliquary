---
class: archive
category: specification
affiliations:
created: 2026-12-04
modified: 2026-12-05
context:
  - "[[00 Index]]"
  - "[[01 Scope and Principles]]"
  - "[[02 Lifecycle and Readiness]]"
  - "[[03 Databases and Ownership]]"
  - "[[04 API]]"
  - "[[05 Reading and Writing]]"
  - "[[07 Versions and Conflicts]]"
  - "[[08 Storage and Durability]]"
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

> It used to be on the Internet no one knew you were a dog. Now not only does everyone know that you are a dog, they know what kind of a dog you are, who you run with, where you hide your bones, the accidental piddle behind the couch, the fight you got into with the boxer, and your thoughts on the hot poodle down the street.
> ― Nancy E. Willard

## Contents

```toc
```

## Files

- Each device writes only its own file, `<name>-<device id>.db`, in the database's folder.
- The file holds a full copy: the device's own records and everything it has pulled.
- Queries run on this device's copy. No merged copy is built.
- A plain `UPDATE` works on any record, including one made on another device.
- A database with no `records` has only device-local tables. Each device has its own file, and there is nothing to pull or track.

## When Reliquary pulls

- When the database opens.
- Before `query`, `conflicts()`, or `export()`, when another device file's size or modification time has changed since it was last read.
- A transaction does not trigger a pull. A pull already in the queue still runs ahead of it.
- While any handle is open on a database, Reliquary checks the other device files' size and modification time about every 30 seconds, and once when the app returns to the foreground. If one changed, it pulls. The check and the pull run through the database's queue and do not run once Obsidian starts quitting. The interval is fixed.
- A database is pulled once per device, not once per handle, because same-device readers share the consumer's in-memory copy.

## How a pull works

1. Open another device's file in memory.
2. Compare its version records with this copy's.
3. For each record that differs, keep every version that no other version was made from.
4. Apply each file in one transaction. A file that fails is rolled back and reported by `sources()`.
5. Save only if something changed, so devices do not keep rewriting files at each other.
6. A pull that changes data notifies readers with `cause: "pull"`.

- A pull reads only documented `sql.js` calls: `new Database(bytes)`, `prepare`, `step`, `get`, `getColumnNames`, `run`, `export`, `free`, and `close`.
- A file with an older consumer schema is migrated in memory before reading. The file on disk is never written.
- A file with a newer consumer schema is skipped and reported by `sources()` until this device's consumer is updated. Reading it could drop new columns and pass that loss on.
- Reliquary's own tables have a schema version too, recorded in `reliquary_meta`. A Reliquary release that changes a `reliquary_` table raises it. A file with an older version is migrated in memory like any older schema. A file with a newer version is skipped and reported by `sources()` until this device's Reliquary is updated, because reading it could drop what the newer tables hold, such as version vectors and kept copies. Reliquary's version is checked first, so a file that is newer in both is reported as `newer-reliquary`.
- A new database starts as a copy of another device's file with device-local tables emptied, then pulls the rest. Starting from empty is slow at large sizes. See [[14 Spike and Prototype Findings#Pull prototype|14 Pull Prototype]] for reference.
- Pulls run through the database's queue. See [[08 Storage and Durability#Writing|08 Writing]].
- A read handle's query can trigger a pull. When the consumer has the database open on this device, the pull updates the consumer's in-memory copy through the database's queue, and the database saves it, per step 5 above. The read handle writes no file.
- When the consumer has not opened the database on this device, there is no copy to share. The read handle has its own copy, and its pull never saves.

## Retiring a device

A device's file can be deleted once another device has pulled it and saved. Its records stay in the other copies. The management suite shows when each database was last updated on each device, so the user can see that another device has taken the retiring device's changes in.

## Cost

Every file holds everything, so storage and sync traffic grow with the number of devices. In the container test, five devices with 35,040 child rows each made 27.9 MB files, about 139 MB in all, against about 21 MB for five separate files with neither full copies nor version tracking.