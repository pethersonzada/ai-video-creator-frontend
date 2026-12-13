"""Short renderer proof, not an estimator for the full film pipeline."""
import json
import math
from pathlib import Path
import sys
import time

import bpy

engine,output=sys.argv[sys.argv.index("--")+1:]
out=Path(output)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.render.resolution_x=360
scene.render.resolution_y=640
scene.render.resolution_percentage=100
scene.render.image_settings.file_format="PNG"
scene.world=bpy.data.worlds.new("Relay sky")
scene.world.color=(.12,.14,.19)

def mat(name,color):
    m=bpy.data.materials.new(name)
    m.diffuse_color=(*color,1)
    return m

def box(location,scale,m):
    bpy.ops.mesh.primitive_cube_add(size=1,location=location)
    obj=bpy.context.object
    obj.scale=scale
    obj.data.materials.append(m)
    return obj

brick=mat("Warm terrace",(.38,.19,.21))
ink=mat("Roof",(.09,.13,.19))
brass=mat("Brass",(.54,.28,.11))
box((0,0,-.11),(8,8,.2),brick)
for i in range(18):
    box(((i-8)*.27,1.4,.88),(.078,.16,1.76),ink)
bpy.ops.mesh.primitive_torus_add(location=(0,0,1.05),major_segments=84,minor_segments=26,major_radius=.48,minor_radius=.14)
hero=bpy.context.object
hero.data.materials.append(brass)
bpy.ops.object.camera_add(location=(3,-4.1,2.15))
from mathutils import Vector
camera=bpy.context.object
camera.rotation_euler=(Vector((0,0,1))-camera.location).to_track_quat("-Z","Y").to_euler()
scene.camera=camera
bpy.ops.object.light_add(type="AREA",location=(-2,-3.4,4))
light=bpy.context.object
light.rotation_euler=(Vector((0,0,.5))-light.location).to_track_quat("-Z","Y").to_euler()
light.data.energy=500
light.data.shape="DISK"
light.data.size=4
devices=[]
if engine=="eevee":
    options=scene.render.bl_rna.properties["engine"].enum_items.keys()
    scene.render.engine="BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in options else "BLENDER_EEVEE"
else:
    scene.render.engine="CYCLES"
    prefs=bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type=engine
    prefs.refresh_devices()
    for device in prefs.devices:
        device.use=device.type==engine
        if device.use:devices.append((device.name,device.type,device.id))
    if not devices:raise RuntimeError("No device assigned to requested Cycles backend")
    print("CYCLES_DEVICES",devices,flush=True)
    scene.cycles.device="GPU"
    scene.cycles.samples=12
    scene.cycles.use_denoising=False

times=[]
for i in range(3):
    hero.rotation_euler.z=.14*i
    hero.rotation_euler.x=.32+.21*i
    scene.render.filepath=str(out.with_name(out.stem+f"-{i}.png"))
    started=time.perf_counter()
    bpy.ops.render.render(write_still=True)
    times.append(time.perf_counter()-started)
renderer={}
try:
    import gpu
    renderer=dict(vendor=gpu.platform.vendor_get(),renderer=gpu.platform.renderer_get(),
                  version=gpu.platform.version_get(),backend=gpu.platform.backend_type_get())
except (RuntimeError,SystemError) as error:
    renderer={"graphics_context_error":str(error)}
text=json.dumps(renderer)
nvidia=bool(devices) if engine!="eevee" else ("nvidia" in text.casefold() and
        not any(x in text.casefold() for x in ("llvmpipe","swiftshader","software")))
out.write_text(json.dumps(dict(engine=engine,devices=devices,graphics=renderer,nvidia=nvidia,
                               seconds=times,resolution=[360,640],pid=__import__("os").getpid()),indent=2))
