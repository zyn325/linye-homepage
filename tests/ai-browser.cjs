const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const { immediateWinningMoves } = require('../src/game/ai.ts');
const origin = process.env.TEST_ORIGIN || 'http://localhost:5173';
const moves = [[2,9,'/','red'],[3,9,'\\','blue'],[3,11,'/','red'],[3,10,'/','blue'],[11,10,'\\','red'],[4,10,'/','blue']].map(([x,y,orientation,side])=>({x,y,orientation,side}));
(async()=>{
 const browser=await chromium.launch({headless:true});const errors=[];
 const page=await browser.newPage({viewport:{width:1365,height:1000}});page.on('pageerror',e=>errors.push(e.message));
 await page.goto(origin);await page.evaluate(moves=>localStorage.setItem('lightpath-ai',JSON.stringify({state:{moves,turn:'red',outcome:null},human:'blue',difficulty:'standard',nickname:'回归检查'})),moves);
 await page.reload();await page.locator('.resume').click();
 await page.waitForFunction(()=>document.querySelector('#history-count').textContent==='7',null,{timeout:30000});
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('lightpath-ai')));
 assert.equal(immediateWinningMoves(saved.state.moves,'blue').length,0);
 await page.screenshot({path:'/tmp/lightpath-screenshots/ai-defended.png',fullPage:true});
 await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await page.screenshot({path:'/tmp/lightpath-screenshots/ai-defended-mobile.png',fullPage:true});
 assert.deepEqual(errors,[]);await browser.close();console.log('人机浏览器回归通过：恢复截图局面、后台思考、避免一步败着、手机布局、无页面错误。');
})().catch(error=>{console.error(error);process.exit(1)});
