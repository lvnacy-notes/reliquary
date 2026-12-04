---
class: archive
category:
  - specification
affiliations:
created: 2026-12-01
modified: 2026-12-03
context:
tags:
---

**Applies to:** Reliquary, first release
**Status:** Draft 1
**Date:** 2026-12-01

## Guiding philosophy

**A user should have ease of access to and control over their own data.**

This guides the development of Reliquary and of every feature set.

## Contents

```toc
```


## 1. Scope

Reliquary is an Obsidian plugin that runs SQLite databases on behalf of other plugins. It owns the engine, the files, durable saving, ownership, and combining the copies that different devices write. Each consumer plugin owns its schema and its data rules.

**First release**

- Databases owned by one plugin, with durable writes on desktop and mobile.
- One file per device, with every file holding a full copy, kept in step by pulling.
- Records that span several tables: any number of parent tables, each with child tables, and single or composite keys.
- Conflict detection between devices. The consumer decides what to show and which version to keep.
- Read-only access through the API to any Reliquary database, from any plugin, script or DataviewJS block.
- A registry of databases, for discovery.
- Export of a database on demand.
- Readiness: consumers can ask whether Reliquary is ready, and wait for it.

**Later**

- Database management suite, for Reliquary databases and for SQLite files in the vault that the user points it to, with guidance where Reliquary databases are concerned.
- Views an owner shares with other plugins.
- Encryption of database files, if key management can be solved (19.5). It may not ship.

**Not planned**

- A document (NoSQL) handle.
- Moving files between devices. The user's sync tool does that.
- Settings that differ per device.
- Opening, reading or writing, through the API, any file that is not a database Reliquary placed itself. Only the management suite does, when the user points it to a file in the vault (4.1).
- A settings tab, and commands other than restoring a kept copy, in the first release. They arrive with the database management tools (section 4.1).

**Consumers**

| Consumer | What it needs | When |
| --- | --- | --- |
| Word Census | Its own database, durable writes, mobile, one file per device | First release |
| Tab Candy dashboard blocks | Query existing databases, show results on new tabs, refresh | Later |
| Archivist companion | In the vault, its databases are managed through Reliquary, which places them and opens no file outside its tree for it. The Archivist CLI reads the files from outside the vault (12.1) | Later |

The API is experimental until a second consumer has used it. Section 19 maps the feature sets and their release estimates.

## 2. Constraints

- `isDesktopOnly` is `false`. Everything works on mobile.
- No Node APIs in runtime code.
- Reliquary writes only inside the vault, through the vault adapter, and to Obsidian's own device-local storage.
- Reliquary manages databases and does nothing else. Rules about what the data means stay in the consumer.
- Reliquary opens no file or folder that a consumer names. Through the API it creates, reads and writes only inside its own `.reliquary/` tree, and it does nothing with files outside it for another plugin. The management suite opens other SQLite files in the vault only when the user points it to them (4.1).

## 3. Principles

1. Every database works across devices. Vaults live in the cloud and on many devices, and Reliquary has no control over that, so there is no single-device mode. Every device file holds a full copy of the database.
2. Reliquary pulls other devices' changes automatically.
3. A copy of a database is exported on demand, to a place Reliquary chooses. There is no main database.
4. Reliquary is the only writer of database files that it supports. A tool outside it can open and change a file, and Reliquary cannot stop it. Outside tools are asked to read only (12.1).
5. Device files are a storage detail. Operations run over the whole picture, and a device id column is ordinary data that a consumer may store and analyse.
6. Settings, including retention, are vault-wide. Reliquary has no per-device settings.
7. A plugin changes only the databases it owns. Any plugin, script or DataviewJS block can read any Reliquary database.
8. An owner is the plugin's manifest id. Reliquary keeps a registry for discovery and ownership, and issues no secret ids or tokens.
9. Reliquary places every database file itself, under `.reliquary/` at the vault root, named after the owner and the database. A consumer never chooses a path. The vault's sync carries these files, as it carries everything else.
10. Defence in depth is built where it is cheap. Reliquary does not defend against a plugin the user installed that is written to misbehave. Reviewing plugins is the user's job.
11. A claim in the spec is tested in a prototype or on a device, or it is marked untested.
12. Code is strict TypeScript and follows the template's Code Style Guide and LVNACY Testing Philosophy: model, controller and adapter layers, with load-bearing behaviors named in `docs/TESTING.md` and a coverage ratchet instead of a target. An API does not leave experimental status until the load-bearing behaviors in section 14 are covered.
13. Each feature set has its own spec before its development begins. This spec holds the principles and the feature map (section 19).

## 4. Plugin and lifecycle

- `name` is `Reliquary` and `id` is `reliquary`.
- The API is `app.plugins.plugins.reliquary?.api`. `api.versions` lists the exposed versions, for example `["v1"]`, and `api.v1` is version 1.
- Reliquary announces itself by triggering `reliquary:ready` on `app.workspace`, with the API object (`ReliquaryApi`) as the event's payload, so a consumer's listener receives the API directly. Consumers also check `app.plugins.plugins.reliquary?.api` when they load. The event fires again when Reliquary reloads.
- The API object exists as soon as Reliquary loads. The engine loads later, on first use or when a consumer asks for readiness (4.2).
- Each version is built by its own factory, so a later version is added beside an earlier one. A version's method signatures, return shapes and documented behavior stay as they are for as long as that version is exposed.

| Case | Expected behavior |
| --- | --- |
| Reliquary missing or disabled | The consumer keeps working and says what needs the plugin |
| Reliquary loads after the consumer | The ready event fires and the consumer opens its database |
| Reliquary reloads | Old handles reject, the event fires again, the consumer reopens and resends |
| Reliquary too old | The consumer checks `api.versions` and says an update is needed |
| A consumer unloads | Its handles are flushed and closed |
| Reliquary loaded, engine not yet ready | `status` is `starting`. Calls wait for readiness. `whenReady()` resolves when they can run |
| The engine fails to load | `status` is `failed` and `whenReady()` rejects with the cause. Every call rejects with it |

### 4.1 Settings and commands

The first release has no settings tab and one command, Restore a kept copy (9.6). A settings tab and more commands arrive with the management tools for the databases Reliquary holds: listing them, inspecting, running operations, exporting. The suite will also offer retention and other database options. These tools act for the user. Restore a kept copy works on any Reliquary database, whoever owns it, because the data is the user's. Whether the other tools may change a database that another plugin owns is open (section 18).

- The suite is the only way to point Reliquary at a database file outside its tree. The file must be in the vault. The user does it, because a user should have ease of access to and control over their own data. No API call reaches it, and a consumer cannot hand Reliquary a file.
- Guidance is part of its purpose, so that people use it over other tools for Reliquary databases. For a Reliquary database it shows the owner, the device files, conflicts and the state of the last pull, and says what a write from outside does (12.1) before the user makes one.

### 4.2 Readiness

- `api.v1.status` is `"starting"`, `"ready"` or `"failed"`, read without waiting.
- `api.v1.whenReady()` loads the engine if it is not loaded, reads the registry, and resolves when `open`, `databases` and `openReadOnly` can run. It rejects when the engine fails to load. It may be called any number of times and always returns the same result.
- Every other call waits for readiness itself. A consumer that must not wait, such as one drawing a view, checks `status` first.
- Readiness is per Reliquary. A database is ready when its `open()` resolves, which is after its migrations and first pull.
- A consumer that loads before Reliquary does has no API to ask. It listens for `reliquary:ready`, which fires once the API object exists and hands the consumer that object. The consumer then calls `whenReady()`.

## 5. Databases and ownership

### 5.1 Terms

| Term | Meaning |
| --- | --- |
| Database | One named store of one owner, kept as one file per device |
| Device file | `<name>-<device id>.db`, written only by that device |
| Copy | A device file, which holds everything that device has pulled |
| Record | A parent row with its child rows |
| Owner | The `consumerId` that first opened the database |
| Version | One state of a record, as Reliquary tracks it (section 9) |

