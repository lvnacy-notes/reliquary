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
  - "[[15 Feature Map]]"
tags:
  - reliquary-spec
---


Grouped by the feature set that has to settle them. "Untested" items rest on reasoning or prototypes, not on devices. Only what the first release (F1 to F3) needs settled is listed.

## F2 Device copies

**Versions and pulling**

- How blob values are put into the canonical hash input. The prototype's rows held no blobs.
- Whether a sync tool's conflict copies of a device file are pulled too.
- Whether `query` returns the revision with its rows, so no pull can slip between a read and the `revision` that goes with it. Recommended: a separate method that returns `{ rows, revision }`, so `query` stays as it is.

**Kept copies**

- Untested: storing, pruning and migrating kept copies are not prototyped.

**Untested**

- Whether size and modification time reliably show that a synced file changed.
- What each sync tool does when a file changes in two places, or arrives half written.
- Pull time and peak memory on a phone.
- Whole-file write time on a phone at full-copy sizes.

## Open Items for Later feature sets

The first release does not depend on them. Each is settled in its feature set's own spec.

### F2 Device copies, not needed for the first release

- Whether deletion versions can ever be removed, given that a retired or idle device may still hold the record.
- Whether version vectors need trimming for records edited across many loads.
- Whether a large pull pauses between batches to keep the app responsive.
- Whether a pull of an older-schema file is cached, since it repeats the migration on every pull until the other device updates.
- How, or whether, Reliquary detects a migration that is not row-local. The specification documents the rule and does not check it.
- Timing of a tracked write and a pull with composite keys and several parent tables.
- Device id storage on Android, Windows and Linux, and on a device that never ran the vault.

### F5 Management suite

- Whether restoring a kept copy raises the restored rows' `newestBy` to the shown version's, since Reliquary does not know what the column means.
- Restoring a kept copy is not prototyped.
- Whether the user, through the management tools, may change a database that another plugin owns, apart from Restore a kept copy.

### F6 Shared views and change notice

- How an owner shares views, and how dashboard blocks discover them.
- How a consumer learns that data changed and should refresh.
- Whether read handles share the owner's in-memory copy when the owner is loaded on this device.

### F9 Encryption

See [[15 Feature Map#Encryption (may not ship)|Encryption]] in Feature Map.