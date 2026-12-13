// Merge using only documented sql.js calls: new Database(bytes), prepare, step, get, getColumnNames, run, free, close
const init = require('sql.js');
const BIG = process.env.BIGINT ? { useBigInt: true } : undefined;   // set BIGINT=1 for integers beyond 2^53
const assert = require('assert');
const forms = ['characters','characters_no_spaces','characters_formatted','characters_formatted_no_spaces'];
const sCols = ['id TEXT PRIMARY KEY','device_id TEXT','started_at INTEGER','ended_at INTEGER','last_active_at INTEGER',
 'running_ms INTEGER','unfocused_ms INTEGER','background_ms INTEGER','note_path TEXT','note_title TEXT','region_mode TEXT','heading TEXT',
 'baseline_words INTEGER','final_words INTEGER','net_words INTEGER','words_per_minute REAL',
 ...forms.flatMap(f=>[`baseline_${f} INTEGER`,`final_${f} INTEGER`,`net_${f} INTEGER`]),
 'words_per_page INTEGER','pages INTEGER','include_code_blocks INTEGER','include_footnotes INTEGER','include_embeds INTEGER','flag_reason TEXT'];
const gCols = ['session_id TEXT','seq INTEGER','app_state TEXT','started_at INTEGER','ended_at INTEGER','running_ms INTEGER',
 'start_words INTEGER','end_words INTEGER',...forms.flatMap(f=>[`start_${f} INTEGER`,`end_${f} INTEGER`])];
const names = a => a.map(c=>c.split(' ')[0]);
const S = names(sCols), G = names(gCols);
const schema = `CREATE TABLE sessions(${sCols});
 CREATE TABLE session_segments(${gCols}, PRIMARY KEY(session_id,seq));
 CREATE VIEW v1_sessions AS SELECT ${S} FROM sessions;
 CREATE VIEW v1_segments AS SELECT ${G} FROM session_segments;`;
let SQL;
const rows = (db,q) => db.exec(q)[0]?.values ?? [];
function session(id, dev, i, words, last) {
  const t = 1.7e12 + i*3.6e6;
  const o = Object.fromEntries(S.map(c=>[c,100]));
  return Object.assign(o,{id,device_id:dev,started_at:t,ended_at:last,last_active_at:last,note_path:`Drafts/ch${i%40}.md`,note_title:`ch${i%40}`,region_mode:'note',heading:null,net_words:words,words_per_minute:12.5,flag_reason:null});
}
function fill(db, list) {
  db.run('BEGIN');
  const a = db.prepare(`INSERT INTO sessions(${S}) VALUES(${S.map(()=>'?')})`);
  const b = db.prepare(`INSERT INTO session_segments(${G}) VALUES(${G.map(()=>'?')})`);
  for (const {s,segs} of list) {
    a.run(S.map(c=>s[c]));
    for (let k=1;k<=segs;k++) b.run(G.map(c=>c==='session_id'?s.id:c==='seq'?k:c==='app_state'?'active':c==='end_words'?s.net_words:1000));
  }
  a.free(); b.free(); db.run('COMMIT');
}
const fresh = () => { const d = new SQL.Database(); d.run(schema); return d; };
// n devices, perFile sessions each, 8 segments; 2% of a file's sessions also exist in the previous file
function makeFiles(n, perFile) {
  const files=[], truth=new Map();
  for (let f=0; f<n; f++) {
    const list=[];
    for (let i=0;i<perFile;i++) {
      const dup = f>0 && i < perFile*0.02;
      const id = dup ? `s${f-1}_${perFile-1-i}` : `s${f}_${i}`;
      const prev = truth.get(id);
      // duplicates alternate: newer, older, tied
      const base = 1.7e12 + (f*perFile+i)*1000;
      const kind = i%3;
      const last = !dup ? base : kind===0 ? prev.last+5 : kind===1 ? prev.last-5 : prev.last;
      const words = (f*7+i)%500, segs = dup ? 5+kind*2 : 8;
      list.push({s:session(id,`d${f}`,i,words,last),segs});
      if (!prev || last>prev.last) truth.set(id,{last,words,segs});
    }
    const d=fresh(); fill(d,list); files.push(d.export()); d.close();
  }
  return {files,truth};
}
function newMerger(seed, seedName) {
  const db = seed ? new SQL.Database(seed) : fresh(); const best = new Map();  // key -> [newestBy, file name]
  if (seed) { const q = db.prepare('SELECT id, last_active_at FROM sessions'); while (q.step()) { const [id,t] = q.get(null,BIG); best.set(id,[t,seedName]); } q.free(); }
  const beats = (t,name,cur) => !cur || t > cur[0] || (t === cur[0] && name < cur[1]);
  const ins = (t,cols) => db.prepare(`INSERT INTO ${t}(${cols}) VALUES(${cols.map(()=>'?')})`);
  function add(bytes, name = '~') {
    let src; const pending = new Map(); const stmts = [];
    const keep = s => (stmts.push(s), s);
    try {
      src = new SQL.Database(bytes);
      db.run('BEGIN');
      const p = keep(src.prepare('SELECT id, last_active_at FROM v1_sessions'));
      while (p.step()) { const [id,t] = p.get(null,BIG); if (beats(t,name,best.get(id))) pending.set(id,t); }
      const copy = (table, view, cols, keyCol) => {
        const read = keep(src.prepare(`SELECT * FROM ${view}`));
        const have = read.getColumnNames(); const at = cols.map(c => have.indexOf(c)); const k = have.indexOf(keyCol);
        const write = keep(ins(table, cols));
        while (read.step()) { const r = read.get(null,BIG); if (pending.has(r[k])) write.run(at.map(i => i < 0 ? null : r[i])); }
      };
      const delG = keep(db.prepare('DELETE FROM session_segments WHERE session_id = ?'));
      const delS = keep(db.prepare('DELETE FROM sessions WHERE id = ?'));
      for (const id of pending.keys()) if (best.has(id)) { delG.run([id]); delS.run([id]); }
      copy('sessions','v1_sessions',S,'id');
      copy('session_segments','v1_segments',G,'session_id');
      db.run('COMMIT');
      for (const [id,t] of pending) best.set(id,[t,name]);
      return true;
    } catch (e) { try { db.run('ROLLBACK'); } catch {} return e.message; }
    finally { stmts.forEach(s => s.free()); src?.close(); }
  }
  return { db, add };
}
const build = list => { const m = newMerger(); for (const b of list) assert.strictEqual(m.add(b), true); return m.db; };
const dump = d => JSON.stringify([rows(d,'select * from v1_sessions order by id'), rows(d,'select * from v1_segments order by session_id,seq')]);
const QUERY = `SELECT date(started_at/1000,'unixepoch') day, SUM(net_words) FROM v1_sessions GROUP BY day ORDER BY day`;
const ms = fn => { const t = process.hrtime.bigint(); const r = fn(); return [Number(process.hrtime.bigint()-t)/1e6, r]; };
const med = (fn,n) => { const a=[]; for (let i=0;i<n;i++) { const [t,r]=ms(fn); a.push(t); r?.close?.(); } return a.sort((x,y)=>x-y)[n>>1]; };

