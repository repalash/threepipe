// impostor: the frames baked by ImpostorPlugin, drawn on a camera facing cutout mesh (both stages)
uniform sampler2D impAlbedo;
uniform sampler2D impNormalDepth;
// frames per side, frame content scale and offset in its cell, the largest mip level
uniform vec4 impParams;
// the bounding sphere of the object in its space: center, radius
uniform vec4 impSphere;
// alpha cut, parallax, the mip levels the normal atlas is smaller by, the share of the normals' spread that darkens
uniform vec4 impShade;
// the point of the sprite in the object's space
varying vec3 vImpPos;
// the camera in the object's space: its position (w 1), or the direction towards it for an orthographic camera (w 0)
flat varying vec4 vImpCam;
// the first frame of the three (grid xy) and which neighbour is the second (1: right, 0: lower), and their weights
flat varying vec3 vImpFrame;
flat varying vec3 vImpWeights;
// the object's space to view space, for the baked normals
flat varying mat3 vImpToView;
