// Migrations in the pull prototype. Run: node reliquary-migrate-test.mjs   (SEEDS=n changes the number of random histories)
import assert from 'node:assert';
import * as P from './reliquary-pull-prototype.mjs';
const { all, hashOf, shownOf } = P;
const RULE = { table: 'docs', key: 'id', newestBy: 'changed', children: [{ table: 'parts', foreignKey: 'doc_id' }] };
const SCHEMA = `CREATE TABLE docs(id TEXT PRIMARY KEY, body TEXT, changed INTEGER);
 CREATE TABLE parts(doc_id TEXT, seq INTEGER, text TEXT, PRIMARY KEY(doc_id, seq));`;
const ADD = { version: 1, statements: ['ALTER TABLE docs ADD COLUMN extra INTEGER DEFAULT 1'] };
const UP = { version: 2, statements: ['UPDATE docs SET body = upper(body)', 'UPDATE parts SET text = upper(text)'] };
// SQLite's usual way to change a table: its triggers are lost with the old table
const rebuild = (t, cols) => [`CREATE TABLE ${t}_new(${cols})`, `INSERT INTO ${t}_new SELECT * FROM ${t}`, `DROP TABLE ${t}`, `ALTER TABLE ${t}_new RENAME TO ${t}`];
const DOC_COLS = 'id TEXT PRIMARY KEY, body TEXT, changed INTEGER';
const PART_COLS = 'doc_id TEXT, seq INTEGER, text TEXT, PRIMARY KEY(doc_id, seq)';
const REBUILD = { version: 1, statements: [...rebuild('docs', DOC_COLS), ...rebuild('parts', PART_COLS)] };
// the other order: the old table is renamed away first and takes its triggers with it, and here it is kept
const ASIDE = { version: 1, statements: ['ALTER TABLE docs RENAME TO docs_old', `CREATE TABLE docs(${DOC_COLS})`, 'INSERT INTO docs SELECT * FROM docs_old'] };
const triggerList = (d) => all(d.db, "SELECT name || '@' || tbl_name x FROM sqlite_master WHERE type = 'trigger' ORDER BY name").map((r) => r.x).join();
const make = (id, migs = []) => new P.Device(RULE, SCHEMA, id, undefined, migs);
const put = (d, body, changed, key = 'k') => d.transaction([
  ['INSERT INTO docs(id, body, changed) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET body = excluded.body, changed = excluded.changed', [key, body, changed]],
  ['INSERT OR REPLACE INTO parts VALUES(?,1,?)', [key, body]]]);
const del = (d, key = 'k') => d.transaction([['DELETE FROM parts WHERE doc_id = ?', [key]], ['DELETE FROM docs WHERE id = ?', [key]]]);
const body = (d, key = 'k') => all(d.db, 'SELECT body FROM docs WHERE id = ?', [key])[0]?.body ?? '(none)';
const state = (d, key = 'k') => `${body(d, key)} ${new Set(d.entries(key).map((e) => e.hash)).size > 1 ? 'CONFLICT' : 'ok'}`;
const check = (label, got, want) => { assert.strictEqual(got, want, label); console.log('PASS', label.padEnd(70), got); };
const migrated = (...migs) => (d) => { d.migrations = migs; d.migrate(); return d; };
const labelsMatchData = (d, keys) => keys.every((k) => { const e = d.entries(k); const rec = d.rows(d.db, k); return !e.length ? !rec : shownOf(e) === 'deleted' ? !rec : shownOf(e) === hashOf(rec); });

