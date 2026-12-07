const {chromium}=require('playwright');const fs=require('fs');const {execSync}=require('child_process');
(async()=>{const b=await chromium.launch();
for(const [v,dur,name] of [['1',15,'V1 - סרטון צ׳אט'],['2',13,'V2 - סרטון 47 הודעות']]){
 const dir='/tmp/claude-0/-home-user-ariel4/766368e4-aef9-5d0e-8413-f7a50b8b33f0/scratchpad/fr'+v;fs.rmSync(dir,{recursive:true,force:true});fs.mkdirSync(dir,{recursive:true});
 const p=await b.newPage({viewport:{width:1080,height:1920}});await p.goto('file://'+process.cwd()+'/video.html?v='+v);await p.waitForTimeout(2500);
 const N=dur*30;for(let i=0;i<N;i++){await p.evaluate(t=>window.render(t),i/30);await p.screenshot({path:`${dir}/f${String(i).padStart(4,'0')}.jpg`,type:'jpeg',quality:88});}
 if(v==='1'){await p.evaluate(()=>window.render(5.5));await p.screenshot({path:dir+'/../vprev1.jpg',type:'jpeg'});await p.evaluate(()=>window.render(9.9));await p.screenshot({path:dir+'/../vprev2.jpg',type:'jpeg'});}
 else {await p.evaluate(()=>window.render(4.3));await p.screenshot({path:dir+'/../vprev3.jpg',type:'jpeg'});await p.evaluate(()=>window.render(8.6));await p.screenshot({path:dir+'/../vprev4.jpg',type:'jpeg'});}
 execSync(`ffmpeg -y -loglevel error -framerate 30 -i ${dir}/f%04d.jpg -c:v libx264 -pix_fmt yuv420p -crf 20 -movflags +faststart "../${name}.mp4"`);await p.close();}
await b.close()})()
