// Pull prototype tests. Run: node reliquary-pull-test.mjs   (SEEDS=n changes the number of random histories)
import assert from 'node:assert';
import { Device, all, hashOf, shownOf, init, raw } from './reliquary-pull-prototype.mjs';

const DOCS = { table: 'docs', key: 'id', newestBy: 'changed', children: [{ table: 'parts', foreignKey: 'doc_id' }] };
const SCHEMA = `CREATE TABLE docs(id TEXT PRIMARY KEY, body TEXT, changed INTEGER);
 CREATE TABLE parts(doc_id TEXT, seq INTEGER, text TEXT, PRIMARY KEY(doc_id, seq));`;
const make = id => new Device(DOCS, SCHEMA, id);
const put = (d, body, changed, key = 'k', opts) => d.transaction([
  ['INSERT INTO docs VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET body = excluded.body, changed = excluded.changed', [key, body, changed]],
  ['INSERT OR REPLACE INTO parts VALUES(?,1,?)', [key, body]]], opts);
const del = (d, key = 'k') => d.transaction([['DELETE FROM parts WHERE doc_id = ?', [key]], ['DELETE FROM docs WHERE id = ?', [key]]]);
const body = (d, key = 'k') => all(d.db, 'SELECT body FROM docs WHERE id = ?', [key])[0]?.body ?? '(none)';
const state = (d, key = 'k') => `${body(d, key)} ${d.conflicts(key).length ? 'CONFLICT' : 'ok'}`;
const check = (label, got, want) => { assert.strictEqual(got, want, label); console.log('PASS', label.padEnd(62), got); };
const hashFor = (d, text) => d.entries('k').find(e => (e.rows ? JSON.parse(e.rows).parent.body : e.hash === shownOf(d.entries('k')) ? body(d) : null) === text).hash;

