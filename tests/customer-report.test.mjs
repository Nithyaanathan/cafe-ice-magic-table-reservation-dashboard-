import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createDB} from '../db.mjs';
import * as D from '../domain.mjs';
test('customer history, reporting and activity persist in shared database',async()=>{const db=await createDB({filename:':memory:'});try{await D.initialise(db,true);await db.tx(async d=>{const t=(await d.all('SELECT * FROM cafe_tables'))[0];await d.run('INSERT INTO reservations VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',['test',t.id,'Test','+919876543210',2,'2026-12-26T12:00:00.000Z','2026-12-26T13:00:00.000Z','completed','staff',null,D.now(),D.now()]);await D.audit(d,'staff','book','success');const c=await D.customerDirectory(d);assert.equal(c[0].phone,'9876543210');assert.equal(c[0].visits,1);assert.equal((await D.report(d,'2026-12-26')).daily.completed,1);assert.equal((await d.all('SELECT * FROM activity_log')).length,1);});}finally{await db.close();}});