function scripted() {
  // 1. both devices run the same migration, then pull. This failed before labels were re-derived.
  let a = make('a'), b = make('b'); put(a, 'one', 1); b.pull(a.export());
  [a, b].forEach(migrated(ADD));
  check('both migrated, label equals hash of the data rows', String(labelsMatchData(a, ['k']) && labelsMatchData(b, ['k'])), 'true');
  check('same label on both devices', String(a.entries('k')[0].hash === b.entries('k')[0].hash), 'true');
  check('pull after migrating both changes nothing', `${b.pull(a.export())} ${a.pull(b.export())} ${state(b)}`, '0 0 one ok');
  check('migration created no version', JSON.stringify(a.entries('k')[0].vector), JSON.stringify(b.entries('k')[0].vector));
  // 2. resend after a migration
  const v = JSON.stringify(a.entries('k')[0].vector); put(a, 'one', 1);
  check('same write sent again after migrating adds no version', String(JSON.stringify(a.entries('k')[0].vector) === v), 'true');
  // 3. a newer file is skipped, then taken once this device is migrated
  a = make('a'); b = make('b'); put(a, 'one', 1); b.pull(a.export()); migrated(ADD)(a); put(a, 'two', 2);
  check('device on the old schema skips a newer file', `${b.pull(a.export())} skipped=${b.skipped} ${state(b)}`, '0 skipped=1 one ok');
  migrated(ADD)(b);
  check('after migrating, the same file is pulled', `${b.pull(a.export())} ${state(b)}`, '1 two ok');
  // 4. an older file is migrated in memory and never written
  a = make('a'); b = make('b'); put(b, 'from b', 5); const old = b.export(); migrated(ADD)(a);
  check('migrated device pulls an older file', `${a.pull(old)} ${state(a)} extra=${all(a.db, 'SELECT extra FROM docs')[0].extra}`, '1 from b ok extra=1');
  check('no false conflict, and labels match the data', String(labelsMatchData(a, ['k'])), 'true');
  b.migrations = [ADD]; check('the pulled copy equals one that migrated itself', String(b.migrate() ?? true), 'true');
  check('same label as the device that migrated itself', String(a.entries('k')[0].hash === b.entries('k')[0].hash), 'true');
  // 5. value-changing migration with an unresolved conflict: stored rows are migrated as well
  a = make('a'); b = make('b'); put(a, 'x', 1); b.pull(a.export()); put(a, 'from a', 300); put(b, 'from b', 200); a.pull(b.export()); b.pull(a.export());
  check('conflict before the migration', `${state(a)} | ${state(b)}`, 'from a CONFLICT | from a CONFLICT');
  [a, b].forEach(migrated(UP));
  check('conflict survives the migration, shown version migrated', `${state(a)} | ${state(b)}`, 'FROM A CONFLICT | FROM A CONFLICT');
  const other = a.entries('k').find((e) => e.rows);
  check('the stored version was migrated too', JSON.parse(other.rows).parent.body + ' / ' + JSON.parse(other.rows).children[0][0].text, 'FROM B / FROM B');
  check('labels on both devices agree', String(a.entries('k').map((e) => e.hash).sort().join() === b.entries('k').map((e) => e.hash).sort().join()), 'true');
  a.resolve('k', other.hash); b.pull(a.export());
  check('resolving to the stored version gives migrated rows', `${state(a)} | ${state(b)} | ${all(a.db, 'SELECT text FROM parts')[0].text}`, 'FROM B ok | FROM B ok | FROM B');
  // 6. independent migrations, edits on different records afterwards, then exchange
  a = make('a', [ADD, UP]); b = make('b', [ADD, UP]); put(a, 'one', 1, 'p'); put(b, 'two', 2, 'q'); a.migrate(); b.migrate();
  put(a, 'edited a', 10, 'p'); put(b, 'edited b', 11, 'q'); a.pull(b.export()); b.pull(a.export());
  check('edits after migrating on both devices converge', `${state(a, 'p')} ${state(a, 'q')} | ${state(b, 'p')} ${state(b, 'q')}`, 'edited a ok edited b ok | edited a ok edited b ok');
  // 7. a migration that fails leaves the file as it was
  a = make('a'); put(a, 'one', 1); const before = JSON.stringify(all(a.db, 'SELECT * FROM docs'));
  a.migrations = [{ version: 1, statements: ['UPDATE docs SET body = upper(body)', 'UPDATE nosuchtable SET x = 1'] }];
  assert.throws(() => a.migrate()); check('failed migration is rolled back', `${JSON.stringify(all(a.db, 'SELECT * FROM docs')) === before} v${a.userVersion(a.db)}`, 'true v0');
  // 8. a deleted record and a record with no versions survive a migration
  a = make('a'); put(a, 'gone', 1); del(a); put(a, 'kept', 2, 'j'); migrated(ADD)(a);
  check('deleted record stays deleted, label check holds', `${body(a)} ${body(a, 'j')} ${labelsMatchData(a, ['k', 'j'])}`, '(none) kept true');
}