function scripted() {
  let mac = make('mac'), tab = make('tab');
  put(tab, 'draft', 100); mac.pull(tab.export()); check('Mac pulls the tablet record', state(mac), 'draft ok');
  mac.transaction([['UPDATE docs SET body = ?, changed = ? WHERE id = ?', ['mac edit', 50, 'k']]]);
  check('plain UPDATE on a pulled record, Mac clock behind', state(mac), 'mac edit ok');
  tab.pull(mac.export()); check('tablet pulls it: newer edit wins despite the clock', state(tab), 'mac edit ok');
  check('nothing new: pull back changes nothing', String(mac.pull(tab.export())), '0');
  put(mac, 'full', 60); const n = mac.entries('k')[0].vector; put(mac, 'full', 60); put(mac, 'full', 60);
  check('same upsert resent', JSON.stringify(mac.entries('k')[0].vector) === JSON.stringify(n) ? 'no new version' : 'new version', 'no new version');

  put(mac, 'from mac', 300); put(tab, 'from tab', 200); mac.pull(tab.export()); tab.pull(mac.export());
  check('concurrent edits: Mac shows the newer one', state(mac), 'from mac CONFLICT');
  check('concurrent edits: tablet shows the same one', state(tab), 'from mac CONFLICT');
  const later = make('phone'); later.pull(mac.export());
  check('third device gets both versions from one file', String(later.conflicts('k').length), '2');
  later.resolve('k', hashFor(later, 'from tab')); check('resolve keeps the older version', state(later), 'from tab ok');
  mac.pull(later.export()); tab.pull(mac.export()); check('resolution reaches the other devices', state(tab), 'from tab ok');

  const stale = tab.export(); del(mac); tab.pull(mac.export()); check('delete reaches the tablet', state(tab), '(none) ok');
  check('old file with the record does not bring it back', `${mac.pull(stale)} ${state(mac)}`, '0 (none) ok');

  put(mac, 'again', 400); tab.pull(mac.export()); del(mac); put(tab, 'edited', 500); mac.pull(tab.export()); tab.pull(mac.export());
  check('delete against edit: the edit shows, flagged', state(mac), 'edited CONFLICT');
  tab.resolve('k', 'deleted'); mac.pull(tab.export()); check('resolve to deleted', state(mac), '(none) ok');

  mac = make('mac'); tab = make('tab'); put(mac, 'a', 1); tab.pull(mac.export()); put(mac, 'same', 2); put(tab, 'same', 2); mac.pull(tab.export());
  check('identical edits on both', state(mac), 'same ok');

  // a sync service restores an older copy of this device's own file, and it is edited before any pull
  mac = make('mac'); put(mac, 'one', 1); const old = mac.export(); put(mac, 'two', 2); put(mac, 'three', 3); tab = make('tab'); tab.pull(mac.export());
  mac.open(old); put(mac, 'after restore', 4); put(mac, 'after restore 2', 5); put(mac, 'after restore 3', 6); mac.pull(tab.export());
  check('restored old file then edited: flagged, not silent', state(mac), 'after restore 3 CONFLICT');

  // hazard: a pull between a consumer's read and its write
  mac = make('mac'); tab = make('tab'); put(mac, 'v1', 1); tab.pull(mac.export());
  let seen = mac.revision; const read = body(mac); put(tab, 'tablet words', 2); mac.pull(tab.export()); put(mac, read + ' + mac', 3);
  check('HAZARD: write built on a stale read replaces the pulled text', state(mac), 'v1 + mac ok');
  mac = make('mac'); tab = make('tab'); put(mac, 'v1', 1); tab.pull(mac.export()); seen = mac.revision; put(tab, 'tablet words', 2); mac.pull(tab.export());
  assert.throws(() => put(mac, 'v1 + mac', 3, 'k', { ifRevision: seen }), /data changed/);
  check('ifRevision guard rejects it', state(mac), 'tablet words ok');

  // skewed clock: after an edit to the shown version, another conflicting version can outrank it
  mac = make('mac'); tab = make('tab'); put(mac, 'a', 1); tab.pull(mac.export()); put(mac, 'mac side', 800); put(tab, 'tab side', 900); mac.pull(tab.export());
  put(mac, 'fix from a slow clock', 20); check('edit with an old timestamp is kept, but not shown', state(mac), 'mac side CONFLICT');
  check('the edit is still stored', String(mac.entries('k').some(e => e.rows && JSON.parse(e.rows).parent.body === 'fix from a slow clock')), 'true');
}

