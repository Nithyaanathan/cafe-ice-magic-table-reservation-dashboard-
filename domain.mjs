import { randomUUID } from 'node:crypto';
export class Problem extends Error { constructor(status,message,details={}){super(message);this.status=status;this.details=details;} }
const fail=(message,status=400,details={})=>{throw new Problem(status,message,details)};
export const now=()=>new Date().toISOString();
const timeRe=/^([01]\d|2[0-3]):[0-5]\d$/;
const dateRe=/^\d{4}-\d{2}-\d{2}$/;
const localISO=(date,time)=>{if(!dateRe.test(date)||!timeRe.test(time))fail('Expected date YYYY-MM-DD and time HH:mm (24-hour IST).');const dt=new Date(date+'T'+time+':00+05:30');if(!Number.isFinite(+dt)||ist(dt).date!==date||ist(dt).time!==time)fail('Invalid calendar date/time.');return dt.toISOString();};
export const ist=(d=new Date())=>{const a=new Date(+d+19800000).toISOString();return {date:a.slice(0,10),time:a.slice(11,16)}};
const int=(v,min,max,label)=>{const n=Number(v);if(!Number.isInteger(n)||n<min||n>max)fail(label+' must be '+min+'–'+max+'.');return n;};
const str=(v,label,max=100)=>{if(typeof v!=='string'||!v.trim()||v.trim().length>max)fail(label+' is required (max '+max+' characters).');return v.trim();};
const phone=(v)=>{const p=String(v??'').replace(/[\s()-]/g,'');if(!/^\+?\d{10,15}$/.test(p))fail('Valid phone number is required.');return p;};
const activeStatus=['reserved','seated'];
const id=()=>randomUUID();
const ref=(prefix)=>prefix+'-'+randomUUID().slice(0,8).toUpperCase();
const settings=async d=>(await d.all('SELECT * FROM settings WHERE id=1'))[0];
const confirmed=b=>{if(b.confirmed!==true)fail('Customer confirmation is required before creating or changing a booking/order.');};
const reqid=b=>b.request_id!==undefined?str(b.request_id,'request_id',120):null;
const get=(d,table,id)=>d.all('SELECT * FROM '+table+' WHERE id=?',[id]).then(a=>a[0]);
export async function initialise(db,demo) {
 await db.tx(async d=>{
  if(!await settings(d))await d.run('INSERT INTO settings VALUES (1,?,?,?,?)',['11:00','22:00',90,'Café Ice Magic']);
  if(demo && !(await d.all('SELECT id FROM cafe_tables LIMIT 1')).length){
   for(const [i,cap] of [2,2,4,4,4,6,6,8,2,4].entries())await d.run('INSERT INTO cafe_tables VALUES(?,?,?,1)',[id(),'T'+String(i+1).padStart(2,'0'),cap]);
  }
  if(demo && !(await d.all('SELECT id FROM menu_items LIMIT 1')).length){
   for(const [name,category,price,description] of [['Vanilla Ice Cream','Desserts',9500,'Sample menu item'],['Chocolate Sundae','Desserts',15900,'Sample menu item'],['Cold Coffee','Beverages',12900,'Sample menu item'],['French Fries','Snacks',11900,'Sample menu item']])
    await d.run('INSERT INTO menu_items VALUES(?,?,?,?,1,?)',[id(),name,category,price,description]);
  }
 });
}
async function windowFor(d,b,{walkin=false,allowPast=false}={}){
 const s=await settings(d);let date=b.date,time=b.time;
 if(walkin){const t=ist();date=t.date;time=t.time;}
 const start=localISO(date,time), duration=int(b.duration_minutes??s.duration,15,360,'Duration');
 const end=new Date(+new Date(start)+duration*60000).toISOString(),endLocal=ist(new Date(end));
 if(!allowPast&&+new Date(start)<Date.now()-60000)fail('Requested time is in the past.');
 if(s.opening>=s.closing||time<s.opening||endLocal.date!==date||endLocal.time>s.closing)fail('Outside daily operating hours.',422,{opening:s.opening,closing:s.closing});
 return {date,time,start,end,duration,guests:int(b.guests,1,100,'Guests')};
}
async function available(d,w,exclude=null){
 const tables=await d.all('SELECT * FROM cafe_tables WHERE active=1 AND capacity>=? ORDER BY capacity,label',[w.guests]);
 const rs=await d.all("SELECT * FROM reservations WHERE status IN ('reserved','seated')");
 const cutoff=new Date(Date.now()+30*60000).toISOString();
 const busy=(r)=>{let end=r.end_at;if(r.status==='seated'&&end<now())end=cutoff;return r.start_at<w.end&&end>w.start;};
 return tables.filter(t=>!rs.some(r=>r.table_id===t.id&&r.id!==exclude&&busy(r)));
}
async function slots(d,w){
 const s=await settings(d),out=[];
 for(let i=30;i<=180&&out.length<3;i+=30){
  const st=new Date(+new Date(w.start)+i*60000);let l=ist(st);if(l.date!==w.date||l.time<s.opening||ist(new Date(+st+w.duration*60000)).time>s.closing)continue;
  if(ist(new Date(+st+w.duration*60000)).date!==w.date)continue;
  if((await available(d,{...w,start:st.toISOString(),end:new Date(+st+w.duration*60000).toISOString()})).length)out.push(l.time);
 }
 return out;
}
export async function checkAvailability(d,b,staff=false){const w=await windowFor(d,b);const t=await available(d,w);return {available:t.length>0,date:w.date,time:w.time,duration_minutes:w.duration,guests:w.guests,available_table_count:t.length,alternatives:t.length?[]:await slots(d,w),...(staff?{tables:t.map(x=>({id:x.id,label:x.label,capacity:x.capacity}))}:{})};}
function safeReservation(r){return {booking_id:r.id,status:r.status,date:ist(new Date(r.start_at)).date,time:ist(new Date(r.start_at)).time,end_time:ist(new Date(r.end_at)).time,guests:r.guests};}
export async function book(d,b,source){
 confirmed(b);let request=reqid(b);if(source==='sarvam'&&!request)fail('request_id is required for safe retries.');
 if(request){const old=(await d.all('SELECT * FROM reservations WHERE request_id=?',[request]))[0];if(old)return {...safeReservation(old),duplicate:true};}
 const walkin=source==='walk-in',w=await windowFor(d,b,{walkin}),list=await available(d,w);
 const t=b.table_id?list.find(t=>t.id===b.table_id):list[0];
 if(!t)fail('No suitable table remains available. Offer an alternative.',409,{available:false,alternatives:await slots(d,w)});
 const r={id:ref('CIM'),table_id:t.id,name:str(b.name,'Customer name'),phone:phone(b.phone),guests:w.guests,start_at:w.start,end_at:w.end,status:walkin?'seated':'reserved',source,request_id:request,created_at:now(),updated_at:now()};
 await d.run('INSERT INTO reservations VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',Object.values(r));
 return safeReservation(r);
}
async function authorisedBooking(d,b,source){
 const r=await get(d,'reservations',str(b.booking_id,'Booking ID',40));if(!r)fail('Booking not found.',404);
 if(source==='sarvam'&&phone(b.phone)!==r.phone)fail('Booking ID and phone do not match.',404);
 return r;
}
export async function changeBooking(d,b,source){
 const r=await authorisedBooking(d,b,source);if(source==='sarvam')confirmed(b);
 if(!activeStatus.includes(r.status))fail('Booking is no longer active.',409);
 if(source==='sarvam'&&r.status==='seated')fail('This party is already seated; please contact staff.',409);
 if(b.action==='reschedule'){
  if(r.status==='seated')fail('Seated bookings cannot be rescheduled.',409);
  const w=await windowFor(d,{...b,guests:b.guests??r.guests});const ts=await available(d,w,r.id);const t=b.table_id?ts.find(t=>t.id===b.table_id):ts[0];if(!t)fail('No suitable table available.',409,{alternatives:await slots(d,w)});
  await d.run('UPDATE reservations SET table_id=?,guests=?,start_at=?,end_at=?,updated_at=? WHERE id=?',[t.id,w.guests,w.start,w.end,now(),r.id]);
 }else{
  const actions={cancel:'cancelled',seat:'seated',complete:'completed'};const status=actions[b.action];
  if(!status||source==='sarvam'&&b.action!=='cancel')fail('Action not permitted.');
  if(status==='seated'&&r.status!=='reserved')fail('Only a reserved booking can be seated.');
  if(status==='seated'){
    const busy=(await d.all("SELECT id FROM reservations WHERE table_id=? AND status='seated' AND id<>?",[r.table_id,r.id])).length;
    if(busy)fail('Table is still occupied; seat customer after staff completes the existing visit.',409);
    if(+new Date(r.start_at)>Date.now()+15*60000)fail('Too early to seat this reservation; use a walk-in or reschedule.',409);
    if(+new Date(r.end_at)<=Date.now())fail('Reservation has passed its end time; reschedule first.',409);
  }
  await d.run('UPDATE reservations SET status=?,updated_at=? WHERE id=?',[status,now(),r.id]);
 }
 return safeReservation(await get(d,'reservations',r.id));
}
export async function saveTable(d,b){
 const label=str(b.label,'Table label',30),cap=int(b.capacity,1,100,'Capacity'),active=b.active===false?0:1;
 if((await d.all('SELECT id FROM cafe_tables WHERE label=?',[label])).some(r=>r.id!==b.id))fail('Table label already exists.',409);
 if(b.id){const t=await get(d,'cafe_tables',b.id);if(!t)fail('Table not found.',404);const activeBookings=await d.all("SELECT * FROM reservations WHERE table_id=? AND status IN ('reserved','seated')",[b.id]);if(activeBookings.some(r=>!active||r.guests>cap))fail('Resolve active bookings before changing this table.',409);await d.run('UPDATE cafe_tables SET label=?,capacity=?,active=? WHERE id=?',[label,cap,active,b.id]);return {id:b.id};}
 const t=id();await d.run('INSERT INTO cafe_tables VALUES(?,?,?,?)',[t,label,cap,active]);return {id:t};
}
export async function saveMenu(d,b){
 const n=str(b.name,'Menu item',80),c=str(b.category,'Category',50),p=int(b.price_paise,0,10000000,'Price in paise'),a=b.available===false?0:1,desc=typeof b.description==='string'?b.description.slice(0,250):'';
 if((await d.all('SELECT id FROM menu_items WHERE name=?',[n])).some(r=>r.id!==b.id))fail('Menu item already exists.',409);
 if(b.id){if(!await get(d,'menu_items',b.id))fail('Menu item not found.',404);await d.run('UPDATE menu_items SET name=?,category=?,price_paise=?,available=?,description=? WHERE id=?',[n,c,p,a,desc,b.id]);return {id:b.id};}
 const i=id();await d.run('INSERT INTO menu_items VALUES(?,?,?,?,?,?)',[i,n,c,p,a,desc]);return {id:i};
}
export async function getMenu(d,b={}){const q=String(b.query??'').trim().toLowerCase();const all=await d.all('SELECT * FROM menu_items WHERE available=1 ORDER BY category,name');return {currency:'INR',items:all.filter(m=>!q||[m.name,m.category,m.description].some(s=>s.toLowerCase().includes(q))).map(({id,name,category,price_paise,description})=>({id,name,category,price_paise,price_rupees:price_paise/100,description}))};}
export async function makeOrder(d,b,source){
 confirmed(b);const request=reqid(b);if(source==='sarvam'&&!request)fail('request_id is required for safe retries.');
 if(request){const o=(await d.all('SELECT * FROM orders WHERE request_id=?',[request]))[0];if(o)return {order_id:o.id,status:o.status,total_rupees:o.total_paise/100,duplicate:true};}
 if(!Array.isArray(b.items)||!b.items.length||b.items.length>25)fail('Supply 1–25 menu items.');
 const items=[];let total=0;for(const x of b.items){const m=await get(d,'menu_items',str(x.id,'Menu item ID'));if(!m||!m.available)fail('A requested item is unavailable.',409);const qty=int(x.quantity,1,99,'Quantity');items.push({id:m.id,name:m.name,quantity:qty,unit_price_paise:m.price_paise});total+=qty*m.price_paise;}
 const mode=b.mode??'takeaway';if(!['takeaway','dine-in'].includes(mode))fail('Invalid order mode.');const table=b.table_id??null;if(mode==='dine-in'&&(!table||!(await get(d,'cafe_tables',table))?.active))fail('Select an active table for dine-in.');
 const o=ref('ORD');await d.run('INSERT INTO orders VALUES(?,?,?,?,?,?,?,?,?,?,?)',[o,str(b.name,'Customer name'),phone(b.phone),mode,table,JSON.stringify(items),total,'new',source,request,now()]);return {order_id:o,status:'new',total_rupees:total/100};
}
export async function orderStatus(d,b){const order=await get(d,'orders',str(b.order_id,'Order ID'));if(!order)fail('Order not found.',404);const transitions={new:['preparing','cancelled'],preparing:['ready','cancelled'],ready:['completed','cancelled']};if(!transitions[order.status]?.includes(b.status))fail('Invalid order status transition.',409);await d.run('UPDATE orders SET status=? WHERE id=?',[b.status,order.id]);return {order_id:order.id,status:b.status};}
export async function saveSettings(d,b){const opening=str(b.opening,'Opening time'),closing=str(b.closing,'Closing time');if(!timeRe.test(opening)||!timeRe.test(closing)||opening>=closing)fail('Enter same-day opening and closing times in HH:mm.');await d.run('UPDATE settings SET opening=?,closing=?,duration=?,outlet=? WHERE id=1',[opening,closing,int(b.duration,15,360,'Default duration'),str(b.outlet,'Outlet name',80)]);return {saved:true};}
export async function dashboard(d,date=ist().date){
 if(!dateRe.test(date))fail('Invalid date.');
 const s=await settings(d),tables=await d.all('SELECT * FROM cafe_tables ORDER BY label'),rows=await d.all('SELECT r.*,t.label AS table_label FROM reservations r JOIN cafe_tables t ON r.table_id=t.id ORDER BY r.start_at');
 const bookings=rows.filter(r=>ist(new Date(r.start_at)).date===date||r.status==='seated'), menu=await d.all('SELECT * FROM menu_items ORDER BY category,name'),orders=(await d.all('SELECT * FROM orders ORDER BY created_at DESC')).filter(o=>ist(new Date(o.created_at)).date===date||['new','preparing','ready'].includes(o.status)).map(o=>({...o,items:JSON.parse(o.items_json)}));
 const when=now();
 const floor=tables.map(t=>{const current=rows.find(r=>r.table_id===t.id&&r.status==='seated');const upcoming=rows.find(r=>r.table_id===t.id&&r.status==='reserved'&&r.end_at>when&&ist(new Date(r.start_at)).date===ist().date);return {...t,status:!t.active?'inactive':current?'occupied':upcoming&&upcoming.start_at<=when?'reserved':'available',current:current?{id:current.id,name:current.name,guests:current.guests,end_at:current.end_at}:null,next:upcoming?{id:upcoming.id,time:ist(new Date(upcoming.start_at)).time,guests:upcoming.guests}:null};});
 return {settings:s,tables:floor,bookings,menu,orders,waitlist:await waitlistView(d,date),date,current_date:ist().date,current_time:ist().time};
}

