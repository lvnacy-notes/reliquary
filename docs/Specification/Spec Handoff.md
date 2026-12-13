# Reliquary spec: handoff, 2026-12-07

Status tracker for the spec review. If a session compacts, say so at once; the user asked for that.

Reliquary is an Obsidian plugin (`id: reliquary`) that runs SQLite databases (sql.js, in memory, whole-file saves) for other plugins, called consumers. The user (lvnacy) is writing the specification. Development happens in separate sessions, driven by handoffs pulled from the spec per milestone.

## How the user wants to work

Two modes. In the first, the user attaches a doc and asks for a review: flag inconsistencies, give paste-ready replacement text, and do not apply anything. In the second, the user says "iterate" or "apply": deliver the full updated file with SendUserFile, and list what changed and what is a judgment call. Never edit a doc the user has not handed over. Never sweep docs that were not handed over.

Rules the user has set:

- **Canon.** A finished doc is canon. A contradiction in a later doc is fixed in the later doc. A canon doc changes only when the contradiction exposes a real design problem, and then say so plainly.
- **Definitions.** Each doc has a Definitions section at the top. A term already defined in an earlier doc is not defined again. A term used in the body that no earlier doc defines is defined at the top of that doc. Inline definitions in core text may stay even if the glossary has them.
- **Say a behavior once.** Define it in its home doc and link to it. Do not restate a rule in every place it touches. Do not add words.
- **Prototype detail.** Put into the spec the operational detail that the prototype shows, so an implementer does not have to reverse-engineer it. A claim is tested in a prototype or on a device, or it is marked untested (Guideline 11).
- **No release version numbers in spec prose.** Versions live in Scope and the Feature Map.
- **"View"** always means an SQL view, never a screen.
- **"Owner"** is used only where "consumer" would confuse.
- No comments in config files. Instruction sentences to the author never go into spec text. Word Census never appears in the spec.
- Do not give feedback on the worksheets (12 Tests, 15 Feature Map) unless asked. Do not raise broken-link checks. The user does the reference pass. The user handles link and filename updates.
- Do not re-add text the user deleted on purpose. Check every handed-over doc that names a thing before giving text about it.
- Style: blunt and concise. No groveling, no "I'm not deciding that for you," no mirroring the user's swearing. A wrong claim gets one plain sentence of correction. Declining or flagging is done in prose, not bullets.
- Read project docs with the Projects tool. The project holds 00 to 06, and the appendices. Files the user attaches are under `/mnt/user-data/`. Work files in `/home/claude/work/` are ephemeral; the user holds the delivered copies.

## Files

Names: `Appendix - 01 Open Items` and `Appendix - 03 Glossary`. Glossary will fluctuate as more appendices are added, as this will be the final reference doc.

| Doc | Status |
| --- | --- |
| 00 Index | Not touched. Needs the glossary row, which the user will add |
| 01 Scope and Principles | Done. Definitions added, untested markers added. The user removed "identified by its manifest id" from Guideline 6 |
| 02 Lifecycle and Readiness | Done. Definitions, status semantics, engine load detail, errors linked to 04, Handle lifecycle section |
| 03 Databases and Ownership | Done. Definitions (Consumer id, Device id, `reliquary_meta`), `owner-mismatch` and `invalid-name` named, threat model and Notice wording rewritten, untested markers added. Dependent edits to 04 and the glossary are pending. See below |
| 04 API | Done, pending 08 and one edit from 03: remove the Device id entry from Definitions (it moved to 03) |
| 05 Reading and Writing | **Next. Review and iterate.** See below |
| 06 Device Copies and Pulling | To iterate after 05. 03 links to its How a pull works section for `reliquary_meta`, so that section must mention it |
| 07 Versions and Conflicts | My working copy was delivered and the user pasted parts of it. A pass against the new rules is pending. See below |
| 08, 09, 10, 12, 13, 15 | Not received |
| 11 Structure and Source Map | Only "label" changed to "content hash" in two places. A full review is pending |
| 14 Spike and Prototype Findings | Only "device-local", "content hash" and a "Not prototyped" addition were applied. A full review is pending |
| Appendix - 01 Open Items | Cleaned and extended. Keep it current |
| Appendix - 03 Glossary | Needs updates. See below |

## Open Items file

It is current. It now holds the registry-versus-`reliquary_meta` mismatch reporting item and the `consumerId` folder-name item, both under F1 Core, Notices. Groups: F1 Core (Errors, Notices, Untested), F2 Device copies, later feature sets. "F1 Core" is my label. Confirm it against 15 when 15 arrives.

## 03 Databases and Ownership: dependent edits

03 is done. The user applies these:

- 04: remove the Device id entry from Definitions (it moved to 03).
- Glossary: add Consumer id and `reliquary_meta`.
- 08 settles how a registry-versus-file mismatch is reported (Open Items).

