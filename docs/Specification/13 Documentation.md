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
  - "[[07 Versions and Conflicts]]"
  - "[[08 Storage and Durability]]"
  - "[[09 Consumer Guidelines]]"
  - "[[10 Export and Outside Tools]]"
  - "[[11 Structure and Source Map]]"
  - "[[12 Tests]]"
  - "[[14 Spike and Prototype Findings]]"
  - "[[15 Feature Map]]"
  - "[[Appendix - Open Items]]"
tags:
  - reliquary-spec
---


The README and plugin docs state the following. Items marked (untested) rest on prototypes or reasoning, not on devices.

**For users**

- Third-party sync tools should be configured to include `.reliquary/`.
- Reliquary is required by plugins that use it, and must be installed and enabled on every device.
- Update plugins on every device. A device that sees a newer database schema skips that file until its plugins are updated (untested).
- Sync is not instant. A device sees another's work only after the sync tool delivers its file, and a device file is only as current as its last save.
- Every file holds everything, so storage and sync traffic grow with the number of devices. In a container test, five devices of 35,040 child rows each came to about 139 MB.
- Deletions travel. Pruning or clearing data on one device removes it everywhere. Retention and other settings are vault-wide.
- Do not delete a device's file until another device has opened the vault and saved.
- Moving, renaming or copying a vault gives that device a new id and so a new database file. Nothing is lost: the old file stays, and its data is in every copy. Old files accumulate. A plugin's device-local records, such as a journal, are lost with the old id. Two devices share an id only if their local storage is copied, for example by cloning a machine's whole app data (untested).
- Git and other backups: `.reliquary/` and the database folders hold binary files that are rewritten whole, so committing them often adds about the file size each time. Exclude them or accept the growth. Restoring an older commit brings back an old copy of a device file. Other devices' copies fill the gap, and a pull flags a conflict rather than losing data, as in the prototype.
- A force close or crash can lose the last unsaved changes. Plugins keep their own backup to recover what they can.
- When two devices change the same record before syncing, Reliquary keeps both versions and the plugin decides which to show. Nothing is discarded without a choice. The version a resolution discards is kept for the plugin's retention, or 7 days if it sets none, and then removed. Reliquary does not limit the space kept copies use. They are in the database and in an export. The management suite, in a later release, adds a command that restores one.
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
- The rules in [[reliquary-11-rules-for-consumers|section 11]].
- Use `transaction` with `ifRevision` when an edit depends on data read earlier.
- Migrations must give the same result on every device, and be row-local ([[reliquary-10-storage-and-durability#10.5 Migrations|10.5]]). Reliquary re-derives the stored hashes afterwards. A migration touches every record, so it takes time on a large database ([[reliquary-16-spike-and-prototype-findings#16.5 Migration prototype|16.5]]).
- Start new devices from a copy of another device's file.