// Conflict detection prototype: a version vector and content hash per parent record, kept in each device file
const init = require('sql.js'); const assert = require('assert'); const { createHash } = require('crypto');
let SQL;
const SCHEMA = `
 CREATE TABLE docs(id TEXT PRIMARY KEY, body TEXT, changed INTEGER);
 CREATE TABLE parts(doc_id TEXT, seq INTEGER, text TEXT, PRIMARY KEY(doc_id,seq));
 CREATE VIEW v1_docs AS SELECT * FROM docs; CREATE VIEW v1_parts AS SELECT * FROM parts;
 CREATE TABLE reliquary_versions(key TEXT PRIMARY KEY, vector TEXT, hash TEXT);
 CREATE TABLE reliquary_dirty(key TEXT UNIQUE);`;
const TRIGGERS = [['docs','id'],['parts','doc_id']].flatMap(([t,k]) => ['INSERT','UPDATE','DELETE'].map(op => {
  const refs = op==='INSERT' ? ['NEW'] : op==='DELETE' ? ['OLD'] : ['OLD','NEW'];
  return `CREATE TRIGGER rq_${t}_${op} AFTER ${op} ON ${t} BEGIN ${refs.map(r=>`INSERT INTO reliquary_dirty SELECT ${r}.${k} WHERE NOT EXISTS (SELECT 1 FROM reliquary_dirty WHERE key=${r}.${k});`).join('')} END;`;
})).join('');
const all = (db,sql,p=[]) => { const s=db.prepare(sql); s.bind(p); const out=[]; while(s.step()) out.push(s.getAsObject()); s.free(); return out; };
const read = (db,key) => { const doc = all(db,'SELECT * FROM v1_docs WHERE id=?',[key])[0]; return doc && { doc, parts: all(db,'SELECT * FROM v1_parts WHERE doc_id=? ORDER BY seq',[key]) }; };
// nulls are left out, so a newly added empty column does not change the hash
const clean = o => Object.fromEntries(Object.entries(o).filter(([,v])=>v!==null).sort());
const hash = r => createHash('sha256').update(JSON.stringify([clean(r.doc), r.parts.map(clean)])).digest('hex');
const version = (db,key) => { const r = all(db,'SELECT * FROM reliquary_versions WHERE key=?',[key])[0]; return r && { vector: JSON.parse(r.vector), hash: r.hash }; };
const save = (db,key,vector,h) => db.run('INSERT OR REPLACE INTO reliquary_versions VALUES(?,?,?)',[key,JSON.stringify(vector),h]);
const max = (...vs) => vs.reduce((a,v)=>{for(const k in v) a[k]=Math.max(a[k]??0,v[k]); return a;},{});
const dominates = (a,b) => Object.keys(b).every(k=>(a[k]??0)>=b[k]) && Object.keys(a).some(k=>a[k]>(b[k]??0));

