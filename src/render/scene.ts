import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { fitRiderPoses } from './rider-contact'
import { createSubject, type PersonFrame } from './subject'

export interface SceneFrame {
  tick:number; cabinY:number; floor:number; people:readonly PersonFrame[]; events:readonly string[]
  panels:readonly {x:number;y:number;z:number;tilt:number;broken:boolean}[]
}
function texture(w:number,h:number,paint:(c:CanvasRenderingContext2D)=>void) {
  const canvas=document.createElement('canvas'); canvas.width=w;canvas.height=h
  const c=canvas.getContext('2d')!
  paint(c)
  const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace
  return tex
}
const plane=(t:T.Texture,w:number,h:number)=>{
  const m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:t,transparent:true,depthWrite:false}))
  return m
}
function sign() {
  return texture(512,256,c=>{
    c.fillStyle='#d5cdc0';c.fillRect(0,0,512,256);c.fillStyle='#262f2e';c.fillRect(0,0,16,256)
    c.font='bold 24px sans-serif';c.fillText('研究用昇降機',38,50)
    c.font='bold 82px sans-serif';c.fillText('LIFT 01',33,139)
    c.fillRect(35,156,438,3);c.font='bold 21px monospace';c.fillText('TEST CHAMBER     E–01',37,198)
    c.font='15px monospace';c.fillText('MAX.  03 PERSONS              450 KG',37,231)
  })
}
function gauge() {
  return texture(88,768,c=>{
    c.fillStyle='#c5d5cd';c.font='bold 17px monospace'
    for(let i=0;i<41;i++){
      const y=747-i*17.8;c.fillRect(0,y,i%5===0?32:11,i%5===0?3:1)
      if(i%5===0)c.fillText((i*.05).toFixed(2),36,y+4)
    }
  })
}
function studioReflection(){
  const t=texture(256,128,c=>{
    const g=c.createLinearGradient(0,0,0,128)
    g.addColorStop(0,'#cedade');g.addColorStop(.42,'#719297');g.addColorStop(.54,'#333d41');g.addColorStop(1,'#54473f')
    c.fillStyle=g;c.fillRect(0,0,256,128)
    c.fillStyle='#fff2d7';c.fillRect(33,18,56,29);c.fillStyle='#daedee';c.fillRect(169,21,21,55)
  })
  t.mapping=T.EquirectangularReflectionMapping
  return t
}
function makeDisplay() {
  const map=texture(320,112,()=>{})
  const c=(map.image as HTMLCanvasElement).getContext('2d')!
  let last=-1
  return {mesh:plane(map,.448,.157),change(n:number){
    if(last===n)return
    last=n;c.fillStyle='#101c1b';c.fillRect(0,0,320,112);c.fillStyle='#efbb6b'
    c.font='bold 69px monospace';c.textAlign='right';c.fillText(String(n).padStart(2,'0'),203,79)
    c.textAlign='left';c.font='bold 31px monospace';c.fillText('F',211,78)
    c.fillStyle='#777e6f';c.fillRect(44,95,232,2);map.needsUpdate=true
  }}
}
export async function createScene(canvas:HTMLCanvasElement){
  const loader=new GLTFLoader()
  const base=import.meta.env.BASE_URL+'models/'
  const [body,compact,cabinFile,roofFile]=await Promise.all(['subject','subject-low','cabin','roof'].map(n=>loader.loadAsync(base+n+'.glb')))
  const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'})
  renderer.outputColorSpace=T.SRGBColorSpace
  renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12
  const scene=new T.Scene();scene.background=new T.Color('#172326');scene.fog=new T.FogExp2(0x172326,.072)
  const env=studioReflection();scene.environment=env;scene.environmentIntensity=.78
  const cam=new T.PerspectiveCamera(39,1,.025,100)
  scene.add(cabinFile.scene)
  const display=makeDisplay();display.mesh.position.set(0,1.985,-.912);scene.add(display.mesh)
  const label=plane(sign(),.425,.214);label.position.set(-.669,1.605,-.963);scene.add(label)
  const ruler=plane(gauge(),.164,1.88);ruler.position.set(.802,1.111,-.962);scene.add(ruler)
  const roofs=Array.from({length:3},()=>{const roof=roofFile.scene.clone();scene.add(roof);return roof})
  const subjects=[0,1,2].map(i=>{const s=createSubject(i===0?body.scene:compact.scene,i);scene.add(s.root);return s})
  const lowHero=createSubject(compact.scene,0);scene.add(lowHero.root)
  const shade=texture(64,64,c=>{
    const g=c.createRadialGradient(32,32,0,32,32,32)
    g.addColorStop(0,'rgba(8,13,14,.78)');g.addColorStop(.6,'rgba(8,13,14,.34)');g.addColorStop(1,'rgba(8,13,14,0)')
    c.fillStyle=g;c.fillRect(0,0,64,64)
  })
  const shadows=subjects.map(()=>{const m=plane(shade,.86,.63);m.rotation.x=-Math.PI/2;scene.add(m);return m})
  const wallShadows=subjects.map(()=>{
    const mesh=plane(shade,.80,1.76);mesh.material.opacity=.19;scene.add(mesh);return mesh
  })
  scene.add(new T.HemisphereLight(0xd6e7ed,0x847461,1.48))
  const light=new T.DirectionalLight(0xffe2bb,2.55);light.position.set(-2,3.5,2);scene.add(light)
  const rim=new T.DirectionalLight(0xd1f6ff,2);rim.position.set(2,2,-1);scene.add(rim)
  const shaft=new T.Group();scene.add(shaft)
  const steel=new T.MeshStandardMaterial({color:0x38464b,roughness:.75,metalness:.3})
  const unit=new T.BoxGeometry(1,1,1)
  const beams=new T.InstancedMesh(unit,steel,4*15)
  const matrix=new T.Object3D();let i=0
  for(let f=-7;f<=7;f++){
    for(const x of [-1.55,1.55]){
      matrix.position.set(x,3*f,-1.50);matrix.scale.set(.095,3.01,.105);matrix.updateMatrix();beams.setMatrixAt(i++,matrix.matrix)
      matrix.position.set(x,3*f+.42,-.14);matrix.scale.set(.091,.065,2.90);matrix.updateMatrix();beams.setMatrixAt(i++,matrix.matrix)
    }
  }
  shaft.add(beams)
  let previousSize='',disposed=false
  return {draw(frame:SceneFrame,quality:'low'|'standard',camera:number){
    if(disposed)return
    const w=Math.max(1,canvas.clientWidth),h=Math.max(1,canvas.clientHeight)
    const dpr=Math.min(window.devicePixelRatio||1,quality==='low'?1:1.65,Math.sqrt((quality==='low'?360000:900000)/(w*h)))
    const size=w+'x'+h+'@'+dpr
    if(size!==previousSize){previousSize=size;renderer.setPixelRatio(dpr);renderer.setSize(w,h,false);cam.aspect=w/h}
    display.change(frame.floor)
    const hero=frame.people[0],alt=hero?hero.y-frame.cabinY:0
    frame.panels.forEach((p,i)=>{if(roofs[i]){roofs[i].position.set(p.x,p.y-frame.cabinY+.021,p.z);roofs[i].rotation.z=p.tilt;roofs[i].visible=p.broken || (camera!==6 && !(camera===2 && alt>.74) && !(alt>1.02 && alt<2.45))}})
    lowHero.root.visible=false;subjects[0].root.visible=false
    const active:Parameters<typeof fitRiderPoses>[0][number][]=[]
    subjects.forEach((standard,i)=>{
      const s=i===0 && quality==='low'?lowHero:standard
      const p=frame.people[i];s.root.visible=!!p;shadows[i].visible=!!p;wallShadows[i].visible=!!p
      if(p){s.draw(p,frame.cabinY,frame.tick);active.push({hull:s.hull,gripping:p.pose==='brace'});const rise=Math.max(0,p.y-frame.cabinY)
        wallShadows[i].position.set(p.x+.075,.91+rise,-.965);shadows[i].position.set(p.x,.009,p.z);shadows[i].material.opacity=Math.max(0,.78-rise*.55)}
    })
    fitRiderPoses(active)
    active.forEach(({hull},i)=>{shadows[i].position.z=hull.root.position.z})
    shaft.position.y=-(frame.cabinY%3)+Math.floor(Math.max(0,alt)/3)*3
    const aspect=cam.aspect
    const overviewDistance=Math.max(3.38,2.73/Math.max(aspect,.1))
    if(alt>1.02){
      cam.fov=42;cam.position.set(2.26,alt+1.48,Math.max(3.30,2.7/aspect));cam.lookAt(hero.x*.72,alt+.91,hero.z)
    }else if(camera===6){
      cam.fov=36;cam.position.set(1.32,4.03,1.24);cam.lookAt(0,.80,-.29)
    }else if(camera===3||camera===4){
      // Orthogonal close-ups used by the asset review fixture.
      const x=hero?.x??0,z=hero?.z??-.42
      cam.fov=26;cam.position.set(x+(camera===4?1.08:0),1.61+alt,z+(camera===4?.04:1.12))
      cam.lookAt(x,1.58+alt,z+.045)
    }else if(camera===5){
      cam.fov=30;cam.position.set(.78,1.32,-.16);cam.lookAt(.23,.995,-.79)
    }else if(camera===2){
      cam.fov=32;cam.position.set(.59,1.68+alt,.88);cam.lookAt(hero?.x??0,1.54+alt,(hero?.z??-.42)+.065)
    }else if(camera===1){
      cam.fov=37;cam.position.set(1.93,1.43,Math.max(2.69,2.2/aspect));cam.lookAt(.04,1.06+alt*.55,-.30)
    }else{
      cam.fov=39;cam.position.set(-1.09,1.48,overviewDistance-.44);cam.lookAt(0,1.15+alt*.44,-.23)
    }
    cam.updateProjectionMatrix();renderer.render(scene,cam)
  },metrics(){
    return {width:canvas.width,height:canvas.height,calls:renderer.info.render.calls,triangles:renderer.info.render.triangles}
  },dispose(){
    disposed=true
    const geometries=new Set<T.BufferGeometry>(),materials=new Set<T.Material>(),maps=new Set<T.Texture>()
    scene.traverse(o=>{if(o instanceof T.Mesh){geometries.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material]){
      materials.add(m);if('map' in m&&m.map instanceof T.Texture)maps.add(m.map)
    }}})
    for(const s of [...subjects,lowHero])s.dispose()
    geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());maps.forEach(t=>t.dispose());env.dispose();renderer.dispose()
  }}
}
