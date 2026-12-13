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
  - "[[04 API]]"
  - "[[05 Reading and Writing]]"
  - "[[06 Device Copies and Pulling]]"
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

> We cannot expect governments, corporations, or other large, faceless organizations to grant us privacy out of their beneficence. It is to their advantage to speak of us, and we should expect that they will speak. To try to prevent their speech is to fight against the realities of information.
> ―Eric Hughes, [_The Cypherpunk Manifesto_](https://www.cypherpunklibrary.com/book/a-cypherpunks-manifesto), 1993

## Contents

```toc
```

## Definitions

A version is one state of a record, as Reliquary tracks it. Its id is its content hash. Versions with identical content count as one, even when their version vectors differ.

A content hash is the SHA-256 of a record in its canonical form. See [[#Tracking]].

A conflict is two or more versions of a record, with different content, where none was made from the others. Timestamps alone cannot tell this apart from an ordinary update. Reliquary detects conflicts. The consumer decides what to show and which version to keep.

An actor is the identity a version vector counts under. It is a random id that Reliquary generates each time a database opens on a device. It is not the device id.

A version vector records, for each actor, how many of that actor's edits a version includes. A version made from another has a vector that covers the other's. When neither vector covers the other, the versions conflict.

A touched record is a record that a trigger has marked as changed by a statement, and that Reliquary has not yet examined.

## Tracking

- A `reliquary_versions` table in each file holds, per record, every version that no other has replaced: a content hash, a version vector, the device that made it, its `newestBy` value, and the rows of any version that is not shown.
- The data tables hold the shown version. Unresolved versions travel with every copy that pulls them.
- Every open starts a new actor, so a restored or recreated file cannot reuse a counter. An actor's edits form one chain. When a record holds a version with a later edit by the actor than the version being edited, the new edit is counted under a new actor derived from the first, so it never replaces a version it was not made from.
- Triggers on the parent and child tables record only the key of each record a statement changes, in a device-local table of touched records, filed by parent table. A change to a child row touches its parent's record. A change to a key or foreign key touches both the old and the new record.
- The triggers fire on every change to those tables, including Reliquary's own writes during a pull or a resolve. The table is cleared at the end of each transaction, pull and resolve. The records a pull or a resolve leaves in it are not hashed.
- The triggers must not use `INSERT OR IGNORE`. The statement that fires a trigger decides its conflict rule, and an upsert makes the trigger abort.
- After a `transaction`'s statements run, Reliquary reads each touched record, hashes its content, and compares the hash with the shown version's. A changed hash makes a new version. A record that no longer exists has the hash of a deletion and makes a deletion version, unless it never had a version. An unchanged hash makes none.
- A new version is made only when the content hash changes, so a resent write adds none.
- The hash is SHA-256 from the `@noble/hashes` library, which is synchronous and uses no Node module and no `crypto.subtle`. Its licence text is written into `main.js`, as `sql.js`'s is.
- The hash input is the record in a canonical form that is the same on every device: UTF-8 JSON, object keys sorted, null values left out, and each child table's rows sorted by their own canonical JSON. Child tables are taken in the order of the record rule's `children`. A null is left out so a new empty column does not change the hash. How a blob in a column that is not a key is hashed is untested.
- A record is identified by its parent table and the values of its key columns. Its key is the JSON text of the list of those values, for example `["c1",1]`. Triggers write the values with SQLite's `json_array`, and Reliquary rebuilds the text in JavaScript so every device writes the same one.
- Key values are text or integers. A blob in a key makes the statement fail, because `json_array` rejects blobs.
- Each parent table has its own records, versions and rule. A transaction that changes several tables makes a version for each record it touched, and no record depends on another.
- Changing a key column is a deletion of the old record and a new record under the new key.
- The `reliquary_` prefix is reserved for Reliquary's tables.

## Deleting

- A deletion is a version and travels like any other. Deleting a record on one device removes it from every copy that pulls it.
- Deletion versions are kept. Without one, an older file would bring the record back.
- A record deleted on one device and edited on another is a conflict. The edited version is shown.

## Which version is shown

- A version made from another replaces it, whatever the device clocks say.
- Between conflicting versions, a live one is shown over a deletion, then the later `newestBy`.
- On an exact tie, the smaller content hash wins, so devices holding the same versions show the same one.
- Children follow their parent. They are never merged row by row.
- Consumers must advance `newestBy` on every edit. With a slow clock, an edit to the shown version is kept, but another version may be shown instead.

## Resolving

- `conflicts()` lists each conflicting record and its versions. `readVersion()` returns one version's rows, keyed by table.
- `resolve()` replaces all versions with the chosen one. Other devices receive this on their next pull. `keep` may be the id of a deletion version.
- The chosen version is stored with a new vector that covers every version it replaces, and its `deviceId` becomes the resolving device.
- Editing the shown version does not clear a conflict. A conflict clears through `resolve()`, or when the remaining versions have identical content.
- Deleting a conflicting record removes only the shown version, and another then shows.
- Resolving differently on two devices before they pull creates a new conflict.
- A discarded version is removed from the data tables and from `reliquary_versions` of each copy that receives the resolution.
- Before it is removed, the version's rows are kept as JSON in `reliquary_resolved`, with its content hash, vector, device and the time of the resolution. The record travels with the resolution to every copy, so it can be read and restored later. The Restore a kept copy command reads and restores it.
- A kept copy is held for the consumer's retention, which the consumer sends with `open()` as `retention`, in days, and can change with `setRetention()`. With no `retention`, a kept copy is held for 7 days. The age is counted from the time of the resolution.
- Reliquary removes a kept copy once it is older than the retention, when the database opens and at each save. A pull does not take in a kept copy that is already older than the retention, so one device's pruning is not undone by another's copy.
- Kept copies are in the database's own device files, in `reliquary_resolved`, so they travel with the database and are part of an export ([[10 Export and Outside Tools#Export|10 Export]]).
- Kept copies, retention and the rule that a pull does not take in an expired kept copy are untested.
- Reliquary does not limit how much space kept copies use. That is the user's choice, and the management suite will offer retention and other database options.

## Restoring a kept copy

- The command Restore a kept copy lets the user pick a database, a record and one of its kept copies. There is no API call for it.
- The restore makes the kept rows a new version, made from the record's shown version. It is shown on every device after the next pull, with no conflict. If the record has conflicting versions, the restored one replaces them all, as `resolve()` does.
- The version it replaces is kept like any other discarded version, for the retention.
- The restored rows keep their own `newestBy` value. Whether Reliquary raises it to the shown version's is open ([[Appendix - 01 Open Items]]).
- A kept copy that holds a deletion restores as a deletion.
- Restoring is untested.

## Not detected

- Two devices sharing one device id write one file. A version overwritten there before another copy pulled it is lost.
- A change made by an outside tool is outside Reliquary's tracking. It may be overwritten, never reach other devices, or make a pull fail (untested).