function newFile() { const db = new SQL.Database(); db.run(SCHEMA + TRIGGERS); return db; }
function transaction(files, dev, statements) {
  const db = files[dev]; db.run('BEGIN');
  try {
    for (const [sql,p] of statements) db.run(sql,p);
    for (const {key} of all(db,'SELECT key FROM reliquary_dirty')) {
      const rec = read(db,key), old = version(db,key), h = rec ? hash(rec) : null;
      if (h === (old?.hash ?? null)) continue;                    // repeated write: same content, no new version
      const vector = { ...old?.vector }; vector[dev] = (vector[dev]??0)+1;
      save(db,key,vector,h);                                      // a delete keeps its row so the counter never restarts
    }
    db.run('DELETE FROM reliquary_dirty'); db.run('COMMIT');
  } catch(e) { db.run('ROLLBACK'); throw e; }
}
// view: the device files visible to one device, by name
function look(view, key) {
  const found = Object.keys(view).sort().flatMap(file => { const rec = read(view[file],key); return rec ? [{file, rec, ...version(view[file],key), changed: rec.doc.changed}] : []; });
  const heads = found.filter(a => !found.some(b => dominates(b.vector,a.vector)));
  heads.sort((a,b) => b.changed - a.changed || (a.file < b.file ? -1 : 1));
  return { found, heads, shown: heads[0], conflict: new Set(heads.map(h=>h.hash)).size > 1 };
}
function copy(db, key, rec, vector, h) {
  db.run('BEGIN');
  db.run('DELETE FROM parts WHERE doc_id=?',[key]); db.run('DELETE FROM docs WHERE id=?',[key]);
  for (const [t,row] of [['docs',rec.doc],...rec.parts.map(p=>['parts',p])]) db.run(`INSERT INTO ${t}(${Object.keys(row)}) VALUES(${Object.keys(row).map(()=>'?')})`,Object.values(row));
  save(db,key,vector,h); db.run('DELETE FROM reliquary_dirty'); db.run('COMMIT');
}
function adopt(view, dev, key) {
  const { found, shown } = look(view,key); if (!shown) throw new Error('missing');
  const mine = found.find(f=>f.file===dev);
  // never overwrite this device's own diverged version: it may be the only copy
  if (mine && mine.hash !== shown.hash && !dominates(shown.vector, mine.vector)) throw new Error('conflict: resolve first');
  copy(view[dev], key, shown.rec, max(version(view[dev],key)?.vector ?? {}, shown.vector), shown.hash);
}
function resolve(view, dev, key, keep) {
  const { found } = look(view,key); const pick = found.find(f=>f.file===keep); if (!pick) throw new Error('missing');
  const vector = max(version(view[dev],key)?.vector ?? {}, ...found.map(f=>f.vector)); vector[dev] = (vector[dev]??0)+1;
  copy(view[dev], key, pick.rec, vector, pick.hash);
}

const put = (files,dev,body,changed,key='k') => transaction(files,dev,[
  ['INSERT INTO docs VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body, changed=excluded.changed',[key,body,changed]],
  ['INSERT OR REPLACE INTO parts VALUES(?,1,?)',[key,body]]]);
const state = f => { const s = look(f,'k'); return `${s.shown?.rec.doc.body} ${s.conflict?'CONFLICT':'ok'}`; };
const check = (label, got, want) => { assert.strictEqual(got,want,label); console.log('PASS', label.padEnd(58), got); };