## 05 and 06: what to do

- **05.** The stale-read hazard and `ifRevision` are tested (the HAZARD cases in `reliquary-pull-test.mjs`). `ifRevision` compares for equality and runs before any statement. `revision` rises once per pull that changes data. The Saving changes steps rest on `flush()` and `write-failed`. A typo was reported earlier ("`flush()`confirms"). The user fixed it.
- **06.** Add the pull algorithm from the prototype: index each side's versions by parent table and key, skip a record whose version lists are identical, merge with `reduce`, skip a merge that changes nothing, apply each file in one transaction, return the number of records changed, and a second pull of the same file returns 0. A newer consumer schema is skipped. An older one is migrated in memory. Check the retiring-a-device text and the timer text against the final 02 and 04. The 30 second check and the foreground check have not been run on a device.

## 07: what is pending

07 is later than 01, 02 and 04, so it follows the same rules.

- Remove its definitions of Version and Conflict (defined in 01) and the version id sentence (defined in 04). Keep rules that are not definitions. Keep Content hash, Actor, Version vector and Touched record, which no earlier doc defines.
- State that `resolve` on a record with one version is allowed and issues a new vector, so other devices see a change.
- State that a consumer table with the `reliquary_` prefix is the consumer's responsibility and is not checked.
- Check that the Restore a kept copy section matches 01 and 02. The first-release wording was already fixed.
- The `newestBy` question for restore is in Open Items.

## Other docs

- **08.** Reports and notices must state the batching (collection per database, grouped console entry, counting repeats, which events are collected, delivery at last close or unload). `onEvent` is for problems and `onChange` is for data. Every rejection 08 describes needs a code in the 04 Errors table. Decide whether a write still being retried counts as a problem, since `write-failed` is both a code and an event. Migrations must say that a migration re-derives every stored content hash and creates no version (the migration prototype's finding). The own-file case, where this device's own file has a newer consumer schema or a newer Reliquary version, is undefined.
- **09.** Consumers: `consumerId` convention (manifest id, unique, not verifiable), short open windows, one handle at a time, use `onChange` and `ifRevision`, do not reorder `children`, advance `newestBy` on every edit, writes must be safe to resend, a blob in a key fails the statement, the `reliquary_` prefix, and a listener's error is the consumer's.
- **10.** Export gives the user their data. It pulls, then writes under `.reliquary/exports/`. `write-failed` applies.
- **11.** Full review pending. Candidates: a Notice batching piece (for example under `src/events/`), the `ReliquaryError` type in `src/types.ts`, the command for Restore, the one-handle bookkeeping, the pull timer and the change notifier. Mark Core against M2.
- **12 Tests.** Worksheet. The user holds it. A known mismatch to settle when the user raises it: "A read handle cannot write, and its pull saves nothing" conflicts with the shared-copy rule in 06.
- **13 Documentation.** Statements to carry: unlisted views are not access control, Notice behavior, one handle, errors.
- **14.** Full review pending. It still has old-style links (`reliquary-NN-...`) and a stale "a device with no file" in Not prototyped. The prototype files seen so far are `reliquary-pull-prototype.mjs` and `reliquary-pull-test.mjs`. The migration and multi-table tests were not provided.
- **15 Feature Map.** Worksheet. The user's copy is the working copy. Do not raise its heading mismatch (`Encryption` against `Encryption (may not ship)`) unless asked.

## Glossary: pending edits

The user will apply them. Review when asked.

- **Consumer:** "cannot choose or override" is wrong. Use the convention wording.
- **Notice:** "only when `open()` rejects a database owned by another id" is wrong.
- **Conflict:** the glossary says a record that has versions. 07 says the versions themselves. Pick one.
- **Kept copy and Retention:** verify against 07.
- **Handle:** the consumer has one at a time.
- **Add** the terms defined in 02, 04 and 07 that it lacks: Actor, Content hash, Engine, Error code, Event, Flush, Migration, Readiness, Ready event, Record rule, Retention, Status, Touched record, Version id, Version vector.
- Keep "Terms that look alike" current.

## Engine and build

The inline sql.js 1.17.0 build, Node stubs for `node:fs` and `node:crypto`, and a verify-bundle step were tested in a template copy. The production `main.js` was about 1.0 MB with no Node `require`, and the tests passed. It has not been run on a device. The details are in the project doc `claude/reliquary-engine-and-build-stubs.md`.

## Still outstanding

- Rewrite the M1 handoff from the final docs (`claude/reliquary-handoff-m1.md` is stale). M1 is Core, M2 is device copies. The split is in 11.
- After the user uploads the revised set, offer a read-only check for broken wikilinks and stale numeric references. The user said they will do the reference pass themselves.