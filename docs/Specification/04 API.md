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
    name: string;                         // becomes a file name ([[reliquary-05-databases-and-ownership#5.3 Placement and registry|5.3]]). Reliquary places the file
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
| `status`, `whenReady` | [[reliquary-04-lifecycle-and-readiness#4.2 Readiness\|Section 4.2]] |
| `deviceId` | The id of this device, a random string. The device-id spike used 16 hexadecimal characters |
| `records` | One rule per parent table. Rejects at `open()` when a table is in more than one rule, or a child's `foreignKey` has a different number of columns than its parent's `key` |
| `open` | Waits for readiness. Rejects when the database has another owner, or when `name` would leave the database's folder ([[reliquary-05-databases-and-ownership#5.3 Placement and registry\|5.3]]). Creates the database's folder and file if they are missing, runs migrations ([[reliquary-10-storage-and-durability#10.5 Migrations\|10.5]]), recreates `views`, registers the database and pulls ([[reliquary-08-device-copies-and-pulling#8.2 When Reliquary pulls\|8.2]]) |
| `databases` | Lists registered databases |
| `openReadOnly` | Returns a read handle, or rejects when the database is not registered |
| `query` | One `SELECT` or `WITH` statement, run under `PRAGMA query_only = ON`. Anything else rejects, including a string with more than one statement. `params` is a positional array. Rows are plain objects |
| `sources` | Every other device file, with whether this copy includes all of it, and the error if it was left out |
| `onEvent` | Registers a listener for problems that happen with no call waiting ([[reliquary-10-storage-and-durability#10.4 Reports and notices\|10.4]]). Returns a function that removes it. A handle with no listener gets no report beyond `sources()` |
| `conflicts`, `readVersion` | [[reliquary-09-versions-and-conflicts\|Section 9]] |
| `revision` | Starts at 0. Rises by one each time a pull changes data |
| `transaction` | Applies every statement or none, to this device's file only, and reports rows changed per statement. With `ifRevision`, rejects when the handle's `revision` differs |
| `resolve`, `retention`, `setRetention` | [[reliquary-09-versions-and-conflicts#9.5 Resolving\|Section 9.5]] |
| `flush` | Resolves once the changes made so far are in the file on disk, and rejects if the write fails |
| `compact` | Runs `VACUUM` through the queue |
| `export` | [[reliquary-12-export-and-outside-tools#12.2 Export\|Section 12.2]] |
| `close` | An owner's handle flushes, then closes. A read handle is released |

The `reliquary:ready` event ([[reliquary-04-lifecycle-and-readiness|section 4]]) carries `ReliquaryApi` as its payload, so the API reaches a consumer that loaded first without a lookup.

The read-only guard prevents mistakes in scripts. It is not a barrier between plugins.