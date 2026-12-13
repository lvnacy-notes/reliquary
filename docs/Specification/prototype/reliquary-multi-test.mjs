// Several parent tables and composite keys in the pull prototype. Run: node reliquary-multi-test.mjs   (SEEDS=n changes the number of random histories)
import assert from 'node:assert';
import * as P from './reliquary-pull-prototype.mjs';
const { all, hashOf, shownOf } = P;

const RULES = [
  { table: 'customers', key: 'id', newestBy: 'changed', children: [{ table: 'addresses', foreignKey: 'customer_id' }] },
  { table: 'orders', key: ['customer_id', 'order_no'], newestBy: 'changed', children: [{ table: 'order_lines', foreignKey: ['customer_id', 'order_no'] }] },
];
const SCHEMA = `
 CREATE TABLE customers(id TEXT PRIMARY KEY, name TEXT, changed INTEGER);
 CREATE TABLE addresses(customer_id TEXT, line_no INTEGER, text TEXT, PRIMARY KEY(customer_id, line_no));
 CREATE TABLE orders(customer_id TEXT, order_no INTEGER, note TEXT, changed INTEGER, PRIMARY KEY(customer_id, order_no), FOREIGN KEY(customer_id) REFERENCES customers(id));
 CREATE TABLE order_lines(customer_id TEXT, order_no INTEGER, line_no INTEGER, item TEXT, PRIMARY KEY(customer_id, order_no, line_no));`;
const ADD = { version: 1, statements: ['ALTER TABLE customers ADD COLUMN extra INTEGER DEFAULT 1', 'ALTER TABLE orders ADD COLUMN extra INTEGER DEFAULT 1'] };
const UP = { version: 2, statements: ['UPDATE orders SET note = upper(note)', 'UPDATE order_lines SET item = upper(item)', 'UPDATE customers SET name = upper(name)', 'UPDATE addresses SET text = upper(text)'] };
const make = (id, migs = []) => new P.Device(RULES, SCHEMA, id, undefined, migs);

const putC = (d, id, name, t) => [
  ['INSERT INTO customers(id, name, changed) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET name = excluded.name, changed = excluded.changed', [id, name, t]],
  ['INSERT OR REPLACE INTO addresses(customer_id, line_no, text) VALUES(?,1,?)', [id, name]]];
const putO = (d, cid, no, note, t) => [
  ['INSERT INTO orders(customer_id, order_no, note, changed) VALUES(?,?,?,?) ON CONFLICT(customer_id, order_no) DO UPDATE SET note = excluded.note, changed = excluded.changed', [cid, no, note, t]],
  ['INSERT OR REPLACE INTO order_lines(customer_id, order_no, line_no, item) VALUES(?,?,1,?)', [cid, no, note]]];
const delC = id => [['DELETE FROM addresses WHERE customer_id = ?', [id]], ['DELETE FROM customers WHERE id = ?', [id]]];
const delO = (cid, no) => [['DELETE FROM order_lines WHERE customer_id = ? AND order_no = ?', [cid, no]], ['DELETE FROM orders WHERE customer_id = ? AND order_no = ?', [cid, no]]];
const tx = (d, ...parts) => d.transaction(parts.flat());
const note = (d, cid, no) => all(d.db, 'SELECT note FROM orders WHERE customer_id = ? AND order_no = ?', [cid, no])[0]?.note ?? '(none)';
const cname = (d, id) => all(d.db, 'SELECT name FROM customers WHERE id = ?', [id])[0]?.name ?? '(none)';
const flag = (d, cid, no) => (d.conflicts([cid, no], 'orders').length ? 'CONFLICT' : 'ok');
const oState = (d, cid, no) => `${note(d, cid, no)} ${flag(d, cid, no)}`;
const check = (label, got, want) => { assert.strictEqual(got, want, label); console.log('PASS', label.padEnd(72), got); };
const matches = (d, tbl, key) => { const e = d.entries(key, d.db, tbl), rec = d.rows(d.db, key, tbl); return !e.length ? !rec : shownOf(e) === 'deleted' ? !rec : shownOf(e) === hashOf(rec); };
const hashFor = (d, cid, no, text) => d.entries([cid, no], d.db, 'orders').find(e => (e.rows ? JSON.parse(e.rows).parent.note : note(d, cid, no)) === text).hash;

