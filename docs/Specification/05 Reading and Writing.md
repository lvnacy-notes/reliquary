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
  - "[[Appendix - 01 Open Items]]"
  - "[[Appendix - 03 Glossary]]"
tags:
  - reliquary-spec
---

> “Personalization is based on a bargain. In exchange for the service of filtering, you hand large companies an enormous amount of data about your daily life—much of which you might not trust your friends with.”
> ―Eli Pariser, _The Filter Bubble: What the Internet is Hiding From You_ 

## Contents

```toc
```

## Reading

- A consumer reads with `query()`, and a script or another plugin reads through a read handle. Statement rules are in [[04 API#Member Reference|04 Member Reference]].
- A reader on the same device sees committed data without waiting for a save.
- Another device's changes arrive by a pull, so a read can lag behind that device by the sync tool's delay plus the pull timer's interval. See [[06 Device Copies and Pulling#When Reliquary pulls|06 When Reliquary Pulls]].
- A consumer refreshes what it displays from `onChange`. `revision` is not a change signal. It rises only on pulls, so a consumer's own writes never fail its `ifRevision`.

## Saving changes

The consumer holds changes it cannot afford to lose until Reliquary confirms them.

1. The consumer records the change in its own backup.
2. It sends the change with `transaction()`.
3. It calls `flush()`.
4. On success, it clears the backup.
5. On failure, or when Reliquary reloads first, it keeps the backup and resends later.

`transaction()` resolves when the change is applied in memory, where readers on this device see it at once. Only `flush()` confirms that it is on disk.

Resent writes must be safe to repeat. A resent write that leaves a record's content unchanged adds no version. See [[07 Versions and Conflicts#Tracking|07 Tracking]].

## Responsibilities

| Reliquary | Consumer |
| --- | --- |
| Runs the engine and holds the in-memory database | Defines the schema, migrations, views, and data rules |
| Executes queries and transactions | Decides what to read and change |
| Queues, writes, and recovers files | Decides when to open, flush, and close |
| Pulls other devices' changes and detects conflicts | Decides what to show and which version to keep |
| Reports whether a write succeeded | Keeps a backup of changes it cannot lose until success |
| Places and names the file | Chooses the database name |
| Keeps same-device readers on the latest data and tells them when it changes | Refreshes what it displays |

## Stale reads

A pull can arrive between a consumer's read and its write, at any time while a handle is open, because a timer pulls other devices' changes in the background. A write calculated from the old read then replaces the pulled version without a conflict. `transaction` with `ifRevision` rejects such a write, and the consumer reads again. Consumers that edit a record by building on what they read should use it.