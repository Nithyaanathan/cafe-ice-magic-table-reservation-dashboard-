import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../server.mjs';
import { createHandler } from '../api/index.mjs';

test('Vercel adapter restores API paths and preserves query and authentication', async () => {
  const app = await createApp({demo:false, filename:':memory:', url:undefined,
    staffPassword:'test-password-123', sessionSecret:'s'.repeat(32), toolKey:'t'.repeat(32)});
  const server=http.createServer(createHandler(async()=>app));
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  try {
    const health=await fetch(base+'/api/index?route=health');
    assert.equal(health.status,200);
    assert.equal((await health.json()).demo,false);
    const denied=await fetch(base+'/api/index?route=staff/dashboard&date=2026-12-25');
    assert.equal(denied.status,401);
    const login=await fetch(base+'/api/index?route=login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({password:'test-password-123'})});
    assert.equal(login.status,200);
    const cookie=login.headers.get('set-cookie').split(';')[0];
    const dashboard=await fetch(base+'/api/index?route=staff/dashboard&date=2026-12-25',{headers:{cookie}});
    assert.equal(dashboard.status,200);
    assert.equal((await dashboard.json()).date,'2026-12-25');
  } finally {
    await new Promise(resolve=>server.close(resolve));
    await app.close();
  }
});