function scripted() {
  let mac = make('mac'), tab = make('tab');
  check('foreign keys are not enforced, and stay off', String(all(mac.db, 'PRAGMA foreign_keys')[0].foreign_keys), '0');
  check('a table in two record rules is refused', (() => { try { new P.Device([RULES[0], { ...RULES[1], children: [{ table: 'addresses', foreignKey: ['customer_id', 'order_no'] }] }], SCHEMA, 'x'); return 'accepted'; } catch (e) { return 'refused'; } })(), 'refused');
  check('a foreign key that does not match the key is refused', (() => { try { new P.Device([{ ...RULES[0], children: [{ table: 'addresses', foreignKey: ['customer_id', 'line_no'] }] }], SCHEMA, 'x'); return 'accepted'; } catch (e) { return 'refused'; } })(), 'refused');

  tx(tab, putC(tab, 'c1', 'Ada', 1), putO(tab, 'c1', 1, 'first', 2)); mac.pull(tab.export());
  check('composite key record and its lines reach the other device', `${note(mac, 'c1', 1)} ${all(mac.db, 'SELECT item FROM order_lines')[0].item} ${cname(mac, 'c1')}`, 'first first Ada');
  check('the key is stored as one text per record', all(mac.db, "SELECT key FROM reliquary_versions WHERE tbl = 'orders'")[0].key, '["c1",1]');
  check('one transaction over two tables made a version in each', `${mac.entries('c1', mac.db, 'customers').length} ${mac.entries(['c1', 1], mac.db, 'orders').length}`, '1 1');

  // orders 1 and 2 of one customer are different records
  tx(mac, putO(mac, 'c1', 1, 'mac one', 10)); tx(tab, putO(tab, 'c1', 2, 'tab two', 11)); mac.pull(tab.export()); tab.pull(mac.export());
  check('different order numbers of one customer do not conflict', `${oState(mac, 'c1', 1)} | ${oState(mac, 'c1', 2)} | ${oState(tab, 'c1', 1)} | ${oState(tab, 'c1', 2)}`, 'mac one ok | tab two ok | mac one ok | tab two ok');

  // the same composite key edited on both sides
  tx(mac, putO(mac, 'c1', 1, 'mac again', 30)); tx(tab, putO(tab, 'c1', 1, 'tab again', 20)); mac.pull(tab.export()); tab.pull(mac.export());
  check('same composite key edited on both: both show the newer, flagged', `${oState(mac, 'c1', 1)} | ${oState(tab, 'c1', 1)}`, 'mac again CONFLICT | mac again CONFLICT');
  check('the other order of that customer is untouched', `${oState(mac, 'c1', 2)} ${mac.conflicts('c1', 'customers').length}`, 'tab two ok 0');
  const lines = d => all(d.db, 'SELECT item FROM order_lines WHERE customer_id = ? AND order_no = ?', ['c1', 1]).map(x => x.item).join();
  check('child rows follow the shown version', `${lines(mac)} | ${lines(tab)}`, 'mac again | mac again');
  mac.resolve(['c1', 1], hashFor(mac, 'c1', 1, 'tab again'), 'orders'); tab.pull(mac.export());
  check('resolve by composite key; rows and lines move with it', `${oState(mac, 'c1', 1)} ${lines(mac)} | ${oState(tab, 'c1', 1)} ${lines(tab)}`, 'tab again ok tab again | tab again ok tab again');

  // an edit on one table of a transaction does not touch the other
  const before = JSON.stringify(mac.entries('c1', mac.db, 'customers').map(e => e.vector)); tx(mac, putO(mac, 'c1', 2, 'only order', 40));
  check('editing an order adds no customer version', String(JSON.stringify(mac.entries('c1', mac.db, 'customers').map(e => e.vector)) === before), 'true');

  // references between parents are not checked, and a pull does not fail on them
  mac = make('mac'); tab = make('tab'); tx(mac, putC(mac, 'c9', 'Bo', 1)); tab.pull(mac.export());
  tx(tab, delC('c9')); tx(mac, putO(mac, 'c9', 1, 'for bo', 5)); mac.pull(tab.export()); tab.pull(mac.export());
  check('customer deleted on one side, order added on the other: both applied', `${cname(mac, 'c9')} ${note(mac, 'c9', 1)} | ${cname(tab, 'c9')} ${note(tab, 'c9', 1)}`, '(none) for bo | (none) for bo');
  check('after the exchange nothing is left to save', `${mac.pull(tab.export())} ${tab.pull(mac.export())}`, '0 0');

  // changing a key column is a delete of one record and a new record
  mac = make('mac'); tab = make('tab'); tx(mac, putC(mac, 'c1', 'Ada', 1), putO(mac, 'c1', 1, 'moves', 2)); tab.pull(mac.export());
  tx(mac, [['UPDATE order_lines SET order_no = 7 WHERE customer_id = ? AND order_no = 1', ['c1']], ['UPDATE orders SET order_no = 7 WHERE customer_id = ? AND order_no = 1', ['c1']]]); tab.pull(mac.export());
  check('renumbering an order: old key deleted, new key present, on both', `${note(mac, 'c1', 1)} ${note(mac, 'c1', 7)} | ${note(tab, 'c1', 1)} ${note(tab, 'c1', 7)}`, '(none) moves | (none) moves');

  // keys with quotes, commas, brackets and non-ASCII
  const odd = `o'brien, "x" [1] é\u{1F600}`;
  mac = make('mac'); tab = make('tab'); tx(mac, putC(mac, odd, 'odd', 1), putO(mac, odd, 3, 'odd order', 2)); tab.pull(mac.export());
  check('awkward key text round-trips', `${cname(tab, odd)} ${note(tab, odd, 3)} ${mac.pull(tab.export())}`, 'odd odd order 0');

  // migration across both tables, with a conflict on a composite record and a value-changing step
  let a = make('a'), b = make('b'); tx(a, putC(a, 'c1', 'x', 1), putO(a, 'c1', 1, 'x', 1)); b.pull(a.export());
  tx(a, putO(a, 'c1', 1, 'from a', 300)); tx(b, putO(b, 'c1', 1, 'from b', 200)); a.pull(b.export()); b.pull(a.export());
  check('conflict on a composite record before the migration', `${oState(a, 'c1', 1)} | ${oState(b, 'c1', 1)}`, 'from a CONFLICT | from a CONFLICT');
  for (const d of [a, b]) { d.migrations = [ADD, UP]; d.migrate(); }
  check('conflict survives; shown version migrated on both tables', `${oState(a, 'c1', 1)} ${cname(a, 'c1')} | ${oState(b, 'c1', 1)}`, 'FROM A CONFLICT X | FROM A CONFLICT');
  const stored = a.entries(['c1', 1], a.db, 'orders').find(e => e.rows), rec = JSON.parse(stored.rows);
  check('the stored version was migrated, lines too', `${rec.parent.note} / ${rec.children[0][0].item} / extra=${rec.parent.extra}`, 'FROM B / FROM B / extra=1');
  check('labels match the data on both tables, on both devices', String([a, b].every(d => matches(d, 'orders', ['c1', 1]) && matches(d, 'customers', 'c1'))), 'true');
  check('same labels on both devices', String(a.entries(['c1', 1], a.db, 'orders').map(e => e.hash).sort().join() === b.entries(['c1', 1], b.db, 'orders').map(e => e.hash).sort().join()), 'true');
  check('pull after migrating both changes nothing', `${a.pull(b.export())} ${b.pull(a.export())}`, '0 0');
  a.resolve(['c1', 1], stored.hash, 'orders'); b.pull(a.export());
  check('resolve to the stored version gives migrated rows', `${oState(a, 'c1', 1)} | ${oState(b, 'c1', 1)}`, 'FROM B ok | FROM B ok');
  const old = make('old'); tx(old, putO(old, 'c2', 1, 'older schema', 5)); const oldBytes = old.export();
  check('an older file with an order is migrated in memory (upper-cased by UP) and pulled', `${a.pull(oldBytes)} ${note(a, 'c2', 1)} ${matches(a, 'orders', ['c2', 1])}`, '1 OLDER SCHEMA true');
}

