import assert from 'node:assert/strict'
import { readFileSync,existsSync,statSync } from 'node:fs'
import { resolve } from 'node:path'
const root=resolve(import.meta.dirname,'..')
const file=(name:string)=>readFileSync(resolve(root,name))
const json=(name:string)=>JSON.parse(file(name).toString())
interface Accessor {count:number;min:number[];max:number[]}
interface Primitive {indices:number;attributes:Record<string,number>}
interface Model {
  asset:{version:string};materials:{name:string}[];nodes:{name:string}[];meshes:{primitives:Primitive[];extras?:{targetNames:string[]}}[]
  skins?:{joints:number[]}[];accessors:Accessor[];buffers:{byteLength:number}[]
}
function readGlb(name:string){
  const bytes=file('public/models/'+name+'.glb')
  assert.equal(bytes.toString('ascii',0,4),'glTF');assert.equal(bytes.readUInt32LE(4),2)
  assert.equal(bytes.readUInt32LE(8),bytes.length);assert.equal(bytes.toString('ascii',16,20),'JSON')
  const end=20+bytes.readUInt32LE(12)
  const model:Model=JSON.parse(bytes.toString('utf8',20,end))
  assert.equal(model.asset.version,'2.0');assert.equal(bytes.toString('ascii',end+4,end+7),'BIN')
  assert(bytes.length-end-8 >= model.buffers[0].byteLength)
  const primitives=model.meshes.flatMap(m=>m.primitives)
  const positions=primitives.map(p=>model.accessors[p.attributes.POSITION])
  const bounds=[0,1,2].map(axis=>[Math.min(...positions.map(a=>a.min[axis])),Math.max(...positions.map(a=>a.max[axis]))])
  const triangles=primitives.reduce((sum,p)=>sum+model.accessors[p.indices].count/3,0)
  console.log(name,{bytes:bytes.length,triangles,primitives:primitives.length,bounds})
  return {model,bounds,primitives}
}
const human=readGlb('subject'),cabin=readGlb('cabin'),roof=readGlb('roof')
const compact=readGlb('subject-low')
assert.equal(compact.model.skins![0].joints.length,human.model.skins![0].joints.length)
assert.deepEqual(compact.model.meshes.flatMap(m=>m.extras?.targetNames??[]),human.model.meshes.flatMap(m=>m.extras?.targetNames??[]))
const near=(actual:number,predicted:number,tolerance:number)=>assert(Math.abs(actual-predicted)<=tolerance,`${actual} differs from ${predicted}`)
near(human.bounds[1][0],0,.001);near(human.bounds[1][1],1.75,.001)
near(cabin.bounds[1][0],-.12,.001);near(cabin.bounds[1][1],2.45,.001)
near(roof.bounds[0][1]-roof.bounds[0][0],.79,.001);near(roof.bounds[2][1]-roof.bounds[2][0],1.988,.001)
const joints=new Set(human.model.skins![0].joints.map(j=>human.model.nodes[j].name))
const required=['Head','Neck','Chest','Ribcage','Spine','Hips']
for(const side of ['l','r']){
  for(const limb of ['Clavicle','UpperArm','Forearm','Hand','Thigh','Shin','Foot'])required.push(limb+'_'+side)
  for(let finger=1;finger<=5;finger++)for(let joint=1;joint<=3;joint++)required.push(`Finger${finger}_${joint}_${side}`)
}
for(const name of required)assert(joints.has(name),'missing '+name)
for(const {model} of [human,compact]) {
  const names=model.materials.map(m=>m.name)
  for(const material of ['Suit wool','Lapel satin','Oxford cotton','Silk necktie','Polished calfskin'])assert(names.includes(material),material)
}
for(const p of human.primitives)assert('JOINTS_0' in p.attributes && 'WEIGHTS_0' in p.attributes)
const targets=human.model.meshes.flatMap(m=>m.extras?.targetNames??[])
for(const name of ['Fear','Effort','Pain','Relief','Blink'])assert(targets.includes(name))
const manifest=json('assets/manifest.json')
assert.equal(manifest.upstream.license,'CC0-1.0');assert(existsSync(resolve(root,manifest.upstream.licenseText)))
for(const asset of manifest.artifacts){
  for(const path of [asset.path,...asset.sources])assert(existsSync(resolve(root,path)),'missing '+path)
  assert(asset.author && asset.rights)
}
const review='docs/validation/model-views/'
for(const name of ['cabin','above','oblique','front','profile','face','grip','escape','crouch','jump','impact','relief','healthy','injured']){
  const data=file(review+name+'.jpg');assert.equal(data.readUInt16BE(),0xffd8);assert(data.length>3000)
}
assert(statSync(resolve(root,review+'gestures.mp4')).size>10000)
const contacts=json(review+'contacts.json')
for(const sample of contacts)near(sample.minY,0,.003)
assert.equal(contacts.length,12)
const grips=contacts.filter((s:{pose:string})=>s.pose==='brace')
assert.equal(grips.length,6)
for(const grip of grips){
  assert.deepEqual(grip.hands.map((h:{side:number})=>h.side),[-1,1])
  for(const hand of grip.hands)
    assert(hand.vertices>0 && hand.gap<.006 && hand.depth<.007,'hand contact '+JSON.stringify(grip))
}
const visibility=json(review+'rail-visibility.json')
const cases=new Set<string>()
for(const sample of visibility){
  const {quality,width,height,count,t,seen,alone}=sample
  cases.add([quality,width,height,count,t].join('/'))
  assert.equal(seen.length,2*count)
  assert.equal(alone.length,2*count)
  for(let i=0;i<seen.length;i++)
    assert(seen[i]>=40 && seen[i]>=.60*alone[i] && seen[i]<=alone[i], 'hidden hand '+JSON.stringify(sample))
}
for(const quality of ['standard','low']) for(const [w,h] of [[402,700],[700,402],[320,568]])
  for(const count of [1,2,3]) for(const t of [15,80,184])
    assert(cases.has([quality,w,h,count,t].join('/')), 'missing hand visibility sample')
const crowd=json(review+'rider-contacts.json')
assert(crowd.samples.length>=12)
for(const sample of crowd.samples){
  assert(sample.maxDepth<=.02, 'rider overlap at tick '+sample.tick)
  assert(sample.minHeight>=-.012,'floor overlap at tick '+sample.tick)
}
console.log('Verified suit materials, articulated poses, floor, handrail and three-rider samples.')