### 5.2 Ownership

- A database has one owner. Its owner and name are recorded in a `reliquary_meta` table in every device file.
- `open()` creates or opens a database for its owner. It rejects when the database exists under another owner.
- Only the owner's handle can run `transaction`, `resolve`, `compact`, `flush` or `export`.
- Reliquary places the files (5.3). The owner never supplies a path.
- Any caller can use `databases()` and `openReadOnly()`. A read handle can query, list sources, list conflicts, read a version and close.
- A read handle pulls into memory like any handle, but writes no file. The owner's handle does the saving.
- Names are unique per owner. Two plugins may each have a database of the same name.
- Reliquary never changes a file it does not own.

### 5.3 Placement and registry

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
- Reliquary creates the folders. The consumer supplies only its `consumerId` and the database `name`. For Word Census's session history that is `.reliquary/databases/word-census/history/history-<device id>.db`.
- The registry lists each database: owner and name. An owner's `open()` writes its entry. Writing an unchanged entry changes nothing.
- `databases()` reads it, so dashboards find databases without scanning and before the owning plugin has loaded.
- The registry is a convenience. The owner recorded in each file's `reliquary_meta` is the authority, and a mismatch is reported.
- The registry can be rebuilt from Reliquary's own `databases/` tree. If it is deleted, Reliquary rebuilds it at startup, and owners also register again as they open.
- Two devices registering different databases before a sync can lose one entry. A rebuild or the owner's next open heals it.

### 5.4 Threat model

Every Obsidian plugin runs in the same process, and Reliquary cannot tell which plugin is calling. A plugin can claim another's `consumerId`, read Reliquary's data, write database files directly or call another plugin's API. Any program on the device can also open the files, because they are ordinary SQLite files in the vault. Reliquary does not try to stop either. Users decide which plugins and tools to install and are expected to review them.

The ownership rule guards against mistakes and misuse of the API. It is not security. Encryption of the files, if it ships (19.5), would limit what outside tools can do with them. It would not stop a plugin.

What Reliquary checks, because it costs little:

- Every owner-only call checks the caller's `consumerId` against the registry and the file's `reliquary_meta`.
- `open()` rejects a database owned by another id and shows a notice, so the user sees the attempt. This is the one notice Reliquary raises itself (10.4).
- A read handle has no write path. It runs under `PRAGMA query_only = ON` and has no method that writes a file.
- A device file whose recorded owner differs from the database's owner is not pulled and not saved over.

## 6. API

Consumers get typed handles and never touch `sql.js` objects. Names are provisional until the API leaves experimental status.

```ts
interface ReliquaryApi {
    readonly versions: string[];          // e.g. ["v1"]
    readonly v1: ReliquaryApiV1;
}

interface ReliquaryApiV1 {
    readonly deviceId: string;
    readonly status: "starting" | "ready" | "failed";
    whenReady(): Promise<void>;           // loads the engine; rejects if it cannot load
    open(options: OpenOptions): Promise<SqliteHandle>;   // creates or opens a database this plugin owns
    databases(): Promise<DatabaseInfo[]>;
    openReadOnly(owner: string, name: string): Promise<ReadHandle>;   // any database
}

interface DatabaseInfo {
    owner: string;                        // consumerId of the plugin that owns it
    name: string;
}

interface OpenOptions {
    consumerId: string;                   // the consumer's manifest id
    name: string;                         // becomes a file name (5.3). Reliquary places the file
	migrations: Migration[];
	views: string[];                      // dropped and recreated on every open
	records?: RecordRule[];               // tables named here are shared across devices. Any other table stays on its device
	retention?: number;                   // days a copy discarded by resolve() is kept. Default 7
}

interface Migration {
	version: number;                      // stored in PRAGMA user_version
	statements: string[];
}

interface RecordRule {
	table: string;                        // parent table
	key: string[];                        // key columns, one or more. Identifies the same record on every device
	newestBy: string;                     // larger value is shown when versions conflict
	children?: {
		table: string;
		foreignKey: string[];               // columns that point at the parent key, in the same order
	}[];
}

type SqlValue = string | number | Uint8Array | null;
type Row = Record<string, SqlValue>;
interface Statement {
	sql: string;
	params?: SqlValue[]
}

interface Conflict {
	table: string;                        // parent table
	key: SqlValue[];                      // the record's key values, in key column order
	shown: string;                        // id of the version in the data tables
	versions: {
		id: string;
		deviceId: string;                   // device that made it
		changedAt: SqlValue;                // its newestBy value
		deleted: boolean;
	}[];
}

interface SourceStatus {
	file: string;
	pulled: boolean;                      // this copy includes all that was read from it
	error?: string;
}

type ReliquaryEvent =
	| { type: "write-failed"; error: string; retrying: boolean }
	| { type: "source-skipped"; file: string; reason: "newer-schema" | "unreadable" | "unknown-format" | "owner-mismatch" | "pull-failed"; error?: string }
	| { type: "file-set-aside"; file: string; movedTo: string };

interface ReadHandle {
	readonly type: "sqlite";
	readonly owner: string;
	readonly revision: number;            // rises when a pull changes data
	query(sql: string, params?: SqlValue[]): Promise<Row[]>;
	sources(): Promise<SourceStatus[]>;
	conflicts(): Promise<Conflict[]>;
	onEvent(listener: (event: ReliquaryEvent) => void): () => void; // returns a function that removes the listener
	readVersion(
		table: string,
		key: SqlValue[],
		id: string
	): Promise<Record<string, Row[]>>; // rows by table
	close(): Promise<void>;
}

// owner only
interface SqliteHandle extends ReadHandle {
	transaction(
		statements: Statement[],
		options?: { ifRevision?: number },  // reject if a pull changed data since
	): Promise<{ changes: number[] }>;
	resolve(table: string, key: SqlValue[], keep: string): Promise<void>; // keep is a version id
	setRetention(days: number): Promise<void>; // changes the retention given to open()
	flush(): Promise<void>;               // resolves once changes are on disk
	compact(): Promise<void>;             // VACUUM
	export(): Promise<string>;            // pull, then write a copy under .reliquary/exports/. Returns its vault path
}
```

| Member | Behavior |
| --- | --- |
| `status`, `whenReady` | Section 4.2 |
| `deviceId` | The id of this device, a random string. The device-id spike used 16 hexadecimal characters |
| `records` | One rule per parent table. Rejects at `open()` when a table is in more than one rule, or a child's `foreignKey` has a different number of columns than its parent's `key` |
| `open` | Waits for readiness. Rejects when the database has another owner, or when `name` would leave the database's folder (5.3). Creates the database's folder and file if they are missing, runs migrations (10.5), recreates `views`, registers the database and pulls (8.2) |
| `databases` | Lists registered databases |
| `openReadOnly` | Returns a read handle, or rejects when the database is not registered |
| `query` | One `SELECT` or `WITH` statement, run under `PRAGMA query_only = ON`. Anything else rejects, including a string with more than one statement. `params` is a positional array. Rows are plain objects |
| `sources` | Every other device file, with whether this copy includes all of it, and the error if it was left out |
| `onEvent` | Registers a listener for problems that happen with no call waiting (10.4). Returns a function that removes it. A handle with no listener gets no report beyond `sources()` |
| `conflicts`, `readVersion` | Section 9 |
| `revision` | Starts at 0. Rises by one each time a pull changes data |
| `transaction` | Applies every statement or none, to this device's file only, and reports rows changed per statement. With `ifRevision`, rejects when the handle's `revision` differs |
| `resolve`, `retention`, `setRetention` | Section 9.5 |
| `flush` | Resolves once the changes made so far are in the file on disk, and rejects if the write fails |
| `compact` | Runs `VACUUM` through the queue |
| `export` | Section 12.2 |
| `close` | An owner's handle flushes, then closes. A read handle is released |