// ---- random histories. Records: two customers and three orders.
const IDS = [['customers', 'c1'], ['customers', 'c2'], ['orders', ['c1', 1]], ['orders', ['c1', 2]], ['orders', ['c2', 1]]];
const rid = ([t, k]) => t + '|' + JSON.stringify([].concat(k));
const content = ([t, k], text, ts) => t === 'customers'
  ? { parent: { id: k, name: text, changed: ts }, children: [[{ customer_id: k, line_no: 1, text }]] }
  : { parent: { customer_id: k[0], order_no: k[1], note: text, changed: ts }, children: [[{ customer_id: k[0], order_no: k[1], line_no: 1, item: text }]] };
const writeRec = (d, id, text, ts) => (id[0] === 'customers' ? putC(d, id[1], text, ts) : putO(d, id[1][0], id[1][1], text, ts));
const delRec = id => (id[0] === 'customers' ? delC(id[1]) : delO(id[1][0], id[1][1]));
const dumpOf = d => JSON.stringify([all(d.db, 'SELECT * FROM customers ORDER BY id'), all(d.db, 'SELECT * FROM addresses ORDER BY customer_id, line_no'),
  all(d.db, 'SELECT * FROM orders ORDER BY customer_id, order_no'), all(d.db, 'SELECT * FROM order_lines ORDER BY customer_id, order_no, line_no'),
  all(d.db, 'SELECT tbl, key, hash, vector, rows IS NULL n FROM reliquary_versions ORDER BY tbl, key, hash, vector')]);