export async function bulkSetup(d,b){
 if(!Array.isArray(b.rows)||!b.rows.length||b.rows.length>100)fail('Provide 1–100 rows.');
 if(!['tables','menu'].includes(b.kind))fail('Choose tables or menu.');
 const seen=new Set();let created=0,updated=0;
 for(const row of b.rows){
   if(!row||typeof row!=='object')fail('Invalid import row.');
   const name=str(row[b.kind==='tables'?'label':'name'],b.kind==='tables'?'Table label':'Menu name',b.kind==='tables'?30:80);
   if(seen.has(name.toLowerCase()))fail('Duplicate entry in import: '+name,409);seen.add(name.toLowerCase());
   const existing=b.kind==='tables'?(await d.all('SELECT * FROM cafe_tables WHERE label=?',[name]))[0]:(await d.all('SELECT * FROM menu_items WHERE name=?',[name]))[0];
   if(b.kind==='tables')await saveTable(d,{...row,id:existing?.id,label:name,active:existing?!!existing.active:true});
   else await saveMenu(d,{...row,id:existing?.id,name,available:existing?!!existing.available:true,description:row.description??existing?.description??''});
   existing?updated++:created++;
 }
 return {created,updated};
}
export async function addWaitlist(d,b,source){
 if(b.contact_consent!==true)fail('Customer consent is required for a staff follow-up.');
 const request=reqid(b);if(source==='sarvam'&&!request)fail('request_id is required for safe retries.');
 if(request){const old=(await d.all('SELECT * FROM waitlist WHERE request_id=?',[request]))[0];if(old)return {waitlist_id:old.id,status:old.status,duplicate:true};}
 const s=await settings(d),flexible=b.flexible===true;
 let w;
 if(flexible){
  const local=ist(),date=b.date??local.date;if(date!==local.date)fail('Flexible waitlist is for today; choose a specific future date/time otherwise.');
  const time=b.time??(local.time<s.opening?s.opening:local.time);
  w=await windowFor(d,{...b,date,time},{allowPast:true});
  if(w.end<=now())fail('Requested time has already passed.');
 }else w=await windowFor(d,b);
 const wid=ref('WAIT');
 await d.run('INSERT INTO waitlist VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',[wid,str(b.name,'Customer name'),phone(b.phone),w.guests,w.start,w.duration,flexible?1:0,'waiting',source,request,null,now()]);
 return {waitlist_id:wid,status:'waiting',message:'Staff can review this request and follow up. No table is reserved and no message has been sent.'};
}
async function waitlistView(d,date){
 const rows=await d.all("SELECT * FROM waitlist ORDER BY created_at");
 const out=[];const current=ist(),s=await settings(d);
 for(const r of rows){
  if(ist(new Date(r.desired_start)).date!==date&& !['waiting','contacted'].includes(r.status))continue;
  let ready=false,next_time=null,expired=false;
  if(['waiting','contacted'].includes(r.status)){
   const desired=ist(new Date(r.desired_start));
   if(r.flexible){
    expired=desired.date<current.date||(desired.date===current.date&&current.time>=s.closing);
    if(!expired&&desired.date===current.date){
      let time=current.time<s.opening?s.opening:current.time;
      if(time<desired.time)time=desired.time;
      try{const w=await windowFor(d,{date:todayDate(),time,guests:r.guests,duration_minutes:r.duration},{allowPast:true});ready=(await available(d,w)).length>0;next_time=time;}catch{ready=false;}
    }
   }else{
     expired=+new Date(r.desired_start)<Date.now()-60000;
     if(!expired){
        try{const w=await windowFor(d,{date:desired.date,time:desired.time,guests:r.guests,duration_minutes:r.duration});ready=(await available(d,w)).length>0;next_time=desired.time;}catch{ready=false;}
     }
   }
  }
  out.push({...r,ready,expired,next_time});
 }
 return out;
}
const todayDate=()=>ist().date;
export async function updateWaitlist(d,b){
 const r=await get(d,'waitlist',str(b.waitlist_id,'Waitlist ID',40));if(!r)fail('Waitlist entry not found.',404);
 if(!['waiting','contacted'].includes(r.status))fail('Waitlist entry is already closed.',409);
 if(b.action==='contacted'||b.action==='closed'){
  await d.run('UPDATE waitlist SET status=? WHERE id=?',[b.action,r.id]);return {waitlist_id:r.id,status:b.action};
 }
 if(b.action==='book'){
  confirmed(b);
  const result=await book(d,{date:b.date,time:b.time,guests:r.guests,duration_minutes:r.duration,name:r.name,phone:r.phone,confirmed:true,request_id:'waitlist-booking-'+r.id,table_id:b.table_id},'staff');
  await d.run("UPDATE waitlist SET status='booked',booking_id=? WHERE id=?",[result.booking_id,r.id]);return {waitlist_id:r.id,status:'booked',booking_id:result.booking_id};
 }
 fail('Unknown waitlist action.');
}

