// Optional browser smoke test. Requires playwright and Chromium.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
(async () => {
 const {createApp}=await import('../server.mjs');
 const app=await createApp({demo:true,host:'127.0.0.1',filename:':memory:',url:undefined});
 await new Promise(r=>app.server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+app.server.address().port;
 let browser;
 try{
 browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
 const p=await browser.newPage({viewport:{width:1440,height:960}});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto(base);await p.getByText('Live floor',{exact:true}).waitFor();
 await p.screenshot({path:'../ice-magic-dashboard-preview.png',fullPage:true});
 assert.equal(await p.locator('.map-table').count(),10);
 const tomorrow=new Date(Date.now()+86400000+19800000).toISOString().slice(0,10);
 await p.locator('#date').fill(tomorrow);
 await p.getByRole('button',{name:'+ New reservation',exact:true}).click();
 const modal=p.locator('#modal');await modal.getByLabel('Customer name').fill('Test guest');await modal.getByLabel('Phone number').fill('0000000000');await modal.getByLabel('Reservation date').fill(tomorrow);await modal.getByLabel('Start time (IST)').fill('19:00');await modal.getByLabel('Guests').fill('4');await modal.getByLabel('Customer has confirmed the booking.').check();
 await modal.getByRole('button',{name:'Confirm booking'}).click();await p.locator('.data-table').getByText('Test guest',{exact:true}).waitFor();assert.equal(await p.locator('.data-table').getByText('reserved',{exact:true}).count(),1);
 await p.getByRole('button',{name:'Cancel',exact:true}).click();await modal.getByRole('button',{name:'Confirm',exact:true}).click();await p.locator('.data-table').getByText('cancelled',{exact:true}).waitFor();
 await p.getByRole('button',{name:'Menu',exact:false}).first().click();
 await p.getByText('Menu catalogue').waitFor();await p.getByRole('button',{name:'+ Add item'}).click();
 await modal.getByLabel('Item name').fill('Test mocktail');await modal.getByLabel('Category').fill('Drinks');await modal.getByLabel('Price (₹)').fill('149');await modal.getByRole('button',{name:'Save',exact:true}).click();await p.getByText('Test mocktail',{exact:true}).waitFor();
 await p.getByRole('button',{name:'Orders',exact:false}).first().click();
 await p.getByRole('button',{name:'+ Add order'}).click();await modal.getByLabel('Customer name').fill('Test order');await modal.getByLabel('Phone',{exact:true}).fill('0000000000');await modal.getByRole('spinbutton',{name:'Quantity of Test mocktail'}).fill('2');await modal.getByLabel('Customer approved items and prices').check();await modal.getByRole('button',{name:'Place order'}).click();await p.getByText('Test order',{exact:true}).waitFor();
 assert.ok(await p.getByText('₹298.00',{exact:true}).isVisible());
 await p.setViewportSize({width:390,height:844});await p.getByRole('button',{name:'Floor plan',exact:false}).first().click();await p.getByText('Live floor',{exact:true}).waitFor();await p.screenshot({path:'../ice-magic-mobile-preview.png',fullPage:true});
 assert.equal(errors.length,0,errors.join('\n')); console.log('Browser flow passed: dashboard → reservation → cancel → menu item → order → responsive view.');
 } finally{if(browser)await browser.close();await app.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
