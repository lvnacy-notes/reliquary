---
class: archive
category: specification
affiliations:
created: 2026-12-04
modified: 2026-12-05
context:
  - "[[00 Index]]"
  - "[[02 Lifecycle and Readiness]]"
  - "[[04 API]]"
  - "[[06 Device Copies and Pulling]]"
  - "[[07 Versions and Conflicts]]"
  - "[[08 Storage and Durability]]"
  - "[[15 Feature Map]]"
  - "[[Appendix - 03 Glossary]]"
tags:
  - reliquary-spec
---

> Since we desire privacy, we must ensure that each party to a transaction have knowledge only of that which is directly necessary for that transaction.
> —Eric Hughes, _The Cypherpunk Manifesto_, 1993

## Contents

```toc
```

## Definitions

Terms defined in an earlier document are not repeated here. The [[Appendix - 03 Glossary|glossary]] lists every defined term.

- **Consumer id**: The `consumerId` a consumer passes to `open()`. By convention it is the consumer plugin's manifest id. Reliquary cannot verify it.
- **Device id**: The identifier of a device, a random string. It is part of the name of that device's file.
- **`reliquary_meta`**: A table Reliquary keeps in every device file for its own bookkeeping, such as the schema version of Reliquary's own tables. See [[06 Device Copies and Pulling#How a pull works|06 How a Pull Works]]. It is not in the prototype (untested).

## Ownership

- A database has one owner: the consumer. Its consumer and name are recorded in `reliquary_meta` in every device file.
- `open()` creates or opens a database for its consumer. It rejects with `owner-mismatch` when the database exists under another consumer.
- Only the consumer's handle can run `transaction`, `resolve`, `setRetention`, `compact`, `flush`, or `export`.
- Reliquary places the files. The consumer never supplies a path. See [[#Placement and registry]] below.
- Any caller can use `databases()` and `openReadOnly()`. A read handle can query, list sources, list conflicts, read a version, be notified when data changes and when issues arise, and close.
- While the consumer has a handle open on this device, a read handle shares its in-memory copy, so it sees the latest data. It writes no file. The consumer's handle does the saving. For a read handle opened when the consumer has no handle open, see [[02 Lifecycle and Readiness#Handle lifecycle|02 Handle Lifecycle]]. Sharing the copy is untested.
- Names are unique per consumer. Two plugins may each have a database of the same name.
- Reliquary never changes a file it does not own at the behest of a consumer. Only a user may modify database files through Reliquary via the [[07 Versions and Conflicts#Restoring a kept copy|Restore a kept copy]] command or the [[15 Feature Map#1.1.0 Management suite|management suite]].

## Placement and registry

- Everything lives under `.reliquary/` at the vault root.
- Layout (proposed, not prototyped):

```
.reliquary/
  registry.json
  databases/<consumer>/<name>/<name>-<device id>.db
  exports/<consumer>/<name>-<timestamp>.db
```

- `consumerId` is used as is. By convention it is the consumer plugin's manifest id.
- `name` is the consumer's choice and becomes a file name. Reliquary rejects only a name that would leave the database's folder, with `invalid-name`: an empty name, `.`, `..`, or one containing a path separator. Two names that differ only in case count as the same name, because some file systems ignore case.
- Reliquary creates the folders. The consumer supplies only its `consumerId` and the database `name`. For a plugin `my-plugin` and a database `history`, this resolves to `.reliquary/databases/my-plugin/history/history-<device id>.db`.
- The registry lists each database: consumer and name. A consumer's `open()` writes its entry. Writing an unchanged entry changes nothing.
- `databases()` reads it, so dashboards find databases without scanning and before the owning consumer has loaded.
- The registry is a convenience. The consumer recorded in each file's `reliquary_meta` is the authority, and a mismatch is reported.
- The registry can be rebuilt from Reliquary's own `databases/` tree. If it is deleted, Reliquary rebuilds it at startup, and consumers also register again as they open.
- Two devices registering different databases before a sync can lose one entry. A rebuild or the owner's next open heals it.

## Threat model

Every Obsidian plugin runs in the same process, and Reliquary cannot tell which plugin is calling. A plugin can pretend to be another plugin, read Reliquary's data, write database files directly or call another plugin's API. Any program on the device can also open the files, because they are ordinary SQLite files in the vault. Reliquary does not try to stop either; it cannot. Reliquary manages what it can, but ultimately, security relies on the user. Users decide which plugins and tools to install and are expected to review them.

The ownership model guards against mistakes and misuse of the API. It is not security. Encryption of the files, if it ships, would limit what outside tools can do with them. It would not stop a plugin. See [[15 Feature Map#1.2.0 Encryption|Encryption]] for details.

What Reliquary checks:

- Every owner-only call checks the caller's `consumerId` against the registry and the file's `reliquary_meta`, and rejects with `owner-mismatch`.
- `open()` rejects a database owned by another id with `owner-mismatch`, and the error raises a Notice, so the user sees the attempt. See [[04 API#Errors|04 Errors]] and [[08 Storage and Durability#Reports and notices|08 Reports and Notices]].
- A read handle has no write path. Each of its queries runs with `PRAGMA query_only = ON` for the duration of that statement only, and has no method that writes a file.[^1]
- A device file whose recorded consumer differs from the database's consumer is not pulled and not saved over. `sources()` reports it, and `onEvent` delivers a `source-skipped` event with the reason `owner-mismatch`.

[[#Contents|Back to Contents]] 
[[00 Index|Back to Index]] 

---
[^1]: `PRAGMA query_only = ON` is set on a connection. If the read handle and the consumer's handle share one sql.js database, the pragma would also lock the consumer's writes. It is still implementable: sql.js is synchronous, so a read call can set the pragma, run the statement and clear it in a `finally`, with nothing interleaved. It has not been run against a shared connection (untested).