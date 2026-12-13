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

## Saving changes

The consumer holds changes it cannot afford to lose until Reliquary confirms them.

1. The consumer records the change in its own backup.
2. It sends the change with `transaction()`.
3. It calls `flush()`.
4. On success, it clears the backup.
5. On failure, or when Reliquary reloads first, it keeps the backup and resends later.

Resent writes must be safe to repeat, for example upserts. A resent write that leaves a record's content unchanged adds no version ([[reliquary-09-versions-and-conflicts#9.2 Tracking|9.2]]).

## Responsibilities

| Reliquary | Consumer |
| --- | --- |
| Runs the engine and holds the in-memory database | Defines the schema, migrations, views and data rules |
| Executes queries and transactions | Decides what to read and change |
| Queues, writes and recovers files | Decides when to open, flush and close |
| Pulls other devices' changes and detects conflicts | Decides what to show and which version to keep |
| Reports whether a write succeeded | Keeps a backup of changes it cannot lose until success |

## Stale reads

A pull can arrive between a consumer's read and its write. A write calculated from the old read then replaces the pulled version without a conflict. `transaction` with `ifRevision` rejects such a write, and the consumer reads again. Consumers that edit a record by building on what they read should use it.