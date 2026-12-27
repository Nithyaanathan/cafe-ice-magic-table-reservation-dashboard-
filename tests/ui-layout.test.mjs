import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const src=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const definitions=src.slice(0,src.indexOf("document.addEventListener('click'"));
function fixture(){
 const context=vm.createContext({document:{querySelector(){throw Error('No DOM needed for render test');}},console,Date,Intl,Map,Set});
 vm.runInContext(definitions,context);
 vm.runInContext(`state={date:'2026-12-27',current_date:'2026-12-27',current_time:'18:00',settings:{outlet:'Ice Magic',duration:90,opening:'11:00'},menu:[],orders:[],waitlist:[],bookings:[{id:'b1',name:'Example & Guest',table_id:'b',table_label:'T02',guests:4,status:'reserved',source:'staff',start_at:'2026-12-27T14:00:00Z',end_at:'2026-12-27T15:30:00Z'}],tables:[{id:'a',label:'T01',capacity:2,status:'available',active:1},{id:'b',label:'T02',capacity:4,status:'reserved',active:1,next:{id:'b1',time:'19:30',guests:4}},{id:'c',label:'<script>',capacity:6,status:'occupied',active:1,current:{id:'b2',name:'Guest <test>',guests:6,end_at:'2026-12-27T14:30:00Z'}},{id:'d',label:'T04',capacity:8,status:'inactive',active:0}]};`,context);
 return context;
}
test('floor map is rendered from actual configured inventory and escapes names',()=>{
 const c=fixture();const html=vm.runInContext('floor()',c);
 assert.equal((html.match(/class="map-table /g)||[]).length,4);
 assert.match(html,/T01/); assert.match(html,/6 seats/);
 assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<script>/);
 assert.match(html,/data-action="table-detail" data-id="a"/);
 assert.match(html,/Auto-arranged seating map/);
});
test('state filter shows only selected status; no hard-coded map',()=>{
 const c=fixture();vm.runInContext("floorFilter='reserved'",c);const html=vm.runInContext('floor()',c);
 assert.equal((html.match(/class="map-table /g)||[]).length,1);
 assert.match(html,/T02/);assert.doesNotMatch(html,/T01/);assert.match(html,/aria-pressed="true"/);
});
test('interactive table details expose state-appropriate actions and do not submit implicitly',()=>{
 const c=fixture();vm.runInContext("openModal=(title,body)=>{globalThis.modal={title,body}};tableDetails('a');",c);
 assert.match(c.modal.body,/type="button" class="primary" data-action="walkin" data-id="a"/);
 assert.match(c.modal.body,/data-action="table-reserve" data-id="a"/);
 vm.runInContext("tableDetails('c')",c);assert.match(c.modal.body,/data-action="complete" data-id="b2"/);assert.doesNotMatch(c.modal.body,/data-action="walkin"/);
 vm.runInContext("tableDetails('b')",c);assert.match(c.modal.body,/data-action="seat" data-id="b1"/);
});
test('selecting Reserve table preselects that table in the original booking form',()=>{
 const c=fixture();vm.runInContext("openModal=(title,body)=>{globalThis.modal={title,body}};reservationForm('new-booking','a');",c);
 assert.match(c.modal.body,/<option value="a" selected>/); assert.equal(c.modal.title,'New reservation');
});
test('service overview retains operational sections and quick actions',()=>{
 const c=fixture();const html=vm.runInContext('serviceOverview()',c);
 assert.match(html,/Live floor/);assert.match(html,/Quick actions/);assert.match(html,/Upcoming reservations/);
 assert.match(html,/Waitlist alerts/);assert.match(html,/data-action="availability"/);
 assert.match(html,/Example &amp; Guest/);
});
