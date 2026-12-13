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


## Outside tools

Dashboards inside Obsidian use the API. A tool outside it, such as the Archivist CLI or a backup script, can open the database files directly and do anything with them. Reliquary cannot prevent that. It supports reading only.

**Reading**

- Open the file read-only.
- Read one device file, or an export. Never add figures across device files, because each holds everything.
- Data tables and the consumer's views show the shown version. Conflicts are recorded only in the `reliquary_` tables.
- A save removes the old file before renaming the new one, so a file can be briefly missing. Retry.
- A device file is only as current as its last save, and may lack newer work from another device.

**Writing**

- Writing to a database file from outside is not supported. Reliquary does not track it, and holds each database in memory and saves it whole.
- A change made this way may be overwritten at the next save, never reach other devices, or make a pull fail ([[reliquary-09-versions-and-conflicts#9.7 Not detected|9.7]], untested).
- Reliquary does not detect such a change.

## Export

- `export()` pulls and then writes a copy of an open database to a new file in `.reliquary/exports/<owner>/`, and returns its path. Reliquary chooses the file name. The management suite adds a command that does the same for the user.
- The copy includes the `reliquary_` tables, which hold the versions and the kept copies. A user can take the database and everything Reliquary keeps for it, review it, and, once the management suite ships, restore a kept copy with its command ([[reliquary-09-versions-and-conflicts#9.6 Restoring a kept copy|9.6]]).
- An export never overwrites a file, and is never placed among the device files.
- It is a snapshot and is not updated afterwards.