// Change tracking must still work after a migration replaces a table
function triggerCases() {
  const expected = triggerList(make('x'));
  for (const [label, mig] of [['rebuild', REBUILD], ['rename aside', ASIDE]]) {
    const a = make('a'), b = make('b'); put(a, 'one', 1); b.pull(a.export()); [a, b].forEach(migrated(mig));
    check(`${label}: all six triggers are back on the new tables`, String(triggerList(a) === expected), 'true');
    put(a, 'two', 2);
    check(`${label}: an edit afterwards reaches the other device`, `${b.pull(a.export())} ${state(b)}`, '1 two ok');
    a.transaction([['UPDATE parts SET text = ? WHERE doc_id = ?', ['child only', 'k']]]);
    check(`${label}: a child-only edit is tracked`, `${b.pull(a.export())} ${all(b.db, 'SELECT text FROM parts')[0].text}`, '1 child only');
    del(a);
    check(`${label}: a delete afterwards reaches the other device`, `${b.pull(a.export())} ${state(b)}`, '1 (none) ok');
  }
  let a = make('a'), b = make('b'); put(a, 'x', 1); b.pull(a.export()); put(a, 'from a', 300); put(b, 'from b', 200); a.pull(b.export()); b.pull(a.export());
  [a, b].forEach(migrated(REBUILD));
  check('rebuild with an unresolved conflict keeps it', `${state(a)} | ${state(b)}`, 'from a CONFLICT | from a CONFLICT');
  a.resolve('k', a.entries('k').find((e) => e.rows).hash); b.pull(a.export());
  check('and it can still be resolved on both', `${state(a)} | ${state(b)}`, 'from b ok | from b ok');
  a = make('a'); put(a, 'one', 1);
  a.migrations = [{ version: 1, statements: [...REBUILD.statements, 'UPDATE nosuchtable SET x = 1'] }];
  assert.throws(() => a.migrate());
  b = make('b'); put(a, 'two', 2);
  check('a failed rebuild leaves tracking in place', `${triggerList(a) === expected} ${b.pull(a.export())} ${state(b)}`, 'true 1 two ok');
}

// A migration that deletes records
const DROP = { version: 1, statements: ["DELETE FROM parts WHERE doc_id IN (SELECT id FROM docs WHERE body = 'v0')", "DELETE FROM docs WHERE body = 'v0'"] };
function deletionCases() {
  let a = make('a'), b = make('b'); put(a, 'v0', 1); put(a, 'stays', 2, 'j'); b.pull(a.export()); migrated(DROP)(a);
  check('deleted by migration: recorded as a deletion', `${a.entries('k')[0].hash} ${a.entries('k')[0].newest} ${labelsMatchData(a, ['k', 'j'])}`, 'deleted null true');
  const fresh = make('c', [DROP]);
  check('a new device pulls that file', `${fresh.pull(a.export())} ${body(fresh)} ${body(fresh, 'j')}`, '2 (none) stays');
  migrated(DROP)(b);
  check('two devices that ran it have nothing to exchange', `${a.pull(b.export())} ${b.pull(a.export())}`, '0 0');
  const conflict = (x, y) => { const p = make('a'), q = make('b'); put(p, 's', 1); q.pull(p.export()); put(p, x, 300); put(q, y, 200); p.pull(q.export()); q.pull(p.export()); [p, q].forEach(migrated(DROP)); return [p, q]; };
  [a, b] = conflict('v0', 'other');
  check('shown side of a conflict deleted: the other side is shown', `${state(a)} | ${state(b)} ${labelsMatchData(a, ['k'])}`, 'other CONFLICT | other CONFLICT true');
  [a, b] = conflict('other', 'v0');
  check('hidden side of a conflict deleted: delete against edit', `${state(a)} | ${state(b)} ${a.entries('k').some((e) => e.hash === 'deleted' && e.rows === null)}`, 'other CONFLICT | other CONFLICT true');
  a.resolve('k', 'deleted'); b.pull(a.export());
  check('and it resolves to the deletion', `${state(a)} | ${state(b)}`, '(none) ok | (none) ok');
  a = make('a'); b = make('b'); put(a, 'x', 1); b.pull(a.export()); put(a, new Uint8Array([1, 2]), 2); put(b, 'newer', 3); a.pull(b.export()); migrated(ADD)(a);
  a.resolve('k', a.entries('k').find((e) => e.rows).hash);
  check('a blob in a stored version survives a migration', all(a.db, 'SELECT typeof(body) t, hex(body) h, extra FROM docs').map((r) => `${r.t} ${r.h} ${r.extra}`).join(), 'blob 0102 1');
  let checks = 0;
  for (let seed = 1; seed <= 200; seed++) {
    drive(seed, 20 + (seed % 25), DROP); checks++;                    // drive() asserts matching labels at every step and convergence
  }
  check('random histories with a deleting migration converge', String(checks), '200');
}