// cases ported from the earlier conflict and merge prototypes
function ported() {
  const dump = d => JSON.stringify([all(d.db, 'SELECT * FROM docs ORDER BY id'), all(d.db, 'SELECT * FROM parts ORDER BY doc_id, seq'),
    all(d.db, 'SELECT * FROM reliquary_versions ORDER BY key, hash, vector')]);
  const refused = (d, bytes) => { const before = dump(d), rev = d.revision; let threw = false; try { d.pull(bytes); } catch { threw = true; }
    return `${threw ? 'refused' : 'accepted'} ${dump(d) === before && d.revision === rev ? 'unchanged' : 'CHANGED'}`; };

  // 1. bad files leave this copy unchanged
  let mac = make('mac'), tab = make('tab'); put(mac, 'mine', 1, 'mine');
  for (let i = 0; i < 200; i++) put(tab, 'y'.repeat(200), i, 'k' + i);
  const whole = tab.export();
  check('garbage file', refused(mac, new Uint8Array(4096).fill(7)), 'refused unchanged');
  check('truncated file', refused(mac, whole.slice(0, whole.length >> 1)), 'refused unchanged');
  check('empty file', refused(mac, new Uint8Array(0)), 'refused unchanged');
  // fails part way: this device rejects the second record after the first has been written
  const strict = new Device(DOCS, SCHEMA.replace('body TEXT', "body TEXT CHECK(body <> 'bad')"), 'strict');
  const src = make('src'); put(src, 'fine', 1, 'a'); put(src, 'bad', 2, 'b');
  check('file that fails part way is rolled back whole', refused(strict, src.export()), 'refused unchanged');
  put(src, 'fixed', 3, 'b');
  check('a later good copy is still accepted', `${strict.pull(src.export())} ${body(strict, 'a')} ${body(strict, 'b')}`, '2 fine fixed');

  // 2. two devices resolve differently before syncing
  mac = make('mac'); tab = make('tab'); put(mac, 'a', 1); tab.pull(mac.export()); put(mac, 'mac side', 2); put(tab, 'tab side', 3);
  mac.pull(tab.export()); tab.pull(mac.export());
  mac.resolve('k', hashFor(mac, 'mac side')); tab.resolve('k', hashFor(tab, 'tab side'));
  mac.pull(tab.export()); tab.pull(mac.export());
  check('different resolutions conflict again, same one shown', `${state(mac)} | ${state(tab)}`, 'tab side CONFLICT | tab side CONFLICT');
  mac.resolve('k', hashFor(mac, 'mac side')); tab.pull(mac.export());
  check('a further resolve settles both', `${state(mac)} | ${state(tab)}`, 'mac side ok | mac side ok');

  // 3. value types and large integers
  const TYPED = `CREATE TABLE docs(id TEXT PRIMARY KEY, n INTEGER, r REAL, t TEXT, b BLOB, e TEXT, changed INTEGER);
    CREATE TABLE parts(doc_id TEXT, seq INTEGER, text TEXT, PRIMARY KEY(doc_id, seq));`;
  const typed = id => new Device(DOCS, TYPED, id);
  const read = d => JSON.stringify(all(d.db, 'SELECT typeof(n) tn, n, typeof(r) tr, r, typeof(t) tt, t, typeof(b) tb, hex(b) b, typeof(e) te, changed FROM docs')[0]);
  const a = typed('a'), c = typed('c');
  a.transaction([["INSERT INTO docs VALUES('k', 7, 12.0, 'é\u{1F600}', x'00ff10', NULL, 1700000000000)"]]);
  c.pull(a.export());
  check('integer, real, text, blob and null keep type and value', String(read(c) === read(a) && JSON.parse(read(c)).tr === 'real'), 'true');
  const big = typed('big'), d = typed('d');
  big.transaction([["INSERT INTO docs(id, n, changed) VALUES('k', 9007199254740993, 1)"]]);
  d.pull(big.export());
  check('KNOWN LIMIT: an integer above 2^53 is rounded by a pull', all(d.db, 'SELECT CAST(n AS TEXT) n FROM docs')[0].n, '9007199254740992');
}

// blobs, unique constraints and writes made by something other than Reliquary
const matches = (d, key) => { const e = d.entries(key), rec = d.rows(d.db, key); return !e.length ? !rec : shownOf(e) === hashOf(rec); };
const outside = (bytes, ...sql) => { const db = new (raw().Database)(bytes); for (const s of sql) db.run(s); const out = db.export(); db.close(); return out; };
const versions = d => JSON.stringify(all(d.db, 'SELECT key, hash, vector, device FROM reliquary_versions ORDER BY key, hash, vector'));

function blobs() {
  const hex = d => all(d.db, 'SELECT hex(body) b, typeof(body) t FROM docs')[0], child = d => all(d.db, 'SELECT hex(text) b FROM parts')[0].b;
  const bytes = a => new Uint8Array(a);
  const setup = blob => { const a = make('a'), b = make('b'); put(a, 'x', 1); b.pull(a.export()); put(a, blob, 2); put(b, 'newer', 3); a.pull(b.export()); return [a, b]; };
  for (const [label, blob, want] of [['blob', bytes([0, 255, 16]), '00FF10'], ['empty blob', bytes([]), '']]) {
    const [a, b] = setup(blob), c = make('c'); c.pull(a.export());
    c.resolve('k', c.entries('k').find(e => e.rows).hash); b.pull(c.export());
    check(`${label} in the version not shown: resolve to it`, `${hex(b).t} ${hex(b).b === want} ${child(b) === want} ${matches(b, 'k')}`, 'blob true true true');
  }
}

