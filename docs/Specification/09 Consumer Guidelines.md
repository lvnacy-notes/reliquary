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

> “Ultimately, arguing that you don't care about the right to privacy because you have nothing to hide is no different than saying you don't care about free speech because you have nothing to say.”
> ―Edward Snowden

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