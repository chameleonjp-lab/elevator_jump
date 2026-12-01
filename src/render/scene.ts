import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { normalPower } from '../game/cabin-power'
import { createFloorSigns } from './floor-signs'
import { fitRiderPoses } from './rider-contact'
import { createSubject, type PersonFrame } from './subject'

export interface SceneFrame {
  tick:number; motionTick?:number; stopTick?:number; cabinY:number; floor:number; people:readonly PersonFrame[]; events:readonly string[]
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
  let last:number|null=-1
  return {mesh:plane(map,.448,.157),change(n:number|null){
    if(last===n)return
    last=n;c.fillStyle='#101c1b';c.fillRect(0,0,320,112);map.needsUpdate=true
    if(n===null)return
    c.fillStyle='#efbb6b'
    c.font='bold 69px monospace';c.textAlign='right';c.fillText(String(n).padStart(2,'0'),203,79)
    c.textAlign='left';c.font='bold 31px monospace';c.fillText('F',211,78)
    c.fillStyle='#777e6f';c.fillRect(44,95,232,2)
  }}
}
function overviewDistance(aspect:number) {
  return Math.max(3.38, 2.73 / Math.max(aspect, .1))
}
export function placeCabinCamera(cam:T.PerspectiveCamera, alt:number, grip:number, count:number) {
  const normalDistance = overviewDistance(cam.aspect) - .44
  const gripDistance = count > 1 ? Math.max(normalDistance, 3.40 / cam.aspect) : normalDistance
  cam.fov = 39
  cam.position.set(-1.09*(1-grip), 1.48+(count > 1 ? 1.15 : .56)*grip, T.MathUtils.lerp(normalDistance, gripDistance, grip))
  cam.lookAt(0, 1.15+alt*.44, -.23)
}
export interface HomeArea { left:number;top:number;right:number;bottom:number }
export function placeHomeCamera(cam:T.PerspectiveCamera, width:number, height:number, area?:HomeArea) {
  const space=area??{left:0,top:0,right:width,bottom:height}
  const visibleWidth=Math.max(1,space.right-space.left), visibleHeight=Math.max(1,space.bottom-space.top)
  cam.fov=40
  cam.position.set(.23,1.38,3.55);cam.lookAt(0,.91,-.2);cam.updateMatrixWorld(true)
  const tan=Math.tan(T.MathUtils.degToRad(cam.fov/2)), corner=new T.Vector3()
  let retreat=0
  // A fixed envelope of all four dance phrases for both skins. Using the
  // current pose's bounds would make the camera zoom in and out with each step.
  for(const x of [-1.12,1.12]) for(const y of [-.05,1.86]) for(const z of [-.70,.38]) {
    corner.set(x,y,z).applyMatrix4(cam.matrixWorldInverse)
    retreat=Math.max(retreat,corner.z+Math.abs(corner.y)/(tan*visibleHeight/height),
      corner.z+Math.abs(corner.x)/(tan*visibleWidth/height))
  }
  cam.translateZ(retreat)
  cam.setViewOffset(width,height,width/2-(space.left+space.right)/2,height/2-(space.top+space.bottom)/2,width,height)
  cam.updateMatrixWorld(true)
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
  const cabinRig=new T.Group();scene.add(cabinRig)
  const reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)')
  cabinRig.add(cabinFile.scene)
  const cabinBounds = new T.Box3().setFromObject(cabinFile.scene);
  const corners:T.Vector3[]=[];
  for(const x of [cabinBounds.min.x,cabinBounds.max.x])
    for(const y of [cabinBounds.min.y,cabinBounds.max.y])
      for(const z of [cabinBounds.min.z,cabinBounds.max.z]) corners.push(new T.Vector3(x,y,z));
  const cameraPoint=new T.Vector3();

  const display=makeDisplay();display.mesh.position.set(0,1.985,-.912);cabinRig.add(display.mesh)
  const label=plane(sign(),.425,.214);label.position.set(-.669,1.605,-.963);cabinRig.add(label)
  const ruler=plane(gauge(),.164,1.88);ruler.position.set(.802,1.111,-.962);cabinRig.add(ruler)
  const roofs=Array.from({length:3},()=>{const roof=roofFile.scene.clone();cabinRig.add(roof);return roof})
  const roofBounds = new T.Box3().setFromObject(roofFile.scene)
  const roofInverse = new T.Matrix4(), bodySample = new T.Sphere()
  const subjects=[0,1,2].map(i=>{const s=createSubject(i===0?body.scene:compact.scene,i);cabinRig.add(s.root);return s})
  const lowHero=createSubject(compact.scene,0);cabinRig.add(lowHero.root)
  const shade=texture(64,64,c=>{
    const g=c.createRadialGradient(32,32,0,32,32,32)
    g.addColorStop(0,'rgba(8,13,14,.78)');g.addColorStop(.6,'rgba(8,13,14,.34)');g.addColorStop(1,'rgba(8,13,14,0)')
    c.fillStyle=g;c.fillRect(0,0,64,64)
  })
  const shadows=subjects.map(()=>{const m=plane(shade,.86,.63);m.rotation.x=-Math.PI/2;cabinRig.add(m);return m})
  const wallShadows=subjects.map(()=>{
    const mesh=plane(shade,.80,1.76);mesh.material.opacity=.19;cabinRig.add(mesh);return mesh
  })
  // Dim the cabin, its luminous diffuser and the riders together. The shaft keeps
  // its own lighting, and a rider leaving through the roof moves into that light.
  const cabinBrightness = { value: 1 }
  const cabinMaterials = new Set<T.MeshStandardMaterial>()
  cabinRig.traverse(node => {
    if (!(node instanceof T.Mesh)) return
    for (const material of Array.isArray(node.material) ? node.material : [node.material])
      if (material instanceof T.MeshStandardMaterial) cabinMaterials.add(material)
  })
  const diffusers = [...cabinMaterials].filter(m => m.name === "Ceramic diffuser").map(m => ({ material: m, intensity: m.emissiveIntensity }));
  for (const material of cabinMaterials) {
    material.onBeforeCompile = shader => {
      shader.uniforms.cabinBrightness = cabinBrightness
      shader.vertexShader = 'varying float cabinWorldY;\n' + shader.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\ncabinWorldY = (modelMatrix * vec4(transformed, 1.0)).y;'
      )
      shader.fragmentShader = 'uniform float cabinBrightness;\nvarying float cabinWorldY;\n' + shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        'outgoingLight *= mix(cabinBrightness, 1.0, smoothstep(2.45, 3.45, cabinWorldY));\n#include <opaque_fragment>'
      )
    }
  }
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
  const floorSigns=createFloorSigns();scene.add(floorSigns.group)
  const chasePosition=new T.Vector3(),chaseTarget=new T.Vector3(),chaseRotation=new T.Quaternion(),chaseView=new T.Matrix4()
  let previousSize='',disposed=false
  const personBounds = new T.Box3(), groupBounds = new T.Box3(), signBounds = new T.Box3()
  const point = new T.Vector3(), center = new T.Vector3()
  function projected(box:T.Box3) {
    const rect=canvas.getBoundingClientRect()
    let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity
    for (const x of [box.min.x,box.max.x]) for (const y of [box.min.y,box.max.y]) for (const z of [box.min.z,box.max.z]) {
      point.set(x,y,z).project(cam)
      const px=rect.left+(1+point.x)*rect.width/2, py=rect.top+(1-point.y)*rect.height/2
      left=Math.min(left,px);right=Math.max(right,px);top=Math.min(top,py);bottom=Math.max(bottom,py)
    }
    return {left,top,right,bottom}
  }
  return {draw(frame:SceneFrame,quality:'low'|'standard',camera:number, moving=false, power:{brightness:number;lamp?:number;floorVisible:boolean}=normalPower, panelWidth=0, desktop=false, result=false, danceTime?:number, homeArea?:HomeArea){
    if(disposed)return
    const w=Math.max(1,canvas.clientWidth),h=Math.max(1,canvas.clientHeight)
    const dpr=Math.min(window.devicePixelRatio||1,quality==='low'?1:1.65,Math.sqrt((quality==='low'?360000:900000)/(w*h)))
    const size=w+'x'+h+'@'+dpr
    if(size!==previousSize){previousSize=size;renderer.setPixelRatio(dpr);renderer.setSize(w,h,false);cam.aspect=w/h}
    cabinRig.position.set(0,0,0);cabinRig.rotation.z=0;cabinRig.updateMatrixWorld(true)
    cabinBrightness.value=power.brightness
    for (const {material,intensity} of diffusers) material.emissiveIntensity=intensity*(power.lamp??1)
    display.change(power.floorVisible ? frame.floor : null)
    const hero=frame.people[0],alt=hero?hero.y-frame.cabinY:0
    floorSigns.update(hero?.y??0, frame.cabinY, !!hero?.trackingFlight)
    frame.panels.forEach((p,i)=>{if(roofs[i]){roofs[i].position.set(p.x,p.y-frame.cabinY+.021,p.z);roofs[i].rotation.z=p.tilt;roofs[i].visible=p.broken || (camera!==6 && !(camera===2 && alt>.74) && !(alt>1.02 && alt<2.45))}})
    lowHero.root.visible=false;subjects[0].root.visible=false
    const active:Parameters<typeof fitRiderPoses>[0][number][]=[]
    subjects.forEach((standard,i)=>{
      const s=i===0 && quality==='low'?lowHero:standard
      const p=frame.people[i];s.root.visible=!!p;shadows[i].visible=!!p;wallShadows[i].visible=!!p
      if(p){
        if (i === 0 && danceTime !== undefined) s.dance(danceTime)
        else s.draw(p,frame.cabinY,frame.motionTick??frame.tick,frame.people.length)
        active.push({hull:s.hull,gripping:p.grippingRail ?? p.pose==='brace'});const rise=Math.max(0,p.y-frame.cabinY)
        wallShadows[i].position.set(p.x+.075,.91+rise,-.965);shadows[i].position.set(s.root.position.x,.009,s.root.position.z);shadows[i].material.opacity=Math.max(0,.78-rise*.55)}
    })
    const depthBefore = active.map(({hull})=>hull.root.position.z)
    fitRiderPoses(active)
    active.forEach(({hull},i)=>{
      const landing=frame.people[i].landingMotion, shadow=shadows[i]
      if(!landing){
        shadow.position.z=hull.root.position.z;shadow.rotation.z=0;shadow.scale.set(1,1,1)
        return
      }
      const feetX=(landing.footL.x+landing.footR.x)/2, feetZ=(landing.footL.z+landing.footR.z)/2
      const dx=landing.head.x-feetX, dz=landing.head.z-feetZ
      shadow.position.set((landing.head.x+feetX)/2,.009,(landing.head.z+feetZ)/2+hull.root.position.z-depthBefore[i])
      shadow.rotation.z=Math.atan2(-dz,dx)
      shadow.scale.set(Math.max(.85,Math.hypot(dx,dz)/.73),1,1)
      wallShadows[i].visible=false
    })
    shaft.position.y=Math.floor((frame.cabinY+Math.max(0,alt))/3)*3-frame.cabinY
    if(moving && !reducedMotion.matches){
      const time=frame.tick / 120, impactAge=(frame.tick-(frame.stopTick??Infinity))/120
      const shake=impactAge<0?Math.min(1,time*3)*(.45+.55*Math.min(1,time/3)):Math.exp(-impactAge*9)*2
      cabinRig.position.set(shake*(.032*Math.sin(time*29)+.014*Math.sin(time*53)),shake*.022*Math.sin(time*44),0)
      cabinRig.rotation.z=shake*.011*Math.sin(time*23)/(1+Math.max(0,alt))
    }
    const aspect=(w-panelWidth)/h
    if(danceTime !== undefined){
      placeHomeCamera(cam,w,h,homeArea)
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
      const grip = Math.max(0, ...frame.people.map(p => {
        if (p.grippingRail ?? p.pose === 'brace') return 1
        return 1 - T.MathUtils.smoothstep(p.railReleaseAge ?? 32, 0, 32)
      }))
      const landing=hero?.landingMotion
      if(landing){
        const folded=1-T.MathUtils.smoothstep(landing.head.y,.2,1.55)
        cam.fov=41;cam.position.set(1.05,1.9+folded*.86,overviewDistance(aspect)+.18)
        cam.lookAt((landing.hipL.x+landing.head.x)/2,.88-.59*folded,(landing.hipL.z+landing.head.z)/2)
      }else{
        placeCabinCamera(cam, alt, grip, frame.people.length)
      }
    }
    if(hero){
      const follow=hero.trackingFlight ? 1 : Math.max(T.MathUtils.smoothstep(alt,.65,1.42),
        1-T.MathUtils.smoothstep(hero.returnAge??1000,10,56))
      if(follow>0){
        chasePosition.set(2.26,alt+1.48,Math.max(3.30,2.7/aspect))
        chaseTarget.set(hero.x*.72,alt+.91,hero.z)
        chaseRotation.setFromRotationMatrix(chaseView.lookAt(chasePosition,chaseTarget,cam.up))
        cam.position.lerp(chasePosition,follow);cam.quaternion.slerp(chaseRotation,follow)
        cam.fov=T.MathUtils.lerp(cam.fov,42,follow)
      }
    }
    if (result) {
      groupBounds.makeEmpty()
      active.forEach(({hull},i)=>{
        hull.update()
        const bounds=new T.Box3()
        for(const v of hull.all){
          const r=v.radius*hull.scale()
          bounds.expandByPoint(point.copy(v.center).addScalar(r))
          bounds.expandByPoint(point.copy(v.center).addScalar(-r))
        }
        if(i===0) personBounds.copy(bounds)
        groupBounds.union(bounds)
      })
      // Broken sheets can settle on the floor with their edges inside a body.
      // Occlude only that sheet in the result tableau. Replay shows the record.
      roofs.forEach((roof, i) => {
        if (!frame.panels[i]?.broken) return
        roof.updateWorldMatrix(true, false)
        roofInverse.copy(roof.matrixWorld).invert()
        roof.visible = !active.some(({hull}) => hull.all.some(sample => {
          bodySample.center.copy(sample.center)
          bodySample.radius = sample.radius * hull.scale()
          bodySample.applyMatrix4(roofInverse)
          return roofBounds.intersectsSphere(bodySample)
        }))
      })
      groupBounds.getCenter(center)
      const radius=groupBounds.getSize(point).length()/2
      cam.fov=40
      const halfFov=Math.atan(Math.tan(T.MathUtils.degToRad(20))*Math.min(1,aspect))
      const distance=Math.max(3.3,1.13*radius/Math.sin(halfFov))
      cam.position.set(.32,.59,1).normalize().multiplyScalar(distance).add(center)
      cam.lookAt(center);cam.far=Math.max(100,distance+radius+8)
    } else cam.far=100
    if (desktop && camera === 0 && !hero?.trackingFlight) {
      cam.updateMatrixWorld();
      const tan=Math.tan(T.MathUtils.degToRad(cam.fov/2));
      let retreat=0;
      for(const corner of corners) {
        cameraPoint.copy(corner).applyMatrix4(cam.matrixWorldInverse);
        // Leave the common game bar above the top of the cabin.
        retreat=Math.max(retreat, cameraPoint.z+Math.abs(cameraPoint.y)/(tan*.76),
          cameraPoint.z+Math.abs(cameraPoint.x)/(tan*aspect*.92));
      }
      cam.translateZ(retreat);
    }
    if (danceTime === undefined) {
      if (panelWidth) cam.setViewOffset(w,h,panelWidth/2,0,w,h);
      else { cam.clearViewOffset(); cam.aspect = w/h; }
    }
    cam.updateProjectionMatrix();renderer.render(scene,cam)
  }, anchors(){
    signBounds.setFromObject(display.mesh)
    const head = (lowHero.root.visible ? lowHero : subjects[0]).head.getWorldPosition(center)
    const headBounds = new T.Box3().setFromCenterAndSize(head, point.set(.32,.42,.30))
    return { sign:projected(signBounds), head:projected(headBounds), body:personBounds.isEmpty()?null:projected(personBounds) }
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
