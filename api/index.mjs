import { createApp } from '../server.mjs';

let appPromise;
function getApp() {
  if (!appPromise) {
    if (!process.env.DATABASE_URL) {
      throw new Error('DATABASE_URL is required on Vercel.');
    }
    appPromise = createApp({ demo: false }).catch(error => {
      appPromise = undefined;
      throw error;
    });
  }
  return appPromise;
}

export function createHandler(loadApp) {
 return async function handler(req, res) {
  try {
    const url = new URL(req.url, 'http://localhost');
    // The rewrite passes the original API path in the route parameter.
    const route = url.searchParams.get('route');
    if (route !== null) {
      url.searchParams.delete('route');
      url.pathname = '/api/' + route.split('/').filter(Boolean).join('/');
      req.url = url.pathname + url.search;
    }
    const app = await loadApp();
    await new Promise((resolve, reject) => {
      res.once('finish', resolve);
      res.once('close', resolve);
      try { app.server.emit('request', req, res); } catch (error) { reject(error); }
    });
  } catch (error) {
    console.error('API initialization failed:', error.message);
    if (!res.headersSent) {
      res.writeHead(503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ ok: false, error: 'Server configuration unavailable. Check Vercel environment variables and logs.' }));
    }
  }
}

}

export default createHandler(getApp);