The `reliquary:ready` event (section 4) carries `ReliquaryApi` as its payload, so the API reaches a consumer that loaded first without a lookup.

The read-only guard prevents mistakes in scripts. It is not a barrier between plugins.

## 7. Reading and writing

### 7.1 Saving changes

The consumer holds changes it cannot afford to lose until Reliquary confirms them.

1. The consumer records the change in its own backup.
2. It sends the change with `transaction()`.
3. It calls `flush()`.
4. On success, it clears the backup.
5. On failure, or when Reliquary reloads first, it keeps the backup and resends later.

Resent writes must be safe to repeat, for example upserts. A resent write that leaves a record's content unchanged adds no version (9.2).

### 7.2 Responsibilities

| Reliquary | Consumer |
| --- | --- |
| Runs the engine and holds the in-memory database | Defines the schema, migrations, views and data rules |
| Executes queries and transactions | Decides what to read and change |
| Queues, writes and recovers files | Decides when to open, flush and close |
| Pulls other devices' changes and detects conflicts | Decides what to show and which version to keep |
| Reports whether a write succeeded | Keeps a backup of changes it cannot lose until success |

### 7.3 Stale reads

A pull can arrive between a consumer's read and its write. A write calculated from the old read then replaces the pulled version without a conflict. `transaction` with `ifRevision` rejects such a write, and the consumer reads again. Consumers that edit a record by building on what they read should use it.

## 8. Device copies and pulling

### 8.1 Files

- Each device writes only its own file, `<name>-<device id>.db`, in the database's folder.
- The file holds a full copy: the device's own records and everything it has pulled.
- Queries run on this device's copy. No merged copy is built.
- A plain `UPDATE` works on any record, including one made on another device.
- A database with no `records` has only device-local tables. Each device has its own file, and there is nothing to pull or track.

### 8.2 When Reliquary pulls

- When the database opens.
- Before `query`, `conflicts()` or `export()`, when another device file's size or modification time has changed since it was last read.
- Never before a `transaction`, so data does not change just ahead of a write.
- Never once Obsidian starts quitting, so the final write does not wait.

### 8.3 How a pull works

1. Open another device's file in memory.
2. Compare its version records with this copy's.
3. For each record that differs, keep every version that no other version was made from.
4. Apply each file in one transaction. A file that fails is rolled back and reported by `sources()`.
5. Save only if something changed, so devices do not keep rewriting files at each other.

- A pull reads only documented `sql.js` calls: `new Database(bytes)`, `prepare`, `step`, `get`, `getColumnNames`, `run`, `export`, `free` and `close`.
- An older schema is migrated in the in-memory copy before reading. The file is never written.
- A newer schema is skipped and reported by `sources()` until this device's plugins are updated. Reading it could drop new columns and pass that loss on.
- A device with no file of its own builds its copy in memory and creates the file at its first write.
- A new database starts as a copy of another device's file with device-only tables emptied, then pulls the rest. Starting from empty is slow at large sizes (16.1).
- Pulls run through the database's queue (10.2).
- A read handle's pull never saves.

### 8.4 Retiring a device

A device's file can be deleted once another device has pulled it and saved. Its records stay in the other copies.

### 8.5 Cost

Every file holds everything, so storage and sync traffic grow with the number of devices. In the container test, five devices with 35,040 segments each made 27.9 MB files, about 139 MB in all, against about 21 MB for five separate files with neither full copies nor version tracking.

## 9. Versions and conflicts

### 9.1 Definition

A conflict is two or more versions of a record, with different content, where none was made from the others. Timestamps alone cannot tell this apart from an ordinary update. Reliquary detects conflicts. The consumer decides what to show and which version to keep.

### 9.2 Tracking

- A `reliquary_versions` table in each file holds, per record, every version that no other has replaced: a content hash, a version vector, the device that made it, its `newestBy` value, and the rows of any version that is not shown.
- The data tables hold the shown version. Unresolved versions travel with every copy that pulls them.
- A version vector counts edits per actor. An actor is new each time the database opens, so a restored or recreated file cannot reuse a counter. An edit made to a version that lacks the actor's latest edit starts another actor.
- Triggers on the parent and child tables record which records a `transaction` touched. After the statements run, each touched record's content is hashed.
- A new version is made only when the content hash changes, so a resent write adds none.
- The hash is SHA-256 from the `@noble/hashes` library, which is synchronous and uses no Node module and no `crypto.subtle`. Its licence text is written into `main.js`, as `sql.js`'s is.
- The hash input is the record in a canonical form that is the same on every device: UTF-8 JSON, object keys sorted, null values left out, and each child table's rows sorted by their own canonical JSON. A null is left out so a new empty column does not change the hash.
- A record is identified by its parent table and the values of its key columns. Its key is the JSON text of the list of those values, for example `["c1",1]`. Triggers write the values with SQLite's `json_array`, and Reliquary rebuilds the text in JavaScript so every device writes the same one.
- Key values are text or integers. A blob in a key makes the statement fail, because `json_array` rejects blobs.
- Each parent table has its own records, versions and rule. A transaction that changes several tables makes a version for each record it touched, and no record depends on another.
- Changing a key column is a deletion of the old record and a new record under the new key.
- The `reliquary_` prefix is reserved for Reliquary's tables.

### 9.3 Deleting

- A deletion is a version and travels like any other. Pruning on one device removes the record from every copy that pulls it.
- Deletion versions are kept. Without one, an older file would bring the record back.
- A record deleted on one device and edited on another is a conflict. The edited version is shown.

### 9.4 Which version is shown

- A version made from another replaces it, whatever the device clocks say.
- Between conflicting versions, a live one is shown over a deletion, then the later `newestBy`.
- On an exact tie, the smaller content hash wins, so devices holding the same versions show the same one.
- Children follow their parent. They are never merged row by row.
- Consumers must advance `newestBy` on every edit. With a slow clock, an edit to the shown version is kept, but another version may be shown instead.

### 9.5 Resolving

- `conflicts()` lists each conflicting record and its versions. `readVersion()` returns one version's rows, keyed by table.
- `resolve()` replaces all versions with the chosen one. Other devices receive this on their next pull. `keep` may be the id of a deletion version.
- Editing the shown version does not clear a conflict. A conflict clears through `resolve()`, or when the remaining versions have identical content.
- Deleting a conflicting record removes only the shown version, and another then shows.
- Resolving differently on two devices before they pull creates a new conflict.
- A discarded version is removed from the data tables and from `reliquary_versions` of each copy that receives the resolution.
- Before it is removed, the version's rows are kept as JSON in `reliquary_resolved`, with its content hash, vector, device and the time of the resolution. The record travels with the resolution to every copy, so it can be read and restored later. How a consumer reads or restores it is open (section 18).
- A kept copy is held for the consumer's retention, which the consumer sends with `open()` as `retention`, in days, and can change with `setRetention()`. With no `retention`, a kept copy is held for 7 days. The age is counted from the time of the resolution.
- Reliquary removes a kept copy once it is older than the retention, when the database opens and at each save. A pull does not take in a kept copy that is already older than the retention, so one device's pruning is not undone by another's copy. Retention is a vault-wide setting (principle 6).
- Kept copies are in the database's own device files, in `reliquary_resolved`, so they travel with the database and are part of an export (12.2).
- Reliquary does not limit how much space kept copies use. That is the user's choice, and the management suite will offer retention and other database options.

### 9.6 Restoring a kept copy