// The same random history twice, once with a migration partway. Conflicts and version counts must match at every step.
function drive(seed, migrateAt, migration = ADD) {
  let r = seed; const rnd = (n) => { r = (r * 48271) % 2147483647; return r % n; };
  let n = 0; P.Device.actorId = () => 'x' + ++n;                     // the same actor ids in both runs
  const names = ['a', 'b', 'c'], keys = ['k', 'j'], devs = Object.fromEntries(names.map((x) => [x, make(x)])), snaps = Object.fromEntries(names.map((x) => [x, []])), trace = [];
  for (let step = 0; step < 60; step++) {
    if (step === migrateAt) for (const x of names) migrated(migration)(devs[x]);
    const x = names[rnd(3)], d = devs[x], key = keys[rnd(2)], op = rnd(20);
    if (op < 7) put(d, 'v' + rnd(4), step, key);                     // a different time at every step, so no ties
    else if (op < 9) { if (d.rows(d.db, key)) del(d, key); }
    else if (op < 11) { const e = d.entries(key).sort((p, q) => JSON.stringify(p.vector) < JSON.stringify(q.vector) ? -1 : 1); if (new Set(e.map((v) => v.hash)).size > 1) d.resolve(key, e[rnd(e.length)].hash); else rnd(1); }
    else if (op < 17) { const y = names[rnd(3)]; if (y !== x) d.pull(snaps[y].length && rnd(3) === 0 ? snaps[y][rnd(snaps[y].length)] : devs[y].export()); else rnd(1); }
    else if (op < 19) snaps[x].push(d.export());
    else if (snaps[x].length) d.open(snaps[x][rnd(snaps[x].length)]);
    for (const y of names) for (const k of keys) {
      const e = devs[y].entries(k); assert.ok(labelsMatchData(devs[y], [k]), `data rows differ from the shown label: seed ${seed} step ${step} ${y} ${k}`);
      trace.push(`${y}${k}:${new Set(e.map((v) => v.hash)).size}/${e.length}`);
    }
  }
  for (let round = 0; round < 3; round++) for (const x of names) for (const y of names) if (x !== y) devs[x].pull(devs[y].export());
  const dump = (d) => JSON.stringify([all(d.db, 'SELECT id, body, changed FROM docs ORDER BY id'), all(d.db, 'SELECT * FROM parts ORDER BY doc_id, seq'), all(d.db, 'SELECT key, vector FROM reliquary_versions ORDER BY key, vector')]);
  assert.strictEqual(dump(devs.a), dump(devs.b), `converge seed ${seed}`); assert.strictEqual(dump(devs.a), dump(devs.c), `converge seed ${seed}`);
  for (const x of names) for (const y of names) if (x !== y) assert.strictEqual(devs[x].pull(devs[y].export()), 0, `quiet seed ${seed}`);
  const body = dump(devs.a); names.forEach((x) => devs[x].db.close()); return { trace, body };
}

(async () => {
  await P.init(); scripted(); triggerCases(); deletionCases();
  const seeds = Number(process.env.SEEDS ?? 200); let steps = 0, conflicts = 0;
  for (let seed = 1; seed <= seeds; seed++) {
    const plain = drive(seed, -1), moved = drive(seed, 20 + (seed % 25));
    assert.deepStrictEqual(moved.trace, plain.trace, `a migration changed what was reported: seed ${seed}`);
    const rebuilt = drive(seed, 20 + (seed % 25), REBUILD);
    assert.deepStrictEqual(rebuilt.trace, plain.trace, `a table rebuild changed what was reported: seed ${seed}`);
    steps += plain.trace.length; conflicts += plain.trace.filter((t) => Number(t.split(':')[1].split('/')[0]) > 1).length;
  }
  console.log(`PASS ${seeds} random histories, with no migration, an added column or a table rebuild partway: identical conflicts and version counts`, JSON.stringify({ checks: steps, conflictChecks: conflicts }));
})();