import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export const schema = `
CREATE TABLE IF NOT EXISTS activity_log (id TEXT PRIMARY KEY, source TEXT NOT NULL, action TEXT NOT NULL, outcome TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY, opening TEXT NOT NULL, closing TEXT NOT NULL, duration INTEGER NOT NULL, outlet TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS cafe_tables (id TEXT PRIMARY KEY, label TEXT NOT NULL UNIQUE, capacity INTEGER NOT NULL CHECK(capacity BETWEEN 1 AND 100), active INTEGER NOT NULL CHECK(active IN (0,1)));
CREATE TABLE IF NOT EXISTS reservations (id TEXT PRIMARY KEY, table_id TEXT NOT NULL REFERENCES cafe_tables(id), name TEXT NOT NULL, phone TEXT NOT NULL, guests INTEGER NOT NULL, start_at TEXT NOT NULL, end_at TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('reserved','seated','completed','cancelled')), source TEXT NOT NULL, request_id TEXT UNIQUE, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS reservations_search ON reservations(table_id,start_at,end_at,status);
CREATE TABLE IF NOT EXISTS menu_items (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, category TEXT NOT NULL, price_paise INTEGER NOT NULL CHECK(price_paise>=0), available INTEGER NOT NULL CHECK(available IN (0,1)), description TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS waitlist (id TEXT PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL, guests INTEGER NOT NULL, desired_start TEXT NOT NULL, duration INTEGER NOT NULL, flexible INTEGER NOT NULL CHECK(flexible IN (0,1)), status TEXT NOT NULL CHECK(status IN ('waiting','contacted','booked','closed')), source TEXT NOT NULL, request_id TEXT UNIQUE, booking_id TEXT REFERENCES reservations(id), created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS waitlist_search ON waitlist(status,desired_start);
CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL, mode TEXT NOT NULL, table_id TEXT REFERENCES cafe_tables(id), items_json TEXT NOT NULL, total_paise INTEGER NOT NULL, status TEXT NOT NULL CHECK(status IN ('new','preparing','ready','completed','cancelled')), source TEXT NOT NULL, request_id TEXT UNIQUE, created_at TEXT NOT NULL);
`;

export async function createDB({url,filename}) {
  if (url) {
    let pg; try { pg=await import('pg'); } catch { throw new Error('PostgreSQL selected. Run npm install first to install pg.'); }
    const Pool=pg.default?.Pool||pg.Pool;
    const pool=new Pool({connectionString:url,max:5});
    const init=await pool.connect();
    try {
      await init.query('BEGIN'); await init.query('SELECT pg_advisory_xact_lock(41275001)'); await init.query('CREATE SCHEMA IF NOT EXISTS cafe_ice_magic; REVOKE ALL ON SCHEMA cafe_ice_magic FROM PUBLIC; SET LOCAL search_path TO cafe_ice_magic, pg_catalog;'); await init.query(schema); await init.query('COMMIT');
    } catch(e) { await init.query('ROLLBACK'); throw e; } finally { init.release(); }
    const adapt=(c)=>({
      all:async(sql,args=[])=>{let i=0;return (await c.query(sql.replace(/\?/g,()=>'$'+(++i)),args)).rows;},
      run:async(sql,args=[])=>{let i=0;return (await c.query(sql.replace(/\?/g,()=>'$'+(++i)),args)).rowCount;}
    });
    return {
      mode:'PostgreSQL',
      tx:async(fn)=>{const c=await pool.connect();try{await c.query('BEGIN');await c.query('SELECT pg_advisory_xact_lock(41275001)'); await c.query('SET LOCAL search_path TO cafe_ice_magic, pg_catalog;');const v=await fn(adapt(c));await c.query('COMMIT');return v;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}},
      close:()=>pool.end()
    };
  }
  if(filename!==':memory:')mkdirSync(dirname(filename),{recursive:true});
  const db=new DatabaseSync(filename);
  db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;'); if(filename!==':memory:')db.exec('PRAGMA journal_mode=WAL;');
  db.exec(schema);
  let queue=Promise.resolve();
  const d={all:async(sql,args=[])=>db.prepare(sql).all(...args),run:async(sql,args=[])=>db.prepare(sql).run(...args).changes};
  return {mode:'SQLite',tx:fn=>{
    const next=queue.then(async()=>{db.exec('BEGIN IMMEDIATE');try{const v=await fn(d);db.exec('COMMIT');return v;}catch(e){db.exec('ROLLBACK');throw e;}});
    queue=next.catch(()=>{});return next;
  },close:()=>db.close()};
}
