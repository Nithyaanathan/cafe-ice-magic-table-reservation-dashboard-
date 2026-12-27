import http from 'node:http';
import { createHmac, timingSafeEqual, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, dirname, basename } from 'node:path';
import { createDB } from './db.mjs';
import * as D from './domain.mjs';

const root=dirname(fileURLToPath(import.meta.url));
const safeEqual=(a,b)=>{const x=Buffer.from(String(a??'')),y=Buffer.from(String(b??''));return x.length===y.length&&timingSafeEqual(x,y);};
const cfg=()=>({demo:process.env.DEMO_MODE!=='false',host:process.env.HOST||'127.0.0.1',port:Number(process.env.PORT||3000),filename:process.env.SQL_PATH||resolve(root,'data/cafe.sqlite'),url:process.env.DATABASE_URL,staffPassword:process.env.STAFF_PASSWORD,sessionSecret:process.env.SESSION_SECRET,toolKey:process.env.SARVAM_TOOL_KEY});
const files={'/':'index.html','/app.js':'app.js','/style.css':'style.css'};
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8'};
const jsonHeaders={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const send=(res,status,value,headers={})=>{res.writeHead(status,{...jsonHeaders,...headers});res.end(JSON.stringify(value));};
async function body(req){if(!String(req.headers['content-type']||'').startsWith('application/json'))throw new D.Problem(415,'Content-Type must be application/json.');let n=0,parts=[];for await(const c of req){n+=c.length;if(n>32000)throw new D.Problem(413,'Request body too large.');parts.push(c);}try{const b=JSON.parse(Buffer.concat(parts).toString('utf-8'));if(!b||typeof b!=='object'||Array.isArray(b))throw Error();return b;}catch{throw new D.Problem(400,'Invalid JSON body.');}}
export async function createApp(overrides={}){
 const c={...cfg(),...overrides};
 if(c.demo&&!['127.0.0.1','localhost','::1'].includes(c.host))throw Error('Demo mode must stay on localhost. Do not expose demo mode to the internet.');
 if(!c.demo&&(String(c.staffPassword||'').length<12||String(c.sessionSecret||'').length<32||String(c.toolKey||'').length<32))throw Error('Production requires STAFF_PASSWORD (12+ chars), SESSION_SECRET and SARVAM_TOOL_KEY (32+ chars each).');
 if(c.demo){c.staffPassword=c.staffPassword||'demo-staff-local';c.sessionSecret=c.sessionSecret||randomBytes(32).toString('hex');c.toolKey=c.toolKey||'demo-tool-key-local-only';}
 const db=await createDB({filename:c.filename,url:c.url});await D.initialise(db,c.demo);
 const sign=(v)=>createHmac('sha256',c.sessionSecret).update(v).digest('hex');
 const session=()=>{let value=String(Date.now()+8*3600000)+'.'+randomBytes(16).toString('hex');return value+'.'+sign(value);};
 const staff=(req)=>{if(c.demo)return true;let value=String(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('cim_session='))?.slice(12)||'';let p=value.split('.');return p.length===3&&Number(p[0])>Date.now()&&safeEqual(p[2],sign(p[0]+'.'+p[1]));};
 const tool=(req)=>safeEqual(req.headers.authorization,'Bearer '+c.toolKey);
 const cookies=(value,age)=>'cim_session='+value+'; HttpOnly; SameSite=Strict; Path=/; Max-Age='+age+(c.demo?'':'; Secure');
 let attempts=new Map();
 const canAttempt=(req)=>{const k=req.socket.remoteAddress||'local',t=Date.now(),l=(attempts.get(k)||[]).filter(x=>t-x<600000);if(l.length>=10)return false;l.push(t);attempts.set(k,l);return true;};
 const sarvam={
  'check_availability':(d,b)=>D.checkAvailability(d,b),
  'create_booking':(d,b)=>D.book(d,b,'sarvam'),
  'cancel_booking':(d,b)=>D.changeBooking(d,{...b,action:'cancel'},'sarvam'),
  'reschedule_booking':(d,b)=>D.changeBooking(d,{...b,action:'reschedule'},'sarvam'),
  'get_menu':(d,b)=>D.getMenu(d,b),
  'create_order':(d,b)=>D.makeOrder(d,{...b,mode:'takeaway'},'sarvam'),
  'add_waitlist':(d,b)=>D.addWaitlist(d,b,'sarvam')
 };
 const staffActions={
  '/api/staff/tables':(d,b)=>D.saveTable(d,b),
  '/api/staff/menu':(d,b)=>D.saveMenu(d,b),
  '/api/staff/book':(d,b)=>D.book(d,b,'staff'),
  '/api/staff/walk-in':(d,b)=>D.book(d,b,'walk-in'),
  '/api/staff/booking-action':(d,b)=>D.changeBooking(d,b,'staff'),
  '/api/staff/order':(d,b)=>D.makeOrder(d,b,'staff'),
  '/api/staff/order-status':(d,b)=>D.orderStatus(d,b),
  '/api/staff/settings':(d,b)=>D.saveSettings(d,b),
  '/api/staff/check-availability':(d,b)=>D.checkAvailability(d,b,true),
  '/api/staff/bulk-setup':(d,b)=>D.bulkSetup(d,b),
  '/api/staff/waitlist':(d,b)=>D.addWaitlist(d,b,'staff'),
  '/api/staff/waitlist-action':(d,b)=>D.updateWaitlist(d,b)
 };
 const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://localhost');const path=url.pathname;
  try{
   if(req.method==='GET'&&files[path]){
    const f=files[path],ext=f.slice(f.lastIndexOf('.'));
    res.writeHead(200,{'Content-Type':mime[ext],'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'self'"});
    res.end(await readFile(resolve(root,'public',f)));return;
   }
   if(req.method==='GET'&&path==='/api/health')return send(res,200,{ok:true,demo:c.demo,database:db.mode,sarvam_api_ready:true});
   if(req.method==='GET'&&path==='/api/session')return send(res,200,{authenticated:staff(req),demo:c.demo,database:db.mode});
   if(req.method==='POST'&&path==='/api/login'){if(!canAttempt(req))throw new D.Problem(429,'Too many login attempts. Try again later.');const b=await body(req);if(!safeEqual(b.password,c.staffPassword))throw new D.Problem(401,'Invalid password.');return send(res,200,{ok:true},{'Set-Cookie':cookies(session(),28800)});}
   if(req.method==='POST'&&path==='/api/logout'){await body(req);return send(res,200,{ok:true},{'Set-Cookie':cookies('',0)});}
   if(path.startsWith('/api/sarvam/')){
    if(req.method!=='POST')throw new D.Problem(405,'Use POST.');
    if(!tool(req))throw new D.Problem(401,'Invalid tool key.');
    const action=path.split('/').at(-1);if(!Object.hasOwn(sarvam,action))throw new D.Problem(404,'Tool not found.');
    const b=await body(req);
    // Sarvam's dynamic HTTP body fields can serialize Boolean inputs as strings.
    // Normalize only the two exact Boolean literals, after authenticating the tool.
    // The domain layer still requires literal true for consent/confirmation.
    for(const key of ['confirmed','contact_consent','flexible']){
      if(b[key]==='true')b[key]=true;
      else if(b[key]==='false')b[key]=false;
    }
    const value=await db.tx(async d=>{const v=await sarvam[action](d,b);await D.audit(d,"sarvam",action,"success");return v;});
    return send(res,200,{ok:true,...value});
   }
   if(path.startsWith('/api/staff/')){
    if(!staff(req))throw new D.Problem(401,'Staff sign-in required.');
    if(req.method==='GET'&&path==='/api/staff/customers')return send(res,200,{ok:true,customers:await db.tx(D.customerDirectory)});
    if(req.method==='GET'&&path==='/api/staff/reports')return send(res,200,{ok:true,...await db.tx(d=>D.report(d,url.searchParams.get('date')||D.ist().date))});
    if(req.method==='GET'&&path==='/api/staff/activity')return send(res,200,{ok:true,activity:await db.tx(d=>d.all('SELECT * FROM activity_log ORDER BY created_at DESC LIMIT 200'))});
    if(req.method==='GET'&&path==='/api/staff/dashboard'){
      const value=await db.tx(d=>D.dashboard(d,url.searchParams.get('date')||undefined));return send(res,200,{ok:true,...value});
    }
    if(req.method==='POST'&&Object.hasOwn(staffActions,path)){const b=await body(req);const value=await db.tx(async d=>{const v=await staffActions[path](d,b);await D.audit(d,"staff",path.split("/").at(-1),"success");return v;});return send(res,200,{ok:true,...value});}
   }
   send(res,404,{ok:false,error:'Not found'});
  }catch(e){if(e instanceof D.Problem)return send(res,e.status,{ok:false,error:e.message,...e.details});console.error('Request failed:',e.message);return send(res,500,{ok:false,error:'Temporary server error. Contact staff; do not confirm a booking or order.'});}
 });
 server.requestTimeout=15000; server.headersTimeout=10000;
 return {server,db,config:c,close:async()=>{await new Promise((r)=>server.close(r));await db.close();}};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const app=await createApp();app.server.listen(app.config.port,app.config.host,()=>console.log('Café Ice Magic dashboard: http://'+app.config.host+':'+app.config.port+' | '+app.db.mode+' | '+(app.config.demo?'LOCAL DEMO ONLY':'LIVE CONFIGURATION')));
}