- The command Restore a kept copy lets the user pick a database, a record and one of its kept copies. There is no API call for it.
- The restore makes the kept rows a new version, made from the record's shown version. It is shown on every device after the next pull, with no conflict. If the record has conflicting versions, the restored one replaces them all, as `resolve()` does.
- The version it replaces is kept like any other discarded version, for the retention.
- The restored rows keep their own `newestBy` value. Whether Reliquary raises it to the shown version's is open (section 18).
- A kept copy that holds a deletion restores as a deletion.

### 9.7 Not detected

- Two devices sharing one device id write one file. A version overwritten there before another copy pulled it is lost.
- A change made by an outside tool is outside Reliquary's tracking. It may be overwritten, never reach other devices, or make a pull fail (untested).

## 10. Storage and durability

### 10.1 Files

- The engine is the inline `sql.js` build, loaded on first use. Its Node-only imports (`node:fs`, `node:crypto`) are replaced with stubs at build time, so `main.js` loads no Node module. The licence text is written into `main.js`.
- Databases live in Reliquary's `.reliquary/databases/` tree (5.3), never in a plugin folder, because uninstalling a plugin wipes its folder.
- Every read and write of a database file goes through the vault file adapter. The files are plain SQLite. Before any bytes reach `sql.js`, `detectFormat` identifies the file from its first bytes (10.3). A later file format, such as encryption (19.5), would add its transform to the adapter.
- The device id is a random string kept with `app.saveLocalStorage` and `app.loadLocalStorage`. It is created at first use.
- A device's local storage is separate for each vault. Moving, renaming or copying a vault gives the device a new id, and so a new file. The old file stays, is pulled like any other, and old files accumulate.
- A device-local record kept by a plugin is lost with the old id. This includes a consumer's journal.
- An unreadable file from another device is left untouched and left out, and reported by `sources()` and a `source-skipped` event.

### 10.2 Writing

- The database is held in memory and written whole through the vault adapter.
- A write goes to `<file>.tmp`, then the old file is removed, then the temporary file is renamed, because neither the desktop nor the phone adapter renames onto an existing file.
- At startup a leftover `.tmp` is deleted when the database file exists, and used when it is missing. A stranded `.tmp` is never written over.
- Writes, pulls, exports and compaction run one at a time through one queue per database.
- Writes are debounced, and flushed when the app goes to the background, at quit and in `onunload`. No flush is guaranteed to finish.
- A write that has not finished after 15 seconds counts as failed, so that it cannot block the writes behind it. A failed write rejects `flush()`, sends a `write-failed` event and is retried at the next scheduled write. The in-memory database is kept.
- A step of an abandoned write that finishes later is followed at once by a new write. A write during which that happens is not counted as saved.
- A reloaded plugin touches no file until the previous instance's last write has finished or been abandoned.
- Once Obsidian starts quitting, the one write handed to its quit tasks is the last.

### 10.3 Unusable files

- `detectFormat` runs on every file, this device's and other devices', before it is loaded. A file that begins with the SQLite header is plain. A file that begins with a Reliquary header this version does not know is left untouched and reported: another device's file is skipped and `sources()` shows why, and this device's file makes calls on that handle reject. It is never renamed, because it may be a newer format or one that needs a key. In the first release no Reliquary header is known. A file with neither header is unusable, as below.
- This device's file, when it is not a readable SQLite database, is renamed `<name>.corrupt-<epoch ms>` and a `file-set-aside` event names it. A new database starts, from another device's file if there is one.
- This device's file, when its `user_version` is newer than the consumer's migrations or a migration fails, is left untouched. Calls on that handle reject with the cause.

### 10.4 Reports and notices

The consumer raises notices. Reliquary gives the consumer what it needs to run its operations and to troubleshoot, and the consumer decides what the user sees and how it is worded.

- A failed call rejects with the cause. This covers `open`, `query`, `transaction`, `flush`, `resolve`, `compact` and `export`.
- `sources()` reports the state of every other device file: pulled, or left out and why.
- Problems that happen with no call waiting, such as a scheduled write that fails or a file left out of a pull, are sent as events to the listeners of the handle (`onEvent`, section 6): `write-failed`, `source-skipped` and `file-set-aside`.
- Reliquary raises one notice itself: when a plugin tries to open a database that another plugin owns (5.4). The plugin making the attempt is the one that cannot be trusted to report it.

### 10.5 Migrations

- The schema version is held in `PRAGMA user_version`. Each migration runs in a transaction.
- `views` are dropped and recreated on every open.
- Migrations must give the same result on every device. A migration creates no version.
- A content hash is a label for a version's content under the schema it was made with, kept in `reliquary_versions`. A migration can change content, so after it runs Reliquary re-derives the labels, in the same transaction:
  - For each record's shown version, the label is the hash of the migrated rows in the data tables.
  - Each version that is not shown keeps its rows as JSON. Reliquary migrates those rows by running the same migration statements on a scratch copy that holds only that version, then re-hashes them.
- Kept copies in `reliquary_resolved` are migrated the same way as stored versions, so a restore after a migration gives rows in the current schema.
- Because stored versions are migrated one at a time, migration statements must be row-local: what a statement does to a record depends only on that record's own rows, not on other records or other tables. Reliquary does not check this.
- Without this step the data tables and the stored label of the shown version disagree, and a pull fails (16.5).
- A migration that fails is rolled back and leaves the file at its earlier version (10.3).
- After a migration, versions of one record with exactly equal `newestBy` values may be shown in a different order, because the tie-break uses the hash. Every device that has migrated shows the same one.
- Pulling an older file runs the migration on the in-memory copy each time (8.3). That costs about as much as migrating the file (16.5).

## 11. Rules for consumers

- Parent keys are unique across devices, for example random ids. Autoincrement keys would make two records look like one. A composite key is unique as a whole.
- Key columns hold text or integers.
- Each table belongs to one record rule, as a parent or as a child of one parent.
- A child's `foreignKey` lists columns in the same order as its parent's `key`.
- Foreign keys between versioned tables are not enforced. SQLite leaves them off by default, and Reliquary checks at `open()` that they are off. `PRAGMA foreign_keys` has no effect inside a transaction, so a migration or a `transaction` cannot turn them on.
- A reference from one record to another, including to a record in another parent table, is not checked. A device can delete a customer while another adds an order for it. A pull applies both, and the consumer deals with an order whose customer is missing.
- A migration does not change key column values.
- A child table's primary key includes the parent key, or is unique across devices.
- Versioned tables have no other unique constraint. Two devices could each satisfy it and then fail to combine.
- Versioned tables have no consumer triggers and no cascading foreign keys, because a pull replaces rows.
- Tables not named in a record rule stay on their device.
- `newestBy` is advanced on every edit.
- Integers stay within ±2^53. Larger values are rounded unless `sql.js` `useBigInt` is used, which was slower in the earlier test.
- A consumer keeps a backup of changes it cannot lose until `flush()` succeeds.
- Table names beginning `reliquary_` are not used.

## 12. Export and outside tools

### 12.1 Outside tools

Dashboards inside Obsidian use the API. A tool outside it, such as the Archivist CLI or a backup script, can open the database files directly and do anything with them. Reliquary cannot prevent that. It supports reading only.

**Reading**

- Open the file read-only.
- Read one device file, or an export. Never add figures across device files, because each holds everything.
- Data tables and the consumer's views show the shown version. Conflicts are recorded only in the `reliquary_` tables.
- A save removes the old file before renaming the new one, so a file can be briefly missing. Retry.
- A device file is only as current as its last save, and may lack newer work from another device.

**Writing**

- Writing to a database file from outside is not supported. Reliquary does not track it, and holds each database in memory and saves it whole.
- A change made this way may be overwritten at the next save, never reach other devices, or make a pull fail (9.7, untested).
- Reliquary does not detect such a change.

### 12.2 Export