function constraints() {
  const open = schema => { try { new Device(DOCS, schema, 'x'); return 'accepted'; } catch (e) { return /unique constraint/.test(e.message) ? 'refused' : e.message; } };
  check('unique non-key column on the parent', open(SCHEMA.replace('body TEXT', 'body TEXT UNIQUE')), 'refused');
  check('unique index added beside the table', open(SCHEMA + 'CREATE UNIQUE INDEX i ON docs(lower(body));'), 'refused');
  check('child with its own row-number primary key', open(SCHEMA.replace('PRIMARY KEY(doc_id, seq)', 'n INTEGER PRIMARY KEY')), 'refused');
  check('unique constraint that includes the record key', open(SCHEMA + 'CREATE UNIQUE INDEX i ON parts(doc_id, text);'), 'accepted');
  check('key column written in another case', open(SCHEMA.replace('PRIMARY KEY(doc_id, seq)', 'PRIMARY KEY(DOC_ID, seq)')), 'accepted');
  check('unique column in a table no rule names', open(SCHEMA + 'CREATE TABLE local(v TEXT UNIQUE);'), 'accepted');
  const a = make('a'); put(a, 'one', 1); a.migrations = [{ version: 1, statements: ['CREATE UNIQUE INDEX i ON docs(body)'] }];
  assert.throws(() => a.migrate(), /unique constraint/);
  check('a migration that adds one is rolled back', `v${a.userVersion(a.db)} ${all(a.db, "SELECT count(*) n FROM sqlite_master WHERE name = 'i'")[0].n}`, 'v0 0');
}

function outsideWrites() {
  const pair = () => { const a = make('a'), b = make('b'); put(a, 'one', 1); b.pull(a.export()); return [a, b]; };
  for (const [label, sql, want] of [
    ['edit', ["UPDATE docs SET body = 'tool' WHERE id = 'k'"], 'tool ok'],
    ['delete', ["DELETE FROM parts", "DELETE FROM docs"], '(none) ok']]) {
    const [a, b] = pair(), file = outside(a.export(), ...sql), copy = file.slice();
    check(`outside ${label}: another device pulls it`, `${b.pull(file)} ${state(b)} ${matches(b, 'k')}`, `1 ${want} true`);
    check(`outside ${label}: the file read is not written`, String(Buffer.from(file).equals(Buffer.from(copy))), 'true');
    a.open(file);
    check(`outside ${label}: owner opens it and records the same version`, `${state(a)} ${versions(a) === versions(b)} ${a.pull(b.export())} ${b.pull(a.export())}`, `${want} true 0 0`);
  }
  let [a, b] = pair(); const added = outside(a.export(), "INSERT INTO docs VALUES('new', 'by tool', 5)");
  check('outside insert becomes a record', `${b.pull(added)} ${body(b, 'new')} ${matches(b, 'new')}`, '1 by tool true');
  [a, b] = pair(); put(b, 'from b', 7); const file = outside(a.export(), "UPDATE docs SET body = 'tool', changed = 9");
  b.pull(file); a.open(file); a.pull(b.export());
  check('outside edit against another device is a conflict', `${state(a)} | ${state(b)}`, 'tool CONFLICT | tool CONFLICT');
  const again = outside(a.export(), "UPDATE docs SET body = 'tool again'"); a.open(again); b.pull(a.export());
  check('outside edit of a record already in conflict', `${state(a)} | ${state(b)}`, 'tool again CONFLICT | tool again CONFLICT');
  [a, b] = pair(); put(a, 'two', 2); const bare = outside(a.export(), 'DROP TRIGGER reliquary_docs_UPDATE', "UPDATE docs SET body = 'unmarked'");
  const before = versions(b) + body(b);
  assert.throws(() => b.pull(bare), /do not match the version records/);
  check('a change that left no mark: file refused, data unchanged', String(versions(b) + body(b) === before), 'true');
}