(async () => {
  SQL = await init();
  const F = () => ({ mac: newFile(), tab: newFile() });
  let f = F();
  put(f,'tab','draft',100); check('only the tablet has it', state(f), 'draft ok');
  adopt(f,'mac','k'); check('copied to the Mac, not edited', state(f), 'draft ok');
  put(f,'mac','mac edit',50); check('Mac edits the copy, with its clock behind', state(f), 'mac edit ok');
  put(f,'mac','mac edit',50); assert.deepStrictEqual(version(f.mac,'k').vector,{tab:1,mac:1}); check('same write sent again adds no version', state(f), 'mac edit ok');
  put(f,'tab','tablet edit',200); check('tablet edits without seeing the Mac edit', state(f), 'tablet edit CONFLICT');
  assert.throws(()=>adopt(f,'mac','k'),/resolve first/); check('adopt refuses to overwrite the diverged copy', state(f), 'tablet edit CONFLICT');
  put(f,'mac','mac again',300); check('editing one side leaves the conflict', state(f), 'mac again CONFLICT');
  resolve(f,'mac','k','tab'); check('consumer keeps the tablet version', state(f), 'tablet edit ok');
  put(f,'tab','x',400); put(f,'mac','y',401); { const snap = d => new SQL.Database(f[d].export()); const m = snap('mac'), t = snap('tab'); resolve({mac:f.mac,tab:t},'mac','k','mac'); resolve({mac:m,tab:f.tab},'tab','k','tab'); } check('two devices resolve differently before syncing', state(f).split(' ')[1], 'CONFLICT');
  f = F(); put(f,'tab','a',1); adopt(f,'mac','k'); put(f,'tab','same',2); put(f,'mac','same',2); check('identical edits on both are not a conflict', state(f), 'same ok');
  f = F(); put(f,'tab','a',1); adopt(f,'mac','k'); put(f,'mac','b',2); transaction(f,'mac',[['DELETE FROM parts',[]],['DELETE FROM docs',[]]]); check('Mac deletes its copy: tablet copy shows', state(f), 'a ok');
  put(f,'mac','new',3); check('Mac creates it again: counter continues', state(f), 'new ok');
  f.mac.export(); put(f,'mac','after export',4); check('triggers still work after export()', state(f), 'after export ok');

  // random histories on 3 devices with delayed sync, compared with a model that tracks every version's ancestors
  const counts = { steps:0, conflicts:0, clean:0, refused:0, resolved:0 };
  for (let seed=1; seed<=300; seed++) {
    let r = seed; const rnd = n => { r = (r*48271) % 2147483647; return r % n; };
    const devs = ['a','b','c']; const files = Object.fromEntries(devs.map(d=>[d,newFile()]));
    const model = {}; let id = 0, clock = 0;                                  // model[d] = {hist:Set, body}
    const seen = Object.fromEntries(devs.map(d=>[d,{}]));                     // snapshots of other devices' files
    const seenModel = Object.fromEntries(devs.map(d=>[d,{}]));
    const view = d => ({ ...seen[d], [d]: files[d] });
    const mview = d => ({ ...seenModel[d], ...(model[d]?{[d]:model[d]}:{}) });
    const superset = (x,y) => x.size>y.size && [...y].every(v=>x.has(v));
    const heads = m => Object.entries(m).filter(([,a])=>!Object.values(m).some(b=>superset(b.hist,a.hist)));
    const write = (d,body) => { clock += 1; put(files,d,body,rnd(1000)); 
      // content includes the timestamp, so read back what is stored to name the content
      const stored = hash(read(files[d],'k')); if (model[d]?.body !== stored) model[d] = { hist:new Set([...(model[d]?.hist??[]), ++id]), body:stored }; };
    for (let step=0; step<40; step++) {
      const d = devs[rnd(3)], op = rnd(10);
      if (op<4) { const e = devs[rnd(3)]; if (e!==d && model[e]) { seen[d][e]?.close(); seen[d][e] = new SQL.Database(files[e].export()); seenModel[d][e] = { hist:new Set(model[e].hist), body:model[e].body }; } }
      else if (op<8) {
        const s = look(view(d),'k');
        if (s.shown && rnd(3)) {                                              // usual path: adopt, then edit
          try { adopt(view(d),d,'k'); const src = mview(d)[s.shown.file];
            model[d] = { hist:new Set([...(model[d]?.hist??[]), ...src.hist]), body:src.body }; }
          catch (e) { assert.match(e.message,/resolve first/); counts.refused++; continue; }
        }
        write(d,'v'+rnd(4));                                                  // sometimes edits without adopting
      } else {
        const s = look(view(d),'k');
        if (s.conflict) { const keep = s.found[rnd(s.found.length)].file; const hist = new Set(Object.values(mview(d)).flatMap(m=>[...m.hist])); const body = mview(d)[keep].body;
          resolve(view(d),d,'k',keep); model[d] = { hist:hist.add(++id), body }; counts.resolved++; }
      }
      for (const x of devs) {
        const s = look(view(x),'k'); const h = heads(mview(x));
        const want = new Set(h.map(([,m])=>m.body)).size > 1;
        assert.strictEqual(s.conflict, want, `seed ${seed} step ${step} device ${x}`);
        assert.deepStrictEqual(s.heads.map(v=>v.file).sort(), h.map(([n])=>n).sort(), `heads seed ${seed} step ${step}`);
        const rev = look(Object.fromEntries(Object.entries(view(x)).reverse()),'k'); assert.strictEqual(rev.shown?.file, s.shown?.file);
        counts.steps++; want ? counts.conflicts++ : counts.clean++;
      }
    }
    devs.forEach(d=>{files[d].close(); Object.values(seen[d]).forEach(x=>x.close())});
  }
  console.log('PASS random histories agree with the model', JSON.stringify(counts));
})();