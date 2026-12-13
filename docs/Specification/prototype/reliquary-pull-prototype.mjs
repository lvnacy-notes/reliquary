// Reliquary pull prototype: every device file holds a full copy; a pull folds another device's file into this one.
// ES module. Needs sql.js and @noble/hashes. Tests: reliquary-pull-test.mjs, reliquary-migrate-test.mjs and reliquary-multi-test.mjs
import initSqlJs from 'sql.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { utf8ToBytes, bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
const randomHex = n => bytesToHex(crypto.getRandomValues(new Uint8Array(n)));   // Web Crypto, no Node module
let SQL;

const RESERVED = `
 CREATE TABLE reliquary_versions(tbl TEXT, key TEXT, hash TEXT, vector TEXT, device TEXT, newest, rows TEXT, PRIMARY KEY(tbl,key,hash,vector));
 CREATE TABLE reliquary_dirty(tbl TEXT, key TEXT, UNIQUE(tbl, key));`;
// A record is identified by its parent table and the values of its key columns. The key text is JSON of the value list, built the same way on every device.
const asKey = k => (Array.isArray(k) ? k : [k]);
const keyStr = vals => JSON.stringify(vals);
const where = cols => cols.map(c => `${c} = ?`).join(' AND ');
// OR IGNORE is not used in a trigger: the statement that fires the trigger decides the conflict rule, and an upsert makes it abort
const k = (r, cols) => `json_array(${cols.map(c => `${r}.${c}`).join(',')})`;
const triggers = rules => rules.flatMap(rule => [[rule.table, rule.key], ...rule.children.map(c => [c.table, c.foreignKey])].flatMap(([t, cols]) =>
  ['INSERT', 'UPDATE', 'DELETE'].map(op => {
    const refs = op === 'INSERT' ? ['NEW'] : op === 'DELETE' ? ['OLD'] : ['OLD', 'NEW'];
    return `CREATE TRIGGER reliquary_${t}_${op} AFTER ${op} ON ${t} BEGIN ${refs.map(r =>
      `INSERT INTO reliquary_dirty SELECT '${rule.table}', ${k(r, cols)} WHERE NOT EXISTS (SELECT 1 FROM reliquary_dirty WHERE tbl = '${rule.table}' AND key = ${k(r, cols)});`).join('')} END;`;
  }))).join('');

const all = (db, sql, p = []) => { const s = db.prepare(sql); s.bind(p); const out = []; while (s.step()) out.push(s.getAsObject()); s.free(); return out; };
// nulls are left out, so a newly added empty column does not change the hash
const clean = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null).sort(([a], [b]) => (a < b ? -1 : 1)));
const hashOf = r => r ? bytesToHex(sha256(utf8ToBytes(JSON.stringify([clean(r.parent), r.children.map(list => list.map(x => JSON.stringify(clean(x))).sort())])))) : 'deleted';
const canon = v => JSON.stringify(Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))));
const max = vs => vs.reduce((a, v) => { for (const k in v) a[k] = Math.max(a[k] ?? 0, v[k]); return a; }, {});
const dominates = (a, b) => Object.keys(b).every(k => (a[k] ?? 0) >= b[k]) && Object.keys(a).some(k => a[k] > (b[k] ?? 0));

// Stored versions are JSON, which has no bytes type: a blob is written as {"$blob": hex}. No column value is otherwise an object.
const pack = rec => JSON.stringify(rec, (_, v) => (v instanceof Uint8Array ? { $blob: bytesToHex(v) } : v));
const unpack = text => JSON.parse(text, (_, v) => (typeof v?.$blob === 'string' ? hexToBytes(v.$blob) : v));

// keep only versions that no other version was made from
function reduce(list) {
  const seen = new Map();
  for (const e of list) {
    const id = e.hash + canon(e.vector), old = seen.get(id);
    if (!old || e.device < old.device) seen.set(id, e);
  }
  const u = [...seen.values()];
  return u.filter(a => !u.some(b => dominates(b.vector, a.vector)));
}
// live before deleted, then the larger newestBy, then the smaller content hash: the same answer on every device
const shownOf = list => [...list].sort((a, b) => (a.hash === 'deleted') - (b.hash === 'deleted')
  || (a.newest === b.newest ? 0 : a.newest > b.newest ? -1 : 1) || (a.hash < b.hash ? -1 : a.hash > b.hash ? 1 : 0))[0]?.hash;
