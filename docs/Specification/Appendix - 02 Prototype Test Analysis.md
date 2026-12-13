---
class: archive
category:
  - specification
affiliations:
created: 2026-12-07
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
  - "[[Appendix - 01 Open Items]]"
  - "[[Appendix - 03 Glossary]]"
tags:
  - reliquary-spec
---

# Reliquary prototype test analysis (2026-12-07)

## Verdict

All three `.mjs` suites pass, and every High-severity problem found by probing is fixed. Some smaller problems remain open. Run with Node 22, sql.js 1.17.0, @noble/hashes 2.5.0, in a Linux container (no device or Obsidian testing).

## The `.js` files

They are not duplicates of the `.mjs` modules. They are standalone prototypes of earlier designs, and nothing imports them.

- `reliquary-conflict-prototype.js`: version vectors where a device copies a record in ("adopt") before editing it. The pull design replaced this.
- `reliquary-merge-prototype.js`: builds a merged database from all device files. The spec now says no merged copy is built.

**They can be removed.** `14 Spike and Prototype Findings` cites neither, and their three missing cases are now in `reliquary-pull-test.mjs`:

- Garbage, truncated, empty and part-way-failing files leave data unchanged, and a later good copy is accepted.
- Two devices resolving differently conflict again, and a further resolve settles both.
- Integer, real, text, blob and null survive a pull. An integer above 2^53 does not: the test records the rounding as a known limit. The merge prototype kept it exact only with its `BIGINT=1` switch.

## What is tested and passes

| Suite | Scripted checks | Random testing | Time |
| --- | --- | --- | --- |
| `pull-test` | 48 | 300 histories (108,000 checks), plus 300 with blobs and outside writes | 40 s |
| `migrate-test` | 37 | 200 histories, each with no migration, an added column and a table rebuild, plus 200 with a deleting migration | 40 s |
| `multi-test` | 24 | 300 histories (270,000 checks), plus 200 with and without a migration | 59 s |

- **Pulling:** records and plain updates travel between devices; a repeated pull changes nothing; devices converge after exchanging files.
- **Versions:** a resent write adds none; identical edits do not conflict; a newer edit wins even with a slow clock when it was made from the older one.
- **Conflicts:** concurrent edits show the same version on both devices; a third device gets both from one file; resolving propagates.
- **Deletes:** they propagate; an old file does not revive a record; delete against edit shows the edit, flagged.
- **Restored old file:** later edits are flagged as a conflict.
- **Stale reads:** the hazard is reproduced, and `ifRevision` rejects it.
- **Migrations:** no new versions; newer files skipped; older files migrated in memory; unshown versions migrated too; a failed migration rolls back.
- **Table rebuilds:** change tracking survives both rebuild orders, with a conflict open, and after a failed rebuild.
- **Bad files:** refused with data unchanged.
- **Blobs:** survive in versions that are not shown, through a resolve and a migration.
- **Outside writes:** an edit, insert or delete made by another tool becomes a version.
- **Migrations that delete:** recorded as deletions, including on either side of a conflict.
- **Unique constraints:** those that could collide between records are refused.
- **Several tables, composite keys:** records stay independent; renumbering a key is a delete plus a new record; unusual key text round-trips; the two record rule checks reject bad rules.

Known limit, shown by a test: during a conflict, an edit with an old timestamp is stored but not shown.

## Fixed

The new tests for each fix fail against the earlier code and pass now.

| Problem | Fix |
| --- | --- |
| A migration that rebuilt a table dropped Reliquary's triggers, so later edits never synced | `migrate()` removes the triggers first and recreates them after, in the same transaction |
| Resolving to a version holding a blob threw | Stored rows encode blobs and decode them on the way out |
| A `UNIQUE` non-key column could block a whole file's pull, or let `INSERT OR REPLACE` remove a record unseen | A shared table's unique constraints, primary key included, must contain the record key. Otherwise `open()` or the migration fails |
| A migration that deleted records made other devices' pulls crash | The version is relabelled as a deletion, and the data rows are brought in line with the version now shown |
| An outside SQL tool's edit made other devices' pulls crash | The triggers' marks are turned into a version, on open and (in memory) on pull |

Choices made in these fixes, to confirm:

- **Unique constraints:** a child table with its own `INTEGER PRIMARY KEY` row number is now refused, because two devices would hand out the same numbers. `04` lists two checks for `invalid-records`; this is a third.
- **Outside writes:** they count as edits, with `outside` as the device id. The `newestBy` value is whatever the tool left, so in a conflict the outside edit may not be the one shown. `10` was not available to check this against.
- **Changes that leave no mark** (the tool removed the triggers): a pull that would need the lost rows fails with a clear message and changes nothing. Other such changes can go unnoticed.

Files already affected by the old code (lost triggers, blobs already stored wrongly) are not repaired.

## Open problems

Numbers in brackets refer to `reliquary-probe.mjs`. Docs 07 to 13 and 15 were not available, so some may already be addressed as rules there.

| Severity | Problem | Suggested fix |
| --- | --- | --- |
| Medium | Records inserted by a migration get no version, so they are not pulled, and deleting one does not reach a device that also has it | Create versions for inserted records, the same on every device |
| Medium | A migration that changes the `newestBy` column does not update the stored `newest`, so conflicts are ranked on old values. [8] | Recompute `newest` with the hashes |
| Medium | Integers above 2^53 are silently rounded by a pull. [3] | Use BigInt reads, or state the limit |
| Low | `newestBy` of NULL against 0 picks a different version depending on list order, so devices could disagree. [10] | Order NULL explicitly |

## Weaknesses in the tests

- `migrate-test`, "the pulled copy equals one that migrated itself": it asserts `b.migrate() ?? true`, which is always true. The label comparison on the next line does the real check.
- The random models reuse the prototype's `hashOf` and `shownOf`, so a flaw in either would not be caught.
- Random data has no NULLs. Blobs appear only in the outside-write histories, which check convergence and matching hashes but not against an independent model.
- No `.mjs` test covers a failing statement in `transaction`. It rolled back correctly in a probe [5].

## Spec points to correct or confirm

- `06` lists the `sql.js` calls a pull uses. The prototype also uses `exec`, `bind` and `getAsObject`.
- `04` makes `children` optional in `RecordRule`; the prototype requires it (from reading the code).

## Not prototyped

Handles, `query` and its read-only guard, `onChange`, `onEvent`, `sources()`, `flush`, `close`, `compact`, `export` to the vault, `readVersion`, the registry, ownership checks, `reliquary_meta` and its schema version, error codes and Notices, kept copies and retention, device-local tables, seeding a new database from another file, and anything on a real device.