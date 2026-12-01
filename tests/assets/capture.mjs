import {createServer} from 'vite'
import {chromium} from '@playwright/test'
import {mkdir,writeFile,mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {execFileSync} from 'node:child_process'
const output=new URL('../../docs/validation/model-views/',import.meta.url).pathname
await mkdir(output,{recursive:true})
const server=await createServer({configFile:false,root:new URL('../../',import.meta.url).pathname,server:{host:'127.0.0.1',port:0,hmr:false,watch:null},logLevel:'error'})
await server.listen()
const port=server.httpServer.address().port
const browser=await chromium.launch({args:['--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader','--no-sandbox']})
try{
  const page=await browser.newPage({viewport:{width:768,height:576},deviceScaleFactor:1})
  page.on('pageerror',console.error)
  await page.goto('http://127.0.0.1:'+port+'/tests/assets/review.html')
  await page.waitForFunction(()=>typeof window.show==='function')
  for(const [name,pose,camera] of [['cabin','stand',0],['above','stand',6],['oblique','brace',1],['face','brace',2],['front','stand',3],['profile','stand',4],['grip','brace',5],['escape','escape',0],['crouch','crouch',1],['jump','jump',1],['impact','impact',1],['relief','relief',2]]){
    await page.evaluate(([p,c])=>window.show(p,c),[pose,camera])
    await page.screenshot({path:output+name+'.jpg',type:'jpeg',quality:86})
  }
  for(const [label,damage] of [['healthy',0],['injured',90]]){
    await page.evaluate(n=>window.showInjury(n),damage)
    await page.screenshot({path:output+label+'.jpg',quality:86})
  }
  const files=await mkdtemp(tmpdir()+'/elevator-motion-')
  try{
    // Capture actual skinned frames in the test browser, then encode a compact clip.
    for(let i=0;i<72;i++){
      if(i<24){
        const amount=.1+.88*Math.sin(i/23*Math.PI)
        await page.evaluate(([i,amount])=>window.show('crouch',1,i*4,'standard',1,amount),[i,amount])
      }else{
        await page.evaluate(t=>window.showCrowd(t),(i-24)/47)
      }
      await page.screenshot({path:files+'/'+String(i).padStart(3,'0')+'.jpg',type:'jpeg',quality:80})
    }
    execFileSync('ffmpeg',['-loglevel','error','-y','-framerate','12','-i',files+'/%03d.jpg','-c:v','libx264','-pix_fmt','yuv420p','-movflags','+faststart',output+'gestures.mp4'])
  }finally{await rm(files,{recursive:true,force:true})}
  await writeFile(output+'contacts.json',JSON.stringify(await page.evaluate(()=>window.contacts()),null,2)+'\n')
  const visibility=await page.evaluate(async ()=>(await import('/tests/assets/rail-visibility.ts')).measureRailVisibility())
  await writeFile(output+'rail-visibility.json',JSON.stringify(visibility,null,2)+'\n')
  await writeFile(output+'rider-contacts.json',JSON.stringify(await page.evaluate(()=>window.crowd()),null,2)+'\n')
  await page.setViewportSize({width:402,height:360})
  const results=[]
  for(const quality of ['low','standard']){
    for(const count of [1,3]){
      const sample=await page.evaluate(async([quality,count])=>{
        const values=[]
        for(let i=0;i<31;i++){
          await new Promise(requestAnimationFrame)
          const from=performance.now()
          const stats=window.show('stand',0,i,quality,count)
          // readPixels waits for the GPU; this is an end-to-end software-renderer probe.
          const gl=document.querySelector('canvas').getContext('webgl2')
          gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4))
          if(i)values.push(performance.now()-from)
          if(i===30){values.sort((a,b)=>a-b);return {quality,count,...stats,medianMs:values[14],p95Ms:values[28]}}
        }
      },[quality,count])
      results.push(sample)
    }
  }
  await writeFile(output+'browser-measurements.json',JSON.stringify({browser:browser.version(),softwareRenderer:'ANGLE SwiftShader',viewport:[402,360],devicePixelRatio:1,samples:30,results},null,2)+'\n')
}finally{await browser.close();await server.close()}