const signature = list => list.map(e => `${e.hash}|${canon(e.vector)}|${e.device}`).sort().join('\n');

class Device {
  // rules: one record rule or a list. key and foreignKey are a column name or a list of column names (composite keys).
  constructor(rules, schema, id, bytes, migrations = []) {
    this.rules = [].concat(rules).map(r => ({ ...r, key: asKey(r.key), children: r.children.map(c => ({ ...c, foreignKey: asKey(c.foreignKey) })) }));
    const seen = new Set();
    for (const r of this.rules) {
      for (const t of [r.table, ...r.children.map(c => c.table)]) { if (seen.has(t)) throw new Error(`table ${t} is in more than one record rule`); seen.add(t); }
      for (const c of r.children) if (c.foreignKey.length !== r.key.length) throw new Error(`foreign key of ${c.table} does not match the key of ${r.table}`);
    }
    this.schema = schema; this.id = id; this.migrations = migrations; this.skipped = 0; this.open(bytes);
  }
  // each open gets a new actor id, so a restored or recreated file cannot reuse an old counter
  open(bytes) {
    this.db?.close();
    this.db = bytes ? new SQL.Database(bytes) : new SQL.Database();
    if (!bytes) this.db.run(this.schema + RESERVED + triggers(this.rules));
    this.actor = Device.actorId(); this.branches = 0; this.revision = 0;
    this.reconcile(this.db);                // before migrate(), which clears the marks an outside write left
    this.migrate();
    this.checkUnique(this.db);
  }
  ruleFor(tbl = this.rules[0].table) { const r = this.rules.find(x => x.table === tbl); if (!r) throw new Error(`no record rule for ${tbl}`); return r; }
  // Reads many records with one query per table per chunk, so memory stays bounded and a migration is not one query per record.
  rowsFor(db, r, cks) {
    const out = new Map(), tuple = `(${r.key.map(() => '?')})`, params = cks.flatMap(ck => JSON.parse(ck));
    const inList = cols => `(${cols}) IN (VALUES ${cks.map(() => tuple)})`;
    for (const p of all(db, `SELECT * FROM ${r.table} WHERE ${inList(r.key)}`, params)) out.set(keyStr(r.key.map(c => p[c])), { parent: p, children: r.children.map(() => []) });
    r.children.forEach((c, i) => { for (const row of all(db, `SELECT * FROM ${c.table} WHERE ${inList(c.foreignKey)}`, params)) out.get(keyStr(c.foreignKey.map(k => row[k])))?.children[i].push(row); });
    return out;
  }
  // A unique constraint that leaves out the record key lets two records collide: a pull would fail, or a REPLACE would
  // remove another record unseen. Every unique constraint of a shared table must include all of its record's key columns.
  checkUnique(db) {
    for (const r of this.rules) {
      for (const [table, key] of [[r.table, r.key], ...r.children.map(c => [c.table, c.foreignKey])]) {
        const primary = all(db, `PRAGMA table_info(${table})`).filter(c => c.pk).map(c => c.name);
        const unique = all(db, `PRAGMA index_list(${table})`).filter(i => i.unique).map(i => all(db, `PRAGMA index_info(${i.name})`).map(c => c.name));
        for (const cols of [primary, ...unique]) {
          const has = new Set(cols.map(c => c?.toLowerCase()));          // SQLite ignores case in names
          if (cols.length && !key.every(k => has.has(k.toLowerCase()))) throw new Error(`unique constraint (${cols}) on ${table} does not include the record key (${key})`);
        }
      }
    }
  }
  userVersion(db) { return db.exec('PRAGMA user_version')[0].values[0][0]; }
  // Runs the pending migrations on db, then re-derives every content hash from the migrated rows. A migration creates no version.
  // Versions that are not shown keep their rows as JSON, so those rows are migrated too, one version at a time in a scratch copy.
  migrate(db = this.db) {
    const have = this.userVersion(db), todo = this.migrations.filter((m) => m.version > have).sort((a, b) => a.version - b.version);
    if (!todo.length) return;
    const tables = this.rules.flatMap(r => [...r.children.map((c) => c.table), r.table]);
    const shownBefore = new Map();                                                             // what the data tables hold, per record
    for (const r of this.rules) {
      const byKey = new Map();
      for (const e of all(db, 'SELECT key, hash, newest FROM reliquary_versions WHERE tbl = ?', [r.table])) { if (!byKey.has(e.key)) byKey.set(e.key, []); byKey.get(e.key).push(e); }
      shownBefore.set(r.table, new Map([...byKey].map(([key, list]) => [key, shownOf(list)])));
    }
    const stored = all(db, 'SELECT tbl, key, hash, vector, rows FROM reliquary_versions WHERE rows IS NOT NULL');
    let pristine = null;                                  // an empty copy of the schema as it is before the migration runs
    if (stored.length) { const c = new SQL.Database(db.export()); for (const t of tables) c.run(`DELETE FROM ${t}`); pristine = c.export(); c.close(); }
    const run = (d) => { for (const m of todo) for (const st of m.statements) d.run(st); };
    try {
      db.run('BEGIN');
      // A migration that replaces a table loses its triggers, so they are taken off first and made again afterwards.
      for (const t of all(db, "SELECT name FROM sqlite_master WHERE type = 'trigger' AND substr(name, 1, 10) = 'reliquary_'")) db.run(`DROP TRIGGER ${t.name}`);
      run(db); this.checkUnique(db);
      for (const e of stored) {
        const r = this.ruleFor(e.tbl), rec = unpack(e.rows), scratch = new SQL.Database(pristine);   // one version at a time, in its own copy
        for (const c of r.children) rec.children[r.children.indexOf(c)].forEach((row) => this.insert(c.table, row, scratch));
        this.insert(r.table, rec.parent, scratch);
        let moved; try { run(scratch); moved = this.rowsC(scratch, r, e.key); } finally { scratch.close(); }
        db.run(`UPDATE reliquary_versions SET hash = ?, rows = ?, newest = CASE WHEN ? THEN NULL ELSE newest END
          WHERE tbl = ? AND key = ? AND hash = ? AND vector = ?`,
          [hashOf(moved), moved ? pack(moved) : null, moved ? 0 : 1, e.tbl, e.key, e.hash, e.vector]);
      }
      for (const r of this.rules) {
        const before = shownBefore.get(r.table), keys = [...before.keys()];
        for (let i = 0; i < keys.length; i += 500) {
          const chunk = keys.slice(i, i + 500), recs = this.rowsFor(db, r, chunk);
          for (const key of chunk) {
            const old = before.get(key), rec = recs.get(key);
            // the shown version is the one without stored rows. If the migration removed the record, that version is now a deletion.
            if (old && old !== 'deleted') db.run(`UPDATE reliquary_versions SET hash = ?, newest = CASE WHEN ? THEN NULL ELSE newest END
              WHERE tbl = ? AND key = ? AND hash = ? AND rows IS NULL`, [hashOf(rec), rec ? 0 : 1, r.table, key, old]);
            // another version may rank first now, for one when the shown record was deleted during a conflict
            const list = this.entriesC(r, key, db);
            if (hashOf(rec) !== shownOf(list)) this.write(r, key, list, this.contentOf(list, rec), db);
          }
        }
      }
      db.run(triggers(this.rules)); db.run(`PRAGMA user_version = ${todo[todo.length - 1].version}`);
      db.run('DELETE FROM reliquary_dirty'); db.run('COMMIT');
    } catch (e) { try { db.run('ROLLBACK'); } catch {} throw e; }
  }
  // key text in, record out
  rowsC(db, r, ck) {
    const vals = JSON.parse(ck), parent = all(db, `SELECT * FROM ${r.table} WHERE ${where(r.key)}`, vals)[0];
    return parent ? { parent, children: r.children.map(c => all(db, `SELECT * FROM ${c.table} WHERE ${where(c.foreignKey)}`, vals)) } : null;
  }
  rows(db, key, tbl) { return this.rowsC(db, this.ruleFor(tbl), keyStr(asKey(key))); }
  entriesC(r, ck, db = this.db) {
    return all(db, 'SELECT hash, vector, device, newest, rows FROM reliquary_versions WHERE tbl = ? AND key = ?', [r.table, ck])
      .map(e => ({ ...e, vector: JSON.parse(e.vector) }));
  }
  entries(key, db = this.db, tbl) { const r = this.ruleFor(tbl); return this.entriesC(r, keyStr(asKey(key)), db); }
  insert(table, row, db = this.db) {
    const cols = Object.keys(row);
    db.run(`INSERT INTO ${table}(${cols}) VALUES(${cols.map(() => '?')})`, Object.values(row));
  }
  // the data tables hold the shown version; every other version keeps its rows in reliquary_versions
  write(r, ck, list, content, db = this.db) {
    const shown = shownOf(list), vals = JSON.parse(ck);
    if (hashOf(this.rowsC(db, r, ck)) !== shown) {
      const rec = content.get(shown);
      if (shown !== 'deleted' && !rec) throw new Error(`${r.table} ${ck}: the data rows do not match the version records`);
      for (const c of r.children) db.run(`DELETE FROM ${c.table} WHERE ${where(c.foreignKey)}`, vals);
      db.run(`DELETE FROM ${r.table} WHERE ${where(r.key)}`, vals);
      if (shown !== 'deleted') {
        this.insert(r.table, rec.parent, db);
        r.children.forEach((c, i) => rec.children[i].forEach(row => this.insert(c.table, row, db)));
      }
    }
    db.run('DELETE FROM reliquary_versions WHERE tbl = ? AND key = ?', [r.table, ck]);
    for (const e of list) db.run('INSERT INTO reliquary_versions VALUES(?,?,?,?,?,?,?)',
      [r.table, ck, e.hash, canon(e.vector), e.device, e.newest,
       e.hash === shown || e.hash === 'deleted' ? null : pack(content.get(e.hash))]);
  }
  atomically(fn, db = this.db) {
    db.run('BEGIN');
    try { const out = fn(); db.run('DELETE FROM reliquary_dirty'); db.run('COMMIT'); return out; }
    catch (e) { db.run('ROLLBACK'); throw e; }
  }
  next(base, list) {
    const vector = max(base.map(e => e.vector));
    // an actor's edits must form one chain: editing a branch that lacks its latest edit starts a new actor
    let actor = this.actor;
    while (list.some(e => (e.vector[actor] ?? 0) > (vector[actor] ?? 0))) actor = `${this.actor}.${++this.branches}`;
    vector[actor] = (vector[actor] ?? 0) + 1;
    return vector;
  }
  transaction(statements, { ifRevision } = {}) {
    if (ifRevision !== undefined && ifRevision !== this.revision) throw new Error('data changed');
    this.atomically(() => {
      for (const [sql, p] of statements) this.db.run(sql, p);
      this.settle(this.db, (base, list) => ({ vector: this.next(base, list), device: this.id }));
    });
  }
  // the stored rows of a record's versions, plus the rows now in the data tables
  contentOf(list, current) {
    const content = new Map(list.filter(e => e.rows).map(e => [e.hash, unpack(e.rows)]));
    content.set(hashOf(current), current);
    return content;
  }
  // gives every record the triggers marked a new version, if its content differs from the shown one
  settle(db, stamp) {
      // the trigger text is SQLite's rendering of the key; the key stored is JavaScript's, so every device writes the same text
      const dirty = new Map();
    for (const { tbl, key } of all(db, 'SELECT tbl, key FROM reliquary_dirty')) { const ck = keyStr(JSON.parse(key)); dirty.set(`${tbl}\0${ck}`, [tbl, ck]); }
      for (const [tbl, ck] of dirty.values()) {
      const r = this.ruleFor(tbl), rec = this.rowsC(db, r, ck), hash = hashOf(rec), list = this.entriesC(r, ck, db);
        if (!list.length && !rec) continue;
        const before = shownOf(list);
      if (hash === before) continue;                                     // a resent write adds no version
      const entry = { hash, ...stamp(list.filter(e => e.hash === before), list, hash), newest: rec ? rec.parent[r.newestBy] : null };
      this.write(r, ck, reduce([...list, entry]), this.contentOf(list, rec), db);
    }
    return dirty.size;
  }
  // Marks left in a file mean something other than Reliquary wrote to it: each such change becomes a version.
  // Its actor is derived from what it was made from and what it holds, so every device that reads the file records the same version.
  reconcile(db) {
    if (!all(db, 'SELECT 1 FROM reliquary_dirty LIMIT 1').length) return;
    this.atomically(() => this.settle(db, (base, list, hash) => {
      const vector = max(base.map(e => e.vector));
      vector[`outside.${bytesToHex(sha256(utf8ToBytes(canon(vector) + hash))).slice(0, 12)}`] = 1;
      return { vector, device: 'outside' };
    }), db);
  }
  resolve(key, keep, tbl) {
    const r = this.ruleFor(tbl), ck = keyStr(asKey(key));
    this.atomically(() => {
      const list = this.entriesC(r, ck), pick = list.find(e => e.hash === keep);
      if (!pick) throw new Error('missing version');
      this.write(r, ck, [{ ...pick, vector: this.next(list, list), device: this.id }], this.contentOf(list, this.rowsC(this.db, r, ck)));
    });
  }
  // returns how many records changed; zero means there is nothing to save
  pull(bytes) {
    const other = new SQL.Database(bytes);
    try {
      const otherVersion = this.userVersion(other), ownVersion = this.userVersion(this.db);
      if (otherVersion > ownVersion) { this.skipped++; return 0; }   // a newer schema is skipped until this device is updated
      this.reconcile(other);                                                 // outside writes to that file, in memory only
      if (otherVersion < ownVersion) this.migrate(other);                    // an older one is migrated in memory; the file is never written
      const index = (db, tbl) => {
        const m = new Map(), q = db.prepare('SELECT key, hash, vector, device, newest FROM reliquary_versions WHERE tbl = ?');
        q.bind([tbl]);
        while (q.step()) { const [key, hash, vector, device, newest] = q.get(); if (!m.has(key)) m.set(key, []); m.get(key).push({ key, hash, raw: vector, device, newest }); }
        q.free(); return m;
      };
      const raw = l => l.map(e => `${e.hash}|${e.raw}|${e.device}`).sort().join('\n');
      const changed = this.atomically(() => {
        let n = 0;
        for (const r of this.rules) {
          const mine = index(this.db, r.table), theirs = index(other, r.table);
          for (const [key, remote] of theirs) {
            const local = mine.get(key) ?? [];
            if (raw(local) === raw(remote)) continue;
            const parse = l => l.map(e => ({ ...e, vector: JSON.parse(e.raw) }));
            const a = parse(local), merged = reduce([...a, ...parse(remote)]);
            if (signature(merged) === signature(a)) continue;
            const content = new Map();
            for (const [db, side] of [[other, remote], [this.db, local]]) {
              if (!side.length) continue;
              for (const e of all(db, 'SELECT hash, rows FROM reliquary_versions WHERE tbl = ? AND key = ?', [r.table, key])) if (e.rows) content.set(e.hash, unpack(e.rows));
              const current = this.rowsC(db, r, key); content.set(hashOf(current), current);
            }
            this.write(r, key, merged, content); n++;
          }
        }
        return n;
      });
      if (changed) this.revision++;
      return changed;
    } finally { other.close(); }
  }
  conflicts(key, tbl) { const l = this.entries(key, this.db, tbl); return new Set(l.map(e => e.hash)).size > 1 ? [...new Set(l.map(e => e.hash))] : []; }
  export() { return this.db.export(); }
}
Device.actorId = () => randomHex(6);
const init = async () => (SQL = await initSqlJs());
const raw = () => SQL;
export { Device, all, hashOf, shownOf, init, raw };