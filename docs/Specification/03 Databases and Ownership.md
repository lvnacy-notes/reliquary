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
  - "[[Appendix - Open Items]]"
tags:
  - reliquary-spec
---

> [!important]
> Since we desire privacy, we must ensure that each party to a transaction have knowledge only of that which is directly necessary for that transaction.
> —Eric Hughes, _The Cypherpunk Manifesto_, 1993

## Contents

```toc
```

## Terms

| Term | Meaning |
| --- | --- |
| Database | One named store of one owner, kept as one file per device |
| Device file | `<name>-<device id>.db`, written only by that device |
| Copy | A device file, which holds everything that device has pulled |
| Record | A parent row with its child rows |
| Owner | The `consumerId` that first opened the database |
| Version | One state of a record, as Reliquary tracks it ([[reliquary-09-versions-and-conflicts\|section 9]]) |

## Ownership

- A database has one owner. Its owner and name are recorded in a `reliquary_meta` table in every device file.
- `open()` creates or opens a database for its owner. It rejects when the database exists under another owner.
- Only the owner's handle can run `transaction`, `resolve`, `compact`, `flush` or `export`.
- Reliquary places the files ([[reliquary-05-databases-and-ownership#5.3 Placement and registry|5.3]]). The owner never supplies a path.
- Any caller can use `databases()` and `openReadOnly()`. A read handle can query, list sources, list conflicts, read a version and close.
- A read handle pulls into memory like any handle, but writes no file. The owner's handle does the saving.
- Names are unique per owner. Two plugins may each have a database of the same name.
- Reliquary never changes a file it does not own.

## Placement and registry

- Everything lives under `.reliquary/` at the vault root, outside every plugin folder. A plugin uninstall or reinstall wipes the plugin's folder, so nothing is kept there.
- Layout (proposed):

```
.reliquary/
  registry.json
  databases/<owner>/<name>/<name>-<device id>.db
  exports/<owner>/<name>-<timestamp>.db
```

- `consumerId` is used as it is. It is the plugin's manifest id, which Obsidian already controls, and Reliquary adds no rules about it.
- `name` is the consumer's choice and becomes a file name. Reliquary rejects only a name that would leave the database's folder: an empty name, `.`, `..`, or one containing a path separator. Two names that differ only in case count as the same name, because some file systems ignore case.
- Reliquary creates the folders. The consumer supplies only its `consumerId` and the database `name`. For a plugin `my-plugin` and a database `history` that is `.reliquary/databases/my-plugin/history/history-<device id>.db`.
- The registry lists each database: owner and name. An owner's `open()` writes its entry. Writing an unchanged entry changes nothing.
- `databases()` reads it, so dashboards find databases without scanning and before the owning plugin has loaded.
- The registry is a convenience. The owner recorded in each file's `reliquary_meta` is the authority, and a mismatch is reported.
- The registry can be rebuilt from Reliquary's own `databases/` tree. If it is deleted, Reliquary rebuilds it at startup, and owners also register again as they open.
- Two devices registering different databases before a sync can lose one entry. A rebuild or the owner's next open heals it.

## Threat model

Every Obsidian plugin runs in the same process, and Reliquary cannot tell which plugin is calling. A plugin can claim another's `consumerId`, read Reliquary's data, write database files directly or call another plugin's API. Any program on the device can also open the files, because they are ordinary SQLite files in the vault. Reliquary does not try to stop either. Users decide which plugins and tools to install and are expected to review them.

The ownership rule guards against mistakes and misuse of the API. It is not security. Encryption of the files, if it ships ([[reliquary-19-5-encryption|19.5]]), would limit what outside tools can do with them. It would not stop a plugin.

What Reliquary checks, because it costs little:

- Every owner-only call checks the caller's `consumerId` against the registry and the file's `reliquary_meta`.
- `open()` rejects a database owned by another id and shows a notice, so the user sees the attempt. This is the one notice Reliquary raises itself ([[reliquary-10-storage-and-durability#10.4 Reports and notices|10.4]]).
- A read handle has no write path. It runs under `PRAGMA query_only = ON` and has no method that writes a file.
- A device file whose recorded owner differs from the database's owner is not pulled and not saved over.