// random histories with blobs and outside writes: nothing lost, labels match the data, devices converge
function randomOutside(seeds) {
  let writes = 0;
  for (let seed = 1; seed <= seeds; seed++) {
    let r = seed; const rnd = n => { r = (r * 48271) % 2147483647; return r % n; };
    const names = ['a', 'b', 'c'], keys = ['k', 'j'], devs = Object.fromEntries(names.map(n => [n, make(n)]));
    const value = () => (rnd(2) ? 'v' + rnd(4) : new Uint8Array([rnd(4)]));
    for (let step = 0; step < 60; step++) {
      const n = names[rnd(3)], d = devs[n], key = keys[rnd(2)], op = rnd(20), other = devs[names[(names.indexOf(n) + 1 + rnd(2)) % 3]];
      if (op < 6) put(d, value(), rnd(50), key);
      else if (op < 7) { if (d.rows(d.db, key)) del(d, key); }
      else if (op < 9) { const e = d.entries(key); if (d.conflicts(key).length) d.resolve(key, e[rnd(e.length)].hash); }
      else if (op < 14) d.pull(other.export());
      else if (d.rows(d.db, key)) {
        const sql = rnd(4) ? [`UPDATE docs SET body = 'o${rnd(4)}' WHERE id = '${key}'`] : [`DELETE FROM parts WHERE doc_id = '${key}'`, `DELETE FROM docs WHERE id = '${key}'`];
        const file = outside(d.export(), ...sql), edited = new (raw().Database)(file);
        const wrote = hashOf(d.rows(edited, key)); edited.close(); writes++;
        other.pull(file); d.open(file);
        assert.ok(d.entries(key).some(e => e.hash === wrote), `outside write lost: seed ${seed} step ${step}`);
      }
      for (const x of names) for (const k of keys) assert.ok(matches(devs[x], k), `labels: seed ${seed} step ${step} ${x} ${k}`);
    }
    for (let round = 0; round < 3; round++) for (const x of names) for (const y of names) if (x !== y) devs[x].pull(devs[y].export());
    for (const x of names) for (const y of names) if (x !== y) { assert.strictEqual(versions(devs[x]), versions(devs[y]), `converge seed ${seed}`); assert.strictEqual(devs[x].pull(devs[y].export()), 0); }
    names.forEach(x => devs[x].db.close());
  }
  console.log(`PASS ${seeds} random histories with blobs and outside writes converge`, JSON.stringify({ outsideWrites: writes }));
}

