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

> “When a private talk over a bottle of wine is broadcast on the radio, what can it mean but that the world is turning into a concentration camp?” 
> ― Milan Kundera, _The Unbearable Lightness of Being_ 

## Contents

```toc
```

## Definitions

Terms defined in an earlier document are not repeated here. The [[Appendix - Glossary|glossary]] lists every defined term.

- **Change notice**: What `onChange` gives a listener: a `cause`, either `"local"` (a `transaction`, a `resolve` or a restore committed on this device) or `"pull"` (a pull that changed data). It says that something changed and why. It carries no data.
- **Device id**: The identifier of a device, a random string. It is part of the name of that device's file.
- **Error code**: The `code` of a `ReliquaryError`, a short string that a consumer matches on. See [[#Errors]].
- **Event**: A report of a problem that happens with no call waiting, delivered to `onEvent` listeners. A change to data is a change notice, not an event.
- **Queue**: The order in which Reliquary runs a database's writes, saves and pulls, one at a time. See [[08 Storage and Durability#Writing|08 Writing]].
- **Record rule**: A `RecordRule`. It names a parent table, its key columns, its `newestBy` column and its child tables. It tells Reliquary which tables to share across devices and how to identify the same record on each. A table named in no rule stays on its device.
- **Revision**: A number that rises by one each time a pull changes data. A consumer's own writes do not raise it, so they never fail `ifRevision`.
- **Source**: Another device's file, as `sources()` lists it, with whether it was pulled or why it was not.
- **Version id**: A version's id is a hash of its content, or `deleted` for a deletion. `Conflict` lists versions by id, and `resolve()` and `readVersion()` take one.

## Access

Consumers get typed handles and never touch `sql.js` objects. Names are provisional until the API leaves experimental status.

```ts
interface ReliquaryApi {
    readonly versions: string[];          // e.g. ["v1"]
    readonly v1: ReliquaryApiV1;
}

interface ReliquaryApiV1 {
    readonly deviceId: string;
    readonly status: "starting" | "ready" | "failed";
    whenReady(): Promise<void>;           // loads the engine; rejects with "engine-failed" if it cannot load
    open(options: OpenOptions): Promise<SqliteHandle>;   // creates or opens a database this plugin owns
    databases(): Promise<DatabaseInfo[]>;
    openReadOnly(owner: string, name: string): Promise<ReadHandle>;   // any database
}

interface DatabaseInfo {
    owner: string;                        // consumerId of the plugin that owns it
    name: string;
}

interface OpenOptions {
    consumerId: string;                   // by convention the consumer's manifest id
    name: string;                         // becomes a file name. Reliquary places the file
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
	children?: {                          // the order of this list is part of every content hash. Do not reorder it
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
	key: SqlValue[];                      // the record's key values, in key column order. Text or integers only
	shown: string;                        // id of the version in the data tables
	versions: {
		id: string;                         // a hash of the version's content, or "deleted" for a deletion
		deviceId: string;                   // device that made it
		changedAt: SqlValue;                // its newestBy value. null for a deletion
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
	| { type: "source-skipped"; file: string; reason: "newer-schema" | "newer-reliquary" | "unreadable" | "unknown-format" | "owner-mismatch" | "pull-failed"; error?: string }
	| { type: "file-set-aside"; file: string; movedTo: string };

type ChangeEvent = { cause: "local" | "pull" };

type ReliquaryErrorCode =
	| "already-open"
	| "engine-failed" 
	| "handle-closed" 
	| "invalid-argument" 
	| "invalid-name" 
	| "invalid-query" 
	| "invalid-records"
	| "not-found"
	| "owner-mismatch"
	| "reliquary-reloaded"  
	| "version-not-found" 
	| "revision-changed" 
	| "write-failed";

interface ReliquaryError extends Error {
	name: "ReliquaryError";
	code: ReliquaryErrorCode;
	cause?: unknown;                      // the error underneath, when there is one
}

interface ReadHandle {
	readonly type: "sqlite";
	readonly owner: string;
	readonly revision: number;            // rises when a pull changes data
	query(sql: string, params?: SqlValue[]): Promise<Row[]>;
	sources(): Promise<SourceStatus[]>;
	conflicts(): Promise<Conflict[]>;
	onEvent(listener: (event: ReliquaryEvent) => void): () => void; // returns a function that removes the listener
	onChange(listener: (change: ChangeEvent) => void): () => void; // returns a function that removes the listener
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

## What the prototypes covered

The pull prototype is one `Device` class. It covers `transaction` with `ifRevision`, `resolve`, conflict detection, pulling, migrations and the revision counter. Its `export` returns the file's bytes. The rest of this API has no prototype: the handles, `query` and its guard, `onEvent`, `onChange`, `flush`, `compact`, `close`, the registry and `readVersion`. The prototype's `transaction` returns nothing, so the `changes` array is untested. A failing statement rolling the transaction back is implemented in the prototype but has no test. See [[14 Spike and Prototype Findings#Pull prototype|14 Pull Prototype]].

## Member Reference

Every member below is on `api.v1`, on a read handle from `openReadOnly()`, or on the consumer's handle from `open()`. The consumer's handle has everything a read handle has, plus the members that change data: `transaction`, `resolve`, `setRetention`, `flush`, `compact` and `export`. Calls wait for Reliquary to be ready, except `status`, which is read without waiting. Operations that act for the user, such as restoring a kept copy, are commands and not API calls. A call that fails rejects with an error from the [[#Errors]] table.

| Member | Behavior |
| ------ | -------- |
| `status`, `whenReady`     | [[02 Lifecycle and Readiness#Readiness\|02 Readiness]] |
| `deviceId`| The id of this device, a random string. The [[14 Spike and Prototype Findings#Device id spike\|device-id spike]] used 16 hexadecimal characters |
| `records`                 | One rule per parent table. Rejects at `open()` with `invalid-records` when a table is in more than one rule, or a child's `foreignKey` has a different number of columns than its parent's `key`. The prototype makes both checks |
| `open`                    | Waits for readiness. Rejects with `owner-mismatch` when the database has another consumer, with `already-open` when the consumer already has a handle open on it, and with `invalid-name` when `name` or `consumerId` would leave the database's folder. See [[03 Databases and Ownership#Placement and registry\|03 Placement and Registry]]. Creates the database's folder and file if they are missing; runs migrations, per [[08 Storage and Durability#Migrations\|08 Migrations]]; recreates `views`; registers the database; and pulls, per [[06 Device Copies and Pulling#When Reliquary pulls\|06 When Reliquary Pulls]]. A failing migration or view statement rolls back the migrations, leaves the file unchanged and rejects with the engine's error, unchanged |
| `databases`               | Lists registered databases |
| `openReadOnly`            | Returns a read handle, or rejects with `not-found` when the database is not registered |
| `query`                   | One `SELECT` or `WITH` statement; each query runs with `PRAGMA query_only = ON` for the duration of the statement only. See [[03 Databases and Ownership#Threat model\|03 Threat Model]]. Anything else rejects with `invalid-query`, including a string with more than one statement. `params` is a positional array. Rows are plain objects |
| `sources`                 | Every other device file, with whether this copy includes all of it, and the error if it was left out |
| `onEvent`                 | Registers a listener for problems that happen with no call waiting. Returns a function that removes it. A handle with no listener gets no report beyond `sources()`. See [[08 Storage and Durability#Reports and notices\|08 Reports and Notices]] |
| `onChange`                | Registers a listener that is called after a `transaction`, a `resolve` or a restore on this device commits, and after a pull that changes data. A pull that changes nothing does not call it. The listener learns that something changed and why, and the reader queries for the data. Returns a function that removes it                                                                                                                                                                        |
| `conflicts`, `readVersion`| See [[07 Versions and Conflicts]]. `readVersion` rejects with `version-not-found` when `id` is not a version of that record. A `key` is text or integer values only: a record is found by the JSON text of its key list, for example `["c1",1]` |
| `revision`                | Starts at 0 when the handle opens. Rises by one each time a pull changes data, however many records that pull changed. A local `transaction` does not change it, so a consumer's own writes never fail its `ifRevision`[^1] |
| `transaction`             | Applies every statement or none, to this device's file only, and reports rows changed per statement. A statement that fails rolls back the whole transaction and rejects with the engine's error, unchanged; a blob in a key column is one such failure. With `ifRevision`, rejects with `revision-changed` when the handle's `revision` differs. The check runs before any statement does |
| `resolve`, `setRetention` | See [[07 Versions and Conflicts#Resolving\|07 Resolving]]. `resolve` rejects with `version-not-found` when `keep` is not a version of that record |
| `flush`                   | Resolves once the changes made so far are in the file on disk, and rejects with `write-failed` if the write fails. The changes stay in memory |
| `compact`                 | Runs `VACUUM` through the queue |
| `export`                  | See [[10 Export and Outside Tools#Export\|10 Export]]   |
| `close` | A consumer's handle flushes, then closes. A read handle is released. Any later call on the handle rejects with `handle-closed`. See [[02 Lifecycle and Readiness#Handle lifecycle|02 Handle Lifecycle]] for what stays open |

The `reliquary:ready` event carries `ReliquaryApi` as its payload, so the API reaches a consumer that loaded first without a lookup. See [[02 Lifecycle and Readiness]].

The read-only guard prevents mistakes in scripts. It is not a barrier between plugins.

A listener that throws does not stop the other listeners or the operation that called them. Its error goes to the consumer, uncaught, on a later turn of the event loop.

## Errors

A call that fails rejects.

Where the failure is not specific to Reliquary, the error is the one that came from underneath, unchanged, and the consumer handles it. These are SQLite errors from a statement in `transaction()`, from a query that passed the guard, and from a migration or a view in `open()`. A failed `transaction()` applies nothing. A failed `open()` leaves the file as it was.

Reliquary checks every argument a caller passes against its declared type before it acts. A caller runs as compiled JavaScript, so the types are not enforced at run time. A missing required field or a value of the wrong type rejects with `invalid-argument`, and nothing is changed.

Where the failure is specific to Reliquary's own operations, the call rejects with a `ReliquaryError`: an `Error` whose `name` is `"ReliquaryError"`, with a `code` from the table below and, where another error caused it, `cause`. A consumer cannot import Reliquary's classes at run time, so it tests `error.name` and `error.code`, not `instanceof`. The `message` is for people and may change. Match on `code`.

For the codes marked in the Notice column, Reliquary also shows an Obsidian Notice. The Notice says what failed and for which database. The details go to the console: the code, the owner and name, and the error underneath. A problem that happens with no call waiting is an event, delivered to `onEvent`.

| Code | Raised by | Meaning, and what the consumer does | Notice |
| --- | --- | --- | --- |
| `already-open` | `open()` | The consumer already has a handle open on this database. It uses that handle, or closes it first. This is a mistake in the consumer | No |
| `engine-failed` | `whenReady()` and every call that waits for readiness | The engine could not load. `cause` is the original error. It is not retried until Reliquary reloads. The consumer falls back. See [[02 Lifecycle and Readiness#Readiness\|02 Readiness]] | Yes |
| `handle-closed` | Any call on a handle after `close()` | The consumer closed it. This is a mistake in the consumer | No |
| `invalid-argument` | Any call | An argument is missing or has the wrong type, such as a consumerId that is not a string, a retention that is not a number, or a params entry that is not an SqlValue. Nothing is changed. This is a mistake in the caller. | No |
| `invalid-name` | `open()` | `name` or `consumerId` is empty, is `.` or `..`, or contains a path separator | No |
| `invalid-query` | `query()` | The text is not exactly one `SELECT` or `WITH` statement | No |
| `invalid-records` | `open()` | A table is in more than one record rule, or a child's `foreignKey` has a different number of columns than its parent's `key` | No |
| `not-found` | `openReadOnly()` | The database is not registered | No |
| `owner-mismatch` | `open()` for a database owned by another consumer, and any owner-only call whose caller does not match the registry and the file | Nothing is changed. See [[03 Databases and Ownership#Threat model\|03 Threat Model]] | Yes |
| `reliquary-reloaded` | Any call on a handle made before Reliquary unloaded or reloaded, including a call still waiting when it did | The handle is dead. The consumer waits for `reliquary:ready`, reopens and resends. See [[02 Lifecycle and Readiness#Plugin and Lifecycle\|02 Lifecycle]] | No |
| `revision-changed` | `transaction()` with `ifRevision` | A pull changed data since the read. Nothing was applied. The consumer reads again and recalculates | No |
| `version-not-found` | `resolve()`, `readVersion()` | `id` or `keep` is not a version of that record | No |
| `write-failed` | `flush()`, `export()` | The write to disk failed. The changes are still in memory. The consumer keeps its backup. See [[05 Reading and Writing#Saving changes\|05 Saving Changes]] | Yes |

The prototype rethrows the engine's error after rolling back, which the failed migration case tests. Its other errors are plain `Error`s: `data changed` for `ifRevision`, `missing version` for `resolve`, and a message for each of the two record rule checks. The error type, the codes and the Notices are not prototyped.

---

[^1]: **`revision` must not rise on local writes.** `ifRevision` rejects a write when a pull changed data since the read. If a consumer's own `transaction` raised `revision`, its second write in a row would reject itself.