- `export()` pulls and then writes a copy of an open database to a new file in `.reliquary/exports/<owner>/`, and returns its path. Reliquary chooses the file name. Later, a management command does the same for the user.
- The copy includes the `reliquary_` tables, which hold the versions and the kept copies. A user can take the database and everything Reliquary keeps for it, review it, and restore a kept copy with the command (9.6).
- An export never overwrites a file, and is never placed among the device files.
- It is a snapshot and is not updated afterwards.

## 13. Structure (proposed)

Follows the template's Code Style Guide. `main.ts` holds lifecycle only and `src/runtime.ts` is the one place that registers and wires. Every exported type, including the API in section 6, is in `src/types.ts`, or in `src/types/` with a barrel if it grows. One class per file.

Each feature has a model (pure functions and types, no `obsidian` import, no I/O), a controller (subscriptions and actions, with the app, vault, clock and timers injected) and, where it touches Obsidian, an adapter in `src/obsidian/`.

| Feature | Model | Controller | Adapter (`src/obsidian/`) |
| --- | --- | --- | --- |
| Engine | Query guard, statement checks | Loads `sql.js` lazily, opens and exports databases | none. The engine is a dependency |
| Placement | Name check, paths under `.reliquary/`, device file names, `detectFormat` | Registry read, write and rebuild, leftover `.tmp` recovery, the corrupt-file rule | Vault file adapter: write, remove, rename, list. Device id in local storage |
| Durability | Write state: debounce, timeout, retry | One queue per database, with an injected clock. Flush and quit handling | Quit tasks, visibility change |
| Versions | Key text, canonical form, hashing, version vectors, which version is shown | Triggers, conflicts, resolve | none |
| Pull | Comparing and merging version lists | Applies each device file in a transaction, change detection | File size and modification time |
| Migrations | Planning which migrations run | Runs them, re-derives labels, recreates views | none |
| Restore command | Choosing a kept copy, building the new version | `buildInvokeCommand` in `src/commands/restore-kept-copy.ts` | Picker modal |
| Readiness | `status` | `whenReady`, engine load, the ready event | Event emission |
| API | none | `createApiV1` over the shared core | Registers `api` on the plugin |

Pure logic has no Obsidian import, so the prototype's tests port to the model layer with little change.

## 14. Tests

Tests follow the LVNACY Testing Philosophy. The cases below are the load-bearing behaviors of Reliquary and go into `docs/TESTING.md`, each with its status. Each is silent and wrong, destructive, fatal to the host, cumulative, or outside Reliquary's control:

| Group | Why it is load-bearing |
| --- | --- |
| Pulling and versions, migrations | Silent and wrong, or destructive: a wrong version shown, a record lost or brought back |
| Reading and writing | Destructive and fatal to the host: lost writes, a write that never finishes, a write after quit |
| Ownership and access | Destructive: another plugin changing a database |
| Platform | Outside our control: adapter behavior, local storage, file times and Web Crypto differ by platform |

- One case per logical branch. Time is driven by an injected clock and fake timers, with no real waits.
- Model and controller tests are co-located. A test that connects two devices, or the queue to the adapter, goes in `test/`.
- Adapters get thin tests against `obsidian-test-mocks`. The behavior of Obsidian, `sql.js` and the sync tool is not tested, only what Reliquary does with it. What can only be seen on a device stays in the platform list.
- No snapshots, and no `any`.
- Each case must exist before the API leaves experimental status. The prototype covers those marked P, on two parent tables, one with a composite key, each with one child table. Its random-history tests are seeded and port to the model layer as they are.

**Pulling and versions**

- A plain `UPDATE` on a pulled record, with the local clock behind (P)
- A resent upsert adds no version (P)
- Concurrent edits: both devices show the same version, and a conflict is reported (P)
- A third device receives both versions from one file (P)
- `resolve` reaches the other devices (P)
- A delete reaches other devices, and an old file does not bring the record back (P)
- A delete against an edit is a conflict (P)
- Resolving to a deletion (P)
- Identical edits on both devices are not a conflict (P)
- A restored old file that is then edited is flagged, not silent (P)
- A pull between a read and a write, with and without `ifRevision` (P)
- An edit with an old timestamp is kept and not shown (P)
- A second pull of the same file changes nothing (P)
- After every device exchanges files, all hold identical data (P)
- Random histories on several devices match an independent model of each version's ancestors (P)
- Composite keys: different key values do not conflict, the same key on both devices does, `resolve` by key, children follow the parent, awkward key text round-trips (P)
- Two parent tables: one transaction over both, a reference left dangling by a delete on another device, a changed key column (P)
- Random histories over two parent tables and composite keys match the model (P)
- A blob in a key, a key column of another type, and a rule that lists a table twice are rejected
- Foreign keys are found off at `open()`, and a statement cannot turn them on
- A kept copy is stored by `resolve`, removed after the retention, and not taken in by a pull once it is older than the retention
- Restore a kept copy: it is shown on every device, replaces conflicting versions, keeps the replaced version, restores a deletion, and works on a database another plugin owns
- A device on an older schema, and one on a newer schema
- A device with no file of its own
- A new database started from another device's file
- A failed file in a pull rolls back and does not stop later files

**Ownership and access**

- `open()` rejects another owner's database, with a notice
- A read handle cannot write, and its pull saves nothing
- `databases()` lists registered databases, and after the registry is deleted, lists each as its owner reopens it
- A file whose recorded owner differs is not pulled and not saved over

**Reading and writing**

- `query` rejects INSERT, UPDATE, DELETE, DROP, PRAGMA, ATTACH, BEGIN and multi-statement strings
- `transaction` applies every statement or none
- A write that never finishes does not block later ones
- No write after quit begins
- A leftover `.tmp` file in each case
- An unreadable file is renamed, and a new database starts
- A newer `user_version` is left untouched and calls reject
- A failed migration rolls back
- A failed write is retried
- Writes, pulls and exports run in order
- A late step of an abandoned write is followed by a new write
- A reload waits for the previous instance
- A failed scheduled write, a source left out of a pull and a file set aside each send an event to the handle's listeners
- `export` never overwrites and never takes a device file's name

**Migrations**

- Both devices run the same migration, then pull: labels match the data rows, both devices hold the same label, nothing is created, and the pull changes nothing (P)
- A write sent again after a migration adds no version (P)
- A device on the old schema skips a newer file, and takes it after it migrates (P)
- A migrated device pulls an older file, which is migrated in memory with no false conflict (P)
- A value-changing migration with an unresolved conflict: the conflict survives, stored versions are migrated, and resolving to one gives migrated rows (P)
- Devices that migrate independently, then edit different records, converge (P)
- A failed migration is rolled back (P)
- A deleted record stays deleted across a migration (P)
- A kept copy is migrated with the stored versions
- The same random history with and without a migration partway reports identical conflicts and version counts (P)
- A migration that inserts or deletes records
- A migration over two parent tables, with a conflict on a composite-key record (P)
- The same random history over two parent tables with and without a migration partway reports identical conflicts and version counts (P)
- A migration whose statements are not row-local
- The same record gives the same hash on every platform. The `reliquary-hash-spike` plugin runs eleven fixed records. It passed on macOS and the iPhone (16.4)

**Platform**

- Load order, reload and disable with two plugins, on desktop and mobile
- Final rows survive quit, loss of focus and force close across two plugins
- Android, Windows and Linux

## 15. Documentation

The README and plugin docs state the following. Items marked (untested) rest on prototypes or reasoning, not on devices.

**For users**

