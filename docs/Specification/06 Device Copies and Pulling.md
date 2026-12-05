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

## Files

- Each device writes only its own file, `<name>-<device id>.db`, in the database's folder.
- The file holds a full copy: the device's own records and everything it has pulled.
- Queries run on this device's copy. No merged copy is built.
- A plain `UPDATE` works on any record, including one made on another device.
- A database with no `records` has only device-local tables. Each device has its own file, and there is nothing to pull or track.

## When Reliquary pulls

- When the database opens.
- Before `query`, `conflicts()` or `export()`, when another device file's size or modification time has changed since it was last read.
- Never before a `transaction`, so data does not change just ahead of a write.
- Never once Obsidian starts quitting, so the final write does not wait.

## How a pull works

1. Open another device's file in memory.
2. Compare its version records with this copy's.
3. For each record that differs, keep every version that no other version was made from.
4. Apply each file in one transaction. A file that fails is rolled back and reported by `sources()`.
5. Save only if something changed, so devices do not keep rewriting files at each other.

- A pull reads only documented `sql.js` calls: `new Database(bytes)`, `prepare`, `step`, `get`, `getColumnNames`, `run`, `export`, `free` and `close`.
- An older schema is migrated in the in-memory copy before reading. The file is never written.
- A newer schema is skipped and reported by `sources()` until this device's plugins are updated. Reading it could drop new columns and pass that loss on.
- A device with no file of its own builds its copy in memory and creates the file at its first write.
- A new database starts as a copy of another device's file with device-only tables emptied, then pulls the rest. Starting from empty is slow at large sizes ([[reliquary-16-spike-and-prototype-findings#16.1 Pull prototype|16.1]]).
- Pulls run through the database's queue ([[reliquary-10-storage-and-durability#10.2 Writing|10.2]]).
- A read handle's pull never saves.

## Retiring a device

A device's file can be deleted once another device has pulled it and saved. Its records stay in the other copies.

## Cost

Every file holds everything, so storage and sync traffic grow with the number of devices. In the container test, five devices with 35,040 child rows each made 27.9 MB files, about 139 MB in all, against about 21 MB for five separate files with neither full copies nor version tracking.