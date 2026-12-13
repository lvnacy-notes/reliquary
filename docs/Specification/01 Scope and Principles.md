---
class: archive
category: specification
affiliations:
created: 2026-12-04
modified:
context:
  - "[[00 Index]]"
  - "[[02 Lifecycle and Readiness]]"
  - "[[03 Databases and Ownership]]"
  - "[[04 API]]"
  - "[[06 Device Copies and Pulling]]"
  - "[[07 Versions and Conflicts]]"
  - "[[10 Export and Outside Tools]]"
  - "[[12 Tests]]"
  - "[[14 Spike and Prototype Findings]]"
  - "[[15 Feature Map]]"
  - "[[Appendix - 03 Glossary]]"
tags:
  - reliquary-spec
---

> People think it's their cell phone that's expensive. Wrong. The value is in the information they keep inside it.
> —Alex Gúzman, _Who Killed Sara? - Season 1 Episode 2_

## Contents

```toc
```

## Definitions

These are the terms this document relies on. The [[Appendix - 03 Glossary|glossary]] lists every defined term and sets apart the ones that look alike.

- **Caller**: Any plugin or tool that calls the API, such as a script or a DataviewJS block. A caller need not be a consumer. Any caller can read any Reliquary database. See [[03 Databases and Ownership#Ownership|03 Ownership]].
- **Conflict**: Two or more versions of one record, with different content, where none was made from the others. See [[07 Versions and Conflicts]].
- **Consumer**: A separate plugin that uses Reliquary to hold databases of its own, and works through the Reliquary API to read and write their data. A plugin that only reads another plugin's database is a caller, not a consumer. A plugin may send only some of its operations through Reliquary and still be a consumer.
- **Copy**: The data a device file holds: that device's own records and everything it has pulled.
- **Database**: One named store of one consumer, kept as one file per device. It is the device files of that consumer and name taken together.
- **Device file**: `<name>-<device id>.db`, written only by its own device and read by the others when they pull.
- **Export**: A standalone database file Reliquary writes on demand. It is not a device file. See [[10 Export and Outside Tools]].
- **Management suite**: The user's tools for the databases Reliquary holds: a settings tab, commands and database tools. See [[15 Feature Map#1.1.0 Management suite|management suite]].
- **Owner**: The consumer a database belongs to. The spec says "owner" only where "consumer" would be confusing, as in "owner-only calls".
- **Pull**: Bringing the changes in other devices' files into this device's copy. See [[06 Device Copies and Pulling]].
- **Record**: A parent row with its child rows. A parent table has a key of one or more columns, which identifies the same record on every device, and each child table points at that key with a foreign key of the same number of columns. The record is the unit Reliquary tracks versions of. See [[04 API]] for the record rule.
- **Registry**: `registry.json`, the list of databases by consumer and name, kept for discovery. See [[03 Databases and Ownership#Placement and registry|03 Placement and Registry]].
- **Version**: One state of a record, as Reliquary tracks it. See [[07 Versions and Conflicts]].
- **View**: An SQL view in a database (`CREATE VIEW`). It is not a screen or a part of any interface. A listed view is one its consumer has marked for the catalog.

## Scope

**First release**

- Databases managed by a single plugin, with durable writes on desktop and mobile. Writes were tested on macOS and an iPhone. Android, Windows and Linux are untested. See [[14 Spike and Prototype Findings#SQLite spike|14 SQLite Spike]].
- One sqlite database file per device; each device file holds a full copy of all data generated between all devices, kept in step by pulling data from each device's file.
- Records may span several tables: any number of parent tables, each with child tables, and single or composite keys. The prototype covered two parent tables with one child table each, and a key of up to two columns. Larger shapes are untested. See [[14 Spike and Prototype Findings#Several parent tables and composite keys|14 Parent Tables and Composite Keys]].
- Readers on the same device see the consumer's latest data and are told when data changes, including changes that arrive from other devices. Readers sharing the consumer's in-memory copy is untested.
- Conflict detection is managed between devices; the consumer decides what to show and which version to keep.
- One command, [[07 Versions and Conflicts#Restoring a kept copy|Restore a kept copy]], for any Reliquary database. No settings tab.
- Read-only access available through the Reliquary API to any Reliquary-managed database, from any plugin, script, or DataviewJS block.
- A registry of databases, for discovery.
- Export of a database on demand.
- Readiness: consumers can ask whether Reliquary is ready, and wait for it.

**Later**

- Database management suite, for Reliquary databases and for SQLite files in the vault that the user points it to, with guidance where Reliquary databases are concerned.
- A catalog of views listed by a consumer with other plugins.
- Encryption of database files, if key management can be solved. See [[15 Feature Map#Encryption (may not ship)|15 Encryption]]. Currently unlikely, but who the fuck knows?

**Considered, but not currently on the roadmap**

- A document (NoSQL) handle.


## Constraints

- `isDesktopOnly` is `false`. Mobile parity is non-negotiable.
- No Node APIs in runtime code.
- Reliquary writes only inside the vault, through the vault adapter, and to Obsidian's own device-local storage.
- Reliquary manages databases and does nothing else. Rules about what the data means stay in the consumer.
- Reliquary reads and writes only inside its own `.reliquary/` tree, and does nothing with files outside it for another plugin. The management suite opens other SQLite files in the vault only when the user points it to them. See [[02 Lifecycle and Readiness#Settings and commands|02 Settings & Commands]].

## Development Guidelines

1. There is no main database.
2. Every device file holds a full copy of the database.
3. Every database works across devices. Vaults can exist in the cloud and on many devices; Reliquary has no control over this. Thus is there no single-device mode.
4. Reliquary pulls other devices' changes automatically.
5. Device files are a storage detail. Operations run over the whole picture, and a device id column is ordinary data that a consumer may store and analyse.
6. A consumer is a plugin with some or all operations through the Reliquary API. Reliquary keeps a registry for discovery and ownership, and issues no secret ids or tokens.
7. A consumer changes only the databases it owns. Any plugin, script or DataviewJS block can read any Reliquary database.
8. Reliquary is meant to be the only writer of the database files it manages, within a vault, at the behest of the consumers who work through it. External SQL tooling can open and change a file; Reliquary has no control over this.
9. Reliquary places every database file itself, under `.reliquary/` at the vault root, named after the owner and the database. A consumer never chooses a path. The vault's sync carries these files, as it carries everything else.
10. Defence-in-depth is built where plausible. Reliquary has little to no control over the behavior of external tooling or plugins built with malicious intent. Reviewing and understanding how a plugin will behave is up to the user.
11. A claim in the spec is tested in a prototype or on a device, or it is marked untested.
12. Code is strict TypeScript and follows the template's Code Style Guide and LVNACY Testing Philosophy: model, controller and adapter layers, with load-bearing behaviors named in `docs/TESTING.md` and a coverage ratchet instead of a target. The API is stable once the load-bearing behaviors in [[12 Tests]] are covered.
13. Each feature set will have its own spec before its development begins. This spec holds the philosophy, principles, guidelines, operations, and [[15 Feature Map|feature map]].

[[#Contents|Back to Contents]] 
[[00 Index|Back to the Index]] 