- Third-party sync tools should be configured to include `.reliquary/`.
- Reliquary is required by plugins that use it, and must be installed and enabled on every device.
- Update plugins on every device. A device that sees a newer database schema skips that file until its plugins are updated (untested).
- Sync is not instant. A device sees another's work only after the sync tool delivers its file, and a device file is only as current as its last save.
- Every file holds everything, so storage and sync traffic grow with the number of devices. In a container test, five devices of 35,040 segments each came to about 139 MB.
- Deletions travel. Pruning or clearing data on one device removes it everywhere. Retention and other settings are vault-wide.
- Do not delete a device's file until another device has opened the vault and saved.
- Moving, renaming or copying a vault gives that device a new id and so a new database file. Nothing is lost: the old file stays, and its data is in every copy. Old files accumulate. A plugin's device-local records, such as a session journal, are lost with the old id. Two devices share an id only if their local storage is copied, for example by cloning a machine's whole app data (untested).
- Git and other backups: `.reliquary/` and the database folders hold binary files that are rewritten whole, so committing them often adds about the file size each time. Exclude them or accept the growth. Restoring an older commit brings back an old copy of a device file. Other devices' copies fill the gap, and a pull flags a conflict rather than losing data, as in the prototype.
- A force close or crash can lose the last unsaved changes. Plugins keep their own backup to recover what they can.
- When two devices change the same record before syncing, Reliquary keeps both versions and the plugin decides which to show. Nothing is discarded without a choice. The version a resolution discards is kept for the plugin's retention, or 7 days if it sets none, and then removed. Reliquary does not limit the space kept copies use. They are in the database and in an export, and the command Restore a kept copy brings one back.
- Uninstalling a plugin wipes its plugin folder. Databases are kept outside it, so they survive.
- Plugins can read each other's databases but change only their own. This guards against mistakes. It is not security: install and review plugins as usual.
- Not tested on Android, Windows or Linux, or for phone memory and speed.

**For people reading the data**

- Reading is what Reliquary supports. Use read handles from Obsidian, or open files read-only from outside.
- Reliquary cannot stop a tool from writing to the files. A change made that way is not supported, and can be overwritten, never reach other devices, or break a pull (untested).
- Query one device file, or an export. Do not add figures across device files.
- Files can be briefly missing during a save. Retry.
- Conflict state is in the `reliquary_` tables. Data tables and views show one version.
- An export is a snapshot and is not updated afterwards.

**For plugin developers**

- The API is experimental until a second plugin has used it.
- The rules in section 11.
- Use `transaction` with `ifRevision` when an edit depends on data read earlier.
- Migrations must give the same result on every device, and be row-local (10.5). Reliquary re-derives the stored hashes afterwards. A migration touches every record, so it takes time on a large database (16.5).
- Start new devices from a copy of another device's file.

## 16. Spike and prototype findings

### 16.1 Pull prototype

30 November, `sql.js` 1.17.0, Node 22 in a Linux container, not a device. Code: `reliquary-pull-prototype.mjs` and `reliquary-pull-test.mjs`, plain ES modules with `sql.js` and `@noble/hashes` installed beside them.

**Behavior** (one parent table with one child table)

- The scripted cases in section 14 marked P passed.
- 300 random histories on 3 devices and 2 records included edits, deletes, resolves, out-of-date copies and restored files. In 108,000 checks, the stored versions matched an independent model.
- The prototype and the model chose the shown version with the same rule, so that rule is checked only for consistency.
- After a full exchange every device held identical data, and further pulls changed nothing.

**Timing** (Word Census shaped tables, 8 segments per session, 4 runs, disk reads and writes excluded, code not optimized)

| Operation | 35,040 segments | 175,200 segments |
| --- | --- | --- |
| First pull into an empty database | 2.6 to 2.8 s | 13.9 to 17.1 s |
| Pull with 10 new sessions | 23 to 37 ms | 118 to 199 ms |
| Pull with nothing new | 15 to 23 ms | 110 to 167 ms |
| One session write, tracked (untracked) | 0.8 to 1.3 ms (0.1 to 0.3) | 1.4 to 2.0 ms (0.2) |
| Serializing the whole file | 4.0 to 4.3 ms | 19 to 44 ms |
| File size, tracked (untracked) | 5.6 MB (4.2) | 27.9 MB (20.9) |

- Pull times are per file read.
- Opening another device's file as a starting copy took 1 to 25 ms at 35,040 segments.
- Python's SQLite 3.53.1 opened an exported database read-only. The integrity check passed, the views were readable and a write was refused. The Archivist CLI is untested.

**Hash options** (1 December, SHA-256 over 3.8 KB records, Node 22 in a container, not a device)

| Option | 4,380 records | One record | Bundle |
| --- | --- | --- | --- |
| Node `crypto` (reference, unusable in the plugin) | 18 to 27 ms | 5 µs | none |
| `@noble/hashes` 2.4.0 | 121 to 220 ms | 31 µs | 5.8 KB |
| crypto-js 4.2.0 (discontinued) | 502 to 607 ms | 125 µs | 6.4 KB |

- All three gave the same digest on a sample record. Neither library pulled in Node's `crypto` when bundled.
- 4,380 records is one 35,040-segment file. Re-hashing every record after a migration would take about that long in the container, and about 40 ms on the iPhone (16.4).
- Web Crypto was not chosen: it is asynchronous, and its availability on Android is unconfirmed.

**Known failure, since fixed.** The first version of the prototype failed after a migration that gave a new column a non-empty default, because the stored hash label no longer matched the hash of the migrated rows. The hashes were not held in memory. They were stored, and went stale. The fix is in 10.5, tested in 16.5.

**Not prototyped.** Detecting file changes, devices on different schema versions, starting a new database from another file and emptying device-only tables, a device with no file and export checks. The prototype hashed with SHA-256 through Node's `crypto`. The plugin uses `@noble/hashes` instead (9.2). The pull prototype now uses `@noble/hashes` and Web Crypto's `getRandomValues` in place of Node's `crypto`. All its tests pass as before, and its timings are unchanged within run-to-run variation: one tracked write took 0.85 to 1.28 ms at 35,040 segments and 1.3 to 2.7 ms at 175,200. Digests matched Node's for 2,000 random records.

### 16.2 Device id spike

2 December, Mac and iPhone, iCloud vaults, plugin `reliquary-id-spike`.

- The id persisted across Mac restarts. On the iPhone it persisted across three launches over about 16 minutes. The Mac and iPhone ids differ.
- A second vault on the same Mac got its own id and a first-record verdict, so local storage is separate for each vault.
- Moving, renaming and copying a vault each gave a new id on the Mac. Each also changed `app.appId`, an undocumented value that looks derived from the vault's location. On the iPhone `appId` is `icloud/<vault name>`. That the id follows `appId` is an inference, because they changed together every time.
- Forgetting the id and recording again made a new one. Reinstalling Obsidian or clearing app data removes the stored id and is treated as the same case.
- The iPhone opened a vault renamed on the Mac and made a new id. That iPhone had already run the spike under the old name, so a device that never ran the vault is untested.

### 16.3 Word Census SQLite spike

28 November, macOS (Obsidian 1.14.5) and iPhone (iOS 27, Obsidian 1.15.0). These are the results that bear on Reliquary.

- The inline `sql.js` build loads without Node modules. First use took 26 ms on the Mac and 58 ms on the phone. `main.js` grew from 56,995 to 1,105,855 bytes.
- A whole save of 35,040 segments (3.89 MB) took a median 8.6 ms on the Mac and 32 ms on the phone. At 219,000 segments (23.37 MB), 35.8 ms and 138 ms.
- Neither platform renames onto an existing file.
- On the phone, writes started when the app was hidden finished, including after a 10 minute absence in the rerun. Timers all but stop while hidden.
- Force closing from the app switcher at once reported loss of focus only, and no save started. What was stored in device-local storage survived.
- On the Mac, a write handed to the quit tasks finished in both quit runs. A write started during shutdown finished in one run and not the other.
- iCloud carries `.db` files between devices.
- Android, Windows and Linux are untested.

### 16.4 Hash device test

2 December, plugin `reliquary-hash-spike`. Eleven fixed records, each run twice (on launch and by command) per device.

