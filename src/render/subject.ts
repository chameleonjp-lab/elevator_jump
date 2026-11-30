import * as T from 'three'
import { clone } from 'three/addons/utils/SkeletonUtils.js'

export interface PersonFrame {
  x:number; y:number; z:number; tilt:number; pose:string; heightM:number
  knee?:number; hip?:number; arm?:number; alive?:boolean
}
const vec = (x=0,y=0,z=0) => new T.Vector3(x,y,z)
const pos = (o:T.Object3D) => o.getWorldPosition(vec())
const clamp = T.MathUtils.clamp
const localY = vec(0,1,0)

/** Aim a Blender bone's long axis; keep its authored roll. Targets are world-space. */
function aim(b:T.Bone, direction:T.Vector3) {
  const old = b.getWorldQuaternion(new T.Quaternion())
  const change = new T.Quaternion().setFromUnitVectors(localY.clone().applyQuaternion(old),direction.normalize())
  const parent = b.parent!.getWorldQuaternion(new T.Quaternion())
  b.quaternion.copy(parent.invert().multiply(change.multiply(old)))
  b.updateWorldMatrix(false,false)
}
function reach(first:T.Bone, middle:T.Bone, end:T.Bone, target:T.Vector3, pole:T.Vector3) {
  const start=pos(first),joint=pos(middle),tip=pos(end)
  const a=start.distanceTo(joint), b=joint.distanceTo(tip)
  const axis=target.clone().sub(start)
  const length=clamp(axis.length(),Math.abs(a-b)+.001,a+b-.0001)
  axis.normalize()
  const outward=pole.clone().sub(start)
  outward.addScaledVector(axis,-outward.dot(axis)).normalize()
  const along=(a*a-b*b+length*length)/(2*length)
  const bend=axis.clone().multiplyScalar(along).addScaledVector(outward,Math.sqrt(Math.max(0,a*a-along*along)))
  aim(first,bend)
  aim(middle,target.clone().sub(pos(middle)))
}
export function createSubject(template:T.Object3D,index:number) {
  const root=clone(template), bones=new Map<string,T.Bone>()
  const rests=new Map<T.Bone,T.Quaternion>(), faces:T.Mesh[]=[]
  const ownMaterials:T.Material[]=[]
  root.traverse(obj=>{
    if(obj instanceof T.Bone){bones.set(obj.name,obj);rests.set(obj,obj.quaternion.clone())}
    if(obj instanceof T.Mesh){
      obj.frustumCulled=false
      if(obj.morphTargetDictionary)faces.push(obj)
      if(index && obj.material instanceof T.MeshStandardMaterial && obj.material.name.includes('Signal orange')){
        obj.material=obj.material.clone();obj.material.color.set(index===1?'#617d81':'#ae8b4b');ownMaterials.push(obj.material)
      }
    }
  })
  const bone=(n:string)=>bones.get(n)!
  const hips=bone('Hips'), restHips=hips.position.clone()
  function draw(p:PersonFrame, cabinY:number,tick:number){
    const scale=p.heightM/1.75
    root.position.set(p.x,p.y-cabinY,p.z);root.scale.setScalar(scale)
    root.rotation.set(0,0,p.tilt)
    for(const [b,q] of rests)b.quaternion.copy(q)
    hips.position.copy(restHips)
    const grounded=['stand','brace','crouch','impact','down','relief','aching'].includes(p.pose)
    const knee=clamp(Math.abs(p.knee??.06),0,1.55)
    const crouch=grounded?clamp(.72*(1-Math.cos(knee))+(p.pose==='brace'?.055:0),0,.51):0
    hips.position.y-=crouch
    const torso=bone('Spine'),lean=clamp((p.hip??0)*.45+(p.pose==='brace'? .16:0),-.45,.55)
    torso.rotateX(lean)
    const settling=p.pose==='relief'||p.pose==='aching'
    const breath=(1+Math.sin(tick*.033+index))*.5
    bone('Neck').rotateX(-lean*.5+(settling?.055+.075*breath:0))
    if(settling)torso.rotateX(p.pose==='aching'?.13:.028*breath)
    bone('Head').rotateY(Math.sin(tick*.009+index)*.07)
    root.updateWorldMatrix(true,true)
    const world=(x:number,y:number,z:number)=>root.localToWorld(vec(x,y,z))
    for(const [side,s] of [['l',1],['r',-1]] as const){
      const b=(n:string)=>bone(n+'_'+side)
      const legX=.20*s
      const ankle=world(legX,grounded?.075:.10+.17*knee,.016+(grounded?0:.07*s))
      reach(b('Thigh'),b('Shin'),b('Foot'),ankle,world(s*.20,.49,.77))
      aim(b('Foot'),world(legX,.025,.218).sub(world(legX,.075,.016)))
      const grip=p.pose==='brace' && side==='l'
      const up=clamp(Math.abs(p.arm??.1),0,1.8)
      const wrist=grip
        ? vec(p.x+.22*scale,.99,-.724)
        :settling && side==='r'
          ?world(p.pose==='aching'?-.058:-.088,1.12-crouch+.027*breath,.139+.012*breath)
          :world(s*(.246+.065*up),.925-crouch+.14*up,.046+.15*up)
      reach(b('UpperArm'),b('Forearm'),b('Hand'),wrist,world(.56*s,1.12-crouch,grip?-.24:-.15))
      if(grip){
        const target=vec(p.x+.22*scale,.995,-.83)
        aim(b('Hand'),target.clone().sub(pos(b('Hand'))))
        // Follow the rail's circular section with each finger chain.
        for(let f=1;f<=5;f++){
          const base=bone('Finger'+f+'_1_'+side)
          const fx=pos(base).x
          for(let ph=1;ph<=3;ph++){
            const joint=bone('Finger'+f+'_'+ph+'_'+side)
            const angle=(ph*.66)+(f===1?1.8:0)
            aim(joint,vec(fx,.98+.032*Math.cos(angle),-.83-.031*Math.sin(angle)).sub(pos(joint)))
          }
        }
      }else{
        aim(b('Hand'),(settling && side==='r'
          ?world(.015,1.117-crouch,.148)
          :world(.25*s,.73-crouch+.14*up,.125+.17*up)).sub(wrist))
        for(let f=2;f<=5;f++)for(let ph=1;ph<=3;ph++)bone('Finger'+f+'_'+ph+'_'+side).rotateX(-.13)
      }
    }
    const expression=p.pose==='down'||p.pose==='impact'||p.pose==='aching'?'Pain':p.pose==='fall'||p.pose==='brace'?'Fear':p.pose==='jump'||p.pose==='crouch'?'Effort':'Relief'
    for(const mesh of faces)for(const [key,i] of Object.entries(mesh.morphTargetDictionary!))
      mesh.morphTargetInfluences![i]=key==='Blink'&&p.alive!==false
        ?Math.max(0,1-Math.abs((tick+index*79)%337-14)/7)
        :key===expression?(expression==='Relief'?.45:p.pose==='aching'?.48:.85):0
  }
  return {root,draw,dispose(){for(const m of ownMaterials)m.dispose();root.traverse(o=>{if(o instanceof T.SkinnedMesh)o.skeleton.dispose()})}}
}
