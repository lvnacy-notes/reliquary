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

> [!note]
> People think it's their cell phone that's expensive. Wrong. The value is in the information they keep inside it.
> —Alex Gúzman, _Who Killed Sara? - Season 1 Episode 2_

Reliquary is an Obsidian plugin that runs SQLite databases on behalf of other plugins. It owns the engine, the files, durable saving, ownership, and combining the copies that different devices write. Each consumer plugin owns its schema and its data rules.
## Contents

```toc
```

## Scope

**First release**

- Databases managed by a single plugin, with durable writes on desktop and mobile.
- One sqlite database file per device; each device file holds a full copy of all data generated between all devices, kept in step by pulling data from each device's file.
- Records may span several tables: any number of parent tables, each with child tables, and single or composite keys.
- Conflict detection is managed between devices; the consumer[^1] decides what to show and which version to keep.
- Read-only access available through the Reliquary API to any Reliquary-managed database, from any plugin, script, or DataviewJS block.
- A registry of databases, for discovery.
- Export of a database on demand.
- Readiness: consumers can ask whether Reliquary is ready, and wait for it.

**Later**

- Database management suite, for Reliquary databases and for SQLite files in the vault that the user points it to, with guidance where Reliquary databases are concerned.
- Views an owner shares with other plugins.
- Encryption of database files, if key management can be solved ([[reliquary-19-5-encryption|19.5]]). It may not ship.

**Not planned**

- A document (NoSQL) handle.
- Moving files between devices. The user's sync tool does that.
- Settings that differ per device.
- Opening, reading or writing, through the API, any file that is not a database Reliquary placed itself. Only the management suite does, when the user points it to a file in the vault ([[reliquary-04-lifecycle-and-readiness#4.1 Settings and commands|4.1]]).
- A settings tab, commands or any other user-facing tool in the first release. They arrive with the management suite, the release after it ([[reliquary-04-lifecycle-and-readiness#4.1 Settings and commands|section 4.1]]).

**Consumers**

| Consumer | What it needs | When |
| --- | --- | --- |
| Tab Candy dashboard blocks | Query existing databases, show results on new tabs, refresh | Later |
| Archivist companion | In the vault, its databases are managed through Reliquary, which places them and opens no file outside its tree for it. The Archivist CLI reads the files from outside the vault ([[reliquary-12-export-and-outside-tools#12.1 Outside tools\|12.1]]) | Later |

The API is experimental until two plugins have used it. [[reliquary-19-feature-map|Section 19]] maps the feature sets and their release estimates.

## Constraints

- `isDesktopOnly` is `false`. Everything works on mobile.
- No Node APIs in runtime code.
- Reliquary writes only inside the vault, through the vault adapter, and to Obsidian's own device-local storage.
- Reliquary manages databases and does nothing else. Rules about what the data means stay in the consumer.
- Reliquary opens no file or folder that a consumer names. Through the API it creates, reads and writes only inside its own `.reliquary/` tree, and it does nothing with files outside it for another plugin. The management suite opens other SQLite files in the vault only when the user points it to them ([[reliquary-04-lifecycle-and-readiness#4.1 Settings and commands|4.1]]).

## Development Guidelines

1. Every database works across devices. Vaults live in the cloud and on many devices, and Reliquary has no control over that, so there is no single-device mode. Every device file holds a full copy of the database.
2. Reliquary pulls other devices' changes automatically.
3. A copy of a database is exported on demand, to a place Reliquary chooses. There is no main database.
4. Reliquary is the only writer of database files that it supports. A tool outside it can open and change a file, and Reliquary cannot stop it. Outside tools are asked to read only ([[reliquary-12-export-and-outside-tools#12.1 Outside tools|12.1]]).
5. Device files are a storage detail. Operations run over the whole picture, and a device id column is ordinary data that a consumer may store and analyse.
6. Settings, including retention, are vault-wide. Reliquary has no per-device settings.
7. A plugin changes only the databases it owns. Any plugin, script or DataviewJS block can read any Reliquary database.
8. An owner is the plugin's manifest id. Reliquary keeps a registry for discovery and ownership, and issues no secret ids or tokens.
9. Reliquary places every database file itself, under `.reliquary/` at the vault root, named after the owner and the database. A consumer never chooses a path. The vault's sync carries these files, as it carries everything else.
10. Defence in depth is built where it is cheap. Reliquary does not defend against a plugin the user installed that is written to misbehave. Reviewing plugins is the user's job.
11. A claim in the spec is tested in a prototype or on a device, or it is marked untested.
12. Code is strict TypeScript and follows the template's Code Style Guide and LVNACY Testing Philosophy: model, controller and adapter layers, with load-bearing behaviors named in `docs/TESTING.md` and a coverage ratchet instead of a target. An API does not leave experimental status until the load-bearing behaviors in [[reliquary-14-tests|section 14]] are covered.
13. Each feature set has its own spec before its development begins. This spec holds the principles and the feature map ([[reliquary-19-feature-map|section 19]]).

[^1]: Any separate plugin working through the Reliquary API to read and write data.
