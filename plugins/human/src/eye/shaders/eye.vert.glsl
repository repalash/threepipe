vEyePosition = position * eyeScale;
mat4 eyeInverse = inverse(modelViewMatrix);
vEyeCamera = isPerspectiveMatrix(projectionMatrix) ? eyeInverse[3].xyz * eyeScale : vEyePosition + 1000. * normalize(eyeInverse[2].xyz);
vEyeAxes = mat3(normalize(modelViewMatrix[0].xyz), normalize(modelViewMatrix[1].xyz), normalize(modelViewMatrix[2].xyz));
