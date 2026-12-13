"""Run under Blender, not Python: -- --engine eevee|cycles --device CPU|CUDA|OPTIX."""
import argparse, json, os, sys, time
from pathlib import Path
import bpy, bmesh
from mathutils import Vector

p=argparse.ArgumentParser()
p.add_argument("--engine",choices=["eevee","cycles"],required=True)
p.add_argument("--device",choices=["CPU","CUDA","OPTIX"],required=True)
p.add_argument("--out",default="graphics-lab-output")
args=p.parse_args(sys.argv[sys.argv.index("--")+1:])
out=Path(args.out).resolve();out.mkdir(parents=True,exist_ok=True)
scene=bpy.context.scene or bpy.data.scenes[0]
# Avoid reset of the GUI operator context. Create data objects explicitly.
for obj in list(scene.objects):bpy.data.objects.remove(obj,do_unlink=True)
if args.engine=="cycles":
    scene.render.engine="CYCLES";scene.cycles.samples=8;scene.cycles.use_denoising=False
    if args.device!="CPU":
        bpy.ops.preferences.addon_enable(module="cycles")
        prefs=bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type=args.device;prefs.get_devices()
        devices=[]
        for d in prefs.devices:
            d.use=d.type==args.device and ("nvidia" in d.name.lower() or "tesla" in d.name.lower() or "geforce" in d.name.lower())
            if d.use:devices.append({"name":d.name,"type":d.type})
        if not devices:raise RuntimeError("No verified NVIDIA Cycles device")
        scene.cycles.device="GPU"
    else:
        scene.cycles.device="CPU";devices=[{"type":"CPU"}]
else:
    scene.render.engine="BLENDER_EEVEE_NEXT" if bpy.app.version >= (4,2,0) else "BLENDER_EEVEE"
    # Eevee uses OpenGL/Vulkan; CPU means explicitly software-rendered baseline.
    if args.device=="OPTIX":raise RuntimeError("Eevee does not use OptiX")
    import gpu
    renderer=gpu.platform.renderer_get()
    if args.device=="CPU" and not any(x in renderer.lower() for x in ("llvmpipe","software","softpipe")):raise RuntimeError("Software Eevee renderer not verified")
    if args.device!="CPU" and not any(x in renderer.lower() for x in ("nvidia","tesla","geforce")):raise RuntimeError("NVIDIA Eevee renderer not verified")
    devices=[{"renderer":renderer}]
def mat(name,hexcolor):
    m=bpy.data.materials.new(name);m.diffuse_color=tuple(int(hexcolor[i:i+2],16)/255 for i in (0,2,4))+(1,)
    m.use_nodes=True;bs=m.node_tree.nodes.get("Principled BSDF");bs.inputs["Base Color"].default_value=m.diffuse_color;bs.inputs["Roughness"].default_value=.72
    return m
colors=[mat(str(i),c) for i,c in enumerate(("357a87","b66e47","c3aa68","516176"))]
def mesh_object(name, location, builder, material):
    mesh=bpy.data.meshes.new(name);bm=bmesh.new()
    try:builder(bm);bm.to_mesh(mesh)
    finally:bm.free()
    obj=bpy.data.objects.new(name,mesh);scene.collection.objects.link(obj);obj.location=location;mesh.materials.append(material);return obj
ground=mesh_object("Ground",(0,0,-.12),lambda bm:bmesh.ops.create_cube(bm,size=1),mat("floor","39424d"));ground.scale=(12,12,.2)
group=bpy.data.objects.new("group",None);scene.collection.objects.link(group)
for i in range(24):
    obj=mesh_object("Sphere"+str(i),((i%6-2.5)*1.32,-(i//6-1.5)*1.42,.55+(i%3)*.24),lambda bm:bmesh.ops.create_uvsphere(bm,u_segments=32,v_segments=16,radius=.52),colors[i%4]);obj.parent=group
def point(obj,where):obj.rotation_euler=(Vector(where)-obj.location).to_track_quat("-Z","Y").to_euler()
camera=bpy.data.objects.new("Camera",bpy.data.cameras.new("Camera"));scene.collection.objects.link(camera);camera.location=(7,-13,7);point(camera,(0,0,1));camera.data.angle=42*3.1415926535/180;camera.data.sensor_fit="VERTICAL";scene.camera=camera
for pos,power,col in (((4,-5,7),3,(1,.84,.67)),((-4,5,3),1,(.57,.78,1))):
    light=bpy.data.objects.new("Sun",bpy.data.lights.new("Sun","SUN"));scene.collection.objects.link(light);light.location=pos;light.data.energy=power;light.data.color=col;point(light,(0,0,0))
scene.world=bpy.data.worlds.new("world");scene.world.use_nodes=True;scene.world.node_tree.nodes["Background"].inputs[0].default_value=(.125,.2,.26,1)
scene.render.threads_mode="FIXED";scene.render.threads=4
scene.render.resolution_percentage=100;scene.render.image_settings.file_format="PNG";report=[]
for width,height in ((720,1280),(1080,1920)):
    scene.render.resolution_x=width;scene.render.resolution_y=height
    times=[]
    for frame in range(3):
        group.rotation_euler.z=frame*.035
        scene.render.filepath=str(out/f"{args.engine}-{args.device}-{width}-{frame}.png")
        start=time.perf_counter();bpy.ops.render.render(write_still=True,scene=scene.name);times.append(time.perf_counter()-start)
    report.append({"engine":args.engine,"device":args.device,"devices":devices,"width":width,"height":height,"frames":3,"seconds":times,"fps":3/sum(times),"blender":bpy.app.version_string})
(out/f"{args.engine}-{args.device}.json").write_text(json.dumps(report,indent=2))
print(json.dumps(report,indent=2))
if not bpy.app.background:
    bpy.ops.wm.quit_blender()
