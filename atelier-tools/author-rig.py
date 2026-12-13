"""Build an original low-poly skinned visual control for the Atelier."""
import math
import sys
from pathlib import Path
import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
armature=bpy.data.armatures.new("LiaArmature")
rig=bpy.data.objects.new("LiaRig",armature)
bpy.context.collection.objects.link(rig)
bpy.context.view_layer.objects.active=rig
rig.select_set(True)
bpy.ops.object.mode_set(mode="EDIT")

def bone(name,head,tail,parent=None):
    b=armature.edit_bones.new(name)
    b.head=head
    b.tail=tail
    if parent:
        b.parent=armature.edit_bones[parent]

bone("pelvis",(0,0,.73),(0,0,1.01))
bone("spine",(0,0,1.01),(0,0,1.44),"pelvis")
bone("head",(0,0,1.55),(0,0,1.97),"spine")
for side,s in (("L",-1),("R",1)):
    bone("upper."+side,(s*.25,0,1.46),(s*.30,0,1.10),"spine")
    bone("lower."+side,(s*.30,0,1.10),(s*.32,0,.77),"upper."+side)
    bone("hand."+side,(s*.32,0,.77),(s*.34,0,.65),"lower."+side)
    bone("hip."+side,(s*.135,0,.77),(s*.15,0,.45),"pelvis")
    bone("ankle."+side,(s*.15,0,.45),(s*.16,0,.11),"hip."+side)
bpy.ops.object.mode_set(mode="OBJECT")

def material(name,color):
    m=bpy.data.materials.new(name)
    m.diffuse_color=(*color,1)
    return m

coat=material("Ochre cotton",(.68,.39,.10))
rust=material("Red scarf",(.56,.16,.17))
brown=material("Dark slate cloth",(.105,.09,.16))
hair=material("Ink hair",(.062,.067,.115))
skin=material("Copper skin",(.47,.22,.15))
eye=material("Ocular white",(.89,.69,.43))
dark=material("Iris",(.06,.035,.055))
trim=material("Ochre trim",(.86,.55,.22))

def bind(obj,name,m,weights):
    obj.name=name
    obj.parent=rig
    obj.data.materials.append(m)
    collected={}
    for polygon in obj.data.polygons:polygon.use_smooth=True
    for vert in obj.data.vertices:
        for key,value in weights(vert.co):
            if key not in collected:collected[key]=obj.vertex_groups.new(name=key)
            collected[key].add([vert.index],value,"REPLACE")
    mod=obj.modifiers.new("Armature","ARMATURE")
    mod.object=rig
    return obj

def sculpt(name,center,radii,m,b):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24,ring_count=18)
    obj=bpy.context.object
    for v in obj.data.vertices:
        for i in range(3):v.co[i]=v.co[i]*radii[i]+center[i]
    return bind(obj,name,m,lambda _:[(b,1)])

def rings(name,rings_data,m,weights):
    verts=[]
    sides=24
    for row in rings_data:
        x,z,rx,ry,y=row
        verts += [(x+math.cos(a*math.tau/sides)*rx,y+math.sin(a*math.tau/sides)*ry,z) for a in range(sides)]
    faces=[]
    for i in range(len(rings_data)-1):
        for j in range(sides):
            v=i*sides
            n=(j+1)%sides
            faces.append((v+j,v+n,v+sides+n,v+sides+j))
    faces += [tuple(range(sides-1,-1,-1)),tuple(range(len(verts)-sides,len(verts)))]
    data=bpy.data.meshes.new(name)
    data.from_pydata(verts,[],faces)
    obj=bpy.data.objects.new(name,data)
    bpy.context.collection.objects.link(obj)
    return bind(obj,name,m,weights)

rings("Fitted work coat",[(0,.75,.26,.115,0),(0,.82,.29,.155,0),(0,1.03,.22,.115,.013),
   (0,1.17,.24,.134,.012),(0,1.39,.27,.143,0),(0,1.49,.18,.093,0),(0,1.52,.09,.078,0)],coat,
   lambda v:[("pelvis",max(0,min(1,(1.19-v.z)/.29))),("spine",1-max(0,min(1,(1.19-v.z)/.29)))])
sculpt("Neckerchief",(0,-.024,1.48),(.185,.139,.070),rust,"spine")
sculpt("Scarf fold",(.12,-.115,1.38),(.063,.024,.117),rust,"spine")
sculpt("Chin",(.03,-.026,1.62),(.147,.126,.108),skin,"head")
head=sculpt("Face",(.023,-.003,1.78),(.217,.153,.261),skin,"head")
head.shape_key_add(name="Basis")
jaw=head.shape_key_add(name="jaw")
for v in jaw.data:
    w=max(0,min(1,(1.76-v.co.z)/.21))
    v.co.z-=.039*w
sculpt("Hair mass",(-.029,.043,1.88),(.225,.155,.219),hair,"head")
sculpt("Wrapped bun",(-.162,.097,1.982),(.117,.116,.108),hair,"head")
sculpt("Temple band",(-.026,.006,2.004),(.221,.149,.057),rust,"head")
sculpt("Nose",(.062,-.153,1.745),(.050,.063,.039),skin,"head")
sculpt("Mouth",(.065,-.144,1.675),(.054,.012,.013),dark,"head")
for s in (-1,1):
    eye_x=.019+s*.078
    sculpt("Eye", (eye_x,-.135,1.800),(.058,.019,.027),eye,"head")
    sculpt("Iris",(eye_x+.016,-.153,1.800),(.021,.010,.022),dark,"head")
    sculpt("Brow",(eye_x-.004,-.126,1.853),(.048,.011,.009),hair,"head")

for side,s in (("L",-1),("R",1)):
    def around(pivot,span,a,b):
        def weight(v):
            w=max(0,min(1,(pivot+span-v.z)/(span*2)))
            return [(a,1-w),(b,w)]
        return weight
    rings("Seamless sleeve "+side,[(s*.23,1.53,.075,.083,0),(s*.26,1.44,.098,.097,0),
      (s*.275,1.29,.080,.084,0),(s*.29,1.12,.069,.074,0),(s*.303,1.05,.067,.070,0),
      (s*.315,.89,.061,.057,0),(s*.32,.78,.056,.051,0)],coat,around(1.10,.09,"upper."+side,"lower."+side))
    sculpt("Sleeve cuff "+side,(s*.32,0,.789),(.059,.056,.029),trim,"lower."+side)
    sculpt("Palm "+side,(s*.329,-.005,.729),(.054,.044,.072),skin,"hand."+side)
    sculpt("Thumb "+side,(s*.292,-.032,.732),(.024,.027,.044),skin,"hand."+side)
    rings("Trouser leg "+side,[(s*.13,.79,.119,.095,0),(s*.137,.62,.107,.089,0),
      (s*.15,.46,.081,.065,0),(s*.155,.35,.072,.067,0),(s*.16,.12,.061,.057,0)],
      brown,around(.45,.08,"hip."+side,"ankle."+side))
    sculpt("Boot "+side,(s*.16,-.047,.085),(.086,.135,.075),brown,"ankle."+side)

out=Path(sys.argv[sys.argv.index("--")+1])
out.parent.mkdir(parents=True,exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(out),export_format="GLB",export_animations=False)
