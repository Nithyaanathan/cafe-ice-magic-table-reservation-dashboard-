import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server.mjs';
import { ist } from '../domain.mjs';
let app,base;
const future=ist(new Date(Date.now()+86400000)).date;
const headers={'Content-Type':'application/json'};
const sarvam={...headers,Authorization:'Bearer demo-tool-key-local-only'};
async function call(path,data,auth=headers){
 const r=await fetch(base+path,{method:data===undefined?'GET':'POST',headers:auth,body:data===undefined?undefined:JSON.stringify(data)});return {status:r.status,body:await r.json()};
}
before(async()=>{app=await createApp({demo:true,host:'127.0.0.1',filename:':memory:',url:undefined});await new Promise(r=>app.server.listen(0,'127.0.0.1',r));base='http://127.0.0.1:'+app.server.address().port;});
after(async()=>app.close());
test('dashboard loads with editable demo data; API refuses unauthenticated tool requests',async()=>{
 const p=await call('/api/staff/dashboard?date='+future);assert.equal(p.status,200);assert.equal(p.body.tables.length,10);assert.ok(p.body.menu.length>0);
 const r=await call('/api/sarvam/check_availability',{date:future,time:'19:00',guests:4});assert.equal(r.status,401);
});
test('checks capacity, requires explicit approval and safely retries',async()=>{
 const v=await call('/api/sarvam/check_availability',{date:future,time:'19:00',guests:4},sarvam);assert.equal(v.body.available,true);
 const no=await call('/api/sarvam/check_availability',{date:future,time:'19:00',guests:99},sarvam);assert.equal(no.body.available,false);
 const b={date:future,time:'19:00',guests:4,name:'Demo guest',phone:'0000000000',request_id:'example-1'};
 assert.equal((await call('/api/sarvam/create_booking',b,sarvam)).status,400);
 const r=await call('/api/sarvam/create_booking',{...b,confirmed:true},sarvam);assert.equal(r.status,200);assert.equal(r.body.status,'reserved');assert.ok(r.body.booking_id);
 const retry=await call('/api/sarvam/create_booking',{...b,confirmed:true},sarvam);assert.equal(retry.body.booking_id,r.body.booking_id);assert.equal(retry.body.duplicate,true);
 const dash=await call('/api/staff/dashboard?date='+future);assert.equal(dash.body.bookings.filter(x=>x.request_id==='example-1').length,1);
 const wrong=await call('/api/sarvam/cancel_booking',{booking_id:r.body.booking_id,phone:'1111111111',confirmed:true},sarvam);assert.equal(wrong.status,404);
 const move=await call('/api/sarvam/reschedule_booking',{booking_id:r.body.booking_id,phone:b.phone,date:future,time:'20:00',confirmed:true},sarvam);assert.equal(move.status,200);assert.equal(move.body.time,'20:00');
 const cancel=await call('/api/sarvam/cancel_booking',{booking_id:r.body.booking_id,phone:b.phone,confirmed:true},sarvam);assert.equal(cancel.body.status,'cancelled');
});
test('parallel requests cannot double book the only sufficiently large table',async()=>{
 const b={date:future,time:'18:00',guests:8,name:'Demo group',phone:'0000000000',confirmed:true};
 const rs=await Promise.all(['conflict-a','conflict-b'].map(request_id=>call('/api/sarvam/create_booking',{...b,request_id},sarvam)));
 assert.deepEqual(rs.map(r=>r.status).sort(),[200,409]);assert.equal(rs.find(r=>r.status===409).body.available,false);
 const other=await call('/api/sarvam/check_availability',{date:future,time:'19:30',guests:8},sarvam);assert.equal(other.body.available,true);
});
test('staff walk-in updates physical status and finish frees table',async()=>{
 const currentDate=ist().date;const d=await call('/api/staff/dashboard?date='+currentDate);
 assert.equal((await call('/api/staff/settings',{...d.body.settings,opening:'00:00',closing:'23:59',duration:15})).status,200);
 const t=d.body.tables.find(x=>x.capacity===2);
 const booked=await call('/api/staff/walk-in',{table_id:t.id,guests:2,duration_minutes:15,name:'Walk-in demo',phone:'0000000000',confirmed:true});assert.equal(booked.status,200);
 const occupied=await call('/api/staff/dashboard?date='+currentDate);assert.equal(occupied.body.tables.find(x=>x.id===t.id).status,'occupied');
 const done=await call('/api/staff/booking-action',{booking_id:booked.body.booking_id,action:'complete'});assert.equal(done.status,200);
 const free=await call('/api/staff/dashboard?date='+currentDate);assert.equal(free.body.tables.find(x=>x.id===t.id).status,'available');
});
test('editable menu, server-priced orders, idempotency, and order workflow',async()=>{
 const m=await call('/api/staff/menu',{name:'Demo Test Item',category:'Drinks',price_paise:11000,available:true,description:'Demo'});
 assert.equal(m.status,200);
 const list=await call('/api/sarvam/get_menu',{query:'Demo Test Item'},sarvam);assert.equal(list.body.items[0].price_rupees,110);
 const b={request_id:'order-1',name:'Demo customer',phone:'0000000000',confirmed:true,items:[{id:m.body.id,quantity:2,price_paise:1}]};
 const o=await call('/api/sarvam/create_order',b,sarvam);assert.equal(o.body.total_rupees,220);
 assert.equal((await call('/api/sarvam/create_order',b,sarvam)).body.order_id,o.body.order_id);
 for(const status of ['preparing','ready','completed'])assert.equal((await call('/api/staff/order-status',{order_id:o.body.order_id,status})).status,200);
 await call('/api/staff/menu',{id:m.body.id,name:'Demo Test Item',category:'Drinks',price_paise:12000,available:false});
 assert.equal((await call('/api/sarvam/create_order',{...b,request_id:'order-2'},sarvam)).status,409);
});
test('invalid date, past times and out-of-hours requests rejected',async()=>{
 assert.equal((await call('/api/sarvam/check_availability',{date:'2026-02-30',time:'18:00',guests:4},sarvam)).status,400);
 assert.equal((await call('/api/sarvam/check_availability',{date:'2020-01-01',time:'18:00',guests:4},sarvam)).status,400);
 assert.equal((await call('/api/sarvam/check_availability',{date:future,time:'23:55',duration_minutes:60,guests:4},sarvam)).status,422);
});
test('staff write access and tool key are separate in production mode',async()=>{
 const p=await createApp({demo:false,host:'127.0.0.1',filename:':memory:',url:undefined,staffPassword:'test-strong-staff-password',sessionSecret:'s'.repeat(40),toolKey:'x'.repeat(40)});
 await new Promise(r=>p.server.listen(0,'127.0.0.1',r));const endpoint='http://127.0.0.1:'+p.server.address().port;
 try{assert.equal((await fetch(endpoint+'/api/staff/dashboard')).status,401);
 const login=await fetch(endpoint+'/api/login',{method:'POST',headers,body:JSON.stringify({password:'test-strong-staff-password'})});assert.equal(login.status,200);
 const cookie=login.headers.get('set-cookie');assert.match(cookie,/HttpOnly/);assert.match(cookie,/Secure/);
 const dash=await fetch(endpoint+'/api/staff/dashboard',{headers:{Cookie:cookie.split(';')[0]}});assert.equal(dash.status,200);assert.equal((await dash.json()).tables.length,0);
 const toolCannotRead=await fetch(endpoint+'/api/staff/dashboard',{headers:{Authorization:'Bearer '+'x'.repeat(40)}});assert.equal(toolCannotRead.status,401);}finally{await p.close();}
});
test('bulk table/menu import is atomic and supports updates without deleting entries',async()=>{
 const before=await call('/api/staff/dashboard?date='+future);
 const invalid=await call('/api/staff/bulk-setup',{kind:'tables',rows:[{label:'Bulk-A',capacity:3},{label:'Bulk-B',capacity:0}]});assert.equal(invalid.status,400);
 const after=await call('/api/staff/dashboard?date='+future);assert.equal(after.body.tables.length,before.body.tables.length);
 const tables=await call('/api/staff/bulk-setup',{kind:'tables',rows:[{label:'Bulk-A',capacity:3},{label:'Bulk-B',capacity:5}]});assert.equal(tables.body.created,2);
 const up=await call('/api/staff/bulk-setup',{kind:'tables',rows:[{label:'Bulk-A',capacity:4}]});assert.equal(up.body.updated,1);
 const menu=await call('/api/staff/bulk-setup',{kind:'menu',rows:[{name:'Demo bulk drink',category:'Drinks',price_paise:19900},{name:'Demo bulk snack',category:'Snack',price_paise:10000}]});assert.equal(menu.body.created,2);
 assert.equal((await call('/api/staff/bulk-setup',{kind:'menu',rows:[{name:'Demo bulk drink',category:'Drinks',price_paise:18900}]})).body.updated,1);
});
test('staff availability preview contains matching table labels, whereas tool version does not',async()=>{
 const b={date:future,time:'21:00',guests:4,duration_minutes:30};
 const s=await call('/api/staff/check-availability',b);assert.ok(s.body.available);assert.ok(s.body.tables.some(t=>t.capacity>=4));
 const t=await call('/api/sarvam/check_availability',b,sarvam);assert.ok(t.body.available);assert.equal(t.body.tables,undefined);
});
test('waitlist needs consent, reflects released table, and converts only after confirmation',async()=>{
 const b={date:future,time:'16:00',duration_minutes:30,guests:8,name:'Demo party',phone:'0000000000',confirmed:true,request_id:'waitlist-block'};
 const booking=await call('/api/sarvam/create_booking',b,sarvam);assert.equal(booking.status,200);
 const waiting={...b,name:'Waiting party',request_id:'waitlist-entry-1'};
 assert.equal((await call('/api/sarvam/add_waitlist',waiting,sarvam)).status,400);
 const w=await call('/api/sarvam/add_waitlist',{...waiting,contact_consent:true},sarvam);assert.equal(w.status,200);assert.match(w.body.waitlist_id,/WAIT-/);
 const retry=await call('/api/sarvam/add_waitlist',{...waiting,contact_consent:true},sarvam);assert.equal(retry.body.waitlist_id,w.body.waitlist_id);
 const old=await call('/api/staff/dashboard?date='+future);assert.equal(old.body.waitlist.find(x=>x.id===w.body.waitlist_id).ready,false);
 await call('/api/sarvam/cancel_booking',{booking_id:booking.body.booking_id,phone:b.phone,confirmed:true},sarvam);
 const free=await call('/api/staff/dashboard?date='+future);assert.equal(free.body.waitlist.find(x=>x.id===w.body.waitlist_id).ready,true);
 assert.equal((await call('/api/staff/waitlist-action',{waitlist_id:w.body.waitlist_id,action:'book',date:future,time:'16:00'})).status,400);
 const contact=await call('/api/staff/waitlist-action',{waitlist_id:w.body.waitlist_id,action:'contacted'});assert.equal(contact.body.status,'contacted');
 const book=await call('/api/staff/waitlist-action',{waitlist_id:w.body.waitlist_id,action:'book',date:future,time:'16:00',confirmed:true});assert.equal(book.body.status,'booked');assert.match(book.body.booking_id,/CIM-/);
 const end=await call('/api/staff/dashboard?date='+future);assert.equal(end.body.waitlist.find(x=>x.id===w.body.waitlist_id).booking_id,book.body.booking_id);
});
test('serves staff dashboard HTML and JS over the actual HTTP entry point',async()=>{
 const html=await fetch(base+'/');assert.equal(html.status,200);assert.match(await html.text(),/Waitlist/);
 const script=await fetch(base+'/app.js');assert.equal(script.status,200);assert.match(await script.text(),/availabilityModal/);
});
test('Sarvam string booleans normalize explicitly, never by truthiness',async()=>{
 const b={date:future,time:'17:00',guests:'4',duration_minutes:'15',name:'SARVAM TEXT TEST',phone:'0000000000',request_id:'sarvam-text-boolean'};
 for(const confirmed of ['false','yes','1','TRUE',1,{},[],null]){
   const denied=await call('/api/sarvam/create_booking',{...b,confirmed},sarvam);
   assert.equal(denied.status,400,JSON.stringify(confirmed));
 }
 const r=await call('/api/sarvam/create_booking',{...b,confirmed:'true'},sarvam);
 assert.equal(r.status,200);assert.equal(r.body.status,'reserved');assert.ok(r.body.booking_id);
 const again=await call('/api/sarvam/create_booking',{...b,confirmed:'true'},sarvam);
 assert.equal(again.body.booking_id,r.body.booking_id);
 const dash=await call('/api/staff/dashboard?date='+future);assert.equal(dash.body.bookings.filter(x=>x.request_id===b.request_id).length,1);
 const denied=await call('/api/sarvam/cancel_booking',{booking_id:r.body.booking_id,phone:b.phone,confirmed:'false'},sarvam);assert.equal(denied.status,400);
 const cancel=await call('/api/sarvam/cancel_booking',{booking_id:r.body.booking_id,phone:b.phone,confirmed:'true'},sarvam);assert.equal(cancel.status,200);
 const staffDenied=await call('/api/staff/book',{...b,request_id:'staff-str-test',confirmed:'true'});assert.equal(staffDenied.status,400);
});