function random(seeds) {
  const counts = { checks: 0, conflicts: 0, deletedShown: 0, edits: 0, pairs: 0, deletes: 0, resolves: 0, pulls: 0, restores: 0 };
  for (let seed = 1; seed <= seeds; seed++) {
    let r = seed; const rnd = n => { r = (r * 48271) % 2147483647; return r % n; };
    const names = ['a', 'b', 'c'], devs = Object.fromEntries(names.map(n => [n, make(n)]));
    const events = [], know = Object.fromEntries(names.map(n => [n, Object.fromEntries(IDS.map(i => [rid(i), new Set()]))]));
    const copyKnow = x => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, new Set(v)]));
    const snaps = Object.fromEntries(names.map(n => [n, []]));
    const heads = set => [...set].filter(i => ![...set].some(o => events[o].anc.has(i))).map(i => ({ i, ...events[i] }));
    const record = (n, id, base, hash, newest) => {
      const anc = new Set(); for (const b of base) { anc.add(b.i); b.anc.forEach(x => anc.add(x)); }
      events.push({ anc, hash, newest }); know[n][rid(id)].add(events.length - 1);
    };
    const edit = (n, id, text, ts) => {
      const h = heads(know[n][rid(id)]), shown = shownOf(h), wrote = hashOf(content(id, text, ts));
      if (wrote !== shown) record(n, id, h.filter(x => x.hash === shown), wrote, ts);
    };
    for (let step = 0; step < 60; step++) {
      const n = names[rnd(3)], d = devs[n], id = IDS[rnd(IDS.length)], op = rnd(20);
      const h = heads(know[n][rid(id)]), shown = shownOf(h);
      if (op < 5) { const text = 'v' + rnd(4), ts = rnd(50); tx(d, writeRec(d, id, text, ts)); edit(n, id, text, ts); counts.edits++; }
      else if (op < 7) {                                                 // one transaction over a customer and one of its orders
        const text = 'v' + rnd(4), ts = rnd(50), ord = IDS.filter(i => i[0] === 'orders' && i[1][0] === id[1])[0];
        if (id[0] === 'customers' && ord) { tx(d, writeRec(d, id, text, ts), writeRec(d, ord, text, ts)); edit(n, id, text, ts); edit(n, ord, text, ts); counts.pairs++; }
      } else if (op < 9) { if (shown && shown !== 'deleted') { tx(d, delRec(id)); record(n, id, h.filter(x => x.hash === shown), 'deleted', null); counts.deletes++; } }
      else if (op < 11) { if (new Set(h.map(x => x.hash)).size > 1) { const keep = h[rnd(h.length)]; d.resolve(id[1], keep.hash, id[0]); record(n, id, h, keep.hash, keep.newest); counts.resolves++; } }
      else if (op < 17) {
        const e = names[rnd(3)];
        if (e !== n) {
          const useOld = snaps[e].length && rnd(3) === 0;
          const s = useOld ? snaps[e][rnd(snaps[e].length)] : { bytes: devs[e].export(), know: copyKnow(know[e]) };
          d.pull(s.bytes); for (const i of IDS) s.know[rid(i)].forEach(x => know[n][rid(i)].add(x)); counts.pulls++;
          assert.strictEqual(d.pull(s.bytes), 0, 'second pull of the same file changes nothing');
        }
      } else if (op < 19) snaps[n].push({ bytes: d.export(), know: copyKnow(know[n]) });
      else if (snaps[n].length) { const s = snaps[n][rnd(snaps[n].length)]; d.open(s.bytes); know[n] = copyKnow(s.know); counts.restores++; }
      for (const x of names) for (const i of IDS) {
        const want = heads(know[x][rid(i)]), wantHashes = [...new Set(want.map(v => v.hash))].sort();
        const gotHashes = [...new Set(devs[x].entries(i[1], devs[x].db, i[0]).map(v => v.hash))].sort();
        assert.deepStrictEqual(gotHashes, wantHashes, `seed ${seed} step ${step} device ${x} ${rid(i)}`);
        assert.strictEqual(hashOf(devs[x].rows(devs[x].db, i[1], i[0])), shownOf(want) ?? 'deleted', `shown: seed ${seed} step ${step} ${rid(i)}`);
        counts.checks++; if (wantHashes.length > 1) counts.conflicts++; if (want.length && shownOf(want) === 'deleted') counts.deletedShown++;
      }
    }
    for (let round = 0; round < 3; round++) for (const x of names) for (const y of names) if (x !== y) devs[x].pull(devs[y].export());
    assert.strictEqual(dumpOf(devs.a), dumpOf(devs.b), `converge seed ${seed}`); assert.strictEqual(dumpOf(devs.a), dumpOf(devs.c), `converge seed ${seed}`);
    for (const x of names) for (const y of names) if (x !== y) assert.strictEqual(devs[x].pull(devs[y].export()), 0, `quiet seed ${seed}`);
    names.forEach(x => devs[x].db.close());
  }
  console.log('PASS random histories over 2 parent tables, composite keys and paired writes agree with the model', JSON.stringify(counts));
}