// random histories on 3 devices, compared with a model that tracks every version's ancestors
function random(seeds) {
  const counts = { checks: 0, conflicts: 0, deletedShown: 0, edits: 0, deletes: 0, resolves: 0, pulls: 0, restores: 0 };
  for (let seed = 1; seed <= seeds; seed++) {
    let r = seed; const rnd = n => { r = (r * 48271) % 2147483647; return r % n; };
    const names = ['a', 'b', 'c'], keys = ['k', 'j'];
    const devs = Object.fromEntries(names.map(n => [n, make(n)]));
    const events = [];                                                   // {anc:Set, hash, newest}
    const know = Object.fromEntries(names.map(n => [n, { k: new Set(), j: new Set() }]));
    const copyKnow = x => ({ k: new Set(x.k), j: new Set(x.j) });
    const snaps = Object.fromEntries(names.map(n => [n, []]));
    const heads = set => [...set].filter(i => ![...set].some(o => events[o].anc.has(i))).map(i => ({ i, ...events[i] }));
    const record = (n, key, base, hash, newest) => {
      const anc = new Set(); for (const b of base) { anc.add(b.i); b.anc.forEach(x => anc.add(x)); }
      events.push({ anc, hash, newest }); know[n][key].add(events.length - 1);
    };
    for (let step = 0; step < 60; step++) {
      const n = names[rnd(3)], d = devs[n], key = keys[rnd(2)], op = rnd(20);
      const h = heads(know[n][key]), shown = shownOf(h);
      if (op < 6) {
        const text = 'v' + rnd(4), t = rnd(50); put(d, text, t, key); counts.edits++;
        const now = hashOf(d.rows(d.db, key));
        const wrote = hashOf({ parent: { id: key, body: text, changed: t }, children: [[{ doc_id: key, seq: 1, text }]] });
        if (wrote !== shown) record(n, key, h.filter(x => x.hash === shown), wrote, t);
        assert.strictEqual(now, shownOf(heads(know[n][key])));
      } else if (op < 8) {
        if (shown && shown !== 'deleted') { del(d, key); record(n, key, h.filter(x => x.hash === shown), 'deleted', null); counts.deletes++; }
      } else if (op < 10) {
        if (new Set(h.map(x => x.hash)).size > 1) { const keep = h[rnd(h.length)]; d.resolve(key, keep.hash); record(n, key, h, keep.hash, keep.newest); counts.resolves++; }
      } else if (op < 17) {
        const e = names[rnd(3)];
        if (e !== n) {
          const useOld = snaps[e].length && rnd(3) === 0;               // sometimes an out-of-date copy arrives
          const s = useOld ? snaps[e][rnd(snaps[e].length)] : { bytes: devs[e].export(), know: copyKnow(know[e]) };
          d.pull(s.bytes); keys.forEach(k => s.know[k].forEach(i => know[n][k].add(i))); counts.pulls++;
          assert.strictEqual(d.pull(s.bytes), 0, 'second pull of the same file changes nothing');
        }
      } else if (op < 19) snaps[n].push({ bytes: d.export(), know: copyKnow(know[n]) });
      else if (snaps[n].length) { const s = snaps[n][rnd(snaps[n].length)]; d.open(s.bytes); know[n] = copyKnow(s.know); counts.restores++; }
      for (const x of names) for (const k of keys) {
        const want = heads(know[x][k]), wantHashes = [...new Set(want.map(v => v.hash))].sort();
        const got = devs[x].entries(k), gotHashes = [...new Set(got.map(v => v.hash))].sort();
        assert.deepStrictEqual(gotHashes, wantHashes, `seed ${seed} step ${step} device ${x} key ${k}`);
        assert.strictEqual(hashOf(devs[x].rows(devs[x].db, k)), shownOf(want) ?? 'deleted', `shown: seed ${seed} step ${step}`);
        counts.checks++; if (wantHashes.length > 1) counts.conflicts++; if (want.length && shownOf(want) === 'deleted') counts.deletedShown++;
      }
    }
    // everyone exchanges until quiet: identical data, and nothing left to save
    for (let round = 0; round < 3; round++) for (const x of names) for (const y of names) if (x !== y) devs[x].pull(devs[y].export());
    const dump = d => JSON.stringify([all(d.db, 'SELECT * FROM docs ORDER BY id'), all(d.db, 'SELECT * FROM parts ORDER BY doc_id, seq'),
      all(d.db, 'SELECT key, hash, vector, rows IS NULL n FROM reliquary_versions ORDER BY key, hash, vector')]);
    assert.strictEqual(dump(devs.a), dump(devs.b), `converge seed ${seed}`); assert.strictEqual(dump(devs.a), dump(devs.c), `converge seed ${seed}`);
    for (const x of names) for (const y of names) if (x !== y) assert.strictEqual(devs[x].pull(devs[y].export()), 0, `quiet seed ${seed}`);
    names.forEach(x => devs[x].db.close());
  }
  console.log('PASS random histories agree with the model', JSON.stringify(counts));
}

await init(); scripted(); ported(); blobs(); constraints(); outsideWrites(); random(Number(process.env.SEEDS ?? 300)); randomOutside(Number(process.env.SEEDS ?? 300));