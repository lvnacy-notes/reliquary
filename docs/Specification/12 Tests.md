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
  - "[[13 Documentation]]"
  - "[[14 Spike and Prototype Findings]]"
  - "[[15 Feature Map]]"
  - "[[Appendix - 01 Open Items]]"
  - "[[Appendix - 03 Glossary]]"
tags:
  - reliquary-spec
---


Tests follow the LVNACY Testing Philosophy. The cases below are the load-bearing behaviors of Reliquary and go into `docs/TESTING.md`, each with its status. Each is silent and wrong, destructive, fatal to the host, cumulative, or outside Reliquary's control:

| Group | Why it is load-bearing |
| --- | --- |
| Pulling and versions, migrations | Silent and wrong, or destructive: a wrong version shown, a record lost or brought back |
| Reading and writing | Destructive and fatal to the host: lost writes, a write that never finishes, a write after quit |
| Ownership and access | Destructive: another plugin changing a database, or a reader blocking its writer |
| Change notice and timer | Silent and wrong: a reader shows stale data and nothing says so |
| Platform | Outside our control: `app.plugins.plugins` access, adapter behavior, local storage, file times and Web Crypto differ by platform |

- One case per logical branch. Time is driven by an injected clock and fake timers, with no real waits.
- Model and controller tests are co-located. A test that connects two devices, or the queue to the adapter, goes in `test/`.
- Adapters get thin tests against `obsidian-test-mocks`. The behavior of Obsidian, `sql.js` and the sync tool is not tested, only what Reliquary does with it. What can only be seen on a device stays in the platform list.
- No snapshots, and no `any`.
- Each case must exist before the API leaves experimental status. The prototype covers those marked P, on two parent tables, one with a composite key, each with one child table. Its random-history tests are seeded and port to the model layer as they are.

**Pulling and versions**

- A plain `UPDATE` on a pulled record, with the local clock behind (P)
- A resent upsert adds no version (P)
- Concurrent edits: both devices show the same version, and a conflict is reported (P)
- A third device receives both versions from one file (P)
- `resolve` reaches the other devices (P)
- A delete reaches other devices, and an old file does not bring the record back (P)
- A delete against an edit is a conflict (P)
- Resolving to a deletion (P)
- Identical edits on both devices are not a conflict (P)
- A restored old file that is then edited is flagged, not silent (P)
- A pull between a read and a write, with and without `ifRevision` (P)
- An edit with an old timestamp is kept and not shown (P)
- A second pull of the same file changes nothing (P)
- After every device exchanges files, all hold identical data (P)
- Random histories on several devices match an independent model of each version's ancestors (P)
- Composite keys: different key values do not conflict, the same key on both devices does, `resolve` by key, children follow the parent, awkward key text round-trips (P)
- Two parent tables: one transaction over both, a reference left dangling by a delete on another device, a changed key column (P)
- Random histories over two parent tables and composite keys match the model (P)
- A blob in a key, a key column of another type, and a rule that lists a table twice are rejected
- Foreign keys are found off at `open()`, and a statement cannot turn them on
- A kept copy is stored by `resolve`, removed after the retention, and not taken in by a pull once it is older than the retention
- Restore a kept copy: it is shown on every device, replaces conflicting versions, keeps the replaced version, restores a deletion, and works on a database another consumer owns
- A file with an older consumer schema is migrated in memory and not written, and a file with a newer consumer schema is skipped and reported by `sources()` as `newer-schema`
- A file with an older Reliquary schema version in `reliquary_meta` is migrated in memory and not written
- A file with a newer Reliquary schema version is skipped, reported by `sources()` and `source-skipped` as `newer-reliquary`, and not saved over
- A file that is newer in both its consumer schema and its Reliquary schema is reported as `newer-reliquary`
- A new database started from another device's file, with its own file created by the first pull that changes data
- A failed file in a pull rolls back and does not stop later files

**Ownership and access**

- `open()` rejects another owner's database, with a notice
- A read handle cannot write, and its pull saves nothing
- A read handle's query runs with `query_only` set for that statement only. It is cleared after the query succeeds and after it fails
- A consumer's `transaction` is unaffected by a reader's query, including a query that fails and one that runs between two of the consumer's transactions
- On the same device, a read handle sees a consumer's committed change before the file is saved
- `databases()` lists registered databases, and after the registry is deleted, lists each as its owner reopens it
- A file whose recorded owner differs is not pulled and not saved over

**Change notice and timer**

- A change event reaches a read handle's listeners after a local `transaction`, `resolve` or restore, and after a pull that changes data. A pull that changes nothing sends none
- `revision` rises with each pull that changes data and does not rise for a local `transaction`
- The timer pulls when another device file's size or modification time has changed, and does nothing when none has
- The timer also checks once when the app returns to the foreground
- The timer runs only while a handle is open on the database, and stops when the last one closes
- A pull on the timer runs through the database's queue, after any write already waiting

**Reading and writing**

- `query` rejects INSERT, UPDATE, DELETE, DROP, PRAGMA, ATTACH, BEGIN and multi-statement strings
- `transaction` applies every statement or none
- A write that never finishes does not block later ones
- No write after quit begins
- A leftover `.tmp` file in each case
- An unreadable file is renamed, and a new database starts
- A newer `user_version` is left untouched and calls reject
- A failed migration rolls back
- A failed write is retried
- Writes, pulls and exports run in order
- A late step of an abandoned write is followed by a new write
- A reload waits for the previous instance
- A failed scheduled write, a source left out of a pull and a file set aside each send an event to the handle's listeners
- `export` never overwrites and never takes a device file's name

**Migrations**

- Both devices run the same migration, then pull: labels match the data rows, both devices hold the same label, nothing is created, and the pull changes nothing (P)
- A write sent again after a migration adds no version (P)
- A device on the old schema skips a newer file, and takes it after it migrates (P)
- A migrated device pulls an older file, which is migrated in memory with no false conflict (P)
- A value-changing migration with an unresolved conflict: the conflict survives, stored versions are migrated, and resolving to one gives migrated rows (P)
- Devices that migrate independently, then edit different records, converge (P)
- A failed migration is rolled back (P)
- A deleted record stays deleted across a migration (P)
- A kept copy is migrated with the stored versions
- The same random history with and without a migration partway reports identical conflicts and version counts (P)
- A migration that inserts or deletes records
- A migration over two parent tables, with a conflict on a composite-key record (P)
- The same random history over two parent tables with and without a migration partway reports identical conflicts and version counts (P)
- A migration whose statements are not row-local
- The same record gives the same hash on every platform. The `reliquary-hash-spike` plugin runs eleven fixed records. It passed on macOS and the iPhone ([[reliquary-16-spike-and-prototype-findings#16.4 Hash device test|16.4]])

**Platform**

- Load order, reload and disable with two plugins, on desktop and mobile
- Final rows survive quit, loss of focus and force close across two plugins
- Android, Windows and Linux