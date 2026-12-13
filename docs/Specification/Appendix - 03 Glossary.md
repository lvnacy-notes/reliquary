---
class: archive
category: specification
affiliations:
created: 2026-12-05
modified: 2026-12-05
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
tags:
  - reliquary-spec
---

## Contents

```toc
```

## Terms

- **Caller**: Any plugin or tool that calls the API. A caller need not be a consumer or an owner. Any caller can use `databases()` and `openReadOnly()`. See [[03 Databases and Ownership#Ownership]].
- **Change notice**: The notification a read handle gives through `onChange`. It carries a `cause`, either `"local"` (a change on this device) or `"pull"` (a pull that changed data). See [[04 API]].
- **Conflict**: A record that has more than one version that no other version was made from, after a pull. `conflicts()` lists them and `resolve` settles them. See [[07 Versions and Conflicts]].
- **Consumer**: A plugin that uses Reliquary to hold databases of its own. Its `consumerId` is the id it passes to `open()`, by convention its manifest id.
- **Copy**: The data one device holds for a database: its own records and everything it has pulled. On disk, a copy is kept in the device file. In memory, it is the in-memory copy. A copy is not a kept copy or an export.
- **Database**: One named store of one consumer, kept as one file per device. A database is not a single file. It is the device files of that consumer and name taken together, and each device file holds one device's copy of it.
- **Device**: One installation of Obsidian on one machine or phone, with its own vault copy. Each device writes only its own device file.
- **Device file**: `<name>-<device id>.db`, in the database's folder. Written only by its own device and read by the others when they pull.
- **Device id**: The identifier of a device. It is part of the name of that device's file.
- **Device-local table**: A table whose contents belong to one device. It is not tracked and not pulled, and each device has its own.
- **Export**: A standalone database file Reliquary writes under `.reliquary/exports/`. It is not a device file. See [[10 Export and Outside Tools]].
- **Handle**: What the API gives a caller to work with one database. The consumer's handle, from `open()`, can run `transaction`, `resolve`, `setRetention`, `compact`, `flush` and `export`. A read handle, from `openReadOnly()`, cannot write.
- **In-memory copy**: A copy as loaded into memory by `sql.js`, where queries and transactions run. On the same device, read handles share the consumer's in-memory copy, so they see the latest data.
- **Kept copy**: Rows of a version that `resolve` did not choose, held for the retention period, so a user can bring them back with the "Restore a kept copy" command. Not the same as a copy. See [[07 Versions and Conflicts#Restoring a kept copy]].
- **Listed view**: A view its consumer has marked as listed, so that the catalog advertises it. Unlisted means only that it is not advertised. Neither is access control. See [[15 Feature Map#1.1.0 Management suite|management suite]].
- **Management suite**: The user's tools for the databases Reliquary holds: a settings tab, commands and database tools. See [[15 Feature Map]].
- **Notice**: A message Obsidian shows the user. See [[08 Storage and Durability#Reports and notices|08 Reports and Notices]].
- **Owner**: The consumer a database belongs to, identified by its `consumerId`. It is the same plugin as the consumer. The spec says "owner" only where "consumer" would be confusing, as in "owner-only calls".
- **Pull**: Bringing the changes in other devices' files into this device's copy. See [[06 Device Copies and Pulling]].
- **Queue**: The order in which Reliquary runs a database's writes, saves and pulls, one at a time. See [[08 Storage and Durability#Writing|08 Writing]].
- **Read handle**: A handle from `openReadOnly()`. Any caller can have one. It can query, list sources, list conflicts, read a version, be notified when data changes and when issues arise, and close. It has no write path. See [[05 Reading and Writing]].
- **Record**: A parent row with its child rows. It is the unit that Reliquary tracks versions of.
- **Registry**: `registry.json`, the list of databases by consumer and name. A convenience for finding databases. The `reliquary_meta` table in each device file is the authority. See [[03 Databases and Ownership#Placement and registry]].
- **Revision**: A number that rises only when a pull changes data. A consumer's own writes do not raise it, so they never fail `ifRevision`. It is not a version.
- **Source**: Another device's file, as `sources()` lists it, with whether it was pulled or why it was not.
- **Version**: One state of a record, as Reliquary tracks it. See [[07 Versions and Conflicts]].
- **View**: An SQL view in a database (`CREATE VIEW`). It is not a screen or a part of any interface.

## Terms that look alike

**Database, device file, copy.** A database is the whole store. A device file is one device's file of it on disk. A copy is the data that file holds. The in-memory copy is that same data loaded for use. A kept copy and an export are different things.

**Consumer, owner, caller.** A consumer is a plugin that uses Reliquary. An owner is that plugin in relation to its own databases. A caller is any plugin or tool that calls the API, owner or not.

**Handle and read handle.** The consumer's handle can write. A read handle cannot.

**Version and revision.** A version is one state of one record. A revision is a number that rises when a pull changes data.

**View.** Always an SQL view. Nothing in the spec calls a screen a view.