(async () => {
  SQL = await init();
  const {files, truth} = makeFiles(5,500);
  const m = newMerger(); files.forEach(f => assert.strictEqual(m.add(f), true));
  const T = [...truth.values()];
  assert.strictEqual(rows(m.db,'select count(*) from v1_sessions')[0][0], truth.size);
  assert.strictEqual(rows(m.db,'select sum(net_words) from v1_sessions')[0][0], T.reduce((a,x)=>a+x.words,0));
  for (const [id,w,c,l] of rows(m.db,'select s.id,s.net_words,count(g.seq),s.last_active_at from v1_sessions s join v1_segments g on g.session_id=s.id group by s.id'))
    assert.deepStrictEqual([w,c,l],[truth.get(id).words,truth.get(id).segs,truth.get(id).last],id);
  assert.strictEqual(rows(m.db,'select count(*) from v1_segments')[0][0], T.reduce((a,x)=>a+x.segs,0));
  console.log('PASS matches oracle:', truth.size, 'sessions');
  // value types survive the trip through JavaScript
  console.log('types', JSON.stringify(rows(m.db,'select distinct typeof(started_at),typeof(words_per_minute),typeof(heading),typeof(net_words) from sessions')));
  const big = fresh(); big.run("insert into sessions(id,last_active_at,started_at,words_per_minute) values('b',9000000000000,9007199254740993,12.0)"); 
  const one = build([big.export()]);
  console.log('edge', JSON.stringify(rows(one,"select cast(started_at as text),typeof(last_active_at),last_active_at,typeof(words_per_minute) from sessions")));
  // bad files leave the copy untouched
  const count = () => rows(m.db,'select (select count(*) from sessions),(select count(*) from session_segments)')[0].join('/');
  const before = dump(m.db);
  const half = fresh(); fill(half,[{s:session('half','dz',3,1,9e12),segs:1},{s:session('s0_0','dz',3,1,9e12),segs:1}]); half.run('DROP VIEW v1_segments');
  console.log('part way:', m.add(half.export()), '| garbage:', m.add(new Uint8Array(4096).fill(7)), '| truncated:', m.add(files[0].slice(0,files[0].length>>1)), '| empty:', m.add(new Uint8Array(0)));
  assert.strictEqual(dump(m.db), before); console.log('PASS bad files left rows unchanged', count());
  // a failed file must not poison the winners map
  const good = fresh(); fill(good,[{s:session('half','dg',3,5,10),segs:3}]); assert.strictEqual(m.add(good.export()),true);
  assert.strictEqual(rows(m.db,"select count(*) from session_segments where session_id='half'")[0][0],3); console.log('PASS later good copy still accepted');
  // old and new schemas
  const old = new SQL.Database(); old.run(schema.replace(`SELECT ${S} FROM sessions`,`SELECT ${S.filter(c=>c!=='flag_reason')} FROM sessions`)); fill(old,[{s:session('old','dx',1,9,5),segs:2}]);
  const newer = fresh(); newer.run('ALTER TABLE sessions ADD COLUMN extra TEXT; DROP VIEW v1_sessions; CREATE VIEW v1_sessions AS SELECT extra, * FROM sessions'.replace('SELECT extra, *','SELECT *')); fill(newer,[{s:session('new','dy',2,4,6),segs:1}]);
  console.log('older view:', m.add(old.export()), '| newer view:', m.add(newer.export()));

  // tie: identical newestBy, different content, first in file-name order wins on every device
  const tie = (words) => { const d = fresh(); fill(d,[{s:session('t','d',1,words,50),segs:1}]); return d.export(); };
  const disk = { 'history-aaa.db': tie(111), 'history-bbb.db': tie(222) };
  const asSeenBy = own => rows(build(Object.keys(disk).sort().map(n=>disk[n])),'select net_words from sessions')[0][0];
  console.log('tie as seen by aaa:', asSeenBy('aaa'), '| by bbb:', asSeenBy('bbb'));
  // newer wins whichever order files are read
  const nw = (w,t) => { const d = fresh(); fill(d,[{s:session('n','d',1,w,t),segs:1}]); return d.export(); };
  console.log('newer wins either order:', rows(build([nw(1,10),nw(2,20)]),'select net_words from sessions')[0][0], rows(build([nw(2,20),nw(1,10)]),'select net_words from sessions')[0][0]);

  // continuing another device's record on this device
  const tablet = fresh(); fill(tablet,[{s:session('doc','tab',1,300,100),segs:3}]); const tabletBytes = tablet.export();
  const view = d => rows(d,"select s.net_words, group_concat(g.seq) from sessions s join session_segments g on g.session_id=s.id group by s.id")[0]?.join(' words, segments ');
  const mac1 = fresh(); mac1.run("update sessions set net_words=350, last_active_at=200 where id='doc'");
  console.log('plain UPDATE on mac changes rows:', mac1.getRowsModified(), '-> merged:', view(build([mac1.export(), tabletBytes])));
  const mac2 = fresh(); fill(mac2,[{s:session('doc','mac',1,350,200),segs:0}]); mac2.run("insert into session_segments(session_id,seq) values('doc',4)");
  console.log('newer parent + only new child  -> merged:', view(build([mac2.export(), tabletBytes])));
  const mac3 = fresh(); fill(mac3,[{s:session('doc','mac',1,350,200),segs:4}]);
  console.log('whole record copied, then edit -> merged:', view(build([mac3.export(), tabletBytes])));

  const named = makeFiles(5,500).files.map((b,i)=>[`history-${i}.db`,b]);
  const plain = (()=>{const m=newMerger(); named.forEach(([n,b])=>m.add(b,n)); return dump(m.db);})();
  for (let own=0; own<5; own++) { const m=newMerger(named[own][1],named[own][0]); named.forEach(([n,b],i)=>{if(i!==own) assert.strictEqual(m.add(b,n),true)}); assert.strictEqual(dump(m.db),plain,'own '+own); }
  console.log('PASS seeded build gives identical rows whichever device seeds it');
  const sd = (f)=>{const m=newMerger(f[0],'history-0.db'); f.slice(1).forEach((b,i)=>assert.strictEqual(m.add(b,`history-${i+1}.db`),true)); return m.db;};
  console.log('\nfiles | segs/file | build ms | seeded ms | grouped query ms | merged MB');
  for (const [label,per] of [['typical',274],['heavy',4380],['extreme',27375]]) for (const n of [2,3,5]) {
    const {files,truth} = makeFiles(n,per); const reps = label==='extreme'?3:5;
    const full = med(()=>build(files),reps); const d = build(files);
    assert.strictEqual(rows(d,'select sum(net_words) from sessions')[0][0],[...truth.values()].reduce((a,x)=>a+x.words,0));
    const q = med(()=>{d.exec(QUERY)},5);
    const seeded = med(()=>sd(files),reps); assert.strictEqual(dump(sd(files.slice(0,2))),dump(build(files.slice(0,2))));
    console.log([n,per*8,full.toFixed(0),seeded.toFixed(0),q.toFixed(1),(rows(d,'pragma page_count')[0][0]*rows(d,'pragma page_size')[0][0]/1048576).toFixed(1)].join(' | '));
    d.close();
  }
})();