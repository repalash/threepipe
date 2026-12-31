# A person from pictures

Makes the shape and the skin of a person for `Face` from a few pictures of them. It runs offline. For people who are invented (pictures from an image generator), yourself, or someone who agreed.

It needs a clone of [GNM](https://github.com/google/gnm) (Apache 2.0) installed with `pip install -e ".[predict]"` and `gnm_head.npz` of version 4 in the working folder. The models are 3.5 GB, and are loaded at the first run. No GPU is needed: about 3 minutes for a picture on 4 cores.

```bash
python3 fitref.py nia.npz nia/          # a folder of pictures, all of one size: one shape for all of them, an own pose for each
python3 check.py nia.npz nia/1.png 0      # the head over the first picture, and how many pixels its landmarks are off
FACE_WORK=... python3 ../face-model/tomodes.py nia.npz  # the shape as `modes` of a recipe
FACE_WORK=... python3 calm.py nia.npz 0 nia.surface      # what is left of an expression in the first picture, for `Face.surface`
python3 lids.py nia.npz nia-0-mesh.npz nia/1.png          # the fitted lids over the eyes, close up
python3 skinuv.py seen.png nia-0-mesh.npz:nia/1.png nia-2-mesh.npz:nia/3.png # what the pictures show of the skin, as a texture
KEEP=1 LINE=1 BROWS=brows.png TIMES=1.6,1.7,1.5 python3 delight.py skin.jpg # without the light, filled where nothing is seen: `skin.picture` of a recipe. TIMES: how much
                                        # lighter, so that it looks like the picture in the light of the page; measure it on forehead, cheek and chin.
                                        # KEEP: the eyes and lips stay as they are in the picture. Only when the fit lies on it to a pixel or two (lids.py).
                                        # BROWS: writes `brows.mask` of a recipe. LINE: paints a line of lashes and the wet corner of the eye
FACE_WORK=... python3 camera.py nia.npz 0            # the camera of the first picture in the space of our head: render from there
python3 over.py nia/1.png render.png over.jpg        # both beside and over each other
```

A fit to one picture is right from its own side only: two pictures of the same person gave shapes 5.5 mm apart. Use several. Google's own weights let the numbers go to 12 sigma for five pictures, with creases, and hide the lips in the expression: `LIKELY` holds both back, for pictures of a calm face. 

**The lens matters most.** The fitter takes a focal length as long as the picture is wide: a camera 40 cm from the face. With a portrait lens
the ears and the jaw then come out 15 to 20 % too wide, and the numbers unlikely. `LENS` says how many times longer it is: 3 for a head
that fills most of a picture at 85 mm. For one person it took the numbers from 2.3 sigma to 1.0, and the landmarks from 2 px to 1.1. Too long
does little harm (4.5 gives the same head). If in doubt, try some and take the one with the smallest distance.

What is not good yet is in [the queue](../../../human/plans/character-studio-queue.md).
