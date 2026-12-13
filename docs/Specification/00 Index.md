---
class: archive
category: specification
affiliations:
created: 2026-12-01
modified:
context:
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
  - "[[Appendix - 02 Prototype Test Analysis]]"
  - "[[Appendix - 03 Glossary]]"
tags:
  - reliquary-spec
---
Reliquary is an Obsidian plugin that runs SQLite databases on behalf of other plugins. It owns the engine, the files, durable saving, ownership, and combining the copies that different devices write. Each consumer plugin owns its schema and its data rules.

## Guiding philosophy

> Privacy is not secrecy. A private matter is something one doesn’t want the whole world to know, but a secret matter is something one doesn’t want anybody to know. Privacy is the power to selectively reveal oneself to the world.
> ―Eric Hughes, [_The Cypherpunk Manifesto_](https://www.cypherpunklibrary.com/book/a-cypherpunks-manifesto), 1993

**Data belongs to the user, not the system. A user should have ease of access to and control over their data** 

**Data belongs to the user, not the system. A tool designed for data management should serve the user's interests. Not the tool's, Not the creator's.** 

**Data belongs to the user, not the system. A user should know what is being done with their data.** 

**Data belongs to the user, not the system. A transaction Reliquary runs should have knowledge only of that which is directly necessary for that transaction to succeed.** 

**Data belongs to the user, not the system.** This is the core guiding philosophy of privacy for Reliquary. System design, transaction handling, and data management must all adhere to this simple statement.

Reliquary governs its own operations. What a consumer does with its data, and what a plugin or tool reads or changes through the API or the files, is outside Reliquary's control. The documentation states what is possible, so the user can decide what to install.

## Documents

This specification is split by subject matter and referenced and interconnected by wikilink.

| Document | Covers |
| --- | --- |
| [[01 Scope and Principles]] | What Reliquary is, what the first release holds, the constraints, and the principles that guide development and operation |
| [[02 Lifecycle and Readiness]] | The plugin, its API entry point, the ready event, readiness, settings and commands |
| [[03 Databases and Ownership]] | Terms, ownership, placement under `.reliquary/`, the registry, the threat model |
| [[04 API]] | The typed API and what each member does |
| [[05 Reading and Writing]] | Saving changes, who does what, stale reads |
| [[06 Device Copies and Pulling]] | Device files, when and how a pull works, retiring a device, cost |
| [[07 Versions and Conflicts]] | Versions, conflicts, resolving, kept copies, restoring, what is not detected |
| [[08 Storage and Durability]] | Files, writing, unusable files, reports and notices, migrations |
| [[09 Consumer Guidelines]] | What a consumer must do for its data to combine across devices |
| [[10 Export and Outside Tools]] | Outside tools and export |
| [[11 Structure and Source Map]] | Code structure by layer and where each piece lives in the repository, by layer and milestone |
| [[12 Tests]] | The load-bearing behaviors and test approach |
| [[13 Documentation]] | What the README and plugin docs state |
| [[14 Spike and Prototype Findings]] | What the spikes and prototypes showed |
| [[15 Feature Map]] | Feature sets, milestones, release estimates, and calendar, including encryption which may or may not ship |
| [[Appendix - 01 Open Items]] | What the first release still has to settle |