| Device | Obsidian | Engine | Result | 4,380 records | 1 million characters |
| --- | --- | --- | --- | --- | --- |
| Mac, macOS Tahoe | 1.14.5 | Electron 43.8.3 (Chrome 150) | 11 of 11, both runs | 158 to 166 ms | 36 to 37 ms |
| iPhone, iOS 27 | 1.15.0 | WebKit | 11 of 11, both runs | 38 to 40 ms | 9 to 10 ms |

- Every digest matched the value computed with Node's SHA-256, covering Unicode, a lone surrogate, number formatting, key order, null removal, child-row order and large records.
- The iPhone's user agent reports iPhone OS 18_7, which does not match iOS 27. The OS version is taken from the tester, not from the log.
- Web Crypto: on both devices `crypto.subtle` existed in a secure context, and `digest` returned the right SHA-256. Reliquary does not depend on it.
- The iPad was not run. It has the iPhone's OS version. Android, Windows and Linux were not available.

### 16.5 Migration prototype

2 December, same prototype and environment as 16.1. Code: `reliquary-pull-prototype.mjs` and `reliquary-migrate-test.mjs`. One parent table with one child table.

**Cause.** The prototype assumed that hashing the data tables always gives the stored label of the shown version. A migration that changes content breaks that. The labels are stored in `reliquary_versions`, so holding them in memory would not help. The fix is the label re-derivation in 10.5.

**Behavior**

- Nine scripted cases pass: both devices migrate then pull, a write sent again, a newer file skipped then taken, an older file migrated in memory, a value-changing migration with an unresolved conflict and then `resolve` to the stored version, independent migrations that converge, a failed migration, and a deleted record.
- The differential test ran 200 random histories on 3 devices and 2 records. Each ran twice, once with no migration and once with a migration added to every device at a step between 20 and 44 (a column with a default). At every step, every device and record reported the same conflicts and number of versions in both runs, and the shown label matched the hash of the data rows. That was 72,000 checks, 22,855 of them on conflicting records. Every run ended with identical data on all devices. All earlier prototype tests still pass.
- The first version of the stored-row step failed on a record with two stored versions. The random test found it, and it is fixed.

**Timing** (Word Census shaped tables, 8 segments per session, 4 runs, disk reads and writes excluded, code only partly optimized)

| Migration | 35,040 segments | 175,200 segments |
| --- | --- | --- |
| Add a column with a default | 0.80 to 0.89 s | 4.2 to 4.6 s |
| Add a column and update a column | 0.88 to 1.02 s | 4.4 to 4.9 s |

- Reading records in bulk instead of one query per record took the first migration from 1.0 to 1.5 s to 0.8 to 0.9 s at 35,040 segments. The rest is canonicalizing, hashing and updating each record.
- Hashing alone took about 40 ms for the same number of records on the iPhone (16.4). A migration on a phone is unmeasured.

**Not covered.** Only an added column and an `UPDATE` were tested. Migrations that insert or delete records, migrations that are not row-local, and exact `newestBy` ties (the random test gave every edit a different time).

### 16.6 Several parent tables and composite keys

2 December, same environment as 16.1. Code: `reliquary-pull-prototype.mjs`, now taking a list of record rules and key columns as lists, and `reliquary-multi-test.mjs`. Test schema: `customers` (key `id`) with `addresses`, and `orders` (key `customer_id, order_no`, declared to refer to `customers`) with `order_lines` (composite foreign key).

**Size of the change.** The pull prototype grew from 207 to 237 lines, with about 156 lines changed. The record key is now a list of values, versions and dirty records are filed by parent table, and every step that read one parent table now loops over the rules. Production code will be larger, with types and tests, but the algorithm did not change. The earlier tests pass unchanged with identical counts (108,000 and 72,000 checks).

**Finding.** A trigger that recorded touched records with `INSERT OR IGNORE` failed with a unique-constraint error when the statement that fired it was an upsert, because the firing statement decides the conflict rule. The trigger now tests with `NOT EXISTS`.

**Behavior**

- 26 scripted cases pass: composite records and their lines pulled, different order numbers of one customer not conflicting, the same key on both devices conflicting and resolving by key, a transaction over two tables making a version in each, an order added for a customer deleted elsewhere, a renumbered order, key text with quotes, commas, brackets and non-ASCII, a migration over both tables with a conflict on a composite record, and an older file migrated in memory.
- 300 random histories on 3 devices and 5 records (2 customers, 3 orders) included edits, paired transactions over a customer and an order, deletes, resolves, out-of-date copies and restored files. In 270,000 checks, of which 36,042 were on conflicting records, the stored versions matched the independent model, and every device converged.
- The migration differential test ran 200 histories with and without a migration partway. In 180,000 checks, 25,686 on conflicting records, conflicts and version counts were identical.
- SQLite's `json_array` rejects a blob with "JSON cannot hold BLOB values", so a blob in a key fails the statement.

**Not covered.** Timing, which was not measured again. The key triggers call `json_array`, and bulk reads use row-value `IN`. More than two parent tables, more than one child table per parent, keys of three or more columns, key types other than text and integer, a migration that changes a key, and any check of references between records.

## 17. Word Census as the first consumer

This section hands the Word Census work to the Word Census spec. It changes nothing in Reliquary.

Word Census keeps everything that knows what a session is, and keeps its `api.v1` contract.

| Moves to Reliquary | Stays in Word Census |
| --- | --- |
| Engine and build stubs | Recording rules, segments and flags |
| File naming, device id, temporary file and rename | Session journal |
| Write queue, timeout, retry and quit handling | Retention, pruning and Clear history decisions |
| Migration runner and corrupt-file handling | Schema, migrations and `v1_*` views |
| Read-only query guard, pulls, conflicts and database export | `api.v1` and CSV export |

**Record rule:** `sessions`, keyed by `id`, newest by `last_active_at`, with `session_segments` as children by `session_id`.

**Changes from Draft 5**

- Queries read this device's copy instead of every `history-*.db` file.
- The history files move out of the plugin folder. Reliquary places them, under `.reliquary/databases/word-census/history/`.
- Pruning and Clear history run over the whole copy. With synced retention every device reaches the same result, and their deletions reach all copies.
- Launch recovery needs a rule. It ends any session with a null `ended_at` that this device did not restore, and the copy now holds other devices' running sessions. A device that gets a new id after a vault rename or move leaves a running session under its old id that no device would end.
- Clear history "except the running session" knows only this device's session.
- Deleting a retired device's file no longer removes its history.
- A version made from another now wins even if its `last_active_at` is earlier.
- Sections 10.1, 10.2, 10.5, 10.7, 10.8, 10.9 and 13 of Draft 5, and the implementation plan, need revising.
- A session journal kept in device-local storage is lost when the vault is moved or renamed.

**Release (proposed):** character count, page count, block `display`, whitespace reveal and selection count as 1.1.0, and session history as 1.2.0. Recording requires Reliquary. Everything else works without it.

## 18. Open items

Grouped by the feature set (section 19) that has to settle them. "Untested" items rest on reasoning or prototypes, not on devices. Only what the first release (F1 to F3) needs settled is listed. Open items for later feature sets are in `reliquary-later-open-items.md`, and those for the Archivist companion and Word Census are in `reliquary-archivist-open-items.md` and `reliquary-word-census-open-items.md`.

### F2 Device copies

**Versions and pulling**

- How blob values are put into the canonical hash input. The prototype's rows held no blobs.
- Whether a sync tool's conflict copies of a device file are pulled too.
- Whether `query` returns the revision with its rows, so no pull can slip between a read and the `revision` that goes with it. Recommended: a separate method that returns `{ rows, revision }`, so `query` stays as it is.

**Kept copies and restore**

- Whether a restore raises the restored rows' `newestBy` to the shown version's, since Reliquary does not know what the column means.
- Untested: storing, pruning, migrating and restoring kept copies are not prototyped.

**Untested**

