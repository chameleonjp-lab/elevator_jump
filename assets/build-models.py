"""Run from the repository root: blender -b -P assets/build-models.py"""
import bpy, gzip, math, random
import numpy as np
from collections import defaultdict
from pathlib import Path
from mathutils import Vector
from math import sin,cos,pi,exp
ROOT=Path(__file__).resolve().parents[1]
SRC=ROOT/'assets/source'
OUT=ROOT/'public/models'
OUT.mkdir(exist_ok=True,parents=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
def lines(name):
    return gzip.open(SRC/(name+'.gz'),'rt')
def target(name):
    return {int(p[0]):np.array(list(map(float,p[1:4]))) for line in lines(name+'.target') if (p:=line.split()) and p[0][0].isdigit()}
verts=[]; faces=defaultdict(list);group=''
for line in lines('base.obj'):
    p=line.split()
    if not p:continue
    if p[0]=='v':verts.append(list(map(float,p[1:4])))
    if p[0]=='g':group=p[1]
    if p[0]=='f':faces[group].append([int(a.split('/')[0])-1 for a in p[1:]])
vs=np.array(verts)
for i,delta in target('asian-male-young').items():vs[i]+=delta
bodyids=list(set(i for f in faces['body'] for i in f))
bottom=vs[bodyids,1].min()
scale=1.721/(vs[bodyids,1].max()-bottom)
vs[:,1]-=bottom;vs*=scale
def xyz(v):return (v[0],-v[2],v[1])
def center(k):return vs[list(set(i for f in faces['joint-'+k] for i in f))].mean(0)
def material(name,col,metal=0,rough=.62):
    m=bpy.data.materials.new(name);m.diffuse_color=(*col,1);m.use_nodes=True
    shader=m.node_tree.nodes['Principled BSDF']
    for k,v in [('Base Color',(*col,1)),('Metallic',metal),('Roughness',rough)]:shader.inputs[k].default_value=v
    return m
skin=material('Skin • warm ochre',(.49,.265,.167)); lip=material('Vermilion',(.39,.145,.102))
hair=material('Hair • espresso',(.024,.015,.013)); eyes=material('Sclera',(.69,.62,.51));iris=material('Iris',(.085,.042,.013));pupil=material('Pupil',(.011,.009,.008));white=material('Glass glint',(.91,.83,.62))
fabric=material('Signal orange • twill',(.63,.142,.037)); quilt=material('Rust • seams',(.31,.055,.018))
navy=material('Indigo • coverall',(.028,.066,.086));navyl=material('Indigo • raised seam',(.057,.106,.125))
stripe=material('Silver • reflective tape',(.57,.67,.64),.25,.35);rubber=material('Charcoal • boot sole',(.022,.027,.027))
leather=material('Oiled leather',(.070,.052,.039));hardware=material('Brushed nickel',(.22,.28,.29),.72,.32)
helmet=material('Ivory • protective shell',(.82,.77,.60),.1,.36)
def textile(mat,seed,finish='twill'):
    # A locally generated, repeating weave. Pixel values are expressed in linear light.
    rng=np.random.default_rng(seed)
    y,x=np.indices((128,128))
    weave=.94+.045*np.sin((x+y)*pi*.5)+.039*np.cos(y*pi)+rng.normal(0,.024,x.shape)
    if finish=='brushed':
        weave=.99+rng.normal(0,.039,(128,1))+rng.normal(0,.012,x.shape)+.012*np.cos(y/4)
    if finish=='rubber':
        grid=((x+2*y)%32<2)&((x-2*y)%39<19)
        weave=.96+.12*grid+rng.normal(0,.048,x.shape)
    col=np.array(mat.diffuse_color[:3]);col=np.where(col<.0031308,12.92*col,1.055*col**(1/2.4)-.055);rgba=np.ones((128,128,4))
    rgba[:,:,:3]=np.clip(weave[:,:,None]*col,0,1)
    image=bpy.data.images.new(mat.name+' '+finish,128,128)
    image.pixels.foreach_set(rgba.astype('f').ravel());image.pack()
    node=mat.node_tree.nodes.new('ShaderNodeTexImage');node.image=image
    mat.node_tree.links.new(node.outputs['Color'],mat.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
textile(fabric,734);textile(navy,410)

arm=bpy.data.armatures.new('Subject joints'); rig=bpy.data.objects.new('Subject',arm)
bpy.context.collection.objects.link(rig);bpy.context.view_layer.objects.active=rig;rig.select_set(True);bpy.ops.object.mode_set(mode='EDIT')
bones={}
def bone(n,a,b,parent=None):
    eb=arm.edit_bones.new(n);eb.head=xyz(a);eb.tail=xyz(b);bones[n]=(np.array(a),np.array(b))
    if parent:eb.parent=arm.edit_bones[parent]
pel=center('pelvis'); sh=center('spine-1'); neck=center('neck')
bone('Hips',pel,center('spine-3'));bone('Spine',center('spine-3'),sh,'Hips');bone('Chest',sh,neck,'Spine');bone('Neck',neck,center('head'),'Chest');bone('Head',center('head'),center('head-2'),'Neck')
for side in ['l','r']:
    j=lambda s:center(side+'-'+s)
    n=lambda s:s+'_'+side
    for b,a,z,par in [('Thigh','upper-leg','knee','Hips'),('Shin','knee','ankle',n('Thigh')),('Foot','ankle','foot-2',n('Shin')),('UpperArm','shoulder','elbow','Chest'),('Forearm','elbow','hand',n('UpperArm')),('Hand','hand','hand-3',n('Forearm'))]:bone(n(b),j(a),j(z),par)
    for digit in range(1,6):
        for ph in range(1,4):
            k=f'Finger{digit}_{ph}_{side}';bone(k,j(f'finger-{digit}-{ph}'),j(f'finger-{digit}-{ph+1}'),n('Hand') if ph==1 else f'Finger{digit}_{ph-1}_{side}')
bpy.ops.object.mode_set(mode='OBJECT')
def weights(v,pool):
    d=[]
    for k in pool:
        a,b=bones[k];delta=b-a
        t=np.clip(np.dot(v-a,delta)/np.dot(delta,delta),0,1)
        d.append((np.linalg.norm(v-a-delta*t),k))
    d.sort(); sel=d[:3]; w=np.array([exp(-min(80,((x-sel[0][0])/(.013 if 'Finger' in sel[0][1] else .043))**1.45)) for x,k in sel]);w/=w.sum()
    return [(k,float(ww)) for (_,k),ww in zip(sel,w) if ww>.005]
def mesh(name,points,polys,mat,pool=None):
    data=bpy.data.meshes.new(name);data.from_pydata([xyz(v) for v in points],[],polys);data.materials.append(mat);data.update()
    o=bpy.data.objects.new(name,data);bpy.context.collection.objects.link(o)
    for p in data.polygons:p.use_smooth=True
    if pool is not None:
        o.parent=rig;mod=o.modifiers.new('Deform','ARMATURE');mod.object=rig
        groups={}
        for i,v in enumerate(points):
            ws=[(pool,1)] if isinstance(pool,str) else weights(np.array(v),pool(v) if callable(pool) else pool)
            for k,w in ws:
                if k not in groups:groups[k]=o.vertex_groups.new(name=k)
                groups[k].add([i],w,'REPLACE')
    return o
def rings(name,rs,mat,pool,n=28,wrinkle=0):
    points=[];polys=[]
    for j,(x,y,z,rx,rz) in enumerate(rs):
        for k in range(n):
            a=2*pi*k/n; fold=1+wrinkle*(cos(7*a+j*.71)+.5*cos(5*a-j*.66))
            points.append((x+rx*fold*sin(a),y,z+rz*fold*cos(a)))
        if j:
            for k in range(n):polys.append(((j-1)*n+k,(j-1)*n+(k+1)%n,j*n+(k+1)%n,j*n+k))
    polys.extend([tuple(reversed(range(n))),tuple(range((len(rs)-1)*n,len(rs)*n))])
    return mesh(name,points,polys,mat,pool)
def orb(name,c,r,mat,pool,n=20):
    rs=[]
    for a in np.linspace(-pi/2+.01,pi/2-.01,13):
        rs.append((c[0],c[1]+sin(a)*r[1],c[2],r[0]*cos(a),r[2]*cos(a)))
    return rings(name,rs,mat,pool,n)
def tube(name,ps,r,mat,pool,n=10):
    p=np.array(ps); vv=[];ff=[]
    for i,q in enumerate(p):
        axis=p[min(len(p)-1,i+1)]-p[max(0,i-1)];axis/=np.linalg.norm(axis)
        u=np.cross(axis,[0,0,1]);u=u/np.linalg.norm(u) if np.linalg.norm(u)>.02 else np.array([1,0,0]);v=np.cross(axis,u)
        rr=r[i] if isinstance(r,list) else r
        for k in range(n):vv.append(q+rr*(cos(2*pi*k/n)*u+sin(2*pi*k/n)*v))
        if i:
            for k in range(n):ff.append(((i-1)*n+k,(i-1)*n+(k+1)%n,i*n+(k+1)%n,i*n+k))
    return mesh(name,vv,ff,mat,pool)
def part(name,fs,mat,pool):
    ids=sorted({v for f in fs for v in f}); lookup={v:i for i,v in enumerate(ids)}
    return mesh(name,vs[ids],[[lookup[v] for v in f] for f in fs],mat,pool),ids
# Remove covered anatomy. The resulting body contains only the head, neck and hands.
topfaces=[];hands=[]
for f in faces['body']:
    x,y,z=vs[f].mean(0)
    if y>neck[1]-.009 and abs(x)<(.074 if y<neck[1]+.024 else .135):topfaces.append(f)
    if abs(x)>abs(center('l-hand')[0])-.051 and y<center('l-hand')[1]+.025:hands.append(f)
head,ids=part('Portrait',topfaces,skin,lambda v:['Head'] if v[1]>neck[1]+.045 else ['Neck','Chest','Head'])
head.shape_key_add(name='Basis')
expr={'Blink':{'eye-left-closure':1,'eye-right-closure':1},'Fear':{'eye-left-opened-up':.85,'eye-right-opened-up':.85,'eyebrows-left-inner-up':.82,'eyebrows-right-inner-up':.82,'mouth-open':.32},'Effort':{'mouth-compression':.9,'eyebrows-left-down':.75,'eyebrows-right-down':.75},'Pain':{'eye-left-closure':.8,'eye-right-closure':.64,'mouth-open':.5,'mouth-depression':.5},'Relief':{'mouth-corner-puller':.72,'eye-left-closure':.17,'eye-right-closure':.17}}
for name,terms in expr.items():
    key=head.shape_key_add(name=name)
    deltas=defaultdict(lambda:np.zeros(3))
    for t,w in terms.items():
        for i,d in target(t).items():deltas[i]+=d*w*scale
    for j,i in enumerate(ids):
        if i in deltas:key.data[j].co+=Vector(xyz(deltas[i]))
part('Articulated hands',hands,material('Hands',(.46,.245,.153)),lambda v:[n for n in bones if n.endswith('_'+('l' if v[0]>0 else 'r')) and n.startswith(('Finger','Hand','Forearm'))])
# Core brow and eyelid openings are modelled into the portrait. Fit the matching
# MakeHuman eye proxy by its original vertex correspondence and UV layout.
bindings=[int(line) for line in lines('low-poly.mhclo') if line.strip().isdigit()]
uv=[];ef=[];euv=[]
for line in lines('low-poly.obj'):
    p=line.split()
    if not p:continue
    if p[0]=='vt':uv.append(tuple(map(float,p[1:3])))
    if p[0]=='f':
        indices=[v.split('/') for v in p[1:]]
        ef.append([int(v[0])-1 for v in indices]);euv.append([int(v[1])-1 for v in indices])
eye_mat=material('Eye • hazel',(.84,.78,.69),0,.32)
eye_obj=mesh('Eyes',vs[bindings],ef,eye_mat,'Head')
layer=eye_obj.data.uv_layers.new()
for poly,indices in zip(eye_obj.data.polygons,euv):
    for loop,i in zip(poly.loop_indices,indices):layer.data[loop].uv=uv[i]
eye_tex=eye_mat.node_tree.nodes.new('ShaderNodeTexImage');eye_tex.image=bpy.data.images.load(str(SRC/'brown-eye.jpg'))
eye_mat.node_tree.links.new(eye_tex.outputs['Color'],eye_mat.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
# Estimate the front of the facial surface for eyebrows, lip colouring and eyelids.
hvs=vs[ids];eye=center('l-eye'); print('Eye center',eye,'neck',neck,'height',vs[ids,1].max())
def front(x,y):
    sel=hvs[(abs(hvs[:,0]-x)<.005)&(abs(hvs[:,1]-y)<.005)]
    return float(max(sel[:,2])) if len(sel) else eye[2]+.015
for side,sg in [('l',1),('r',-1)]:
    e=center(side+'-eye'); z0=center(side+'-eye-target')[2]-.001
    pts=[]
    for i in range(9):
        t=i/8;x=sg*(abs(e[0])-.018+t*.039);y=e[1]+.017+.005*sin(t*pi)-.003*t
        pts.append((x,y,front(x,y)-.001))
    tube('Brow '+side,pts,[.0006+.0019*sin(pi*(i+.9)/10) for i in range(9)],hair,'Head')
# Colour lips using the facial geometry around the mouth opening.
# Vertex paint follows the curves of the cheeks, jaw and mouth.
colour=head.data.color_attributes.new(name='Skin tones',type='FLOAT_COLOR',domain='POINT')
skin_t=skin.node_tree.nodes.new('ShaderNodeVertexColor');skin_t.layer_name='Skin tones'
skin.node_tree.links.new(skin_t.outputs['Color'],skin.node_tree.nodes['Principled BSDF'].inputs['Base Color'])
for j,(x,y,z) in enumerate(hvs):
    frontness=np.clip((z-.035)/.085,0,1)
    cheek=exp(-((abs(x)-.046)/.027)**2-((y-(eye[1]-.032))/.022)**2)*frontness
    socket=exp(-((abs(x)-.033)/.024)**2-((y-eye[1])/.013)**2)*frontness
    beard=max(0,1-(abs(y-eye[1]+.089)/.046)**2)*frontness
    colour.data[j].color=(.46+.049*cheek-.061*beard-.071*socket,.245-.014*cheek-.026*beard-.046*socket,.153-.015*beard-.031*socket,1)
head.data.materials.append(lip)
jaw=center('jaw'); my=eye[1]-.073
for p in head.data.polygons:
    v=hvs[[i for i in p.vertices]].mean(0)
    # A smooth wash follows the vermilion border instead of tracing polygon edges.
    for vertex in p.vertices:
        x,y,z=hvs[vertex]
        wash=exp(-(x/.023)**4-((y-1.530)/.009)**2)*max(0,min(1,(z-.137)/.012))
        if wash>.003:
            base=colour.data[vertex].color
            # Never accumulate paint across adjacent faces.
            colour.data[vertex].color=(.46-.074*wash,.245-.085*wash,.153-.034*wash,1)
# Shell, rolled brim and raised crown ribs. Height of the finished shell is 1.75 m.
cx=0;cz=.040
rings('Helmet • shell',[(0,1.651,cz,.098,.125),(0,1.662,cz,.101,.129),(0,1.689,cz,.098,.121),(0,1.716,cz,.084,.094),(0,1.735,cz,.057,.064),(0,1.741,cz,.024,.036)],helmet,'Head',48)
rings('Helmet • rolled brim',[(0,1.649,cz+.013,.102,.130),(0,1.653,cz+.016,.107,.137),(0,1.658,cz+.013,.105,.133),(0,1.660,cz,.098,.114)],helmet,'Head',48)
for x in [0]:
    tube('Helmet • crown rib',[(x,1.695,cz-.092),(x,1.728,cz-.063),(x,1.743 if x else 1.747,cz-.025),(x,1.743 if x else 1.747,cz+.023),(x,1.728,cz+.061),(x,1.699,cz+.091)],.003,helmet,'Head')
# Hair below the helmet, tapering around the temples and nape.
from mathutils.bvhtree import BVHTree
scalp=BVHTree.FromPolygons([v.co for v in head.data.vertices],[list(p.vertices) for p in head.data.polygons])
hv=[];hf=[];segments=84
for j in range(10):
    for k in range(segments):
        a=2*pi*k/segments;direction=np.array([sin(a),0,cos(a)])
        # Keep the ear exposed, sweep around the temple and lower the cut at the nape.
        low=1.574+.077*(.5+.5*cos(a))+.028*exp(-((cos(a)+.13)/.34)**2)-.013*exp(-((cos(a)-.46)/.13)**2)
        y=low+(1.695-low)*j/9
        q=np.array([0,y,.043]);hit=scalp.ray_cast(Vector(xyz(q)),Vector(xyz(direction)),.23)[0]
        v=q+direction*.074 if hit is None else np.array([hit.x,hit.z,-hit.y])+direction*.0018
        hv.append(v)
        if j:hf.append(((j-1)*segments+k,(j-1)*segments+(k+1)%segments,j*segments+(k+1)%segments,j*segments+k))
mesh('Close-cropped hair',hv,hf,hair,'Head')
# Tailor a continuous garment to the core clothing topology. Its original shoulder
# and crotch loops stay connected when the armature bends.
torso=['Hips','Spine','Chest']
def clothes_weights(v):
    sg='l' if v[0]>0 else 'r'
    ar=['UpperArm_'+sg,'Forearm_'+sg,'Hand_'+sg]
    if v[1]<.954 and abs(v[0])<.28:return ['Hips','Thigh_'+sg,'Shin_'+sg]
    if abs(v[0])>.26:return ar
    return torso+ar if abs(v[0])>.11 and v[1]>1.22 else torso
def garment(name,fs,mat,trousers):
    o,used=part(name,fs,mat,clothes_weights)
    # Subdivide the garment before introducing folds so the knee and elbows retain
    # enough vertices to bend without reducing the whole sleeve to a rubber tube.
    bpy.context.view_layer.objects.active=o
    sub=o.modifiers.new('Tailoring','SUBSURF');sub.levels=1;sub.render_levels=1
    bpy.ops.object.modifier_move_up(modifier=sub.name);bpy.ops.object.modifier_apply(modifier=sub.name)
    data=o.data;coords=[v.co.copy() for v in data.vertices];norms=[v.normal.copy() for v in data.vertices]
    for v,co,no in zip(data.vertices,coords,norms):
        x,yy,y=co;z=-yy
        if trousers:
            allowance=.012+.015*exp(-((y-.26)/.19)**2)
            knee=exp(-((y-.46)/.093)**2);cuff=exp(-((y-.17)/.074)**2)
            diagonal=sin(y*109+abs(x)*41+z*15)
            folds=(.0075*knee+.008*cuff)*diagonal+.0035*exp(-((y-.76)/.15)**2)*sin(y*50+abs(x)*57-z*19)
            co.z-=.032*exp(-(x/.088)**2-((y-.80)/.135)**2)
        else:
            elbow=exp(-((abs(x)-.32)/.12)**2-((y-1.215)/.095)**2)
            waist=exp(-((y-.977)/.114)**2-(x/.22)**4)
            allowance=.019+.012*waist
            folds=.0065*elbow*sin(y*126+abs(x)*50-z*22)+.008*waist*sin(y*83+abs(x)*23+z*10)
            folds+=.003*sin(77*x+z*10)*exp(-((y-1.18)/.23)**2-(x/.20)**4)
        v.co=co+no*(allowance+folds)
    data.update()
    uv=data.uv_layers.new(name='Twill')
    for poly in data.polygons:
        for i in poly.loop_indices:
            co=data.vertices[data.loops[i].vertex_index].co
            uv.data[i].uv=(co.x*1.9+co.y*.75,co.z*2.1)
    return o
pants=[];jacket=[]
for f in faces['helper-tights']:
    x,y,z=vs[f].mean(0)
    if .112<y<.938 and abs(x)<.29:pants.append(f)
    if y>.903 and y<1.465 and not (y>1.421 and abs(x)<.082 and z>.008):
        # The helper also includes hands. Trim sleeves at the wrist along the arm axis.
        arm_axis=center(('l' if x>0 else 'r')+'-hand')-center(('l' if x>0 else 'r')+'-elbow')
        along=np.dot(np.array([x,y,z])-center(('l' if x>0 else 'r')+'-elbow'),arm_axis)/np.dot(arm_axis,arm_axis)
        if abs(x)<.238 or along<.94:jacket.append(f)
trousers=garment('Trousers • articulated seat and knee',pants,navy,True)
jacket_obj=garment('Field jacket • continuous shoulders',jacket,fabric,False)
from mathutils.bvhtree import BVHTree
def surface(o):
    tr=BVHTree.FromPolygons([v.co for v in o.data.vertices],[list(p.vertices) for p in o.data.polygons])
    def point(x,y):
        hit=tr.ray_cast(Vector((x,-1,y)),Vector((0,1,0)))[0]
        return -hit.y+.0017 if hit else None
    return point
jfront=surface(jacket_obj);pfront=surface(trousers)
def patch(name,project,outline,mat,group):
    pts=[]
    for x,y in outline:
        z=project(x,y)
        if z is None:return
        pts.append((x,y,z))
    return mesh(name,pts,[tuple(range(len(pts)))],mat,group)
def stitch(name,project,points,mat,group,r=.002):
    path=[(x,y,project(x,y)) for x,y in points]
    if all(v[2] is not None for v in path):tube(name,path,r,mat,group)
def rect(name,project,x0,x1,y0,y1,mat,group,n=12):
    for i in range(n):
        a=x0+(x1-x0)*i/n;b=x0+(x1-x0)*(i+1)/n
        patch(name,project,[(a,y0),(b,y0),(b,y1),(a,y1)],mat,group)
rings('Stand collar',[(0,1.415,.019,.094,.079),(0,1.449,.026,.086,.073),(0,1.475,.034,.079,.070)],navy,['Chest','Neck'])
# The tape, pockets, placket and fine stitches follow the finished jacket surface.
for y in [1.158,1.181]:rect('Reflective tape',jfront,-.153,.153,y,y+.012,stripe,torso,28)
for sx in [-1,1]:
    group=torso
    rect('Chest pocket',jfront,sx*.037,sx*.112,1.232,1.296,quilt,group)
    rect('Pocket flap',jfront,sx*.033,sx*.118,1.286,1.301,navy,group)
    stitch('Pocket stitching',jfront,[(sx*t,1.238) for t in [.041,.055,.07,.085,.104]],fabric,group,.0012)
    stitch('Shoulder yoke',jfront,[(sx*.047,1.38),(sx*.082,1.374),(sx*.116,1.371),(sx*.152,1.366),(sx*.178,1.36)],quilt,group,.0022)
    stitch('Waist pocket opening',jfront,[(sx*.085,1.002),(sx*.098,1.017),(sx*.113,1.036),(sx*.13,1.056)],navy,group,.0045)
stitch('Storm flap',jfront,[(.003,float(y)) for y in np.linspace(.94,1.424,40)],quilt,torso,.004)
stitch('Zipper teeth',jfront,[(.005,float(y)) for y in np.linspace(.94,1.424,40)],hardware,torso,.0012)
for side,sg in [('l',1),('r',-1)]:
    b=lambda s:s+'_'+side
    hip=center(side+'-upper-leg');knee=center(side+'-knee');ankle=center(side+'-ankle')
    # Articulated kneepad seams and a gusseted upper-thigh pocket.
    for y in [.411,.513]:
        stitch('Double knee topstitch',pfront,[(sg*(.116+t*.074),y-.012*sin(t*pi)) for t in np.linspace(0,1,10)],navyl,[b('Thigh'),b('Shin')],.0021)
    a=sg*.098;e=sg*.169
    rect('Work trouser patch pocket',pfront,a,e,.585,.713,navyl,b('Thigh'))
    rect('Cargo pocket flap',pfront,a,e,.692,.718,navy,b('Thigh'))
    stitch('Pocket centre pleat',pfront,[(sg*.135,y) for y in np.linspace(.596,.69,8)],navy,b('Thigh'),.003)
    x=ankle[0];z=ankle[2]
    boot=rings('Safety boot '+side,[(x,.013,z+.055,.077,.148),(x,.038,z+.059,.077,.149),(x,.064,z+.058,.074,.14),(x,.085,z+.047,.068,.119),(x,.10,z+.026,.065,.094),(x,.131,z+.005,.063,.077),(x,.153,z,.065,.072)],leather,b('Foot'),32)
    rings('Lug sole '+side,[(x,0,z+.06,.077,.148),(x,.009,z+.061,.08,.153),(x,.024,z+.061,.079,.15),(x,.028,z+.061,.075,.146)],rubber,b('Foot'),32)
    rings('Padded boot cuff',[(x,.127,z+.006,.065,.079),(x,.148,z+.004,.068,.077),(x,.157,z+.003,.065,.074)],rubber,b('Foot'),26)
    boot_tree=BVHTree.FromPolygons([v.co for v in boot.data.vertices],[list(p.vertices) for p in boot.data.polygons])
    def upper(dx,dz,offset=.002):
        hit=boot_tree.ray_cast(Vector((x+dx,-z-dz,.30)),Vector((0,0,-1)))[0]
        return (x+dx,hit.z+offset if hit else .10,z+dz)
    toe=[upper(t*.058,.150-.035*t*t) for t in np.linspace(-1,1,15)]
    tube('Toe cap welt',toe,.0023,rubber,b('Foot'))
    tongue=[upper(-.028,.068,.004),upper(.028,.068,.004),upper(.022,.122,.004),upper(-.022,.122,.004)]
    mesh('Boot tongue',tongue,[(0,1,2,3)],rubber,b('Foot'))
    for i in range(4):
        dz=.132-i*.013
        for sign in [-1,1]:
            path=[upper(sign*.030,dz,.004),upper(0,dz-.007,.006),upper(-sign*.032,dz-.013,.004)]
            tube('Boot laces',path,.0025,navyl,b('Foot'))
            orb('Boot eyelet',upper(sign*.032,dz,.0025),(.004,.002,.004),hardware,b('Foot'),10)
    sh=center(side+'-shoulder');el=center(side+'-elbow');wr=center(side+'-hand')
    def ap(t):return sh+(el-sh)*min(t,1)+(wr-el)*max(t-1,0)
    apool=[b('UpperArm'),b('Forearm')]
    # Project circumferential tape onto the deformed sleeve.
    tr=BVHTree.FromPolygons([v.co for v in jacket_obj.data.vertices],[list(p.vertices) for p in jacket_obj.data.polygons])
    for t in [.63,.73]:
        vv=[];ff=[]
        axis=(el-sh)/np.linalg.norm(el-sh);u=np.cross(axis,[0,0,1]);u/=np.linalg.norm(u);v=np.cross(axis,u)
        for t2 in [t,t+.05]:
            c=ap(t2)
            for k in range(40):
                direction=cos(2*pi*k/40)*u+sin(2*pi*k/40)*v
                hit=tr.ray_cast(Vector(xyz(c+direction*.17)),Vector(xyz(-direction)),.23)[0]
                q=c+direction*.070 if hit is None else np.array((hit.x,hit.z,-hit.y)) +direction*.0014
                vv.append(q)
        ff=[(i,(i+1)%40,40+(i+1)%40,40+i) for i in range(40)]
        mesh('Sleeve safety tape',vv,ff,stripe,apool)
    tube('Elastic cuff '+side,[ap(1.85),ap(1.94),ap(2.01)],[.049,.047,.040],navy,b('Forearm'),24)
# Merge compatible surfaces to reduce the number of scene nodes. Material primitives
# stay separate in glTF, while one skeleton drives all items and the facial morphs.
bpy.ops.object.select_all(action='DESELECT')
items=[o for o in bpy.context.scene.objects if o.type=='MESH' and o!=head]
for obj in items:obj.select_set(True)
bpy.context.view_layer.objects.active=items[0];bpy.ops.object.join();bpy.context.object.name='Uniform and accessories'
def export(name):
    bpy.ops.export_scene.gltf(filepath=str(OUT/(name+'.glb')),export_format='GLB',export_animations=False,export_yup=True,export_all_influences=False,export_materials='EXPORT',export_cameras=False,export_lights=False)
export('subject')
# Ship a separate, compact rig for passengers and battery-saving mode. Preserve
# expressions by transferring each displacement back onto the simplified scalp.
from mathutils.kdtree import KDTree
for obj in list(bpy.context.scene.objects):
    if obj.type!='MESH':continue
    bpy.context.view_layer.objects.active=obj
    original=[v.co.copy() for v in obj.data.vertices]
    variants={}
    if obj.data.shape_keys:
        base=obj.data.shape_keys.key_blocks[0]
        for key in list(obj.data.shape_keys.key_blocks)[1:]:
            variants[key.name]=[pt.co-base.data[i].co for i,pt in enumerate(key.data)]
        obj.shape_key_clear()
    dec=obj.modifiers.new('Mobile offline simplification','DECIMATE')
    dec.ratio=.30 if variants else .25
    bpy.ops.object.modifier_move_up(modifier=dec.name)
    bpy.ops.object.modifier_apply(modifier=dec.name)
    if variants:
        tree=KDTree(len(original))
        for i,v in enumerate(original):tree.insert(v,i)
        tree.balance();source=[tree.find(v.co)[1] for v in obj.data.vertices]
        obj.shape_key_add(name='Basis')
        for name,deltas in variants.items():
            key=obj.shape_key_add(name=name)
            for i,j in enumerate(source):key.data[i].co+=deltas[j]
export('subject-low')
bpy.ops.wm.read_factory_settings(use_empty=True)
steel=material('Folded steel • slate',(.096,.147,.161),.51,.38)
lightsteel=material('Brushed steel • satin',(.22,.28,.282),.63,.37)
dark=material('Recess • basalt',(.022,.037,.040),.44,.43)
trim=material('Anodized aluminium',(.41,.48,.465),.71,.26)
floor=material('Rubber tread',(.073,.092,.095),.18,.72)
textile(steel,137,'brushed');textile(lightsteel,842,'brushed');textile(floor,447,'rubber')
paint=material('Safety ochre',(.79,.44,.073),.12,.51)
lamp=material('Ceramic diffuser',(.90,.94,.81),0,.28)
lamp.node_tree.nodes['Principled BSDF'].inputs['Emission Color'].default_value=(.81,.95,.88,1)
lamp.node_tree.nodes['Principled BSDF'].inputs['Emission Strength'].default_value=2.1
def box(name,c,size,mat,bevel=0):
    bpy.ops.mesh.primitive_cube_add(size=1,location=xyz(c));o=bpy.context.object;o.name=name
    o.dimensions=(size[0],size[2],size[1]);bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    o.data.materials.append(mat)
    if bevel:
        mod=o.modifiers.new('Fold radius','BEVEL');mod.width=bevel;mod.segments=2
        bpy.ops.object.modifier_apply(modifier=mod.name)
    return o
def beam(name,a,b,r,mat):
    o=tube(name,[list(a),list(b)],r,mat,None,16)
    return o
def consolidate(name):
    objs=list(bpy.context.scene.objects);bpy.ops.object.select_all(action='DESELECT')
    for obj in objs:obj.select_set(True)
    bpy.context.view_layer.objects.active=objs[0];bpy.ops.object.join();bpy.context.object.name=name
    bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
box('Deck',(0,-.06,0),(2.46,.12,2.04),steel,.018)
box('Threshold',(0,-.003,.969),(2.41,.035,.079),trim,.009)
for z in [.947,.970,.993]:box('Threshold tread',(0,.015,z),(2.33,.003,.003),dark)
for x in [-1.17,1.17]:box('Service border',(x,.002,0),(.047,.008,1.94),paint,.003)
for z in [-.927,.90]:box('Service border',(0,.004,z),(2.30,.008,.019),paint)
for j in range(6):
    for k in range(4):
        box('Floor tile',(-.948+j*.379,-.002,-.674+k*.448),(.373,.012,.441),floor,.004)
for k in range(6):
    x=-1.015+k*.406
    box('Wall cartridge',(x,1.225,-1.01),(.396,2.45,.075),steel,.012)
    box('Kick plate',(x,.136,-.963),(.391,.218,.024),lightsteel,.004)
    box('Upper recess',(x,2.267,-.965),(.371,.228,.022),dark,.006)
    for j in range(5):box('Pressed grille louver',(x,2.196+j*.033,-.948),(.321,.008,.021),steel,.003)
for x in [-1.18,1.18]:
    # Open front with narrow returns so off-axis inspection cameras retain visibility.
    box('Corner pillar',(x,1.225,-.882),(.097,2.45,.244),lightsteel,.015)
    for z in [-.655,-.20,.255,.71]:
        box('Side guard',(x,.32,z),(.059,.64,.444),steel,.007)
    box('Side guard cap',(x,.643,.04),(.074,.032,1.80),trim,.009)
    box('Light housing',(x*.925,1.47,-.948),(.056,1.20,.042),dark,.006)
    box('Vertical diffuser',(x*.925,1.47,-.920),(.019,1.12,.009),lamp,.003)
for x in [-.956,-.51,.51,.956]:
    beam('Handrail bracket',(x,.916,-.97),(x,.916,-.848),.016,trim)
    beam('Handrail standoff',(x,.916,-.848),(x,.98,-.83),.016,trim)
beam('Grip rail',(-1.04,.98,-.83),(1.04,.98,-.83),.025,trim)
for x in [-1.04,1.04]:beam('Return bend',(x,.98,-.83),(x,.98,-.965),.025,trim)
box('Indicator housing',(0,1.984,-.944),(.508,.23,.052),dark,.012)
for i in range(6):
    x=(-1.012+i*.405)
    for y in [.258,2.128]:
        for dx in [-.154,.154]:
            beam('Fastener',(x+dx,y,-.966),(x+dx,y,-.957),.006,trim)
consolidate('Cabin')
export('cabin')
bpy.ops.wm.read_factory_settings(use_empty=True)
steel=material('Roof • dark folded steel',(.081,.121,.133),.55,.42)
trim=material('Roof • ribs',(.192,.236,.228),.53,.37)
box('Roof panel',(0,0,0),(.790,.042,1.988),steel,.01)
for z in [-.845,-.41,0,.41,.845]:box('Pressed rib',(0,.025,z),(.721,.029,.035),trim,.009)
consolidate('RoofPanel')
export('roof')
