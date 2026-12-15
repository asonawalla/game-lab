import fs from 'node:fs';
import {createRequire} from 'node:module';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
const {chromium}=createRequire(import.meta.url)(process.argv.slice(2).find(a=>!a.startsWith('--'))||'playwright-core');
const dir='build/';
fs.mkdirSync(dir,{recursive:true});
const stamp=Date.now();
const preview=process.argv.includes('--preview');
const read=file=>fs.readFileSync(file,'utf8');
const filmSource=read('tools/drive.js')+'\n'+read('tools/film.js');
const html=read('index.html').replace('  playUI(s);','').replace("    if(mode==='win')fade(smooth(0,.5,age),()=>scoreScreen(run,t));",'')
.replace(/\ndisplay\.imageSmoothingEnabled=false;[\s\S]*?\}\)\(\);/,()=>'\n'+filmSource+'\n})();');
const browser=await chromium.launch({headless:true,channel:'chrome',args:['--mute-audio']});
let encoder;
try{
  const page=await browser.newPage({viewport:{width:576,height:324}});
  await page.route('**/*',route=>route.abort());
  page.on('pageerror',err=>console.log(err));
  await page.setContent(html);
  if(!preview){
    const args=['-hide_banner','-nostdin','-loglevel','warning','-y','-f','image2pipe','-c:v','png','-framerate','60','-i','pipe:0','-vf','scale=1728:972:flags=bicubic:out_color_matrix=bt709,format=yuv420p','-an','-c:v','libx264','-preset','medium','-crf','16','-threads','6','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',dir+'film-silent.mp4'];
    encoder=spawn('ffmpeg',args,{stdio:['pipe','ignore','inherit']});
    encoder.done=once(encoder,'exit');
  }
  let done=false;
  while(!done){
    const data=await page.evaluate(flag=>window.framesForFilm(flag?600:30,flag),preview);
    if(data.frames%600===0||data.done)console.log('Frame',data.frames,data.mode,'lights',data.count,'rendered in',((Date.now()-stamp)/1000).toFixed(1),'s');
    for(const [n,png] of data.list){
      const buf=Buffer.from(png,'base64');
      if(n%120===0)fs.writeFileSync(dir+'still'+String(n).padStart(4,'0')+'.png',buf);
      if(!preview&&!encoder.stdin.write(buf))await once(encoder.stdin,'drain');
    }
    done=data.done;
    if(done&&(data.mode!=='win'||data.count!==115))throw Error('did not capture complete run');
    if(data.frames>95*60)throw Error('export timed out');
  }
  if(encoder)encoder.stdin.end();
  const {pk,rms,n,pieces,history}=await page.evaluate(()=>window.filmAudio());
  fs.writeFileSync(dir+'film.pcm',Buffer.concat(pieces.map(x=>Buffer.from(x,'base64'))));
  fs.writeFileSync(dir+'timings.json',JSON.stringify(history));
  console.log('Audio',n,'samples. Peak',pk,'RMS',rms);
  if(encoder){
    const [code]=await encoder.done;
    if(code)throw Error('encoder exit code '+code);
    execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-i',dir+'film-silent.mp4','-f','s16le','-ar','48000','-ac','2','-i',dir+'film.pcm','-map','0:v','-map','1:a','-c:v','copy','-c:a','aac','-b:a','192k','-movflags','+faststart','-metadata','title=Sunthief',dir+'Sunthief.mp4']);
  }
}finally{
  if(encoder&&!encoder.stdin.writableEnded)encoder.stdin.end();
  await browser.close();
}