- Whether size and modification time reliably show that a synced file changed.
- What each sync tool does when a file changes in two places, or arrives half written.
- Pull time and peak memory on a phone.
- Whole-file write time on a phone at full-copy sizes.

## 19. Feature map and release estimates

This section and section 3 stay in the final spec. Each feature set below gets its own spec, drafted when its development is being planned. Sections 4 to 17 of this draft are the detail that moves into those specs.

### 19.1 Feature sets

| Set | Name | Contents | Needs |
| --- | --- | --- | --- |
| F1 | Core | Plugin shell from the template, engine and build stubs, device id, placement and registry, ownership, durable writes (queue, timeout, recovery, quit), readiness, query guard, this device's database file, plain migrations, events | none |
| F2 | Device copies | Record rules over several tables with composite keys, versions and hashing, pulling, conflicts, `resolve` and its kept copies with retention, the Restore a kept copy command, migrations over versions, schema skipping, file-change detection, export | F1 |
| F3 | Release hardening | The remaining tests in section 14, platform checks, the documentation in section 15 | F2 |
| F4 | Word Census support | Changes to Reliquary found while Word Census becomes its first consumer. Word Census's own work is in its spec | F3 |
| F5 | Management suite | Settings tab, commands, a view of the databases Reliquary holds, running operations over them, an export command, conflict resolution, opening SQLite files in the vault that the user points it to, guidance for Reliquary databases | F3 |
| F6 | Shared views and change notice | Views an owner shares, discovery by dashboards, a way for a consumer to learn that data changed, read handles sharing the owner's in-memory copy. Tab Candy dashboard blocks are a consumer | F3 |
| F8 | 1.0 | The API leaves experimental status once a second consumer has used it | F4, and F6 or another second consumer |
| F9 | Encryption (may not ship) | Whole-file encryption of database files, so outside tools work through the API or an export. Key management, a locked state, decrypted export. Ships only if key management has a design that cannot lose data (19.5). Unscheduled and not estimated | F3 |

### 19.2 Release order and estimates

Effort is in focused working days for one developer, with tests and documentation. The template already carries the linting, testing, coverage ratchet, CI and release workflow, so F1 has no tooling work beyond the rename, the `sql.js` build stubs and the licence text. The ranges are my judgment. They rest on the spikes and prototypes for the parts they covered, and on reasoning for the rest.

| Release | Set | Effort (days) | Cumulative | What exists after it |
| --- | --- | --- | --- | --- |
| M1 | F1 Core | 11 to 17 | 11 to 17 | Build milestone, not released. A loadable plugin that holds durable databases for an owner in this device's own file, with readiness, registry and read access |
| M2 | F2 Device copies | 15 to 22 | 26 to 39 | Build milestone, not released. Full copies per device, pulling, conflicts, resolve, migrations, several tables, composite keys |
| 0.1 | F3 Release hardening | 5 to 8 | 31 to 47 | **First release.** Experimental API, documented, tested |
| 0.2 | F4 Word Census support | 3 to 5 | 34 to 52 | Word Census session history can be built on it |
| 0.3 | F5 Management suite | 12 to 20 | 46 to 72 | A settings tab, commands and database tools |
| 0.4 | F6 Shared views and change notice | 6 to 10 | 52 to 82 | Dashboards can find and read shared views and refresh |
| 1.0 | F8 | 3 to 5 | 55 to 87 | Stable API |

Nothing is released before F3, because a release has to work across devices (principle 1). F5 and F6 do not depend on each other and can be reordered. The 1.0 release needs a second consumer, so putting F6 first reaches 1.0 after 43 to 67 days in total.

**Where the larger sets break down**

| F1 | Days | F2 | Days |
| --- | --- | --- | --- |
| Rename, `sql.js` build stubs, licence text | 1 to 2 | Versions, hashing, vectors, triggers | 3 to 4 |
| Files, queue and durability | 4 to 6 | Pulling and conflicts, including several tables and composite keys | 3 to 4 |
| Placement, registry, ownership | 2 to 3 | `resolve`, kept copies, their migration and pruning | 2 to 3 |
| API, readiness, query guard, plain migrations | 3 to 4 | Migrations over versions | 2 to 3 |
| Events and tests across the set | 1 to 2 | File-change detection, schema skipping, batching, export | 2 to 3 |
| | | Device testing | 1 to 2 |
| | | Restore command and its picker | 2 to 3 |

Several parent tables and composite keys are inside F2's range. The pull prototype grew by 30 lines for them (16.6). I estimate 2 to 3 days of the production work.

### 19.3 Calendar

Divide by how many focused days a week go to Reliquary.

| Milestone | Days | 2 a week | 3 a week | 5 a week |
| --- | --- | --- | --- | --- |
| First release (0.1) | 31 to 47 | 16 to 24 weeks | 10 to 16 weeks | 6 to 9 weeks |
| Word Census can build on it (0.2) | 34 to 52 | 17 to 26 weeks | 11 to 17 weeks | 7 to 10 weeks |
| 1.0 | 55 to 87 | 28 to 44 weeks | 18 to 29 weeks | 11 to 17 weeks |

### 19.4 What moves the dates

- Untested items in section 18 could each add 2 to 5 days if they go badly: file-change detection by size and modification time, half-written synced files, phone pull time and memory, and phone write time at full-copy sizes. If size and modification time are unreliable, F2 needs another way to notice changes.
- F5's range assumes the suite opens outside files with the same viewer it uses for Reliquary databases. Writing to them, or guidance beyond warnings, could add days.
- Encryption (F9) is not in these figures, and has no estimate until its key management has a design.
- Android, Windows and Linux are not available for testing. Problems there appear only after release.
- Word Census's own work (1.1.0 and 1.2.0), the Tab Candy blocks and the Archivist companion plugin are not in these figures. Word Census 1.1.0 does not need Reliquary (section 17), so it can ship on its own schedule, and session history (1.2.0) follows 0.2.
- Each set's own spec takes time before its development starts, and is not counted.

### 19.5 Encryption (may not ship)

**Purpose.** To control what outside tools can do with database files. With encrypted files, a tool outside Reliquary works through the API or through an export, which is decrypted. The user holds the key and gets their data in the clear whenever they ask. It does not limit plugins, which run in the same process.

**Needs from earlier sections.** `detectFormat` (10.1) and the rule that an unknown Reliquary header is left alone (10.3). Both are in the first release. The transform itself would be added to the file adapter.

**What a design must answer**

- Key management. Every device holds a full copy and must decrypt every other device's file, so all devices need the same key. Obsidian's secret storage is local to the vault, and its documentation does not say that it syncs. It reportedly differs between desktop and mobile.
- A lost key means lost data. Moving, renaming or copying a vault resets a device's local storage.
- A wrong key must not look like a corrupt file. The corrupt-file rule would otherwise set aside good data.
- A locked state, and what `whenReady()` and calls on a locked database do. A passphrase makes readiness depend on a person.
- Time and memory of whole-file encryption on a phone, which are unmeasured, and whether Web Crypto's AES is available on Android.
- `sql.js` has no SQLCipher, so encryption is of the whole file.

**Directions to explore.** These are ideas, not decisions.

- A random data key wrapped by a key derived from a passphrase, with the wrapped key in the file's header. The header syncs with the file, so the passphrase is the only thing a user enters on a new device. Changing the passphrase rewraps the data key and does not re-encrypt the files. `@noble/hashes` 2.4.0 includes scrypt, PBKDF2 and Argon2.
- A recovery key shown once at setup.
- Caching the derived key per device in secret storage, so the passphrase is asked for once per device.
- An authenticated header, so a wrong key and a damaged file can be told apart.
- A decrypted export through the management suite, and the Restore a kept copy command working on decrypted data.
- Opt-in per database, or one vault-wide setting.

**Needs before it is scheduled.** A key management design that cannot lose data, a spike on the devices for key storage and timing, and its own spec.