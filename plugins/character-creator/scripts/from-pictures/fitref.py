"""fitref.py <out.npz> <image or folder of images of one person>: the numbers of GNM Head for them, with Google's fitter. LIKELY: how much a likely head and a calm face count, like '.02,1 .05,5', several to compare"""
import sys, time, numpy as np, jax
from gnm.prediction import gnm_loader
from gnm.prediction.fitter import collection as collection_module
from gnm.prediction.fitter import first_order_fitter
from gnm.prediction.fitter import forward
from gnm.prediction.fitter import parameters as parameters_module
from gnm.prediction.fitter import sample_data_loader
from gnm.prediction.fitter.losses import face_losses
from gnm.prediction.fitter.processors import box as box_processor
from gnm.prediction.fitter.processors import gmr as gmr_processor
from gnm.prediction.fitter.processors import intrinsics
from gnm.prediction.fitter.processors import landmark_weights
from gnm.prediction.fitter.processors import landmarks as landmarks_processor
from gnm.prediction.fitter.processors import pipeline as pipeline_module
from gnm.prediction.fitter.processors import pnp_initializer
from gnm.prediction.fitter.scenarios import collection_builder
from gnm.prediction.fitter.scenarios import presets
from gnm.prediction.fitter.scenarios import scenario
from gnm.prediction.models import catalog
from gnm.prediction.predictors import gmr
from gnm.prediction.predictors import landmarks
from gnm.prediction.predictors.detectors import iterative_detector
from gnm.shape import gnm_jax
from gnm.shape import gnm_numpy
import mediapy as media
from gnm.prediction.fitter import sample_data_loader as sdl
out, paths = sys.argv[1], sys.argv[2:]
t0 = time.time(); say = lambda *a: print('%4ds' % (time.time() - t0), *a, flush=True)
V, H = gnm_numpy.GNMMajorVersion.V4, gnm_numpy.GNMVariant.HEAD
size = 'edge_xxs' if len(sys.argv) > 9 else 'vit_large'
lm = landmarks.LandmarkModel.from_remote(version=V, variant=H, preset=catalog.LandmarkModelPreset(size)); say('landmarks')
gm = gmr.GMRModel.from_remote(version=V, variant=H, preset=catalog.GMRModelPreset('vit_large'), signature='inference_with_camera_to_image'); say('regressor')
gnp = gnm_loader.load_gnm_from_remote(gnm_numpy.GNM, version=V, variant=H); gj = gnm_jax.GNM.from_gnm(gnp); say('head')
det = iterative_detector.IterativeDetector(model=lm)
# a folder: several pictures of one person, with one shape for all of them
def work(path, name, scene, preset_):
    s = sdl.load_sample(path); assert s.scenario == scene, s.scenario
    b = collection_builder.CollectionBuilder.from_scenario(scene, gnm_np=gnp, image_processor=s.image_processor)
    fitter_ = lambda preset_: first_order_fitter.FirstOrderFitter(stages=preset_, forward_fn=lambda parameters, collection: forward.landmark_fitting_forward(gnm_jnp=gj, parameters=parameters, collection=collection), losses=face_losses.build_face_loss(gnm_np=gnp), verbose=False)
    pipe = pipeline_module.ProcessorPipeline(processors=(b.processors[0], box_processor.IndependentImageBoxProcessor(detector=det), landmarks_processor.DenseLandmarksProcessor(model=lm, refinement_steps=0), *b.processors[1:], landmark_weights.OutOfFrameWeightsProcessor(), intrinsics.IntrinsicsFromImageSizeProcessor(), gmr_processor.GMRProcessor(model=gm, gnm_np=gnp), pnp_initializer.GNMPnPInitializer(gnm_np=gnp)))
    kept = name.replace('.npz', '.found')
    if os.path.exists(kept): obs, par = pickle.load(open(kept, 'rb'))
    else: obs, par = pipe.process(collection_module.Collection(), parameters_module.FittingParameters()); pickle.dump((obs, par), open(kept, 'wb'))
    say('found in the pictures')
    # how much a likely head and a calm face count. Google's own, 0.001 and 0.05, give numbers of 12 sigma for five pictures, and hide
    # the shape of the lips in the expression
    # the lens: Google's fitter takes a focal length as long as the picture is wide, a camera at 40 cm. For a portrait that makes ears and
    # the back of the head too large. LENS times longer, and as many times further away
    cam, gn = par.camera, par.gnm; val = lambda p: np.asarray(p.value); T_ = val(gn.translation).copy()
    for i in range(T_.shape[1]):
        X = np.asarray(gnp(identity=val(gn.identity)[0, 0, 0], expression=val(gn.expression)[0, i, 0], rotations=val(gn.rotations)[0, i, 0], translation=T_[0, i, 0])); T_[0, i, 0, 2] += (LENS - 1) * X[:, 2].mean()
    swap = lambda node, **k: dataclasses.replace(node, **k); jnp = jax.numpy
    par = swap(par, camera=swap(cam, focal_length=swap(cam.focal_length, value=jnp.asarray(val(cam.focal_length) * LENS))), gnm=swap(gn, translation=swap(gn.translation, value=jnp.asarray(T_))))
    for w, calm in LIKELY:
        o_, p_ = fitter_(tuple(dataclasses.replace(x, overrides={**x.overrides, 'identity_prior.weight': w, 'expression_prior.weight': calm}) for x in preset_)).process(obs, par); say('fitted', path, 'likely', w, 'calm', calm)
        data = {}
        for n, tree in (('p', p_), ('o', o_)):
            for q, leaf in jax.tree_util.tree_flatten_with_path(tree)[0]:
                a = np.asarray(leaf)
                if a.dtype != object and a.size < 3e6: data[n + ''.join(str(x) for x in q)] = a
        np.savez(name if len(LIKELY) == 1 else name.replace('.npz', f'_{w}_{calm}.npz'), **data)
import os, dataclasses, pickle
LENS = float(os.environ.get('LENS', '2.5'))
LIKELY = [tuple(float(y) for y in x.split(',')) for x in os.environ.get('LIKELY', '.02,1').split()]
S_ = scenario.Scenario
for k, path in enumerate(paths):
    many = os.path.isdir(path)
    work(path, out if len(paths) == 1 else out.replace('.npz', f'-{k}.npz'), S_.SINGLE_PERSON_IMAGES if many else S_.SINGLE_PERSON_IMAGE, presets.same_person_preset() if many else presets.single_image_preset())