// the same history with and without a migration partway
function drive(seed, migrateAt) {
  let r = seed; const rnd = n => { r = (r * 48271) % 2147483647; return r % n; };
  let n = 0; P.Device.actorId = () => 'x' + ++n;
  const names = ['a', 'b', 'c'], devs = Object.fromEntries(names.map(x => [x, make(x)])), snaps = Object.fromEntries(names.map(x => [x, []])), trace = [];
  for (let step = 0; step < 60; step++) {
    if (step === migrateAt) for (const x of names) { devs[x].migrations = [ADD]; devs[x].migrate(); }
    const x = names[rnd(3)], d = devs[x], id = IDS[rnd(IDS.length)], op = rnd(20);
    if (op < 7) tx(d, writeRec(d, id, 'v' + rnd(4), step));
    else if (op < 9) { if (d.rows(d.db, id[1], id[0])) tx(d, delRec(id)); }
    else if (op < 11) { const e = d.entries(id[1], d.db, id[0]).sort((p, q) => JSON.stringify(p.vector) < JSON.stringify(q.vector) ? -1 : 1); if (new Set(e.map(v => v.hash)).size > 1) d.resolve(id[1], e[rnd(e.length)].hash, id[0]); else rnd(1); }
    else if (op < 17) { const y = names[rnd(3)]; if (y !== x) d.pull(snaps[y].length && rnd(3) === 0 ? snaps[y][rnd(snaps[y].length)] : devs[y].export()); else rnd(1); }
    else if (op < 19) snaps[x].push(d.export());
    else if (snaps[x].length) d.open(snaps[x][rnd(snaps[x].length)]);
    for (const y of names) for (const i of IDS) {
      assert.ok(matches(devs[y], i[0], i[1]), `data rows differ from the shown label: seed ${seed} step ${step} ${y} ${rid(i)}`);
      const e = devs[y].entries(i[1], devs[y].db, i[0]); trace.push(`${y}${rid(i)}:${new Set(e.map(v => v.hash)).size}/${e.length}`);
    }
  }
  for (let round = 0; round < 3; round++) for (const x of names) for (const y of names) if (x !== y) devs[x].pull(devs[y].export());
  const dump = dumpOf(devs.a); assert.strictEqual(dump, dumpOf(devs.b), `converge seed ${seed}`); assert.strictEqual(dump, dumpOf(devs.c), `converge seed ${seed}`);
  for (const x of names) for (const y of names) if (x !== y) assert.strictEqual(devs[x].pull(devs[y].export()), 0, `quiet seed ${seed}`);
  names.forEach(x => devs[x].db.close()); return { trace };
}

(async () => {
  await P.init(); scripted(); random(Number(process.env.SEEDS ?? 300));
  const seeds = Number(process.env.SEEDS ?? 200); let steps = 0, conflicts = 0;
  for (let seed = 1; seed <= seeds; seed++) {
    const plain = drive(seed, -1), moved = drive(seed, 20 + (seed % 25));
    assert.deepStrictEqual(moved.trace, plain.trace, `a migration changed what was reported: seed ${seed}`);
    steps += plain.trace.length; conflicts += plain.trace.filter(t => Number(t.split(':')[1].split('/')[0]) > 1).length;
  }
  console.log(`PASS ${seeds} random histories over 2 parent tables, with and without a migration partway: identical conflicts and version counts`, JSON.stringify({ checks: steps, conflictChecks: conflicts }));
})();