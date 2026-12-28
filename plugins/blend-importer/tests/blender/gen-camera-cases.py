"""
Ground truth for camera framing, lens shift included: for each case, a camera's settings and the four corners of the
frame Blender draws and renders (`Camera.view_frame(scene=...)`, `BKE_camera_view_frame_ex`, which applies the sensor
fit to the render size and the shift), in camera space. Writes camera-cases-5.3.json beside this file.

    python tests/blender/gen-camera-cases.py   (with the `bpy` module, Blender 5.3)

Checked by tests/camera.test.ts: the imported camera's projection puts every corner on a corner of the view.
"""
import bpy, json, os

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
cases = []
for res in [(1920, 1080), (1000, 1000), (800, 1200)]:
    for ctype in ['PERSP', 'ORTHO']:
        for fit in ['AUTO', 'HORIZONTAL', 'VERTICAL']:
            for shift in [(0.0, 0.0), (0.25, 0.0), (0.0, -0.3), (0.15, 0.2)]:
                sc.render.resolution_x, sc.render.resolution_y = res
                cam = bpy.data.cameras.new('c')
                cam.type = ctype
                cam.lens = 35
                cam.sensor_width, cam.sensor_height = 36, 24
                cam.sensor_fit = fit
                cam.ortho_scale = 7
                cam.shift_x, cam.shift_y = shift
                frame = [list(v) for v in cam.view_frame(scene=sc)]
                cases.append({
                    'res': list(res), 'aspect': res[0] / res[1],
                    # the DNA fields the importer reads (Camera: type 0 persp / 1 ortho, sensor_fit 0 auto / 1 hor / 2 vert)
                    'data': {'type': 0 if ctype == 'PERSP' else 1, 'lens': 35, 'sensor_x': 36, 'sensor_y': 24,
                             'sensor_fit': ['AUTO', 'HORIZONTAL', 'VERTICAL'].index(fit), 'ortho_scale': 7,
                             'shiftx': shift[0], 'shifty': shift[1], 'clip_start': 0.1, 'clip_end': 100},
                    'frame': [[round(c, 6) for c in v] for v in frame],
                })
                bpy.data.cameras.remove(cam)

path = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'camera-cases-5.3.json')
with open(path, 'w') as fh:
    json.dump({'blender': bpy.app.version_string, 'cases': cases}, fh, indent=1)
print(len(cases), 'cases ->', path)
