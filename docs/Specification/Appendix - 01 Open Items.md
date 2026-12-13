---
class: archive
category: specification
affiliations:
created: 2026-12-04
modified: 2026-12-07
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
  - "[[15 Feature Map]]"
  - "[[Appendix - 03 Glossary]]"
tags:
  - reliquary-spec
---


Grouped by the feature set that has to settle them. "Untested" items rest on reasoning or prototypes, not on devices. Only what the first release (F1 to F3) needs settled is listed.

## Core

**Errors**

- Every rejection that [[08 Storage and Durability]] describes needs a code in the [[04 API#Errors|04 Errors]] table. The table claims to be complete, so 08 has to match it.

**Notices**

- [[08 Storage and Durability]] has to state the batching: collection per database, the grouped console entry, counting a repeat of the same database, file and reason, which events are collected, and delivery when the last handle on a database closes or when Reliquary unloads.
- [[09 Consumer Guidelines]] has to recommend short open windows. [[02 Lifecycle and Readiness#Handle lifecycle|02 Handle Lifecycle]] links to it.
- `write-failed` is both a rejection code and an event type. A failed `flush()` and the matching event are one problem and share one entry. Whether a write that is still being retried counts as a problem is unsettled, and depends on how 08 defines retry.
- [[03 Databases and Ownership#Placement and registry|03 Placement and Registry]] says a mismatch between the registry and a file's `reliquary_meta` "is reported", without saying how. [[08 Storage and Durability]] has to say whether it is an event, a Notice or a console entry, and whether it is collected with the other problems for the database.

**Untested**

- The `reliquary:ready` event on a device, and the `failed` state, which has never been produced.
- Read handles sharing the consumer's in-memory copy, what they do after the consumer's handle closes, and `PRAGMA query_only` set and cleared around each statement on that shared connection.
- The 30 second check of other device files, and the check when the app returns to the foreground, on a device. Timers all but stop while the phone app is hidden.
- Durable writes on Android, Windows and Linux.

## Device copies

**Versions and pulling**

- How blob values are put into the canonical hash input. The prototype's rows held no blobs.
- Whether a sync tool's conflict copies of a device file are pulled too.
- Whether `query` returns the revision with its rows, so no pull can slip between a read and the `revision` that goes with it. Recommended: a separate method that returns `{ rows, revision }`, so `query` stays as it is.

**Kept copies**

- Whether restoring a kept copy raises the restored rows' `newestBy` to the shown version's, since Reliquary does not know what the column means.
- Untested: storing, pruning and migrating kept copies, retention, the rule that a pull does not take in an expired kept copy, and restoring are not prototyped.

**Untested**

- Whether size and modification time reliably show that a synced file changed.
- What each sync tool does when a file changes in two places, or arrives half written.
- Pull time and peak memory on a phone.
- Whole-file write time on a phone for tracked files above 23.37 MB, the largest file the SQLite spike saved there.
- More than two parent tables, more than one child table per parent, keys of three or more columns, and key types other than text and integer.

## Open Items for Later feature sets

The first release does not depend on them. Each is settled in its feature set's own spec.

### Device copies, not needed for the first release

- Whether deletion versions can ever be removed, given that a retired or idle device may still hold the record.
- Whether version vectors need trimming. Every open adds an actor and none is ever dropped, so a record edited across many loads carries one entry per load. The growth is unmeasured.
- Whether a large pull pauses between batches to keep the app responsive.
- Whether a pull of an older-schema file is cached, since it repeats the migration on every pull until the other device updates.
- How, or whether, Reliquary detects a migration that is not row-local. The specification documents the rule and does not check it.
- Timing of a tracked write and a pull with composite keys and several parent tables.
- Device id storage on Android, Windows and Linux, and on a device that never ran the vault.

### Management suite

- Whether the user, through the management tools, may change a database that another plugin owns, apart from Restore a kept copy.
- Whether the user can set or change a database's retention. The first release has no settings tab, so only the consumer sets it, with `open()` and `setRetention()`. [[02 Lifecycle and Readiness#Settings and commands|02 Settings and Commands]] assigns retention options to the management suite.

### Shared views

- How a consumer lists views, and how dashboard blocks discover them.

### Encryption

See [[15 Feature Map#Encryption (may not ship)|Encryption]] in Feature Map.