export async function customerDirectory(d){
 const map=new Map();
 for(const [kind,sql] of [['reservations','SELECT id,name,phone,status,source,start_at,created_at FROM reservations'],['orders','SELECT id,name,phone,status,source,total_paise,created_at FROM orders'],['waitlist','SELECT id,name,phone,status,source,created_at FROM waitlist']]){
 for(const r of await d.all(sql)){
 const key=r.phone.replace(/^\+91(?=\d{10}$)/,'').replace(/^91(?=\d{10}$)/,'');
 if(!map.has(key))map.set(key,{phone:key,name:r.name,last_activity:r.created_at,reservations:[],orders:[],waitlist:[]});
 const c=map.get(key);if(r.created_at>c.last_activity){c.last_activity=r.created_at;c.name=r.name;}c[kind].push(r);
 }}
 return [...map.values()].map(c=>({...c,visits:c.reservations.filter(r=>r.status==='completed').length,last_visit:c.reservations.filter(r=>r.status==='completed').map(r=>r.start_at).sort().at(-1)||null})).sort((a,b)=>b.last_activity.localeCompare(a.last_activity));
}
export async function report(d,date){
 if(!dateRe.test(date))fail('Invalid date.');
 const month=date.slice(0,7),r=await d.all('SELECT * FROM reservations'),o=await d.all('SELECT * FROM orders');
 const summarize=(prefix)=>{const bookings=r.filter(x=>ist(new Date(x.start_at)).date.startsWith(prefix)),orders=o.filter(x=>ist(new Date(x.created_at)).date.startsWith(prefix));const hours={};for(const b of bookings.filter(x=>x.status!=='cancelled')){const h=ist(new Date(b.start_at)).time.slice(0,2);hours[h]=(hours[h]||0)+1;}return {bookings:bookings.length,cancelled:bookings.filter(x=>x.status==='cancelled').length,completed:bookings.filter(x=>x.status==='completed').length,completed_order_value:orders.filter(x=>x.status==='completed').reduce((a,x)=>a+x.total_paise,0),hours};};
 return {daily:summarize(date),monthly:summarize(month)};
}
export async function audit(d,source,action,outcome){await d.run('INSERT INTO activity_log VALUES(?,?,?,?,?)',[id(),source,action,outcome,now()]);}
