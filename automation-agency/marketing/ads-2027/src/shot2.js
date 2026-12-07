const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1200,height:1200}});
await p.goto('file://'+process.cwd()+'/ads2.html');await p.waitForTimeout(3000);
const n={a13:'13 - תפסיק לענות',a14:'14 - אל תקרא',a15:'15 - 47 הודעות',a16:'16 - בלי ועם תמונה',a17:'17 - הרשימה',a18:'18 - הטלפון בבוקר'};
for(const [id,f] of Object.entries(n)) await p.locator('#'+id).screenshot({path:'../'+f+'.png'});await b.close()})()
