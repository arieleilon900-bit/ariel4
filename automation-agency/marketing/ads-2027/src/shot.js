const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1200,height:2000}});
await p.goto('file://'+process.cwd()+'/ads.html');await p.waitForTimeout(2500);
const names={ad01:'01 - לילה',ad02:'02 - אינסטלטור',ad03:'03 - קליניקה',ad04:'04 - שיחה שלא נענתה',ad05:'05 - יומן ריק',ad06:'06 - בית קפה',ad07:'07 - צ׳אט',ad08:'08 - מחשבון',ad09:'09 - בדיקה חינם',ad10:'10 - בלי ועם',ad11:'11 - ערבות',ad12:'12 - עסק אחד בעיר',st01:'סטורי 1 - קליניקה',st02:'סטורי 2 - לילה'};
for(const [id,n] of Object.entries(names)){await p.locator('#'+id).screenshot({path:'../'+n+'.png'});}
await b.close()})()
