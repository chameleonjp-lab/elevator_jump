import {webkit} from '@playwright/test'
import {createServer} from 'vite'
import {writeFile} from 'node:fs/promises'
const output=new URL('../../docs/validation/model-views/',import.meta.url).pathname
const server=await createServer({configFile:false,root:new URL('../../',import.meta.url).pathname,server:{host:'127.0.0.1',port:0,hmr:false,watch:null},logLevel:'error'})
await server.listen()
const browser=await webkit.launch()
try{
  const page=await browser.newPage({viewport:{width:402,height:360},deviceScaleFactor:3,isMobile:true})
  page.on('pageerror',console.error)
  await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/tests/assets/review.html')
  await page.waitForFunction(()=>!!window.show)
  const results=[]
  for(const quality of ['low','standard']){
    for(const count of [1,3]){
      results.push(await page.evaluate(async([quality,count])=>{
        const values=[]
        for(let i=0;i<=12;i++){
          await new Promise(requestAnimationFrame)
          const from=performance.now()
          const stats=window.show('brace',1,i,quality,count)
          const gl=document.querySelector('canvas').getContext('webgl2')
          gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4))
          if(i)values.push(performance.now()-from)
          if(i===12){
            values.sort((a,b)=>a-b)
            return {quality,count,...stats,medianMs:(values[5]+values[6])/2,p95Ms:values[11],renderer:gl.getParameter(gl.RENDERER)}
          }
        }
      },[quality,count]))
    }
  }
  await page.screenshot({path:output+'webkit.jpg',quality:83})
  await writeFile(output+'webkit-measurements.json',JSON.stringify({browser:browser.version(),platform:'Linux, software rendering',viewport:[402,360],devicePixelRatio:3,samples:12,results},null,2)+'\n')
}finally{await browser.close();await server.close()}
