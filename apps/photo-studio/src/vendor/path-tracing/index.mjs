/**
* Photo Studio v6.2 local shader changes: inline the coat BRDF and sample smooth solid dielectrics with Fresnel.
* @license
* @threepipe/plugin-path-tracing v0.3.0
* Copyright 2022-2026 repalash <palash@shaders.app>
* Apache-2.0 License
* See ./dependencies.txt for any bundled third-party dependencies and licenses.
*/
// Studio 6.3 — share the real-time beam model with direct and reflected light sampling.
import {projectionGLSL} from '../../profiles.js?v=58'
import { AViewerPluginSync, AdditiveBlending, BackSide, Box3, BufferAttribute, BufferGeometry, ByteType, ClampToEdgeWrapping, Clock, Color, DataArrayTexture, DataTexture, DataUtils, DoubleSide, EquirectangularReflectionMapping, FloatType, FrontSide, FullScreenQuad, HalfFloatType, IntType, Line3, LinearFilter, LinearMipMapLinearFilter, Matrix3, Matrix4, Mesh, MeshBasicMaterial, NearestFilter, NoBlending, NoColorSpace, NoToneMapping, NormalBlending, PerspectiveCamera, Plane, ProgressivePlugin, Quaternion, REVISION, RGBAFormat, RGBAIntegerFormat, RGFormat, RGIntegerFormat, Ray, RedFormat, RedIntegerFormat, RepeatWrapping, Scene, ShaderMaterial, ShortType, Source, Spherical, Triangle, UnsignedByteType, UnsignedIntType, UnsignedShortType, Vector2, Vector3, Vector4, WebGLArrayRenderTarget, WebGLRenderTarget, onChange, serialize, uiButton, uiConfig, uiFolderContainer, uiNumber, uiSlider, uiToggle, uiVector } from "threepipe";
var PRIMITIVE_INTERSECT_COST = 1.25;
var IS_LEAFNODE_FLAG = 65535;
var LEAFNODE_MASK_32 = -65536;
var FLOAT32_EPSILON = Math.pow(2, -24);
var SKIP_GENERATION = Symbol("SKIP_GENERATION");
var DEFAULT_OPTIONS = {
	strategy: 0,
	maxDepth: 40,
	targetLeafSize: 10,
	useSharedArrayBuffer: false,
	setBoundingBox: true,
	onProgress: null,
	indirect: false,
	verbose: true,
	range: null,
	[SKIP_GENERATION]: false
};
// ../../node_modules/three-mesh-bvh/src/utils/ArrayBoxUtilities.js
function arrayToBox(nodeIndex32, array, target) {
	target.min.x = array[nodeIndex32];
	target.min.y = array[nodeIndex32 + 1];
	target.min.z = array[nodeIndex32 + 2];
	target.max.x = array[nodeIndex32 + 3];
	target.max.y = array[nodeIndex32 + 4];
	target.max.z = array[nodeIndex32 + 5];
	return target;
}
function getLongestEdgeIndex(bounds) {
	let splitDimIdx = -1;
	let splitDist = -Infinity;
	for (let i = 0; i < 3; i++) {
		const dist = bounds[i + 3] - bounds[i];
		if (dist > splitDist) {
			splitDist = dist;
			splitDimIdx = i;
		}
	}
	return splitDimIdx;
}
function expandByPrimitiveBounds(startIndex, primitiveBounds, bounds) {
	for (let d = 0; d < 3; d++) {
		const tCenter = primitiveBounds[startIndex + 2 * d];
		const tHalf = primitiveBounds[startIndex + 2 * d + 1];
		const tMin = tCenter - tHalf;
		const tMax = tCenter + tHalf;
		if (tMin < bounds[d]) bounds[d] = tMin;
		if (tMax > bounds[d + 3]) bounds[d + 3] = tMax;
	}
}
function computeSurfaceArea(bounds) {
	const d0 = bounds[3] - bounds[0];
	const d1 = bounds[4] - bounds[1];
	const d2 = bounds[5] - bounds[2];
	return 2 * (d0 * d1 + d1 * d2 + d2 * d0);
}
// ../../node_modules/three-mesh-bvh/src/core/utils/nodeBufferUtils.js
function IS_LEAF(n16, uint16Array) {
	return uint16Array[n16 + 15] === IS_LEAFNODE_FLAG;
}
function OFFSET(n32, uint32Array) {
	return uint32Array[n32 + 6];
}
function COUNT(n16, uint16Array) {
	return uint16Array[n16 + 14];
}
function LEFT_NODE(n32) {
	return n32 + 8;
}
function RIGHT_NODE(n32, uint32Array) {
	return n32 + uint32Array[n32 + 6] * 8;
}
function SPLIT_AXIS(n32, uint32Array) {
	return uint32Array[n32 + 7];
}
function BOUNDING_DATA_INDEX(n32) {
	return n32;
}
// ../../node_modules/three-mesh-bvh/src/core/build/computeBoundsUtils.js
function getBounds(primitiveBounds, offset, count, target, centroidTarget) {
	let minx = Infinity;
	let miny = Infinity;
	let minz = Infinity;
	let maxx = -Infinity;
	let maxy = -Infinity;
	let maxz = -Infinity;
	let cminx = Infinity;
	let cminy = Infinity;
	let cminz = Infinity;
	let cmaxx = -Infinity;
	let cmaxy = -Infinity;
	let cmaxz = -Infinity;
	const boundsOffset = primitiveBounds.offset || 0;
	for (let i = (offset - boundsOffset) * 6, end = (offset + count - boundsOffset) * 6; i < end; i += 6) {
		const cx = primitiveBounds[i + 0];
		const hx = primitiveBounds[i + 1];
		const lx = cx - hx;
		const rx = cx + hx;
		if (lx < minx) minx = lx;
		if (rx > maxx) maxx = rx;
		if (cx < cminx) cminx = cx;
		if (cx > cmaxx) cmaxx = cx;
		const cy = primitiveBounds[i + 2];
		const hy = primitiveBounds[i + 3];
		const ly = cy - hy;
		const ry = cy + hy;
		if (ly < miny) miny = ly;
		if (ry > maxy) maxy = ry;
		if (cy < cminy) cminy = cy;
		if (cy > cmaxy) cmaxy = cy;
		const cz = primitiveBounds[i + 4];
		const hz = primitiveBounds[i + 5];
		const lz = cz - hz;
		const rz = cz + hz;
		if (lz < minz) minz = lz;
		if (rz > maxz) maxz = rz;
		if (cz < cminz) cminz = cz;
		if (cz > cmaxz) cmaxz = cz;
	}
	target[0] = minx;
	target[1] = miny;
	target[2] = minz;
	target[3] = maxx;
	target[4] = maxy;
	target[5] = maxz;
	centroidTarget[0] = cminx;
	centroidTarget[1] = cminy;
	centroidTarget[2] = cminz;
	centroidTarget[3] = cmaxx;
	centroidTarget[4] = cmaxy;
	centroidTarget[5] = cmaxz;
}
// ../../node_modules/three-mesh-bvh/src/core/build/splitUtils.js
var BIN_COUNT = 8;
var SWEEP_COUNT = 8;
var binCounts = /* @__PURE__ */ new Int32Array(BIN_COUNT);
var binBounds = /* @__PURE__ */ new Float32Array(48);
var binRightBounds = /* @__PURE__ */ new Float32Array(48);
var leftBounds = /* @__PURE__ */ new Float32Array(6);
var rightBounds = /* @__PURE__ */ new Float32Array(6);
var sweepOrder = /* @__PURE__ */ new Int32Array(SWEEP_COUNT);
var sweepRightBounds = /* @__PURE__ */ new Float32Array(48);
function expandBoundsAt(startIndex, primitiveBounds, bounds, offset) {
	for (let d = 0; d < 3; d++) {
		const center = primitiveBounds[startIndex + 2 * d];
		const half = primitiveBounds[startIndex + 2 * d + 1];
		const min = center - half;
		const max = center + half;
		if (min < bounds[offset + d]) bounds[offset + d] = min;
		if (max > bounds[offset + d + 3]) bounds[offset + d + 3] = max;
	}
}
function computeSurfaceAreaAt(array, offset) {
	const d0 = array[offset + 3] - array[offset];
	const d1 = array[offset + 4] - array[offset + 1];
	const d2 = array[offset + 5] - array[offset + 2];
	return 2 * (d0 * d1 + d1 * d2 + d2 * d0);
}
function getOptimalSplit(nodeBoundingData, centroidBoundingData, primitiveBounds, offset, count, strategy) {
	let axis = -1;
	let pos = 0;
	if (strategy === 0) {
		axis = getLongestEdgeIndex(centroidBoundingData);
		if (axis !== -1) pos = (centroidBoundingData[axis] + centroidBoundingData[axis + 3]) / 2;
	} else if (strategy === 1) {
		axis = getLongestEdgeIndex(nodeBoundingData);
		if (axis !== -1) pos = getAverage(primitiveBounds, offset, count, axis);
	} else if (strategy === 2) {
		const rootSurfaceArea = computeSurfaceArea(nodeBoundingData);
		let bestCost = PRIMITIVE_INTERSECT_COST * count;
		const boundsOffset = primitiveBounds.offset || 0;
		const cStart = (offset - boundsOffset) * 6;
		const cEnd = (offset + count - boundsOffset) * 6;
		for (let a = 0; a < 3; a++) {
			const axisLeft = centroidBoundingData[a];
			const binWidth = (centroidBoundingData[a + 3] - axisLeft) / BIN_COUNT;
			if (count < SWEEP_COUNT) {
				for (let i = 0; i < count; i++) {
					const c = cStart + i * 6;
					const center = primitiveBounds[c + 2 * a];
					let j = i;
					while (j > 0 && primitiveBounds[sweepOrder[j - 1] + 2 * a] > center) {
						sweepOrder[j] = sweepOrder[j - 1];
						j--;
					}
					sweepOrder[j] = c;
				}
				for (let d = 0; d < 3; d++) {
					leftBounds[d] = Infinity;
					leftBounds[d + 3] = -Infinity;
					rightBounds[d] = Infinity;
					rightBounds[d + 3] = -Infinity;
				}
				for (let i = count - 1; i >= 0; i--) {
					expandByPrimitiveBounds(sweepOrder[i], primitiveBounds, rightBounds);
					sweepRightBounds.set(rightBounds, i * 6);
				}
				for (let i = 0; i < count - 1; i++) {
					expandByPrimitiveBounds(sweepOrder[i], primitiveBounds, leftBounds);
					const candidate = primitiveBounds[sweepOrder[i + 1] + 2 * a];
					if (primitiveBounds[sweepOrder[i] + 2 * a] === candidate) continue;
					const leftCount = i + 1;
					const rightCount = count - leftCount;
					const leftProb = computeSurfaceArea(leftBounds) / rootSurfaceArea;
					const rightProb = computeSurfaceAreaAt(sweepRightBounds, leftCount * 6) / rootSurfaceArea;
					const cost = 1 + PRIMITIVE_INTERSECT_COST * (leftProb * leftCount + rightProb * rightCount);
					if (cost < bestCost) {
						axis = a;
						bestCost = cost;
						pos = candidate;
					}
				}
			} else {
				for (let i = 0; i < BIN_COUNT; i++) {
					binCounts[i] = 0;
					for (let d = 0; d < 3; d++) {
						binBounds[i * 6 + d] = Infinity;
						binBounds[i * 6 + d + 3] = -Infinity;
					}
				}
				for (let c = cStart; c < cEnd; c += 6) {
					let binIndex = ~~((primitiveBounds[c + 2 * a] - axisLeft) / binWidth);
					if (binIndex >= BIN_COUNT) binIndex = 7;
					binCounts[binIndex]++;
					expandBoundsAt(c, primitiveBounds, binBounds, binIndex * 6);
				}
				const last = 42;
				for (let d = 0; d < 6; d++) binRightBounds[last + d] = binBounds[last + d];
				for (let i = 6; i >= 0; i--) {
					const o = i * 6;
					const next = o + 6;
					for (let d = 0; d < 3; d++) {
						binRightBounds[o + d] = Math.min(binBounds[o + d], binRightBounds[next + d]);
						binRightBounds[o + d + 3] = Math.max(binBounds[o + d + 3], binRightBounds[next + d + 3]);
					}
				}
				let leftCount = 0;
				for (let i = 0; i < 7; i++) {
					const o = i * 6;
					const binCount = binCounts[i];
					if (binCount !== 0) for (let d = 0; d < 3; d++) if (leftCount === 0) {
						leftBounds[d] = binBounds[o + d];
						leftBounds[d + 3] = binBounds[o + d + 3];
					} else {
						leftBounds[d] = Math.min(leftBounds[d], binBounds[o + d]);
						leftBounds[d + 3] = Math.max(leftBounds[d + 3], binBounds[o + d + 3]);
					}
					leftCount += binCount;
					let leftProb = 0;
					let rightProb = 0;
					if (leftCount !== 0) leftProb = computeSurfaceArea(leftBounds) / rootSurfaceArea;
					const rightCount = count - leftCount;
					if (rightCount !== 0) rightProb = computeSurfaceAreaAt(binRightBounds, o + 6) / rootSurfaceArea;
					const cost = 1 + PRIMITIVE_INTERSECT_COST * (leftProb * leftCount + rightProb * rightCount);
					if (cost < bestCost) {
						axis = a;
						bestCost = cost;
						pos = axisLeft + binWidth + i * binWidth;
					}
				}
			}
		}
	} else console.warn(`BVH: Invalid build strategy value ${strategy} used.`);
	return {
		axis,
		pos
	};
}
function getAverage(primitiveBounds, offset, count, axis) {
	let avg = 0;
	const boundsOffset = primitiveBounds.offset;
	for (let i = offset, end = offset + count; i < end; i++) avg += primitiveBounds[(i - boundsOffset) * 6 + axis * 2];
	return avg / count;
}
// ../../node_modules/three-mesh-bvh/src/core/build/sortUtils.js
function partition(buffer, stride, primitiveBounds, offset, count, split) {
	let left = offset;
	let right = offset + count - 1;
	const pos = split.pos;
	const axisOffset = split.axis * 2;
	const boundsOffset = primitiveBounds.offset || 0;
	while (true) {
		while (left <= right && primitiveBounds[(left - boundsOffset) * 6 + axisOffset] < pos) left++;
		while (left <= right && primitiveBounds[(right - boundsOffset) * 6 + axisOffset] >= pos) right--;
		if (left < right) {
			for (let i = 0; i < stride; i++) {
				let t0 = buffer[left * stride + i];
				buffer[left * stride + i] = buffer[right * stride + i];
				buffer[right * stride + i] = t0;
			}
			for (let i = 0; i < 6; i++) {
				const l = left - boundsOffset;
				const r = right - boundsOffset;
				const tb = primitiveBounds[l * 6 + i];
				primitiveBounds[l * 6 + i] = primitiveBounds[r * 6 + i];
				primitiveBounds[r * 6 + i] = tb;
			}
			left++;
			right--;
		} else return left;
	}
}
// ../../node_modules/three-mesh-bvh/src/core/build/buildTree.js
var MAX_POINTER = Math.pow(2, 32);
var _nodeBounds = /* @__PURE__ */ new Float32Array(6);
var _centroidBounds = /* @__PURE__ */ new Float32Array(6);
function buildTree(bvh, primitiveBounds, offset, count, options, loadRange) {
	const { maxDepth, verbose, targetLeafSize, _strictLeafSize = Infinity, strategy, onProgress, useSharedArrayBuffer = false } = options;
	const partitionBuffer = bvh.primitiveBuffer;
	const partitionStride = bvh.primitiveBufferStride;
	const buffer = new (useSharedArrayBuffer ? SharedArrayBuffer : ArrayBuffer)(32 * Math.max(1, 2 * Math.ceil(count) - 1));
	const float32Array = new Float32Array(buffer);
	const uint32Array = new Uint32Array(buffer);
	const uint16Array = new Uint16Array(buffer);
	let nodeCount = 0;
	let reachedMaxDepth = false;
	getBounds(primitiveBounds, offset, count, _nodeBounds, _centroidBounds);
	splitNode(offset, count, 0);
	return buffer.slice(0, nodeCount * 32);
	function triggerProgress(primitivesProcessed) {
		if (onProgress) onProgress((primitivesProcessed - loadRange.offset) / loadRange.count);
	}
	function writeLeaf(node32, offset, count) {
		const node16 = node32 * 2;
		uint32Array[node32 + 6] = offset;
		uint16Array[node16 + 14] = count;
		uint16Array[node16 + 15] = IS_LEAFNODE_FLAG;
		triggerProgress(offset + count);
	}
	function splitNode(offset, count, depth) {
		const nodeIndex = nodeCount++;
		const node32 = nodeIndex * 8;
		float32Array.set(_nodeBounds, node32);
		if (!reachedMaxDepth && depth >= maxDepth) {
			reachedMaxDepth = true;
			if (verbose) console.warn(`BVH: Max depth of ${maxDepth} reached when generating BVH. Consider increasing maxDepth.`);
		}
		const mustSplit = count > _strictLeafSize;
		if (count <= targetLeafSize && !mustSplit || depth >= maxDepth) {
			writeLeaf(node32, offset, count);
			return;
		}
		const split = getOptimalSplit(_nodeBounds, _centroidBounds, primitiveBounds, offset, count, strategy);
		let splitOffset = split.axis === -1 ? -1 : partition(partitionBuffer, partitionStride, primitiveBounds, offset, count, split);
		if (split.axis === -1 || splitOffset === offset || splitOffset === offset + count) {
			if (!mustSplit) {
				writeLeaf(node32, offset, count);
				return;
			}
			split.axis = Math.max(0, getLongestEdgeIndex(_nodeBounds));
			splitOffset = offset + Math.max(1, Math.floor(count / 2));
		}
		uint32Array[node32 + 7] = split.axis;
		const leftCount = splitOffset - offset;
		getBounds(primitiveBounds, offset, leftCount, _nodeBounds, _centroidBounds);
		splitNode(offset, leftCount, depth + 1);
		const relativeRightIndex = nodeCount - nodeIndex;
		if (relativeRightIndex > MAX_POINTER) throw new Error("MeshBVH: Cannot store relative child node offset greater than 32 bits.");
		uint32Array[node32 + 6] = relativeRightIndex;
		const rightCount = count - leftCount;
		getBounds(primitiveBounds, splitOffset, rightCount, _nodeBounds, _centroidBounds);
		splitNode(splitOffset, rightCount, depth + 1);
	}
}
function buildPackedTree(bvh, options) {
	const rootRanges = bvh.getRootRanges(options.range);
	const firstRange = rootRanges[0];
	const lastRange = rootRanges[rootRanges.length - 1];
	const fullRange = {
		offset: firstRange.offset,
		count: lastRange.offset + lastRange.count - firstRange.offset
	};
	const primitiveBounds = new Float32Array(6 * fullRange.count);
	primitiveBounds.offset = fullRange.offset;
	bvh.computePrimitiveBounds(fullRange.offset, fullRange.count, primitiveBounds);
	bvh._roots = rootRanges.map((range) => {
		return buildTree(bvh, primitiveBounds, range.offset, range.count, options, fullRange);
	});
}
// ../../node_modules/three-mesh-bvh/src/utils/PrimitivePool.js
var PrimitivePool = class {
	constructor(getNewPrimitive) {
		this._getNewPrimitive = getNewPrimitive;
		this._primitives = [];
	}
	getPrimitive() {
		const primitives = this._primitives;
		if (primitives.length === 0) return this._getNewPrimitive();
		else return primitives.pop();
	}
	releasePrimitive(primitive) {
		this._primitives.push(primitive);
	}
};
// ../../node_modules/three-mesh-bvh/src/core/utils/BufferStack.js
var _BufferStack = class {
	constructor() {
		this.float32Array = null;
		this.uint16Array = null;
		this.uint32Array = null;
		const stack = [];
		let prevBuffer = null;
		this.setBuffer = (buffer) => {
			if (prevBuffer) stack.push(prevBuffer);
			prevBuffer = buffer;
			this.float32Array = new Float32Array(buffer);
			this.uint16Array = new Uint16Array(buffer);
			this.uint32Array = new Uint32Array(buffer);
		};
		this.clearBuffer = () => {
			prevBuffer = null;
			this.float32Array = null;
			this.uint16Array = null;
			this.uint32Array = null;
			if (stack.length !== 0) this.setBuffer(stack.pop());
		};
	}
};
var BufferStack = /* @__PURE__ */ new _BufferStack();
// ../../node_modules/three-mesh-bvh/src/core/cast/shapecast.js
var _box1;
var _box2;
var boxStack = [];
var boxPool = /* @__PURE__ */ new PrimitivePool(() => new Box3());
function shapecast(bvh, root, intersectsBounds, intersectsRange, boundsTraverseOrder, nodeOffset) {
	_box1 = boxPool.getPrimitive();
	_box2 = boxPool.getPrimitive();
	boxStack.push(_box1, _box2);
	BufferStack.setBuffer(bvh._roots[root]);
	const result = shapecastTraverse(0, bvh.geometry, intersectsBounds, intersectsRange, boundsTraverseOrder, nodeOffset);
	BufferStack.clearBuffer();
	boxPool.releasePrimitive(_box1);
	boxPool.releasePrimitive(_box2);
	boxStack.pop();
	boxStack.pop();
	const length = boxStack.length;
	if (length > 0) {
		_box2 = boxStack[length - 1];
		_box1 = boxStack[length - 2];
	}
	return result;
}
function shapecastTraverse(nodeIndex32, geometry, intersectsBoundsFunc, intersectsRangeFunc, nodeScoreFunc = null, nodeIndexOffset = 0, depth = 0) {
	const { float32Array, uint16Array, uint32Array } = BufferStack;
	let nodeIndex16 = nodeIndex32 * 2;
	if (IS_LEAF(nodeIndex16, uint16Array)) {
		const offset = OFFSET(nodeIndex32, uint32Array);
		const count = COUNT(nodeIndex16, uint16Array);
		arrayToBox(BOUNDING_DATA_INDEX(nodeIndex32), float32Array, _box1);
		return intersectsRangeFunc(offset, count, false, depth, nodeIndexOffset + nodeIndex32 / 8, _box1);
	} else {
		const left = LEFT_NODE(nodeIndex32);
		const right = RIGHT_NODE(nodeIndex32, uint32Array);
		let c1 = left;
		let c2 = right;
		let score1, score2;
		let box1, box2;
		if (nodeScoreFunc) {
			box1 = _box1;
			box2 = _box2;
			arrayToBox(BOUNDING_DATA_INDEX(c1), float32Array, box1);
			arrayToBox(BOUNDING_DATA_INDEX(c2), float32Array, box2);
			score1 = nodeScoreFunc(box1);
			score2 = nodeScoreFunc(box2);
			if (score2 < score1) {
				c1 = right;
				c2 = left;
				const temp = score1;
				score1 = score2;
				score2 = temp;
				box1 = box2;
			}
		}
		if (!box1) {
			box1 = _box1;
			arrayToBox(BOUNDING_DATA_INDEX(c1), float32Array, box1);
		}
		const isC1Leaf = IS_LEAF(c1 * 2, uint16Array);
		const c1Intersection = intersectsBoundsFunc(box1, isC1Leaf, score1, depth + 1, nodeIndexOffset + c1 / 8);
		let c1StopTraversal;
		if (c1Intersection === 2) {
			const offset = getLeftOffset(c1);
			c1StopTraversal = intersectsRangeFunc(offset, getRightEndOffset(c1) - offset, true, depth + 1, nodeIndexOffset + c1 / 8, box1);
		} else c1StopTraversal = c1Intersection && shapecastTraverse(c1, geometry, intersectsBoundsFunc, intersectsRangeFunc, nodeScoreFunc, nodeIndexOffset, depth + 1);
		if (c1StopTraversal) return true;
		box2 = _box2;
		arrayToBox(BOUNDING_DATA_INDEX(c2), float32Array, box2);
		const isC2Leaf = IS_LEAF(c2 * 2, uint16Array);
		const c2Intersection = intersectsBoundsFunc(box2, isC2Leaf, score2, depth + 1, nodeIndexOffset + c2 / 8);
		let c2StopTraversal;
		if (c2Intersection === 2) {
			const offset = getLeftOffset(c2);
			c2StopTraversal = intersectsRangeFunc(offset, getRightEndOffset(c2) - offset, true, depth + 1, nodeIndexOffset + c2 / 8, box2);
		} else c2StopTraversal = c2Intersection && shapecastTraverse(c2, geometry, intersectsBoundsFunc, intersectsRangeFunc, nodeScoreFunc, nodeIndexOffset, depth + 1);
		if (c2StopTraversal) return true;
		return false;
		function getLeftOffset(nodeIndex32) {
			const { uint16Array, uint32Array } = BufferStack;
			let nodeIndex16 = nodeIndex32 * 2;
			while (!IS_LEAF(nodeIndex16, uint16Array)) {
				nodeIndex32 = LEFT_NODE(nodeIndex32);
				nodeIndex16 = nodeIndex32 * 2;
			}
			return OFFSET(nodeIndex32, uint32Array);
		}
		function getRightEndOffset(nodeIndex32) {
			const { uint16Array, uint32Array } = BufferStack;
			let nodeIndex16 = nodeIndex32 * 2;
			while (!IS_LEAF(nodeIndex16, uint16Array)) {
				nodeIndex32 = RIGHT_NODE(nodeIndex32, uint32Array);
				nodeIndex16 = nodeIndex32 * 2;
			}
			return OFFSET(nodeIndex32, uint32Array) + COUNT(nodeIndex16, uint16Array);
		}
	}
}
// ../../node_modules/three-mesh-bvh/src/core/cast/bvhcast.js
var _bufferStack1 = /* @__PURE__ */ new BufferStack.constructor();
var _bufferStack2 = /* @__PURE__ */ new BufferStack.constructor();
var _boxPool = /* @__PURE__ */ new PrimitivePool(() => new Box3());
var _leftBox1 = /* @__PURE__ */ new Box3();
var _rightBox1 = /* @__PURE__ */ new Box3();
var _leftBox2 = /* @__PURE__ */ new Box3();
var _rightBox2 = /* @__PURE__ */ new Box3();
var _active = false;
function bvhcast(bvh, otherBvh, matrixToLocal, intersectsRanges) {
	if (_active) throw new Error("MeshBVH: Recursive calls to bvhcast not supported.");
	_active = true;
	const roots = bvh._roots;
	const otherRoots = otherBvh._roots;
	let result;
	let nodeOffset1 = 0;
	let nodeOffset2 = 0;
	const invMat = new Matrix4().copy(matrixToLocal).invert();
	for (let i = 0, il = roots.length; i < il; i++) {
		_bufferStack1.setBuffer(roots[i]);
		nodeOffset2 = 0;
		const localBox = _boxPool.getPrimitive();
		arrayToBox(BOUNDING_DATA_INDEX(0), _bufferStack1.float32Array, localBox);
		localBox.applyMatrix4(invMat);
		for (let j = 0, jl = otherRoots.length; j < jl; j++) {
			_bufferStack2.setBuffer(otherRoots[j]);
			result = _traverse(0, 0, matrixToLocal, invMat, intersectsRanges, nodeOffset1, nodeOffset2, 0, 0, localBox);
			_bufferStack2.clearBuffer();
			nodeOffset2 += otherRoots[j].byteLength / 32;
			if (result) break;
		}
		_boxPool.releasePrimitive(localBox);
		_bufferStack1.clearBuffer();
		nodeOffset1 += roots[i].byteLength / 32;
		if (result) break;
	}
	_active = false;
	return result;
}
function _traverse(node1Index32, node2Index32, matrix2to1, matrix1to2, intersectsRangesFunc, node1IndexOffset = 0, node2IndexOffset = 0, depth1 = 0, depth2 = 0, currBox = null, reversed = false) {
	let bufferStack1, bufferStack2;
	if (reversed) {
		bufferStack1 = _bufferStack2;
		bufferStack2 = _bufferStack1;
	} else {
		bufferStack1 = _bufferStack1;
		bufferStack2 = _bufferStack2;
	}
	const float32Array1 = bufferStack1.float32Array, uint32Array1 = bufferStack1.uint32Array, uint16Array1 = bufferStack1.uint16Array, float32Array2 = bufferStack2.float32Array, uint32Array2 = bufferStack2.uint32Array, uint16Array2 = bufferStack2.uint16Array;
	const node1Index16 = node1Index32 * 2;
	const node2Index16 = node2Index32 * 2;
	const isLeaf1 = IS_LEAF(node1Index16, uint16Array1);
	const isLeaf2 = IS_LEAF(node2Index16, uint16Array2);
	let result = false;
	if (isLeaf2 && isLeaf1) {
		if (reversed) result = intersectsRangesFunc(OFFSET(node2Index32, uint32Array2), COUNT(node2Index32 * 2, uint16Array2), OFFSET(node1Index32, uint32Array1), COUNT(node1Index32 * 2, uint16Array1), depth2, node2IndexOffset + node2Index32 / 8, depth1, node1IndexOffset + node1Index32 / 8);
		else result = intersectsRangesFunc(OFFSET(node1Index32, uint32Array1), COUNT(node1Index32 * 2, uint16Array1), OFFSET(node2Index32, uint32Array2), COUNT(node2Index32 * 2, uint16Array2), depth1, node1IndexOffset + node1Index32 / 8, depth2, node2IndexOffset + node2Index32 / 8);
	} else if (isLeaf2) {
		const newBox = _boxPool.getPrimitive();
		arrayToBox(BOUNDING_DATA_INDEX(node2Index32), float32Array2, newBox);
		newBox.applyMatrix4(matrix2to1);
		const cl1 = LEFT_NODE(node1Index32);
		const cr1 = RIGHT_NODE(node1Index32, uint32Array1);
		arrayToBox(BOUNDING_DATA_INDEX(cl1), float32Array1, _leftBox1);
		arrayToBox(BOUNDING_DATA_INDEX(cr1), float32Array1, _rightBox1);
		const intersectCl1 = newBox.intersectsBox(_leftBox1);
		const intersectCr1 = newBox.intersectsBox(_rightBox1);
		result = intersectCl1 && _traverse(node2Index32, cl1, matrix1to2, matrix2to1, intersectsRangesFunc, node2IndexOffset, node1IndexOffset, depth2, depth1 + 1, newBox, !reversed) || intersectCr1 && _traverse(node2Index32, cr1, matrix1to2, matrix2to1, intersectsRangesFunc, node2IndexOffset, node1IndexOffset, depth2, depth1 + 1, newBox, !reversed);
		_boxPool.releasePrimitive(newBox);
	} else {
		const cl2 = LEFT_NODE(node2Index32);
		const cr2 = RIGHT_NODE(node2Index32, uint32Array2);
		arrayToBox(BOUNDING_DATA_INDEX(cl2), float32Array2, _leftBox2);
		arrayToBox(BOUNDING_DATA_INDEX(cr2), float32Array2, _rightBox2);
		const leftIntersects = currBox.intersectsBox(_leftBox2);
		const rightIntersects = currBox.intersectsBox(_rightBox2);
		if (leftIntersects && rightIntersects) result = _traverse(node1Index32, cl2, matrix2to1, matrix1to2, intersectsRangesFunc, node1IndexOffset, node2IndexOffset, depth1, depth2 + 1, currBox, reversed) || _traverse(node1Index32, cr2, matrix2to1, matrix1to2, intersectsRangesFunc, node1IndexOffset, node2IndexOffset, depth1, depth2 + 1, currBox, reversed);
		else if (leftIntersects) {
			if (isLeaf1) result = _traverse(node1Index32, cl2, matrix2to1, matrix1to2, intersectsRangesFunc, node1IndexOffset, node2IndexOffset, depth1, depth2 + 1, currBox, reversed);
			else {
				const newBox = _boxPool.getPrimitive();
				newBox.copy(_leftBox2).applyMatrix4(matrix2to1);
				const cl1 = LEFT_NODE(node1Index32);
				const cr1 = RIGHT_NODE(node1Index32, uint32Array1);
				arrayToBox(BOUNDING_DATA_INDEX(cl1), float32Array1, _leftBox1);
				arrayToBox(BOUNDING_DATA_INDEX(cr1), float32Array1, _rightBox1);
				const intersectCl1 = newBox.intersectsBox(_leftBox1);
				const intersectCr1 = newBox.intersectsBox(_rightBox1);
				result = intersectCl1 && _traverse(cl2, cl1, matrix1to2, matrix2to1, intersectsRangesFunc, node2IndexOffset, node1IndexOffset, depth2, depth1 + 1, newBox, !reversed) || intersectCr1 && _traverse(cl2, cr1, matrix1to2, matrix2to1, intersectsRangesFunc, node2IndexOffset, node1IndexOffset, depth2, depth1 + 1, newBox, !reversed);
				_boxPool.releasePrimitive(newBox);
			}
		} else if (rightIntersects) {
			if (isLeaf1) result = _traverse(node1Index32, cr2, matrix2to1, matrix1to2, intersectsRangesFunc, node1IndexOffset, node2IndexOffset, depth1, depth2 + 1, currBox, reversed);
			else {
				const newBox = _boxPool.getPrimitive();
				newBox.copy(_rightBox2).applyMatrix4(matrix2to1);
				const cl1 = LEFT_NODE(node1Index32);
				const cr1 = RIGHT_NODE(node1Index32, uint32Array1);
				arrayToBox(BOUNDING_DATA_INDEX(cl1), float32Array1, _leftBox1);
				arrayToBox(BOUNDING_DATA_INDEX(cr1), float32Array1, _rightBox1);
				const intersectCl1 = newBox.intersectsBox(_leftBox1);
				const intersectCr1 = newBox.intersectsBox(_rightBox1);
				result = intersectCl1 && _traverse(cr2, cl1, matrix1to2, matrix2to1, intersectsRangesFunc, node2IndexOffset, node1IndexOffset, depth2, depth1 + 1, newBox, !reversed) || intersectCr1 && _traverse(cr2, cr1, matrix1to2, matrix2to1, intersectsRangesFunc, node2IndexOffset, node1IndexOffset, depth2, depth1 + 1, newBox, !reversed);
				_boxPool.releasePrimitive(newBox);
			}
		}
	}
	return result;
}
// ../../node_modules/three-mesh-bvh/src/core/BVHTraversalHelper.js
var BVHTraversalHelper = new class {
	constructor() {
		let buffer = null;
		let uint32Array = null;
		let uint16Array = null;
		let traversing = false;
		this.root = null;
		this.buffer = null;
		this.uint32Array = null;
		this.uint16Array = null;
		this.setBVH = (bvh, root) => {
			if (traversing) throw new Error("BVHTraversalHelper: cannot call setBVH during an active traversal.");
			this.root = root;
			this.buffer = buffer = bvh._roots[root];
			this.uint16Array = uint16Array = new Uint16Array(buffer);
			this.uint32Array = uint32Array = new Uint32Array(buffer);
		};
		this.reset = () => {
			this.root = null;
			this.buffer = buffer = null;
			this.uint16Array = uint16Array = null;
			this.uint32Array = uint32Array = null;
		};
		this.getRangeStart = (node32Index) => {
			let node16Index = node32Index * 2;
			while (!IS_LEAF(node16Index, uint16Array)) {
				node32Index = LEFT_NODE(node32Index);
				node16Index = node32Index * 2;
			}
			return OFFSET(node32Index, uint32Array);
		};
		this.getRangeEnd = (node32Index) => {
			let node16Index = node32Index * 2;
			while (!IS_LEAF(node16Index, uint16Array)) {
				node32Index = RIGHT_NODE(node32Index, uint32Array);
				node16Index = node32Index * 2;
			}
			return OFFSET(node32Index, uint32Array) + COUNT(node16Index, uint16Array);
		};
		const walk = (callback, node32Index, depth) => {
			const isLeaf = IS_LEAF(node32Index * 2, uint16Array);
			if (!callback(depth, isLeaf, node32Index) && !isLeaf) {
				const left = LEFT_NODE(node32Index);
				const right = RIGHT_NODE(node32Index, uint32Array);
				walk(callback, left, depth + 1);
				walk(callback, right, depth + 1);
			}
		};
		this.traverseBuffer = (callback) => {
			if (traversing) throw new Error("BVHTraversalHelper: cannot start a traversal during an active traversal.");
			traversing = true;
			try {
				walk(callback, 0, 0);
			} finally {
				traversing = false;
			}
		};
		this.traverse = (callback) => {
			this.traverseBuffer((depth, isLeaf, node32Index) => {
				if (isLeaf) {
					const node16Index = node32Index * 2;
					const offset = uint32Array[node32Index + 6];
					const count = uint16Array[node16Index + 14];
					return callback(depth, isLeaf, new Float32Array(buffer, node32Index * 4, 6), offset, count);
				} else {
					const splitAxis = SPLIT_AXIS(node32Index, uint32Array);
					return callback(depth, isLeaf, new Float32Array(buffer, node32Index * 4, 6), splitAxis);
				}
			});
		};
	}
}();
// ../../node_modules/three-mesh-bvh/src/core/BVH.js
/** @import { Matrix4 } from 'threepipe' */
var _tempBox = /* @__PURE__ */ new Box3();
var _tempBuffer = /* @__PURE__ */ new Float32Array(6);
/**
* @callback BoundsTraverseOrderCallback
* @param {Box3} box
* @returns {number}
*/
/**
* @callback IntersectsBoundsCallback
* @param {Box3} box
* @param {boolean} isLeaf
* @param {number|undefined} score
* @param {number} depth
* @param {number} nodeIndex
* @returns {number}
*/
/**
* @callback IntersectsRangeCallback
* @param {number} offset
* @param {number} count
* @param {boolean} contained
* @param {number} depth
* @param {number} nodeIndex
* @param {Box3} box
* @returns {boolean}
*/
/**
* @callback IntersectsRangesCallback
* @param {number} offset1
* @param {number} count1
* @param {number} offset2
* @param {number} count2
* @param {number} depth1
* @param {number} nodeIndex1
* @param {number} depth2
* @param {number} nodeIndex2
* @returns {boolean}
*/
/**
* Abstract base class for BVH implementations. Provides core tree traversal and spatial query
* methods. Subclasses implement primitive-specific logic by overriding `writePrimitiveBounds`
* and related internal methods.
*/
var BVH = class {
	constructor() {
		this._roots = null;
		this.primitiveBuffer = null;
		this.primitiveBufferStride = null;
	}
	init(options) {
		options = {
			...DEFAULT_OPTIONS,
			...options
		};
		if ("maxLeafSize" in options) {
			console.warn("BVH: \"maxLeafSize\" option has been deprecated. Use \"targetLeafSize\", instead.");
			options = {
				...options,
				targetLeafSize: options.maxLeafSize
			};
		}
		buildPackedTree(this, options);
	}
	getRootRanges() {
		throw new Error("BVH: getRootRanges() not implemented");
	}
	writePrimitiveBounds() {
		throw new Error("BVH: writePrimitiveBounds() not implemented");
	}
	writePrimitiveRangeBounds(offset, count, targetBuffer, baseIndex) {
		let minX = Infinity;
		let minY = Infinity;
		let minZ = Infinity;
		let maxX = -Infinity;
		let maxY = -Infinity;
		let maxZ = -Infinity;
		for (let i = offset, end = offset + count; i < end; i++) {
			this.writePrimitiveBounds(i, _tempBuffer, 0);
			const [lx, ly, lz, rx, ry, rz] = _tempBuffer;
			if (lx < minX) minX = lx;
			if (rx > maxX) maxX = rx;
			if (ly < minY) minY = ly;
			if (ry > maxY) maxY = ry;
			if (lz < minZ) minZ = lz;
			if (rz > maxZ) maxZ = rz;
		}
		targetBuffer[baseIndex + 0] = minX;
		targetBuffer[baseIndex + 1] = minY;
		targetBuffer[baseIndex + 2] = minZ;
		targetBuffer[baseIndex + 3] = maxX;
		targetBuffer[baseIndex + 4] = maxY;
		targetBuffer[baseIndex + 5] = maxZ;
		return targetBuffer;
	}
	computePrimitiveBounds(offset, count, targetBuffer) {
		const boundsOffset = targetBuffer.offset || 0;
		for (let i = offset, end = offset + count; i < end; i++) {
			this.writePrimitiveBounds(i, _tempBuffer, 0);
			const [lx, ly, lz, rx, ry, rz] = _tempBuffer;
			const cx = (lx + rx) / 2;
			const cy = (ly + ry) / 2;
			const cz = (lz + rz) / 2;
			const hx = (rx - lx) / 2;
			const hy = (ry - ly) / 2;
			const hz = (rz - lz) / 2;
			const baseIndex = (i - boundsOffset) * 6;
			targetBuffer[baseIndex + 0] = cx;
			targetBuffer[baseIndex + 1] = hx + (Math.abs(cx) + hx) * FLOAT32_EPSILON;
			targetBuffer[baseIndex + 2] = cy;
			targetBuffer[baseIndex + 3] = hy + (Math.abs(cy) + hy) * FLOAT32_EPSILON;
			targetBuffer[baseIndex + 4] = cz;
			targetBuffer[baseIndex + 5] = hz + (Math.abs(cz) + hz) * FLOAT32_EPSILON;
		}
		return targetBuffer;
	}
	/**
	* Adjusts all primitive offsets stored in the BVH leaf nodes by the given value. Useful when
	* geometry buffers have been shifted or compacted (e.g. when merging geometries).
	* @param {number} offset
	*/
	shiftPrimitiveOffsets(offset) {
		const indirectBuffer = this._indirectBuffer;
		if (indirectBuffer) for (let i = 0, l = indirectBuffer.length; i < l; i++) indirectBuffer[i] += offset;
		else {
			const roots = this._roots;
			for (let rootIndex = 0; rootIndex < roots.length; rootIndex++) {
				const root = roots[rootIndex];
				const uint32Array = new Uint32Array(root);
				const uint16Array = new Uint16Array(root);
				const totalNodes = root.byteLength / 32;
				for (let node = 0; node < totalNodes; node++) {
					const node32Index = 8 * node;
					if (IS_LEAF(2 * node32Index, uint16Array)) uint32Array[node32Index + 6] += offset;
				}
			}
		}
	}
	/**
	* Traverses all nodes of the BVH, invoking a callback for each node.
	*
	* For leaf nodes the callback receives `( depth, isLeaf, boundingData, offset, count )`.
	* For internal nodes it receives `( depth, isLeaf, boundingData, splitAxis )` and may
	* return `true` to stop descending into that node's children.
	*
	* @param {Function} callback
	* @param {number} [rootIndex=0]
	*/
	traverse(callback, rootIndex = 0) {
		BVHTraversalHelper.setBVH(this, rootIndex);
		BVHTraversalHelper.traverse(callback);
		BVHTraversalHelper.reset();
	}
	/**
	* Refits all BVH node bounds to reflect the current primitive positions. Faster than
	* rebuilding the BVH but produces a less optimal tree after large vertex deformations.
	*/
	refit() {
		const roots = this._roots;
		for (let rootIndex = 0, rootCount = roots.length; rootIndex < rootCount; rootIndex++) {
			const buffer = roots[rootIndex];
			const uint32Array = new Uint32Array(buffer);
			const uint16Array = new Uint16Array(buffer);
			const float32Array = new Float32Array(buffer);
			const totalNodes = buffer.byteLength / 32;
			for (let nodeIndex = totalNodes - 1; nodeIndex >= 0; nodeIndex--) {
				const nodeIndex32 = nodeIndex * 8;
				const nodeIndex16 = nodeIndex32 * 2;
				if (IS_LEAF(nodeIndex16, uint16Array)) {
					const offset = OFFSET(nodeIndex32, uint32Array);
					const count = COUNT(nodeIndex16, uint16Array);
					this.writePrimitiveRangeBounds(offset, count, _tempBuffer, 0);
					float32Array.set(_tempBuffer, nodeIndex32);
				} else {
					const left = LEFT_NODE(nodeIndex32);
					const right = RIGHT_NODE(nodeIndex32, uint32Array);
					for (let i = 0; i < 3; i++) {
						const leftMin = float32Array[left + i];
						const leftMax = float32Array[left + i + 3];
						const rightMin = float32Array[right + i];
						const rightMax = float32Array[right + i + 3];
						float32Array[nodeIndex32 + i] = leftMin < rightMin ? leftMin : rightMin;
						float32Array[nodeIndex32 + i + 3] = leftMax > rightMax ? leftMax : rightMax;
					}
				}
			}
		}
	}
	/**
	* Computes the axis-aligned bounding box of all primitives in the BVH.
	* @param {Box3} target - Target box to write the result into.
	* @returns {Box3}
	*/
	getBoundingBox(target) {
		target.makeEmpty();
		this._roots.forEach((buffer) => {
			arrayToBox(0, new Float32Array(buffer), _tempBox);
			target.union(_tempBox);
		});
		return target;
	}
	/**
	* A generalized traversal function for performing spatial queries against the BVH. Returns
	* `true` as soon as a primitive has been reported as intersected. The tree is traversed
	* depth-first; `boundsTraverseOrder` controls which child is visited first. Returning
	* `CONTAINED` from `intersectsBounds` skips further child traversal and intersects all
	* primitives in that subtree immediately.
	*
	* @param {Object} callbacks
	* @param {IntersectsBoundsCallback} callbacks.intersectsBounds
	* @param {IntersectsRangeCallback} [callbacks.intersectsRange]
	* @param {BoundsTraverseOrderCallback} [callbacks.boundsTraverseOrder]
	* @returns {boolean}
	*/
	shapecast(callbacks) {
		let { boundsTraverseOrder, intersectsBounds, intersectsRange, intersectsPrimitive, scratchPrimitive, iterate } = callbacks;
		if (intersectsRange && intersectsPrimitive) {
			const originalIntersectsRange = intersectsRange;
			intersectsRange = (offset, count, contained, depth, nodeIndex) => {
				if (!originalIntersectsRange(offset, count, contained, depth, nodeIndex)) return iterate(offset, count, this, intersectsPrimitive, contained, depth, scratchPrimitive);
				return true;
			};
		} else if (!intersectsRange) {
			if (intersectsPrimitive) intersectsRange = (offset, count, contained, depth) => {
				return iterate(offset, count, this, intersectsPrimitive, contained, depth, scratchPrimitive);
			};
			else intersectsRange = (offset, count, contained) => {
				return contained;
			};
		}
		let result = false;
		let nodeOffset = 0;
		const roots = this._roots;
		for (let i = 0, l = roots.length; i < l; i++) {
			const root = roots[i];
			result = shapecast(this, i, intersectsBounds, intersectsRange, boundsTraverseOrder, nodeOffset);
			if (result) break;
			nodeOffset += root.byteLength / 32;
		}
		return result;
	}
	/**
	* Simultaneously traverses two BVH structures to find intersecting primitive pairs. Returns
	* `true` as soon as any intersection is reported. Both trees are traversed depth-first with
	* alternating descent. `matrixToLocal` transforms `otherBvh` into the local space of this BVH.
	*
	* @param {BVH} otherBvh
	* @param {Matrix4} matrixToLocal
	* @param {Object} callbacks
	* @param {IntersectsRangesCallback} callbacks.intersectsRanges
	* @returns {boolean}
	*/
	bvhcast(otherBvh, matrixToLocal, callbacks) {
		let { intersectsRanges } = callbacks;
		return bvhcast(this, otherBvh, matrixToLocal, intersectsRanges);
	}
};
// ../../node_modules/three-mesh-bvh/src/utils/BufferUtils.js
function isSharedArrayBufferSupported() {
	return typeof SharedArrayBuffer !== "undefined";
}
// ../../node_modules/three-mesh-bvh/src/core/build/geometryUtils.js
function getVertexCount(geo) {
	return geo.index ? geo.index.count : geo.attributes.position.count;
}
function getTriCount(geo) {
	return getVertexCount(geo) / 3;
}
function getIndexArray(vertexCount, BufferConstructor = ArrayBuffer) {
	if (vertexCount > 65535) return new Uint32Array(new BufferConstructor(4 * vertexCount));
	else return new Uint16Array(new BufferConstructor(2 * vertexCount));
}
function ensureIndex(geo, options) {
	if (!geo.index) {
		const vertexCount = geo.attributes.position.count;
		const index = getIndexArray(vertexCount, options.useSharedArrayBuffer ? SharedArrayBuffer : ArrayBuffer);
		geo.setIndex(new BufferAttribute(index, 1));
		for (let i = 0; i < vertexCount; i++) index[i] = i;
	}
}
function getFullPrimitiveRange(geo, range, stride) {
	const primitiveCount = getVertexCount(geo) / stride;
	const drawRange = range ? range : geo.drawRange;
	const start = drawRange.start / stride;
	const end = (drawRange.start + drawRange.count) / stride;
	const offset = Math.max(0, start);
	const count = Math.min(primitiveCount, end) - offset;
	return {
		offset: Math.floor(offset),
		count: Math.floor(count)
	};
}
function getPrimitiveGroupRanges(geo, stride) {
	return geo.groups.map((group) => ({
		offset: group.start / stride,
		count: group.count / stride
	}));
}
function getRootPrimitiveRanges(geo, range, stride) {
	const drawRange = getFullPrimitiveRange(geo, range, stride);
	const primitiveRanges = getPrimitiveGroupRanges(geo, stride);
	if (!primitiveRanges.length) return [drawRange];
	const ranges = [];
	const drawRangeStart = drawRange.offset;
	const drawRangeEnd = drawRange.offset + drawRange.count;
	const primitiveCount = getVertexCount(geo) / stride;
	const events = [];
	for (const group of primitiveRanges) {
		const { offset, count } = group;
		const groupStart = offset;
		const groupEnd = offset + (isFinite(count) ? count : primitiveCount - offset);
		if (groupStart < drawRangeEnd && groupEnd > drawRangeStart) {
			events.push({
				pos: Math.max(drawRangeStart, groupStart),
				isStart: true
			});
			events.push({
				pos: Math.min(drawRangeEnd, groupEnd),
				isStart: false
			});
		}
	}
	events.sort((a, b) => {
		if (a.pos !== b.pos) return a.pos - b.pos;
		else return a.type === "end" ? -1 : 1;
	});
	let activeGroups = 0;
	let lastPos = null;
	for (const event of events) {
		const newPos = event.pos;
		if (activeGroups !== 0 && newPos !== lastPos) ranges.push({
			offset: lastPos,
			count: newPos - lastPos
		});
		activeGroups += event.isStart ? 1 : -1;
		lastPos = newPos;
	}
	return ranges;
}
// ../../node_modules/three-mesh-bvh/src/core/GeometryBVH.js
/** @import { BufferGeometry } from 'threepipe' */
function generateIndirectBuffer(ranges, useSharedArrayBuffer) {
	const lastRange = ranges[ranges.length - 1];
	const useUint32 = lastRange.offset + lastRange.count > 2 ** 16;
	const length = ranges.reduce((acc, val) => acc + val.count, 0);
	const byteCount = useUint32 ? 4 : 2;
	const buffer = useSharedArrayBuffer ? new SharedArrayBuffer(length * byteCount) : new ArrayBuffer(length * byteCount);
	const indirectBuffer = useUint32 ? new Uint32Array(buffer) : new Uint16Array(buffer);
	let index = 0;
	for (let r = 0; r < ranges.length; r++) {
		const { offset, count } = ranges[r];
		for (let i = 0; i < count; i++) indirectBuffer[index + i] = offset + i;
		index += count;
	}
	return indirectBuffer;
}
/**
* Abstract base class for geometry-backed BVH implementations. Handles geometry
* indexing, indirect mode, and bounding box initialization. Subclasses implement
* primitive-specific bounds computation and raycasting via `writePrimitiveBounds`
* and `raycastObject3D`.
*
* @param {BufferGeometry} geometry
* @param {Object} [options]
* @param {number} [options.strategy=CENTER] - Split strategy: `CENTER`, `AVERAGE`, or `SAH`.
* @param {number} [options.maxDepth=40] - Maximum tree depth. Note that this can cause the target leaf size to not
* be met if the tree is truncated.
* @param {number} [options.targetLeafSize=10] - The target number of primitives per leaf node. Note that this is
* a soft limit and generation strategies like SAH will terminate early if the heuristic determines.
* @param {boolean} [options.setBoundingBox=true] - Set `geometry.boundingBox` if not already present.
* @param {boolean} [options.useSharedArrayBuffer=false] - Use `SharedArrayBuffer` for BVH root buffers.
* @param {boolean} [options.indirect=false] - Build using an indirect buffer, leaving the original index unmodified.
* @param {boolean} [options.verbose=true] - Log build progress to the console.
* @param {Function|null} [options.onProgress=null] - Called with a progress value in [0, 1] during build.
* @param {Object|null} [options.range=null] - Restrict the BVH to a specific geometry group range.
* @extends BVH
*/
var GeometryBVH = class extends BVH {
	/**
	* Whether the BVH was built in indirect mode.
	* @type {boolean}
	* @readonly
	*/
	get indirect() {
		return !!this._indirectBuffer;
	}
	get primitiveStride() {
		return null;
	}
	get primitiveBufferStride() {
		return this.indirect ? 1 : this.primitiveStride;
	}
	set primitiveBufferStride(v) {}
	get primitiveBuffer() {
		return this.indirect ? this._indirectBuffer : this.geometry.index.array;
	}
	set primitiveBuffer(v) {}
	constructor(geometry, options = {}) {
		if (!geometry.isBufferGeometry) throw new Error("BVH: Only BufferGeometries are supported.");
		else if (geometry.index && geometry.index.isInterleavedBufferAttribute) throw new Error("BVH: InterleavedBufferAttribute is not supported for the index attribute.");
		if (options.useSharedArrayBuffer && !isSharedArrayBufferSupported()) throw new Error("BVH: SharedArrayBuffer is not available.");
		super();
		/**
		* The geometry this BVH was built from.
		* @type {BufferGeometry}
		* @readonly
		*/
		this.geometry = geometry;
		this.resolvePrimitiveIndex = options.indirect ? (i) => this._indirectBuffer[i] : (i) => i;
		this.primitiveBuffer = null;
		this.primitiveBufferStride = null;
		this._indirectBuffer = null;
		options = {
			...DEFAULT_OPTIONS,
			...options
		};
		if (!options[SKIP_GENERATION]) this.init(options);
	}
	init(options) {
		const { geometry, primitiveStride } = this;
		if (options.indirect) {
			const indirectBuffer = generateIndirectBuffer(getRootPrimitiveRanges(geometry, options.range, primitiveStride), options.useSharedArrayBuffer);
			this._indirectBuffer = indirectBuffer;
		} else ensureIndex(geometry, options);
		super.init(options);
		if (!geometry.boundingBox && options.setBoundingBox) geometry.boundingBox = this.getBoundingBox(new Box3());
	}
	getRootRanges(range) {
		if (this.indirect) return [{
			offset: 0,
			count: this._indirectBuffer.length
		}];
		else return getRootPrimitiveRanges(this.geometry, range, this.primitiveStride);
	}
	raycastObject3D() {
		throw new Error("BVH: raycastObject3D() not implemented");
	}
};
// ../../node_modules/three-mesh-bvh/src/math/SeparatingAxisBounds.js
var SeparatingAxisBounds = class {
	constructor() {
		this.min = Infinity;
		this.max = -Infinity;
	}
	setFromPointsField(points, field) {
		let min = Infinity;
		let max = -Infinity;
		for (let i = 0, l = points.length; i < l; i++) {
			const val = points[i][field];
			min = val < min ? val : min;
			max = val > max ? val : max;
		}
		this.min = min;
		this.max = max;
	}
	setFromPoints(axis, points) {
		let min = Infinity;
		let max = -Infinity;
		for (let i = 0, l = points.length; i < l; i++) {
			const p = points[i];
			const val = axis.dot(p);
			min = val < min ? val : min;
			max = val > max ? val : max;
		}
		this.min = min;
		this.max = max;
	}
	isSeparated(other) {
		return this.min > other.max || other.min > this.max;
	}
};
SeparatingAxisBounds.prototype.setFromBox = (function() {
	const p = /* @__PURE__ */ new Vector3();
	return function setFromBox(axis, box) {
		const boxMin = box.min;
		const boxMax = box.max;
		let min = Infinity;
		let max = -Infinity;
		for (let x = 0; x <= 1; x++) for (let y = 0; y <= 1; y++) for (let z = 0; z <= 1; z++) {
			p.x = boxMin.x * x + boxMax.x * (1 - x);
			p.y = boxMin.y * y + boxMax.y * (1 - y);
			p.z = boxMin.z * z + boxMax.z * (1 - z);
			const val = axis.dot(p);
			min = Math.min(val, min);
			max = Math.max(val, max);
		}
		this.min = min;
		this.max = max;
	};
})();
// ../../node_modules/three-mesh-bvh/src/math/MathUtilities.js
var closestPointLineToLine = (function() {
	const dir1 = /* @__PURE__ */ new Vector3();
	const dir2 = /* @__PURE__ */ new Vector3();
	const v02 = /* @__PURE__ */ new Vector3();
	return function closestPointLineToLine(l1, l2, result) {
		const v0 = l1.start;
		const v10 = dir1;
		const v2 = l2.start;
		const v32 = dir2;
		v02.subVectors(v0, v2);
		dir1.subVectors(l1.end, l1.start);
		dir2.subVectors(l2.end, l2.start);
		const d0232 = v02.dot(v32);
		const d3210 = v32.dot(v10);
		const d3232 = v32.dot(v32);
		const d0210 = v02.dot(v10);
		const denom = v10.dot(v10) * d3232 - d3210 * d3210;
		let d, d2;
		if (denom !== 0) d = (d0232 * d3210 - d0210 * d3232) / denom;
		else d = 0;
		d2 = (d0232 + d * d3210) / d3232;
		result.x = d;
		result.y = d2;
	};
})();
var closestPointsSegmentToSegment = (function() {
	const paramResult = /* @__PURE__ */ new Vector2();
	const temp1 = /* @__PURE__ */ new Vector3();
	const temp2 = /* @__PURE__ */ new Vector3();
	return function closestPointsSegmentToSegment(l1, l2, target1, target2) {
		closestPointLineToLine(l1, l2, paramResult);
		let d = paramResult.x;
		let d2 = paramResult.y;
		if (d >= 0 && d <= 1 && d2 >= 0 && d2 <= 1) {
			l1.at(d, target1);
			l2.at(d2, target2);
			return;
		} else if (d >= 0 && d <= 1) {
			if (d2 < 0) l2.at(0, target2);
			else l2.at(1, target2);
			l1.closestPointToPoint(target2, true, target1);
			return;
		} else if (d2 >= 0 && d2 <= 1) {
			if (d < 0) l1.at(0, target1);
			else l1.at(1, target1);
			l2.closestPointToPoint(target1, true, target2);
			return;
		} else {
			let p;
			if (d < 0) p = l1.start;
			else p = l1.end;
			let p2;
			if (d2 < 0) p2 = l2.start;
			else p2 = l2.end;
			const closestPoint = temp1;
			const closestPoint2 = temp2;
			l1.closestPointToPoint(p2, true, temp1);
			l2.closestPointToPoint(p, true, temp2);
			if (closestPoint.distanceToSquared(p2) <= closestPoint2.distanceToSquared(p)) {
				target1.copy(closestPoint);
				target2.copy(p2);
				return;
			} else {
				target1.copy(p);
				target2.copy(closestPoint2);
				return;
			}
		}
	};
})();
var sphereIntersectTriangle = (function() {
	const closestPointTemp = /* @__PURE__ */ new Vector3();
	const projectedPointTemp = /* @__PURE__ */ new Vector3();
	const planeTemp = /* @__PURE__ */ new Plane();
	const lineTemp = /* @__PURE__ */ new Line3();
	return function sphereIntersectTriangle(sphere, triangle) {
		const { radius, center } = sphere;
		const { a, b, c } = triangle;
		lineTemp.start = a;
		lineTemp.end = b;
		if (lineTemp.closestPointToPoint(center, true, closestPointTemp).distanceTo(center) <= radius) return true;
		lineTemp.start = a;
		lineTemp.end = c;
		if (lineTemp.closestPointToPoint(center, true, closestPointTemp).distanceTo(center) <= radius) return true;
		lineTemp.start = b;
		lineTemp.end = c;
		if (lineTemp.closestPointToPoint(center, true, closestPointTemp).distanceTo(center) <= radius) return true;
		const plane = triangle.getPlane(planeTemp);
		if (Math.abs(plane.distanceToPoint(center)) <= radius) {
			const pp = plane.projectPoint(center, projectedPointTemp);
			if (triangle.containsPoint(pp)) return true;
		}
		return false;
	};
})();
// ../../node_modules/three-mesh-bvh/src/math/ExtendedTriangle.js
/** @import { Sphere } from 'threepipe' */
var componentKeys = [
	"x",
	"y",
	"z"
];
var ZERO_EPSILON = 1e-15;
var ZERO_EPSILON_SQR = ZERO_EPSILON * ZERO_EPSILON;
function isNearZero(value) {
	return Math.abs(value) < ZERO_EPSILON;
}
/**
* An extended version of three.js' Triangle class. A variety of derivative values are cached on
* the object to accelerate the intersection functions. `.needsUpdate` must be set to true when
* modifying the triangle parameters.
* @extends Triangle
*/
var ExtendedTriangle = class extends Triangle {
	constructor(...args) {
		super(...args);
		this.isExtendedTriangle = true;
		this.satAxes = new Array(4).fill().map(() => new Vector3());
		this.satBounds = new Array(4).fill().map(() => new SeparatingAxisBounds());
		this.points = [
			this.a,
			this.b,
			this.c
		];
		this.plane = new Plane();
		this.isDegenerateIntoSegment = false;
		this.isDegenerateIntoPoint = false;
		this.degenerateSegment = new Line3();
		/**
		* Indicates that the triangle fields have changed so cached variables to accelerate other
		* function execution can be updated. Must be set to true after modifying the triangle
		* `a`, `b`, `c` fields.
		* @type {boolean}
		*/
		this.needsUpdate = true;
	}
	/**
	* Returns whether the triangle intersects the given sphere.
	* @param {Sphere} sphere
	* @returns {boolean}
	*/
	intersectsSphere(sphere) {
		return sphereIntersectTriangle(sphere, this);
	}
	update() {
		const a = this.a;
		const b = this.b;
		const c = this.c;
		const points = this.points;
		const satAxes = this.satAxes;
		const satBounds = this.satBounds;
		const axis0 = satAxes[0];
		const sab0 = satBounds[0];
		this.getNormal(axis0);
		sab0.setFromPoints(axis0, points);
		const axis1 = satAxes[1];
		const sab1 = satBounds[1];
		axis1.subVectors(a, b);
		sab1.setFromPoints(axis1, points);
		const axis2 = satAxes[2];
		const sab2 = satBounds[2];
		axis2.subVectors(b, c);
		sab2.setFromPoints(axis2, points);
		const axis3 = satAxes[3];
		const sab3 = satBounds[3];
		axis3.subVectors(c, a);
		sab3.setFromPoints(axis3, points);
		const lengthAB = axis1.length();
		const lengthBC = axis2.length();
		const lengthCA = axis3.length();
		this.isDegenerateIntoPoint = false;
		this.isDegenerateIntoSegment = false;
		if (lengthAB < ZERO_EPSILON) {
			if (lengthBC < ZERO_EPSILON || lengthCA < ZERO_EPSILON) this.isDegenerateIntoPoint = true;
			else {
				this.isDegenerateIntoSegment = true;
				this.degenerateSegment.start.copy(a);
				this.degenerateSegment.end.copy(c);
			}
		} else if (lengthBC < ZERO_EPSILON) {
			if (lengthCA < ZERO_EPSILON) this.isDegenerateIntoPoint = true;
			else {
				this.isDegenerateIntoSegment = true;
				this.degenerateSegment.start.copy(b);
				this.degenerateSegment.end.copy(a);
			}
		} else if (lengthCA < ZERO_EPSILON) {
			this.isDegenerateIntoSegment = true;
			this.degenerateSegment.start.copy(c);
			this.degenerateSegment.end.copy(b);
		}
		this.plane.setFromNormalAndCoplanarPoint(axis0, a);
		this.needsUpdate = false;
	}
};
/**
* Returns the distance to the provided line segment. `target1` and `target2` are set to the
* closest points on the triangle and segment respectively.
* @function
* @param {Line3} segment
* @param {Vector3} [target1]
* @param {Vector3} [target2]
* @returns {number}
*/
ExtendedTriangle.prototype.closestPointToSegment = (function() {
	const point1 = /* @__PURE__ */ new Vector3();
	const point2 = /* @__PURE__ */ new Vector3();
	const edge = /* @__PURE__ */ new Line3();
	return function distanceToSegment(segment, target1 = null, target2 = null) {
		if (this.needsUpdate) this.update();
		const { start, end } = segment;
		const points = this.points;
		let distSq;
		let closestDistanceSq = Infinity;
		if (this.plane.distanceToPoint(start) * this.plane.distanceToPoint(end) < 0 && this.plane.intersectLine(segment, point1) !== null && this.containsPoint(point1)) {
			if (target1) target1.copy(point1);
			if (target2) target2.copy(point1);
			return 0;
		}
		for (let i = 0; i < 3; i++) {
			const nexti = (i + 1) % 3;
			edge.start.copy(points[i]);
			edge.end.copy(points[nexti]);
			closestPointsSegmentToSegment(edge, segment, point1, point2);
			distSq = point1.distanceToSquared(point2);
			if (distSq < closestDistanceSq) {
				closestDistanceSq = distSq;
				if (target1) target1.copy(point1);
				if (target2) target2.copy(point2);
			}
		}
		this.closestPointToPoint(start, point1);
		distSq = start.distanceToSquared(point1);
		if (distSq < closestDistanceSq) {
			closestDistanceSq = distSq;
			if (target1) target1.copy(point1);
			if (target2) target2.copy(start);
		}
		this.closestPointToPoint(end, point1);
		distSq = end.distanceToSquared(point1);
		if (distSq < closestDistanceSq) {
			closestDistanceSq = distSq;
			if (target1) target1.copy(point1);
			if (target2) target2.copy(end);
		}
		return Math.sqrt(closestDistanceSq);
	};
})();
/**
* Returns whether the triangles intersect. `target` is set to the line segment representing
* the intersection.
* @function
* @param {Triangle} other
* @param {Line3} [target]
* @param {boolean} [suppressLog=false]
* @returns {boolean}
*/
ExtendedTriangle.prototype.intersectsTriangle = (function() {
	const saTri2 = /* @__PURE__ */ new ExtendedTriangle();
	const cachedSatBounds = /* @__PURE__ */ new SeparatingAxisBounds();
	const cachedSatBounds2 = /* @__PURE__ */ new SeparatingAxisBounds();
	const tmpVec = /* @__PURE__ */ new Vector3();
	const dir1 = /* @__PURE__ */ new Vector3();
	const dir2 = /* @__PURE__ */ new Vector3();
	const tempDir = /* @__PURE__ */ new Vector3();
	const edge1 = /* @__PURE__ */ new Line3();
	const edge2 = /* @__PURE__ */ new Line3();
	const tempPoint = /* @__PURE__ */ new Vector3();
	const bounds1 = /* @__PURE__ */ new Vector2();
	const bounds2 = /* @__PURE__ */ new Vector2();
	function coplanarIntersectsTriangle(self, other, target, suppressLog) {
		const planeNormal = tmpVec;
		if (!self.isDegenerateIntoPoint && !self.isDegenerateIntoSegment) planeNormal.copy(self.plane.normal);
		else planeNormal.copy(other.plane.normal);
		const satBounds1 = self.satBounds;
		const satAxes1 = self.satAxes;
		for (let i = 1; i < 4; i++) {
			const sb = satBounds1[i];
			const sa = satAxes1[i];
			cachedSatBounds.setFromPoints(sa, other.points);
			if (sb.isSeparated(cachedSatBounds)) return false;
			tempDir.copy(planeNormal).cross(sa);
			cachedSatBounds.setFromPoints(tempDir, self.points);
			cachedSatBounds2.setFromPoints(tempDir, other.points);
			if (cachedSatBounds.isSeparated(cachedSatBounds2)) return false;
		}
		const satBounds2 = other.satBounds;
		const satAxes2 = other.satAxes;
		for (let i = 1; i < 4; i++) {
			const sb = satBounds2[i];
			const sa = satAxes2[i];
			cachedSatBounds.setFromPoints(sa, self.points);
			if (sb.isSeparated(cachedSatBounds)) return false;
			tempDir.crossVectors(planeNormal, sa);
			cachedSatBounds.setFromPoints(tempDir, self.points);
			cachedSatBounds2.setFromPoints(tempDir, other.points);
			if (cachedSatBounds.isSeparated(cachedSatBounds2)) return false;
		}
		if (target) {
			if (!suppressLog) console.warn("ExtendedTriangle.intersectsTriangle: Triangles are coplanar which does not support an output edge. Setting edge to 0, 0, 0.");
			target.start.set(0, 0, 0);
			target.end.set(0, 0, 0);
		}
		return true;
	}
	function findSingleBounds(a, b, c, aProj, bProj, cProj, aDist, bDist, cDist, bounds, edge) {
		let t = aDist / (aDist - bDist);
		bounds.x = aProj + (bProj - aProj) * t;
		edge.start.subVectors(b, a).multiplyScalar(t).add(a);
		t = aDist / (aDist - cDist);
		bounds.y = aProj + (cProj - aProj) * t;
		edge.end.subVectors(c, a).multiplyScalar(t).add(a);
	}
	/**
	* Calculates intersection segment of a triangle with intersection line.
	* Intersection line is snapped to its biggest component.
	* And triangle points are passed as a projection on that component.
	* @returns {boolean} whether this is a coplanar case or not
	*/
	function findIntersectionLineBounds(self, aProj, bProj, cProj, abDist, acDist, aDist, bDist, cDist, bounds, edge) {
		if (abDist > 0) findSingleBounds(self.c, self.a, self.b, cProj, aProj, bProj, cDist, aDist, bDist, bounds, edge);
		else if (acDist > 0) findSingleBounds(self.b, self.a, self.c, bProj, aProj, cProj, bDist, aDist, cDist, bounds, edge);
		else if (bDist * cDist > 0 || aDist != 0) findSingleBounds(self.a, self.b, self.c, aProj, bProj, cProj, aDist, bDist, cDist, bounds, edge);
		else if (bDist != 0) findSingleBounds(self.b, self.a, self.c, bProj, aProj, cProj, bDist, aDist, cDist, bounds, edge);
		else if (cDist != 0) findSingleBounds(self.c, self.a, self.b, cProj, aProj, bProj, cDist, aDist, bDist, bounds, edge);
		else return true;
		return false;
	}
	function intersectTriangleSegment(triangle, degenerateTriangle, target, suppressLog) {
		const segment = degenerateTriangle.degenerateSegment;
		const startDist = triangle.plane.distanceToPoint(segment.start);
		const endDist = triangle.plane.distanceToPoint(segment.end);
		if (isNearZero(startDist)) {
			if (isNearZero(endDist)) return coplanarIntersectsTriangle(triangle, degenerateTriangle, target, suppressLog);
			else {
				if (target) {
					target.start.copy(segment.start);
					target.end.copy(segment.start);
				}
				return triangle.containsPoint(segment.start);
			}
		} else if (isNearZero(endDist)) {
			if (target) {
				target.start.copy(segment.end);
				target.end.copy(segment.end);
			}
			return triangle.containsPoint(segment.end);
		} else if (triangle.plane.intersectLine(segment, tmpVec) != null) {
			if (target) {
				target.start.copy(tmpVec);
				target.end.copy(tmpVec);
			}
			return triangle.containsPoint(tmpVec);
		} else return false;
	}
	function intersectTrianglePoint(triangle, degenerateTriangle, target) {
		const point = degenerateTriangle.a;
		if (isNearZero(triangle.plane.distanceToPoint(point)) && triangle.containsPoint(point)) {
			if (target) {
				target.start.copy(point);
				target.end.copy(point);
			}
			return true;
		} else return false;
	}
	function intersectSegmentPoint(segmentTri, pointTri, target) {
		const segment = segmentTri.degenerateSegment;
		const point = pointTri.a;
		segment.closestPointToPoint(point, true, tmpVec);
		if (point.distanceToSquared(tmpVec) < ZERO_EPSILON_SQR) {
			if (target) {
				target.start.copy(point);
				target.end.copy(point);
			}
			return true;
		} else return false;
	}
	function handleDegenerateCases(self, other, target, suppressLog) {
		if (self.isDegenerateIntoSegment) {
			if (other.isDegenerateIntoSegment) {
				const segment1 = self.degenerateSegment;
				const segment2 = other.degenerateSegment;
				const delta1 = dir1;
				const delta2 = dir2;
				segment1.delta(delta1);
				segment2.delta(delta2);
				const startDelta = tmpVec.subVectors(segment2.start, segment1.start);
				const denom = delta1.x * delta2.y - delta1.y * delta2.x;
				if (isNearZero(denom)) return false;
				const t = (startDelta.x * delta2.y - startDelta.y * delta2.x) / denom;
				const u = -(delta1.x * startDelta.y - delta1.y * startDelta.x) / denom;
				if (t < 0 || t > 1 || u < 0 || u > 1) return false;
				if (isNearZero(segment1.start.z + delta1.z * t - (segment2.start.z + delta2.z * u))) {
					if (target) {
						target.start.copy(segment1.start).addScaledVector(delta1, t);
						target.end.copy(segment1.start).addScaledVector(delta1, t);
					}
					return true;
				} else return false;
			} else if (other.isDegenerateIntoPoint) return intersectSegmentPoint(self, other, target);
			else return intersectTriangleSegment(other, self, target, suppressLog);
		} else if (self.isDegenerateIntoPoint) {
			if (other.isDegenerateIntoPoint) {
				if (other.a.distanceToSquared(self.a) < ZERO_EPSILON_SQR) {
					if (target) {
						target.start.copy(self.a);
						target.end.copy(self.a);
					}
					return true;
				} else return false;
			} else if (other.isDegenerateIntoSegment) return intersectSegmentPoint(other, self, target);
			else return intersectTrianglePoint(other, self, target);
		} else if (other.isDegenerateIntoPoint) return intersectTrianglePoint(self, other, target);
		else if (other.isDegenerateIntoSegment) return intersectTriangleSegment(self, other, target, suppressLog);
	}
	return function intersectsTriangle(other, target = null, suppressLog = false) {
		if (this.needsUpdate) this.update();
		if (!other.isExtendedTriangle) {
			saTri2.copy(other);
			saTri2.update();
			other = saTri2;
		} else if (other.needsUpdate) other.update();
		const res = handleDegenerateCases(this, other, target, suppressLog);
		if (res !== void 0) return res;
		const plane1 = this.plane;
		const plane2 = other.plane;
		let a1Dist = plane2.distanceToPoint(this.a);
		let b1Dist = plane2.distanceToPoint(this.b);
		let c1Dist = plane2.distanceToPoint(this.c);
		if (isNearZero(a1Dist)) a1Dist = 0;
		if (isNearZero(b1Dist)) b1Dist = 0;
		if (isNearZero(c1Dist)) c1Dist = 0;
		const a1b1Dist = a1Dist * b1Dist;
		const a1c1Dist = a1Dist * c1Dist;
		if (a1b1Dist > 0 && a1c1Dist > 0) return false;
		let a2Dist = plane1.distanceToPoint(other.a);
		let b2Dist = plane1.distanceToPoint(other.b);
		let c2Dist = plane1.distanceToPoint(other.c);
		if (isNearZero(a2Dist)) a2Dist = 0;
		if (isNearZero(b2Dist)) b2Dist = 0;
		if (isNearZero(c2Dist)) c2Dist = 0;
		const a2b2Dist = a2Dist * b2Dist;
		const a2c2Dist = a2Dist * c2Dist;
		if (a2b2Dist > 0 && a2c2Dist > 0) return false;
		dir1.copy(plane1.normal);
		dir2.copy(plane2.normal);
		const intersectionLine = dir1.cross(dir2);
		let componentIndex = 0;
		let maxComponent = Math.abs(intersectionLine.x);
		const comp1 = Math.abs(intersectionLine.y);
		if (comp1 > maxComponent) {
			maxComponent = comp1;
			componentIndex = 1;
		}
		if (Math.abs(intersectionLine.z) > maxComponent) componentIndex = 2;
		const key = componentKeys[componentIndex];
		const a1Proj = this.a[key];
		const b1Proj = this.b[key];
		const c1Proj = this.c[key];
		const a2Proj = other.a[key];
		const b2Proj = other.b[key];
		const c2Proj = other.c[key];
		if (findIntersectionLineBounds(this, a1Proj, b1Proj, c1Proj, a1b1Dist, a1c1Dist, a1Dist, b1Dist, c1Dist, bounds1, edge1)) return coplanarIntersectsTriangle(this, other, target, suppressLog);
		if (findIntersectionLineBounds(other, a2Proj, b2Proj, c2Proj, a2b2Dist, a2c2Dist, a2Dist, b2Dist, c2Dist, bounds2, edge2)) return coplanarIntersectsTriangle(this, other, target, suppressLog);
		if (bounds1.y < bounds1.x) {
			const tmp = bounds1.y;
			bounds1.y = bounds1.x;
			bounds1.x = tmp;
			tempPoint.copy(edge1.start);
			edge1.start.copy(edge1.end);
			edge1.end.copy(tempPoint);
		}
		if (bounds2.y < bounds2.x) {
			const tmp = bounds2.y;
			bounds2.y = bounds2.x;
			bounds2.x = tmp;
			tempPoint.copy(edge2.start);
			edge2.start.copy(edge2.end);
			edge2.end.copy(tempPoint);
		}
		if (bounds1.y < bounds2.x || bounds2.y < bounds1.x) return false;
		if (target) {
			if (bounds2.x > bounds1.x) target.start.copy(edge2.start);
			else target.start.copy(edge1.start);
			if (bounds2.y < bounds1.y) target.end.copy(edge2.end);
			else target.end.copy(edge1.end);
		}
		return true;
	};
})();
/**
* Returns the distance to the provided point.
* @function
* @param {Vector3} point
* @returns {number}
*/
ExtendedTriangle.prototype.distanceToPoint = (function() {
	const target = /* @__PURE__ */ new Vector3();
	return function distanceToPoint(point) {
		this.closestPointToPoint(point, target);
		return point.distanceTo(target);
	};
})();
/**
* Returns the distance to the provided triangle.
* @function
* @param {Triangle} other
* @param {Vector3} [target1]
* @param {Vector3} [target2]
* @returns {number}
*/
ExtendedTriangle.prototype.distanceToTriangle = (function() {
	const point = /* @__PURE__ */ new Vector3();
	const point2 = /* @__PURE__ */ new Vector3();
	const cornerFields = [
		"a",
		"b",
		"c"
	];
	const line1 = /* @__PURE__ */ new Line3();
	const line2 = /* @__PURE__ */ new Line3();
	return function distanceToTriangle(other, target1 = null, target2 = null) {
		const lineTarget = target1 || target2 ? line1 : null;
		if (this.intersectsTriangle(other, lineTarget, true)) {
			if (target1 || target2) {
				if (target1) lineTarget.getCenter(target1);
				if (target2) lineTarget.getCenter(target2);
			}
			return 0;
		}
		let closestDistanceSq = Infinity;
		for (let i = 0; i < 3; i++) {
			let dist;
			const field = cornerFields[i];
			const otherVec = other[field];
			this.closestPointToPoint(otherVec, point);
			dist = otherVec.distanceToSquared(point);
			if (dist < closestDistanceSq) {
				closestDistanceSq = dist;
				if (target1) target1.copy(point);
				if (target2) target2.copy(otherVec);
			}
			const thisVec = this[field];
			other.closestPointToPoint(thisVec, point);
			dist = thisVec.distanceToSquared(point);
			if (dist < closestDistanceSq) {
				closestDistanceSq = dist;
				if (target1) target1.copy(thisVec);
				if (target2) target2.copy(point);
			}
		}
		for (let i = 0; i < 3; i++) {
			const f11 = cornerFields[i];
			const f12 = cornerFields[(i + 1) % 3];
			line1.set(this[f11], this[f12]);
			for (let i2 = 0; i2 < 3; i2++) {
				const f21 = cornerFields[i2];
				const f22 = cornerFields[(i2 + 1) % 3];
				line2.set(other[f21], other[f22]);
				closestPointsSegmentToSegment(line1, line2, point, point2);
				const dist = point.distanceToSquared(point2);
				if (dist < closestDistanceSq) {
					closestDistanceSq = dist;
					if (target1) target1.copy(point);
					if (target2) target2.copy(point2);
				}
			}
		}
		return Math.sqrt(closestDistanceSq);
	};
})();
// ../../node_modules/three-mesh-bvh/src/math/OrientedBox.js
/** @import { Box3, Triangle } from 'threepipe' */
/**
* An oriented version of three.js' Box3 class. A variety of derivative values are cached on the
* object to accelerate the intersection functions. `.needsUpdate` must be set to true when
* modifying the box parameters.
*
* @param {Vector3} [min]
* @param {Vector3} [max]
* @param {Matrix4} [matrix]
*/
var OrientedBox = class {
	constructor(min, max, matrix) {
		this.isOrientedBox = true;
		/** @type {Vector3} */
		this.min = new Vector3();
		/** @type {Vector3} */
		this.max = new Vector3();
		/**
		* Matrix transformation applied to the box.
		* @type {Matrix4}
		*/
		this.matrix = new Matrix4();
		this.invMatrix = new Matrix4();
		this.points = new Array(8).fill().map(() => new Vector3());
		this.satAxes = new Array(3).fill().map(() => new Vector3());
		this.satBounds = new Array(3).fill().map(() => new SeparatingAxisBounds());
		this.alignedSatBounds = new Array(3).fill().map(() => new SeparatingAxisBounds());
		/**
		* Indicates that the bounding box fields have changed so cached variables to accelerate
		* other function execution can be updated. Must be set to true after modifying the
		* oriented box `min`, `max`, `matrix` fields.
		* @type {boolean}
		*/
		this.needsUpdate = false;
		if (min) this.min.copy(min);
		if (max) this.max.copy(max);
		if (matrix) this.matrix.copy(matrix);
	}
	/**
	* Sets the oriented box parameters.
	* @param {Vector3} min
	* @param {Vector3} max
	* @param {Matrix4} matrix
	*/
	set(min, max, matrix) {
		this.min.copy(min);
		this.max.copy(max);
		this.matrix.copy(matrix);
		this.needsUpdate = true;
	}
	copy(other) {
		this.min.copy(other.min);
		this.max.copy(other.max);
		this.matrix.copy(other.matrix);
		this.needsUpdate = true;
	}
};
OrientedBox.prototype.update = (function() {
	return function update() {
		const matrix = this.matrix;
		const min = this.min;
		const max = this.max;
		const points = this.points;
		for (let x = 0; x <= 1; x++) for (let y = 0; y <= 1; y++) for (let z = 0; z <= 1; z++) {
			const v = points[1 * x | 2 * y | 4 * z];
			v.x = x ? max.x : min.x;
			v.y = y ? max.y : min.y;
			v.z = z ? max.z : min.z;
			v.applyMatrix4(matrix);
		}
		const satBounds = this.satBounds;
		const satAxes = this.satAxes;
		const minVec = points[0];
		for (let i = 0; i < 3; i++) {
			const axis = satAxes[i];
			const sb = satBounds[i];
			const pi = points[1 << i];
			axis.subVectors(minVec, pi);
			sb.setFromPoints(axis, points);
		}
		const alignedSatBounds = this.alignedSatBounds;
		alignedSatBounds[0].setFromPointsField(points, "x");
		alignedSatBounds[1].setFromPointsField(points, "y");
		alignedSatBounds[2].setFromPointsField(points, "z");
		this.invMatrix.copy(this.matrix).invert();
		this.needsUpdate = false;
	};
})();
/**
* Returns true if intersecting with the provided box.
* @function
* @param {Box3} box
* @returns {boolean}
*/
OrientedBox.prototype.intersectsBox = (function() {
	const aabbBounds = /* @__PURE__ */ new SeparatingAxisBounds();
	return function intersectsBox(box) {
		if (this.needsUpdate) this.update();
		const min = box.min;
		const max = box.max;
		const satBounds = this.satBounds;
		const satAxes = this.satAxes;
		const alignedSatBounds = this.alignedSatBounds;
		aabbBounds.min = min.x;
		aabbBounds.max = max.x;
		if (alignedSatBounds[0].isSeparated(aabbBounds)) return false;
		aabbBounds.min = min.y;
		aabbBounds.max = max.y;
		if (alignedSatBounds[1].isSeparated(aabbBounds)) return false;
		aabbBounds.min = min.z;
		aabbBounds.max = max.z;
		if (alignedSatBounds[2].isSeparated(aabbBounds)) return false;
		for (let i = 0; i < 3; i++) {
			const axis = satAxes[i];
			const sb = satBounds[i];
			aabbBounds.setFromBox(axis, box);
			if (sb.isSeparated(aabbBounds)) return false;
		}
		return true;
	};
})();
/**
* Returns true if intersecting with the provided triangle.
* @function
* @param {Triangle} triangle
* @returns {boolean}
*/
OrientedBox.prototype.intersectsTriangle = (function() {
	const saTri = /* @__PURE__ */ new ExtendedTriangle();
	const pointsArr = /* @__PURE__ */ new Array(3);
	const cachedSatBounds = /* @__PURE__ */ new SeparatingAxisBounds();
	const cachedSatBounds2 = /* @__PURE__ */ new SeparatingAxisBounds();
	const cachedAxis = /* @__PURE__ */ new Vector3();
	return function intersectsTriangle(triangle) {
		if (this.needsUpdate) this.update();
		if (!triangle.isExtendedTriangle) {
			saTri.copy(triangle);
			saTri.update();
			triangle = saTri;
		} else if (triangle.needsUpdate) triangle.update();
		const satBounds = this.satBounds;
		const satAxes = this.satAxes;
		pointsArr[0] = triangle.a;
		pointsArr[1] = triangle.b;
		pointsArr[2] = triangle.c;
		for (let i = 0; i < 3; i++) {
			const sb = satBounds[i];
			const sa = satAxes[i];
			cachedSatBounds.setFromPoints(sa, pointsArr);
			if (sb.isSeparated(cachedSatBounds)) return false;
		}
		const triSatBounds = triangle.satBounds;
		const triSatAxes = triangle.satAxes;
		const points = this.points;
		for (let i = 0; i < 3; i++) {
			const sb = triSatBounds[i];
			const sa = triSatAxes[i];
			cachedSatBounds.setFromPoints(sa, points);
			if (sb.isSeparated(cachedSatBounds)) return false;
		}
		for (let i = 0; i < 3; i++) {
			const sa1 = satAxes[i];
			for (let i2 = 0; i2 < 4; i2++) {
				const sa2 = triSatAxes[i2];
				cachedAxis.crossVectors(sa1, sa2);
				cachedSatBounds.setFromPoints(cachedAxis, pointsArr);
				cachedSatBounds2.setFromPoints(cachedAxis, points);
				if (cachedSatBounds.isSeparated(cachedSatBounds2)) return false;
			}
		}
		return true;
	};
})();
/**
* Returns the distance to the provided point. Sets `target` to the closest point on the surface
* of the box if provided.
* @function
* @param {Vector3} point
* @param {Vector3} target
* @returns {number}
*/
OrientedBox.prototype.closestPointToPoint = (function() {
	return function closestPointToPoint(point, target1) {
		if (this.needsUpdate) this.update();
		target1.copy(point).applyMatrix4(this.invMatrix).clamp(this.min, this.max).applyMatrix4(this.matrix);
		return target1;
	};
})();
/**
* Returns the distance to the provided point.
* @function
* @param {Vector3} point
* @returns {number}
*/
OrientedBox.prototype.distanceToPoint = (function() {
	const target = new Vector3();
	return function distanceToPoint(point) {
		this.closestPointToPoint(point, target);
		return point.distanceTo(target);
	};
})();
/**
* Returns the distance to the provided box. `threshold` is an optional distance to return early
* if the distance is found to be within it. `target1` and `target2` are set to the points on the
* surface of this box and the `box` argument respectively.
* @function
* @param {Box3} box
* @param {number} [threshold=0]
* @param {Vector3} [target1]
* @param {Vector3} [target2]
* @returns {number}
*/
OrientedBox.prototype.distanceToBox = (function() {
	const xyzFields = [
		"x",
		"y",
		"z"
	];
	const segments1 = /* @__PURE__ */ new Array(12).fill().map(() => new Line3());
	const segments2 = /* @__PURE__ */ new Array(12).fill().map(() => new Line3());
	const point1 = /* @__PURE__ */ new Vector3();
	const point2 = /* @__PURE__ */ new Vector3();
	return function distanceToBox(box, threshold = 0, target1 = null, target2 = null) {
		if (this.needsUpdate) this.update();
		if (this.intersectsBox(box)) {
			if (target1 || target2) {
				box.getCenter(point2);
				this.closestPointToPoint(point2, point1);
				box.closestPointToPoint(point1, point2);
				if (target1) target1.copy(point1);
				if (target2) target2.copy(point2);
			}
			return 0;
		}
		const threshold2 = threshold * threshold;
		const min = box.min;
		const max = box.max;
		const points = this.points;
		let closestDistanceSq = Infinity;
		for (let i = 0; i < 8; i++) {
			const p = points[i];
			point2.copy(p).clamp(min, max);
			const dist = p.distanceToSquared(point2);
			if (dist < closestDistanceSq) {
				closestDistanceSq = dist;
				if (target1) target1.copy(p);
				if (target2) target2.copy(point2);
				if (dist < threshold2) return Math.sqrt(dist);
			}
		}
		let count = 0;
		for (let i = 0; i < 3; i++) for (let i1 = 0; i1 <= 1; i1++) for (let i2 = 0; i2 <= 1; i2++) {
			const nextIndex = (i + 1) % 3;
			const nextIndex2 = (i + 2) % 3;
			const index = i1 << nextIndex | i2 << nextIndex2;
			const index2 = 1 << i | i1 << nextIndex | i2 << nextIndex2;
			const p1 = points[index];
			const p2 = points[index2];
			segments1[count].set(p1, p2);
			const f1 = xyzFields[i];
			const f2 = xyzFields[nextIndex];
			const f3 = xyzFields[nextIndex2];
			const line2 = segments2[count];
			const start = line2.start;
			const end = line2.end;
			start[f1] = min[f1];
			start[f2] = i1 ? min[f2] : max[f2];
			start[f3] = i2 ? min[f3] : max[f3];
			end[f1] = max[f1];
			end[f2] = i1 ? min[f2] : max[f2];
			end[f3] = i2 ? min[f3] : max[f3];
			count++;
		}
		for (let x = 0; x <= 1; x++) for (let y = 0; y <= 1; y++) for (let z = 0; z <= 1; z++) {
			point2.x = x ? max.x : min.x;
			point2.y = y ? max.y : min.y;
			point2.z = z ? max.z : min.z;
			this.closestPointToPoint(point2, point1);
			const dist = point2.distanceToSquared(point1);
			if (dist < closestDistanceSq) {
				closestDistanceSq = dist;
				if (target1) target1.copy(point1);
				if (target2) target2.copy(point2);
				if (dist < threshold2) return Math.sqrt(dist);
			}
		}
		for (let i = 0; i < 12; i++) {
			const l1 = segments1[i];
			for (let i2 = 0; i2 < 12; i2++) {
				const l2 = segments2[i2];
				closestPointsSegmentToSegment(l1, l2, point1, point2);
				const dist = point1.distanceToSquared(point2);
				if (dist < closestDistanceSq) {
					closestDistanceSq = dist;
					if (target1) target1.copy(point1);
					if (target2) target2.copy(point2);
					if (dist < threshold2) return Math.sqrt(dist);
				}
			}
		}
		return Math.sqrt(closestDistanceSq);
	};
})();
// ../../node_modules/three-mesh-bvh/src/utils/ExtendedTrianglePool.js
var ExtendedTrianglePoolBase = class extends PrimitivePool {
	constructor() {
		super(() => new ExtendedTriangle());
	}
};
var ExtendedTrianglePool = /* @__PURE__ */ new ExtendedTrianglePoolBase();
// ../../node_modules/three-mesh-bvh/src/core/cast/closestPointToPoint.js
var temp = /* @__PURE__ */ new Vector3();
var temp1$2 = /* @__PURE__ */ new Vector3();
function closestPointToPoint(bvh, point, target = {}, minThreshold = 0, maxThreshold = Infinity) {
	const minThresholdSq = minThreshold * minThreshold;
	const maxThresholdSq = maxThreshold * maxThreshold;
	let closestDistanceSq = Infinity;
	let closestDistanceTriIndex = null;
	bvh.shapecast({
		boundsTraverseOrder: (box) => {
			temp.copy(point).clamp(box.min, box.max);
			return temp.distanceToSquared(point);
		},
		intersectsBounds: (box, isLeaf, score) => {
			return score < closestDistanceSq && score < maxThresholdSq;
		},
		intersectsTriangle: (tri, triIndex) => {
			tri.closestPointToPoint(point, temp);
			const distSq = point.distanceToSquared(temp);
			if (distSq < closestDistanceSq) {
				temp1$2.copy(temp);
				closestDistanceSq = distSq;
				closestDistanceTriIndex = triIndex;
			}
			if (distSq < minThresholdSq) return true;
			else return false;
		}
	});
	if (closestDistanceSq === Infinity) return null;
	const closestDistance = Math.sqrt(closestDistanceSq);
	if (!target.point) target.point = temp1$2.clone();
	else target.point.copy(temp1$2);
	target.distance = closestDistance, target.faceIndex = closestDistanceTriIndex;
	return target;
}
// ../../node_modules/three-mesh-bvh/src/utils/ThreeRayIntersectUtilities.js
var IS_GT_REVISION_169 = parseInt(REVISION) >= 169;
var IS_LT_REVISION_161 = parseInt(REVISION) <= 161;
var _vA = /* @__PURE__ */ new Vector3();
var _vB = /* @__PURE__ */ new Vector3();
var _vC = /* @__PURE__ */ new Vector3();
var _uvA = /* @__PURE__ */ new Vector2();
var _uvB = /* @__PURE__ */ new Vector2();
var _uvC = /* @__PURE__ */ new Vector2();
var _normalA = /* @__PURE__ */ new Vector3();
var _normalB = /* @__PURE__ */ new Vector3();
var _normalC = /* @__PURE__ */ new Vector3();
var _intersectionPoint = /* @__PURE__ */ new Vector3();
function checkIntersection(ray, pA, pB, pC, point, side, near, far) {
	let intersect;
	if (side === BackSide) intersect = ray.intersectTriangle(pC, pB, pA, true, point);
	else intersect = ray.intersectTriangle(pA, pB, pC, side !== DoubleSide, point);
	if (intersect === null) return null;
	const distance = ray.origin.distanceTo(point);
	if (distance < near || distance > far) return null;
	return {
		distance,
		point: point.clone()
	};
}
function checkBufferGeometryIntersection(ray, position, normal, uv, uv1, a, b, c, side, near, far) {
	_vA.fromBufferAttribute(position, a);
	_vB.fromBufferAttribute(position, b);
	_vC.fromBufferAttribute(position, c);
	const intersection = checkIntersection(ray, _vA, _vB, _vC, _intersectionPoint, side, near, far);
	if (intersection) {
		if (uv) {
			_uvA.fromBufferAttribute(uv, a);
			_uvB.fromBufferAttribute(uv, b);
			_uvC.fromBufferAttribute(uv, c);
			intersection.uv = new Vector2();
			const res = Triangle.getInterpolation(_intersectionPoint, _vA, _vB, _vC, _uvA, _uvB, _uvC, intersection.uv);
			if (!IS_GT_REVISION_169) intersection.uv = res;
		}
		if (uv1) {
			_uvA.fromBufferAttribute(uv1, a);
			_uvB.fromBufferAttribute(uv1, b);
			_uvC.fromBufferAttribute(uv1, c);
			intersection.uv1 = new Vector2();
			const res = Triangle.getInterpolation(_intersectionPoint, _vA, _vB, _vC, _uvA, _uvB, _uvC, intersection.uv1);
			if (!IS_GT_REVISION_169) intersection.uv1 = res;
			if (IS_LT_REVISION_161) intersection.uv2 = intersection.uv1;
		}
		if (normal) {
			_normalA.fromBufferAttribute(normal, a);
			_normalB.fromBufferAttribute(normal, b);
			_normalC.fromBufferAttribute(normal, c);
			intersection.normal = new Vector3();
			const res = Triangle.getInterpolation(_intersectionPoint, _vA, _vB, _vC, _normalA, _normalB, _normalC, intersection.normal);
			if (intersection.normal.dot(ray.direction) > 0) intersection.normal.multiplyScalar(-1);
			if (!IS_GT_REVISION_169) intersection.normal = res;
		}
		const face = {
			a,
			b,
			c,
			normal: new Vector3(),
			materialIndex: 0
		};
		Triangle.getNormal(_vA, _vB, _vC, face.normal);
		intersection.face = face;
		intersection.faceIndex = a;
		if (IS_GT_REVISION_169) {
			const barycoord = new Vector3();
			Triangle.getBarycoord(_intersectionPoint, _vA, _vB, _vC, barycoord);
			intersection.barycoord = barycoord;
		}
	}
	return intersection;
}
function getSide(materialOrSide) {
	return materialOrSide && materialOrSide.isMaterial ? materialOrSide.side : materialOrSide;
}
function intersectTri(geometry, materialOrSide, ray, tri, intersections, near, far) {
	const triOffset = tri * 3;
	let a = triOffset + 0;
	let b = triOffset + 1;
	let c = triOffset + 2;
	const { index, groups } = geometry;
	if (geometry.index) {
		a = index.getX(a);
		b = index.getX(b);
		c = index.getX(c);
	}
	const { position, normal, uv, uv1 } = geometry.attributes;
	if (Array.isArray(materialOrSide)) {
		const firstIndex = tri * 3;
		for (let i = 0, l = groups.length; i < l; i++) {
			const { start, count, materialIndex } = groups[i];
			if (firstIndex >= start && firstIndex < start + count) {
				const side = getSide(materialOrSide[materialIndex]);
				const intersection = checkBufferGeometryIntersection(ray, position, normal, uv, uv1, a, b, c, side, near, far);
				if (intersection) {
					intersection.faceIndex = tri;
					intersection.face.materialIndex = materialIndex;
					if (intersections) intersections.push(intersection);
					else return intersection;
				}
			}
		}
	} else {
		const side = getSide(materialOrSide);
		const intersection = checkBufferGeometryIntersection(ray, position, normal, uv, uv1, a, b, c, side, near, far);
		if (intersection) {
			intersection.faceIndex = tri;
			intersection.face.materialIndex = 0;
			if (intersections) intersections.push(intersection);
			else return intersection;
		}
	}
	return null;
}
// ../../node_modules/three-mesh-bvh/src/utils/TriangleUtilities.js
function setTriangle(tri, i, index, pos) {
	const ta = tri.a;
	const tb = tri.b;
	const tc = tri.c;
	let i0 = i;
	let i1 = i + 1;
	let i2 = i + 2;
	if (index) {
		i0 = index.getX(i0);
		i1 = index.getX(i1);
		i2 = index.getX(i2);
	}
	ta.x = pos.getX(i0);
	ta.y = pos.getY(i0);
	ta.z = pos.getZ(i0);
	tb.x = pos.getX(i1);
	tb.y = pos.getY(i1);
	tb.z = pos.getZ(i1);
	tc.x = pos.getX(i2);
	tc.y = pos.getY(i2);
	tc.z = pos.getZ(i2);
}
// ../../node_modules/three-mesh-bvh/src/core/utils/iterationUtils.generated.js
function intersectTris(bvh, materialOrSide, ray, offset, count, intersections, near, far) {
	const { geometry, _indirectBuffer } = bvh;
	for (let i = offset, end = offset + count; i < end; i++) intersectTri(geometry, materialOrSide, ray, i, intersections, near, far);
}
function intersectClosestTri(bvh, materialOrSide, ray, offset, count, near, far) {
	const { geometry, _indirectBuffer } = bvh;
	let dist = Infinity;
	let res = null;
	for (let i = offset, end = offset + count; i < end; i++) {
		let intersection;
		intersection = intersectTri(geometry, materialOrSide, ray, i, null, near, far);
		if (intersection && intersection.distance < dist) {
			res = intersection;
			dist = intersection.distance;
		}
	}
	return res;
}
function iterateOverTriangles(offset, count, bvh, intersectsTriangleFunc, contained, depth, triangle) {
	const { geometry } = bvh;
	const { index } = geometry;
	const pos = geometry.attributes.position;
	for (let i = offset, l = count + offset; i < l; i++) {
		let tri;
		tri = i;
		setTriangle(triangle, tri * 3, index, pos);
		triangle.needsUpdate = true;
		if (intersectsTriangleFunc(triangle, tri, contained, depth)) return true;
	}
	return false;
}
// ../../node_modules/three-mesh-bvh/src/core/cast/refit.generated.js
function refit(bvh, nodeIndices = null) {
	if (nodeIndices && Array.isArray(nodeIndices)) nodeIndices = new Set(nodeIndices);
	const geometry = bvh.geometry;
	const indexArr = geometry.index ? geometry.index.array : null;
	const posAttr = geometry.attributes.position;
	let buffer, uint32Array, uint16Array, float32Array;
	let byteOffset = 0;
	const roots = bvh._roots;
	for (let i = 0, l = roots.length; i < l; i++) {
		buffer = roots[i];
		uint32Array = new Uint32Array(buffer);
		uint16Array = new Uint16Array(buffer);
		float32Array = new Float32Array(buffer);
		_traverse(0, byteOffset);
		byteOffset += buffer.byteLength;
	}
	function _traverse(nodeIndex32, byteOffset, force = false) {
		const nodeIndex16 = nodeIndex32 * 2;
		if (IS_LEAF(nodeIndex16, uint16Array)) {
			const offset = OFFSET(nodeIndex32, uint32Array);
			const count = COUNT(nodeIndex16, uint16Array);
			let minx = Infinity;
			let miny = Infinity;
			let minz = Infinity;
			let maxx = -Infinity;
			let maxy = -Infinity;
			let maxz = -Infinity;
			for (let i = 3 * offset, l = 3 * (offset + count); i < l; i++) {
				let index = indexArr[i];
				const x = posAttr.getX(index);
				const y = posAttr.getY(index);
				const z = posAttr.getZ(index);
				if (x < minx) minx = x;
				if (x > maxx) maxx = x;
				if (y < miny) miny = y;
				if (y > maxy) maxy = y;
				if (z < minz) minz = z;
				if (z > maxz) maxz = z;
			}
			if (float32Array[nodeIndex32 + 0] !== minx || float32Array[nodeIndex32 + 1] !== miny || float32Array[nodeIndex32 + 2] !== minz || float32Array[nodeIndex32 + 3] !== maxx || float32Array[nodeIndex32 + 4] !== maxy || float32Array[nodeIndex32 + 5] !== maxz) {
				float32Array[nodeIndex32 + 0] = minx;
				float32Array[nodeIndex32 + 1] = miny;
				float32Array[nodeIndex32 + 2] = minz;
				float32Array[nodeIndex32 + 3] = maxx;
				float32Array[nodeIndex32 + 4] = maxy;
				float32Array[nodeIndex32 + 5] = maxz;
				return true;
			} else return false;
		} else {
			const left = LEFT_NODE(nodeIndex32);
			const right = RIGHT_NODE(nodeIndex32, uint32Array);
			let forceChildren = force;
			let includesLeft = false;
			let includesRight = false;
			if (nodeIndices) {
				if (!forceChildren) {
					const leftNodeId = left / 8 + byteOffset / 32;
					const rightNodeId = right / 8 + byteOffset / 32;
					includesLeft = nodeIndices.has(leftNodeId);
					includesRight = nodeIndices.has(rightNodeId);
					forceChildren = !includesLeft && !includesRight;
				}
			} else {
				includesLeft = true;
				includesRight = true;
			}
			const traverseLeft = forceChildren || includesLeft;
			const traverseRight = forceChildren || includesRight;
			let leftChange = false;
			if (traverseLeft) leftChange = _traverse(left, byteOffset, forceChildren);
			let rightChange = false;
			if (traverseRight) rightChange = _traverse(right, byteOffset, forceChildren);
			const didChange = leftChange || rightChange;
			if (didChange) for (let i = 0; i < 3; i++) {
				const left_i = left + i;
				const right_i = right + i;
				const minLeftValue = float32Array[left_i];
				const maxLeftValue = float32Array[left_i + 3];
				const minRightValue = float32Array[right_i];
				const maxRightValue = float32Array[right_i + 3];
				float32Array[nodeIndex32 + i] = minLeftValue < minRightValue ? minLeftValue : minRightValue;
				float32Array[nodeIndex32 + i + 3] = maxLeftValue > maxRightValue ? maxLeftValue : maxRightValue;
			}
			return didChange;
		}
	}
}
// ../../node_modules/three-mesh-bvh/src/core/utils/intersectUtils.js
function intersectsNodeBounds(nodeIndex32, array, ray, near, far) {
	let tmin, tmax, tymin, tymax, tzmin, tzmax;
	const invdirx = 1 / ray.direction.x, invdiry = 1 / ray.direction.y, invdirz = 1 / ray.direction.z;
	const ox = ray.origin.x;
	const oy = ray.origin.y;
	const oz = ray.origin.z;
	let minx = array[nodeIndex32];
	let maxx = array[nodeIndex32 + 3];
	let miny = array[nodeIndex32 + 1];
	let maxy = array[nodeIndex32 + 3 + 1];
	let minz = array[nodeIndex32 + 2];
	let maxz = array[nodeIndex32 + 3 + 2];
	if (invdirx >= 0) {
		tmin = (minx - ox) * invdirx;
		tmax = (maxx - ox) * invdirx;
	} else {
		tmin = (maxx - ox) * invdirx;
		tmax = (minx - ox) * invdirx;
	}
	if (invdiry >= 0) {
		tymin = (miny - oy) * invdiry;
		tymax = (maxy - oy) * invdiry;
	} else {
		tymin = (maxy - oy) * invdiry;
		tymax = (miny - oy) * invdiry;
	}
	if (tmin > tymax || tymin > tmax) return false;
	if (tymin > tmin || isNaN(tmin)) tmin = tymin;
	if (tymax < tmax || isNaN(tmax)) tmax = tymax;
	if (invdirz >= 0) {
		tzmin = (minz - oz) * invdirz;
		tzmax = (maxz - oz) * invdirz;
	} else {
		tzmin = (maxz - oz) * invdirz;
		tzmax = (minz - oz) * invdirz;
	}
	if (tmin > tzmax || tzmin > tmax) return false;
	if (tzmin > tmin || tmin !== tmin) tmin = tzmin;
	if (tzmax < tmax || tmax !== tmax) tmax = tzmax;
	return tmin <= far && tmax >= near;
}
// ../../node_modules/three-mesh-bvh/src/core/utils/iterationUtils_indirect.generated.js
function intersectTris_indirect(bvh, materialOrSide, ray, offset, count, intersections, near, far) {
	const { geometry, _indirectBuffer } = bvh;
	for (let i = offset, end = offset + count; i < end; i++) intersectTri(geometry, materialOrSide, ray, _indirectBuffer ? _indirectBuffer[i] : i, intersections, near, far);
}
function intersectClosestTri_indirect(bvh, materialOrSide, ray, offset, count, near, far) {
	const { geometry, _indirectBuffer } = bvh;
	let dist = Infinity;
	let res = null;
	for (let i = offset, end = offset + count; i < end; i++) {
		let intersection;
		intersection = intersectTri(geometry, materialOrSide, ray, _indirectBuffer ? _indirectBuffer[i] : i, null, near, far);
		if (intersection && intersection.distance < dist) {
			res = intersection;
			dist = intersection.distance;
		}
	}
	return res;
}
function iterateOverTriangles_indirect(offset, count, bvh, intersectsTriangleFunc, contained, depth, triangle) {
	const { geometry } = bvh;
	const { index } = geometry;
	const pos = geometry.attributes.position;
	for (let i = offset, l = count + offset; i < l; i++) {
		let tri;
		tri = bvh.resolveTriangleIndex(i);
		setTriangle(triangle, tri * 3, index, pos);
		triangle.needsUpdate = true;
		if (intersectsTriangleFunc(triangle, tri, contained, depth)) return true;
	}
	return false;
}
// ../../node_modules/three-mesh-bvh/src/core/cast/raycast.generated.js
function raycast(bvh, root, materialOrSide, ray, intersects, near, far) {
	BufferStack.setBuffer(bvh._roots[root]);
	if (intersectsNodeBounds(0, BufferStack.float32Array, ray, near, far)) _raycast$1(0, bvh, materialOrSide, ray, intersects, near, far);
	BufferStack.clearBuffer();
}
function _raycast$1(nodeIndex32, bvh, materialOrSide, ray, intersects, near, far) {
	const { float32Array, uint16Array, uint32Array } = BufferStack;
	const nodeIndex16 = nodeIndex32 * 2;
	if (IS_LEAF(nodeIndex16, uint16Array)) intersectTris(bvh, materialOrSide, ray, OFFSET(nodeIndex32, uint32Array), COUNT(nodeIndex16, uint16Array), intersects, near, far);
	else {
		const leftIndex = LEFT_NODE(nodeIndex32);
		if (intersectsNodeBounds(leftIndex, float32Array, ray, near, far)) _raycast$1(leftIndex, bvh, materialOrSide, ray, intersects, near, far);
		const rightIndex = RIGHT_NODE(nodeIndex32, uint32Array);
		if (intersectsNodeBounds(rightIndex, float32Array, ray, near, far)) _raycast$1(rightIndex, bvh, materialOrSide, ray, intersects, near, far);
	}
}
// ../../node_modules/three-mesh-bvh/src/core/cast/raycastFirst.generated.js
var _xyzFields$1 = [
	"x",
	"y",
	"z"
];
function raycastFirst(bvh, root, materialOrSide, ray, near, far) {
	BufferStack.setBuffer(bvh._roots[root]);
	let result = null;
	if (intersectsNodeBounds(0, BufferStack.float32Array, ray, near, far)) result = _raycastFirst$1(0, bvh, materialOrSide, ray, near, far);
	BufferStack.clearBuffer();
	return result;
}
function _raycastFirst$1(nodeIndex32, bvh, materialOrSide, ray, near, far) {
	const { float32Array, uint16Array, uint32Array } = BufferStack;
	let nodeIndex16 = nodeIndex32 * 2;
	if (IS_LEAF(nodeIndex16, uint16Array)) return intersectClosestTri(bvh, materialOrSide, ray, OFFSET(nodeIndex32, uint32Array), COUNT(nodeIndex16, uint16Array), near, far);
	else {
		const splitAxis = SPLIT_AXIS(nodeIndex32, uint32Array);
		const xyzAxis = _xyzFields$1[splitAxis];
		const leftToRight = ray.direction[xyzAxis] >= 0;
		let c1, c2;
		if (leftToRight) {
			c1 = LEFT_NODE(nodeIndex32);
			c2 = RIGHT_NODE(nodeIndex32, uint32Array);
		} else {
			c1 = RIGHT_NODE(nodeIndex32, uint32Array);
			c2 = LEFT_NODE(nodeIndex32);
		}
		const c1Result = intersectsNodeBounds(c1, float32Array, ray, near, far) ? _raycastFirst$1(c1, bvh, materialOrSide, ray, near, far) : null;
		if (c1Result) {
			const point = c1Result.point[xyzAxis];
			if (leftToRight ? point <= float32Array[c2 + splitAxis] : point >= float32Array[c2 + splitAxis + 3]) return c1Result;
		}
		const c2Result = intersectsNodeBounds(c2, float32Array, ray, near, far) ? _raycastFirst$1(c2, bvh, materialOrSide, ray, near, far) : null;
		if (c1Result && c2Result) return c1Result.distance <= c2Result.distance ? c1Result : c2Result;
		else return c1Result || c2Result || null;
	}
}
// ../../node_modules/three-mesh-bvh/src/core/cast/intersectsGeometry.generated.js
var boundingBox$1 = /* @__PURE__ */ new Box3();
var triangle$1 = /* @__PURE__ */ new ExtendedTriangle();
var triangle2$1 = /* @__PURE__ */ new ExtendedTriangle();
var invertedMat$1 = /* @__PURE__ */ new Matrix4();
var obb$3 = /* @__PURE__ */ new OrientedBox();
var obb2$3 = /* @__PURE__ */ new OrientedBox();
function intersectsGeometry(bvh, root, otherGeometry, geometryToBvh) {
	BufferStack.setBuffer(bvh._roots[root]);
	const result = _intersectsGeometry$1(0, bvh, otherGeometry, geometryToBvh);
	BufferStack.clearBuffer();
	return result;
}
function _intersectsGeometry$1(nodeIndex32, bvh, otherGeometry, geometryToBvh, cachedObb = null) {
	const { float32Array, uint16Array, uint32Array } = BufferStack;
	let nodeIndex16 = nodeIndex32 * 2;
	if (cachedObb === null) {
		if (!otherGeometry.boundingBox) otherGeometry.computeBoundingBox();
		obb$3.set(otherGeometry.boundingBox.min, otherGeometry.boundingBox.max, geometryToBvh);
		cachedObb = obb$3;
	}
	if (IS_LEAF(nodeIndex16, uint16Array)) {
		const thisGeometry = bvh.geometry;
		const thisIndex = thisGeometry.index;
		const thisPos = thisGeometry.attributes.position;
		const otherIndex = otherGeometry.index;
		const otherPos = otherGeometry.attributes.position;
		const offset = OFFSET(nodeIndex32, uint32Array);
		const count = COUNT(nodeIndex16, uint16Array);
		invertedMat$1.copy(geometryToBvh).invert();
		if (otherGeometry.boundsTree) {
			arrayToBox(BOUNDING_DATA_INDEX(nodeIndex32), float32Array, obb2$3);
			obb2$3.matrix.copy(invertedMat$1);
			obb2$3.needsUpdate = true;
			return otherGeometry.boundsTree.shapecast({
				intersectsBounds: (box) => obb2$3.intersectsBox(box),
				intersectsTriangle: (tri) => {
					tri.a.applyMatrix4(geometryToBvh);
					tri.b.applyMatrix4(geometryToBvh);
					tri.c.applyMatrix4(geometryToBvh);
					tri.needsUpdate = true;
					for (let i = offset * 3, l = (count + offset) * 3; i < l; i += 3) {
						setTriangle(triangle2$1, i, thisIndex, thisPos);
						triangle2$1.needsUpdate = true;
						if (tri.intersectsTriangle(triangle2$1)) return true;
					}
					return false;
				}
			});
		} else {
			const otherTriangleCount = getTriCount(otherGeometry);
			for (let i = offset * 3, l = (count + offset) * 3; i < l; i += 3) {
				setTriangle(triangle$1, i, thisIndex, thisPos);
				triangle$1.a.applyMatrix4(invertedMat$1);
				triangle$1.b.applyMatrix4(invertedMat$1);
				triangle$1.c.applyMatrix4(invertedMat$1);
				triangle$1.needsUpdate = true;
				for (let i2 = 0, l2 = otherTriangleCount * 3; i2 < l2; i2 += 3) {
					setTriangle(triangle2$1, i2, otherIndex, otherPos);
					triangle2$1.needsUpdate = true;
					if (triangle$1.intersectsTriangle(triangle2$1)) return true;
				}
			}
		}
	} else {
		const left = LEFT_NODE(nodeIndex32);
		const right = RIGHT_NODE(nodeIndex32, uint32Array);
		arrayToBox(BOUNDING_DATA_INDEX(left), float32Array, boundingBox$1);
		if (cachedObb.intersectsBox(boundingBox$1) && _intersectsGeometry$1(left, bvh, otherGeometry, geometryToBvh, cachedObb)) return true;
		arrayToBox(BOUNDING_DATA_INDEX(right), float32Array, boundingBox$1);
		if (cachedObb.intersectsBox(boundingBox$1) && _intersectsGeometry$1(right, bvh, otherGeometry, geometryToBvh, cachedObb)) return true;
		return false;
	}
}
// ../../node_modules/three-mesh-bvh/src/core/cast/closestPointToGeometry.generated.js
var tempMatrix$1 = /* @__PURE__ */ new Matrix4();
var obb$2 = /* @__PURE__ */ new OrientedBox();
var obb2$2 = /* @__PURE__ */ new OrientedBox();
var temp1$1 = /* @__PURE__ */ new Vector3();
var temp2$1 = /* @__PURE__ */ new Vector3();
var temp3$1 = /* @__PURE__ */ new Vector3();
var temp4$1 = /* @__PURE__ */ new Vector3();
function closestPointToGeometry(bvh, otherGeometry, geometryToBvh, target1 = {}, target2 = {}, minThreshold = 0, maxThreshold = Infinity) {
	if (!otherGeometry.boundingBox) otherGeometry.computeBoundingBox();
	obb$2.set(otherGeometry.boundingBox.min, otherGeometry.boundingBox.max, geometryToBvh);
	obb$2.needsUpdate = true;
	const geometry = bvh.geometry;
	const pos = geometry.attributes.position;
	const index = geometry.index;
	const otherPos = otherGeometry.attributes.position;
	const otherIndex = otherGeometry.index;
	const triangle = ExtendedTrianglePool.getPrimitive();
	const triangle2 = ExtendedTrianglePool.getPrimitive();
	let tempTarget1 = temp1$1;
	let tempTargetDest1 = temp2$1;
	let tempTarget2 = null;
	let tempTargetDest2 = null;
	if (target2) {
		tempTarget2 = temp3$1;
		tempTargetDest2 = temp4$1;
	}
	let closestDistance = Infinity;
	let closestDistanceTriIndex = null;
	let closestDistanceOtherTriIndex = null;
	tempMatrix$1.copy(geometryToBvh).invert();
	obb2$2.matrix.copy(tempMatrix$1);
	bvh.shapecast({
		boundsTraverseOrder: (box) => {
			return obb$2.distanceToBox(box);
		},
		intersectsBounds: (box, isLeaf, score) => {
			if (score < closestDistance && score < maxThreshold) {
				if (isLeaf) {
					obb2$2.min.copy(box.min);
					obb2$2.max.copy(box.max);
					obb2$2.needsUpdate = true;
				}
				return true;
			}
			return false;
		},
		intersectsRange: (offset, count) => {
			if (otherGeometry.boundsTree) return otherGeometry.boundsTree.shapecast({
				boundsTraverseOrder: (box) => {
					return obb2$2.distanceToBox(box);
				},
				intersectsBounds: (box, isLeaf, score) => {
					return score < closestDistance && score < maxThreshold;
				},
				intersectsRange: (otherOffset, otherCount) => {
					for (let i2 = otherOffset, l2 = otherOffset + otherCount; i2 < l2; i2++) {
						setTriangle(triangle2, 3 * i2, otherIndex, otherPos);
						triangle2.a.applyMatrix4(geometryToBvh);
						triangle2.b.applyMatrix4(geometryToBvh);
						triangle2.c.applyMatrix4(geometryToBvh);
						triangle2.needsUpdate = true;
						for (let i = offset, l = offset + count; i < l; i++) {
							setTriangle(triangle, 3 * i, index, pos);
							triangle.needsUpdate = true;
							const dist = triangle.distanceToTriangle(triangle2, tempTarget1, tempTarget2);
							if (dist < closestDistance) {
								tempTargetDest1.copy(tempTarget1);
								if (tempTargetDest2) tempTargetDest2.copy(tempTarget2);
								closestDistance = dist;
								closestDistanceTriIndex = i;
								closestDistanceOtherTriIndex = i2;
							}
							if (dist < minThreshold) return true;
						}
					}
				}
			});
			else {
				const triCount = getTriCount(otherGeometry);
				for (let i2 = 0, l2 = triCount; i2 < l2; i2++) {
					setTriangle(triangle2, 3 * i2, otherIndex, otherPos);
					triangle2.a.applyMatrix4(geometryToBvh);
					triangle2.b.applyMatrix4(geometryToBvh);
					triangle2.c.applyMatrix4(geometryToBvh);
					triangle2.needsUpdate = true;
					for (let i = offset, l = offset + count; i < l; i++) {
						setTriangle(triangle, 3 * i, index, pos);
						triangle.needsUpdate = true;
						const dist = triangle.distanceToTriangle(triangle2, tempTarget1, tempTarget2);
						if (dist < closestDistance) {
							tempTargetDest1.copy(tempTarget1);
							if (tempTargetDest2) tempTargetDest2.copy(tempTarget2);
							closestDistance = dist;
							closestDistanceTriIndex = i;
							closestDistanceOtherTriIndex = i2;
						}
						if (dist < minThreshold) return true;
					}
				}
			}
		}
	});
	ExtendedTrianglePool.releasePrimitive(triangle);
	ExtendedTrianglePool.releasePrimitive(triangle2);
	if (closestDistance === Infinity) return null;
	if (!target1.point) target1.point = tempTargetDest1.clone();
	else target1.point.copy(tempTargetDest1);
	target1.distance = closestDistance, target1.faceIndex = closestDistanceTriIndex;
	if (target2) {
		if (!target2.point) target2.point = tempTargetDest2.clone();
		else target2.point.copy(tempTargetDest2);
		target2.point.applyMatrix4(tempMatrix$1);
		tempTargetDest1.applyMatrix4(tempMatrix$1);
		target2.distance = tempTargetDest1.sub(target2.point).length();
		target2.faceIndex = closestDistanceOtherTriIndex;
	}
	return target1;
}
// ../../node_modules/three-mesh-bvh/src/core/cast/refit_indirect.generated.js
function refit_indirect(bvh, nodeIndices = null) {
	if (nodeIndices && Array.isArray(nodeIndices)) nodeIndices = new Set(nodeIndices);
	const geometry = bvh.geometry;
	const indexArr = geometry.index ? geometry.index.array : null;
	const posAttr = geometry.attributes.position;
	let buffer, uint32Array, uint16Array, float32Array;
	let byteOffset = 0;
	const roots = bvh._roots;
	for (let i = 0, l = roots.length; i < l; i++) {
		buffer = roots[i];
		uint32Array = new Uint32Array(buffer);
		uint16Array = new Uint16Array(buffer);
		float32Array = new Float32Array(buffer);
		_traverse(0, byteOffset);
		byteOffset += buffer.byteLength;
	}
	function _traverse(nodeIndex32, byteOffset, force = false) {
		const nodeIndex16 = nodeIndex32 * 2;
		if (IS_LEAF(nodeIndex16, uint16Array)) {
			const offset = OFFSET(nodeIndex32, uint32Array);
			const count = COUNT(nodeIndex16, uint16Array);
			let minx = Infinity;
			let miny = Infinity;
			let minz = Infinity;
			let maxx = -Infinity;
			let maxy = -Infinity;
			let maxz = -Infinity;
			for (let i = offset, l = offset + count; i < l; i++) {
				const t = 3 * bvh.resolveTriangleIndex(i);
				for (let j = 0; j < 3; j++) {
					let index = t + j;
					index = indexArr ? indexArr[index] : index;
					const x = posAttr.getX(index);
					const y = posAttr.getY(index);
					const z = posAttr.getZ(index);
					if (x < minx) minx = x;
					if (x > maxx) maxx = x;
					if (y < miny) miny = y;
					if (y > maxy) maxy = y;
					if (z < minz) minz = z;
					if (z > maxz) maxz = z;
				}
			}
			if (float32Array[nodeIndex32 + 0] !== minx || float32Array[nodeIndex32 + 1] !== miny || float32Array[nodeIndex32 + 2] !== minz || float32Array[nodeIndex32 + 3] !== maxx || float32Array[nodeIndex32 + 4] !== maxy || float32Array[nodeIndex32 + 5] !== maxz) {
				float32Array[nodeIndex32 + 0] = minx;
				float32Array[nodeIndex32 + 1] = miny;
				float32Array[nodeIndex32 + 2] = minz;
				float32Array[nodeIndex32 + 3] = maxx;
				float32Array[nodeIndex32 + 4] = maxy;
				float32Array[nodeIndex32 + 5] = maxz;
				return true;
			} else return false;
		} else {
			const left = LEFT_NODE(nodeIndex32);
			const right = RIGHT_NODE(nodeIndex32, uint32Array);
			let forceChildren = force;
			let includesLeft = false;
			let includesRight = false;
			if (nodeIndices) {
				if (!forceChildren) {
					const leftNodeId = left / 8 + byteOffset / 32;
					const rightNodeId = right / 8 + byteOffset / 32;
					includesLeft = nodeIndices.has(leftNodeId);
					includesRight = nodeIndices.has(rightNodeId);
					forceChildren = !includesLeft && !includesRight;
				}
			} else {
				includesLeft = true;
				includesRight = true;
			}
			const traverseLeft = forceChildren || includesLeft;
			const traverseRight = forceChildren || includesRight;
			let leftChange = false;
			if (traverseLeft) leftChange = _traverse(left, byteOffset, forceChildren);
			let rightChange = false;
			if (traverseRight) rightChange = _traverse(right, byteOffset, forceChildren);
			const didChange = leftChange || rightChange;
			if (didChange) for (let i = 0; i < 3; i++) {
				const left_i = left + i;
				const right_i = right + i;
				const minLeftValue = float32Array[left_i];
				const maxLeftValue = float32Array[left_i + 3];
				const minRightValue = float32Array[right_i];
				const maxRightValue = float32Array[right_i + 3];
				float32Array[nodeIndex32 + i] = minLeftValue < minRightValue ? minLeftValue : minRightValue;
				float32Array[nodeIndex32 + i + 3] = maxLeftValue > maxRightValue ? maxLeftValue : maxRightValue;
			}
			return didChange;
		}
	}
}
// ../../node_modules/three-mesh-bvh/src/core/cast/raycast_indirect.generated.js
function raycast_indirect(bvh, root, materialOrSide, ray, intersects, near, far) {
	BufferStack.setBuffer(bvh._roots[root]);
	if (intersectsNodeBounds(0, BufferStack.float32Array, ray, near, far)) _raycast(0, bvh, materialOrSide, ray, intersects, near, far);
	BufferStack.clearBuffer();
}
function _raycast(nodeIndex32, bvh, materialOrSide, ray, intersects, near, far) {
	const { float32Array, uint16Array, uint32Array } = BufferStack;
	const nodeIndex16 = nodeIndex32 * 2;
	if (IS_LEAF(nodeIndex16, uint16Array)) intersectTris_indirect(bvh, materialOrSide, ray, OFFSET(nodeIndex32, uint32Array), COUNT(nodeIndex16, uint16Array), intersects, near, far);
	else {
		const leftIndex = LEFT_NODE(nodeIndex32);
		if (intersectsNodeBounds(leftIndex, float32Array, ray, near, far)) _raycast(leftIndex, bvh, materialOrSide, ray, intersects, near, far);
		const rightIndex = RIGHT_NODE(nodeIndex32, uint32Array);
		if (intersectsNodeBounds(rightIndex, float32Array, ray, near, far)) _raycast(rightIndex, bvh, materialOrSide, ray, intersects, near, far);
	}
}
// ../../node_modules/three-mesh-bvh/src/core/cast/raycastFirst_indirect.generated.js
var _xyzFields = [
	"x",
	"y",
	"z"
];
function raycastFirst_indirect(bvh, root, materialOrSide, ray, near, far) {
	BufferStack.setBuffer(bvh._roots[root]);
	let result = null;
	if (intersectsNodeBounds(0, BufferStack.float32Array, ray, near, far)) result = _raycastFirst(0, bvh, materialOrSide, ray, near, far);
	BufferStack.clearBuffer();
	return result;
}
function _raycastFirst(nodeIndex32, bvh, materialOrSide, ray, near, far) {
	const { float32Array, uint16Array, uint32Array } = BufferStack;
	let nodeIndex16 = nodeIndex32 * 2;
	if (IS_LEAF(nodeIndex16, uint16Array)) return intersectClosestTri_indirect(bvh, materialOrSide, ray, OFFSET(nodeIndex32, uint32Array), COUNT(nodeIndex16, uint16Array), near, far);
	else {
		const splitAxis = SPLIT_AXIS(nodeIndex32, uint32Array);
		const xyzAxis = _xyzFields[splitAxis];
		const leftToRight = ray.direction[xyzAxis] >= 0;
		let c1, c2;
		if (leftToRight) {
			c1 = LEFT_NODE(nodeIndex32);
			c2 = RIGHT_NODE(nodeIndex32, uint32Array);
		} else {
			c1 = RIGHT_NODE(nodeIndex32, uint32Array);
			c2 = LEFT_NODE(nodeIndex32);
		}
		const c1Result = intersectsNodeBounds(c1, float32Array, ray, near, far) ? _raycastFirst(c1, bvh, materialOrSide, ray, near, far) : null;
		if (c1Result) {
			const point = c1Result.point[xyzAxis];
			if (leftToRight ? point <= float32Array[c2 + splitAxis] : point >= float32Array[c2 + splitAxis + 3]) return c1Result;
		}
		const c2Result = intersectsNodeBounds(c2, float32Array, ray, near, far) ? _raycastFirst(c2, bvh, materialOrSide, ray, near, far) : null;
		if (c1Result && c2Result) return c1Result.distance <= c2Result.distance ? c1Result : c2Result;
		else return c1Result || c2Result || null;
	}
}
// ../../node_modules/three-mesh-bvh/src/core/cast/intersectsGeometry_indirect.generated.js
var boundingBox = /* @__PURE__ */ new Box3();
var triangle = /* @__PURE__ */ new ExtendedTriangle();
var triangle2 = /* @__PURE__ */ new ExtendedTriangle();
var invertedMat = /* @__PURE__ */ new Matrix4();
var obb$1 = /* @__PURE__ */ new OrientedBox();
var obb2$1 = /* @__PURE__ */ new OrientedBox();
function intersectsGeometry_indirect(bvh, root, otherGeometry, geometryToBvh) {
	BufferStack.setBuffer(bvh._roots[root]);
	const result = _intersectsGeometry(0, bvh, otherGeometry, geometryToBvh);
	BufferStack.clearBuffer();
	return result;
}
function _intersectsGeometry(nodeIndex32, bvh, otherGeometry, geometryToBvh, cachedObb = null) {
	const { float32Array, uint16Array, uint32Array } = BufferStack;
	let nodeIndex16 = nodeIndex32 * 2;
	if (cachedObb === null) {
		if (!otherGeometry.boundingBox) otherGeometry.computeBoundingBox();
		obb$1.set(otherGeometry.boundingBox.min, otherGeometry.boundingBox.max, geometryToBvh);
		cachedObb = obb$1;
	}
	if (IS_LEAF(nodeIndex16, uint16Array)) {
		const thisGeometry = bvh.geometry;
		const thisIndex = thisGeometry.index;
		const thisPos = thisGeometry.attributes.position;
		const otherIndex = otherGeometry.index;
		const otherPos = otherGeometry.attributes.position;
		const offset = OFFSET(nodeIndex32, uint32Array);
		const count = COUNT(nodeIndex16, uint16Array);
		invertedMat.copy(geometryToBvh).invert();
		if (otherGeometry.boundsTree) {
			arrayToBox(BOUNDING_DATA_INDEX(nodeIndex32), float32Array, obb2$1);
			obb2$1.matrix.copy(invertedMat);
			obb2$1.needsUpdate = true;
			return otherGeometry.boundsTree.shapecast({
				intersectsBounds: (box) => obb2$1.intersectsBox(box),
				intersectsTriangle: (tri) => {
					tri.a.applyMatrix4(geometryToBvh);
					tri.b.applyMatrix4(geometryToBvh);
					tri.c.applyMatrix4(geometryToBvh);
					tri.needsUpdate = true;
					for (let i = offset, l = count + offset; i < l; i++) {
						setTriangle(triangle2, 3 * bvh.resolveTriangleIndex(i), thisIndex, thisPos);
						triangle2.needsUpdate = true;
						if (tri.intersectsTriangle(triangle2)) return true;
					}
					return false;
				}
			});
		} else {
			const otherTriangleCount = getTriCount(otherGeometry);
			for (let i = offset, l = count + offset; i < l; i++) {
				setTriangle(triangle, 3 * bvh.resolveTriangleIndex(i), thisIndex, thisPos);
				triangle.a.applyMatrix4(invertedMat);
				triangle.b.applyMatrix4(invertedMat);
				triangle.c.applyMatrix4(invertedMat);
				triangle.needsUpdate = true;
				for (let i2 = 0, l2 = otherTriangleCount * 3; i2 < l2; i2 += 3) {
					setTriangle(triangle2, i2, otherIndex, otherPos);
					triangle2.needsUpdate = true;
					if (triangle.intersectsTriangle(triangle2)) return true;
				}
			}
		}
	} else {
		const left = LEFT_NODE(nodeIndex32);
		const right = RIGHT_NODE(nodeIndex32, uint32Array);
		arrayToBox(BOUNDING_DATA_INDEX(left), float32Array, boundingBox);
		if (cachedObb.intersectsBox(boundingBox) && _intersectsGeometry(left, bvh, otherGeometry, geometryToBvh, cachedObb)) return true;
		arrayToBox(BOUNDING_DATA_INDEX(right), float32Array, boundingBox);
		if (cachedObb.intersectsBox(boundingBox) && _intersectsGeometry(right, bvh, otherGeometry, geometryToBvh, cachedObb)) return true;
		return false;
	}
}
// ../../node_modules/three-mesh-bvh/src/core/cast/closestPointToGeometry_indirect.generated.js
var tempMatrix = /* @__PURE__ */ new Matrix4();
var obb = /* @__PURE__ */ new OrientedBox();
var obb2 = /* @__PURE__ */ new OrientedBox();
var temp1 = /* @__PURE__ */ new Vector3();
var temp2 = /* @__PURE__ */ new Vector3();
var temp3 = /* @__PURE__ */ new Vector3();
var temp4 = /* @__PURE__ */ new Vector3();
function closestPointToGeometry_indirect(bvh, otherGeometry, geometryToBvh, target1 = {}, target2 = {}, minThreshold = 0, maxThreshold = Infinity) {
	if (!otherGeometry.boundingBox) otherGeometry.computeBoundingBox();
	obb.set(otherGeometry.boundingBox.min, otherGeometry.boundingBox.max, geometryToBvh);
	obb.needsUpdate = true;
	const geometry = bvh.geometry;
	const pos = geometry.attributes.position;
	const index = geometry.index;
	const otherPos = otherGeometry.attributes.position;
	const otherIndex = otherGeometry.index;
	const triangle = ExtendedTrianglePool.getPrimitive();
	const triangle2 = ExtendedTrianglePool.getPrimitive();
	let tempTarget1 = temp1;
	let tempTargetDest1 = temp2;
	let tempTarget2 = null;
	let tempTargetDest2 = null;
	if (target2) {
		tempTarget2 = temp3;
		tempTargetDest2 = temp4;
	}
	let closestDistance = Infinity;
	let closestDistanceTriIndex = null;
	let closestDistanceOtherTriIndex = null;
	tempMatrix.copy(geometryToBvh).invert();
	obb2.matrix.copy(tempMatrix);
	bvh.shapecast({
		boundsTraverseOrder: (box) => {
			return obb.distanceToBox(box);
		},
		intersectsBounds: (box, isLeaf, score) => {
			if (score < closestDistance && score < maxThreshold) {
				if (isLeaf) {
					obb2.min.copy(box.min);
					obb2.max.copy(box.max);
					obb2.needsUpdate = true;
				}
				return true;
			}
			return false;
		},
		intersectsRange: (offset, count) => {
			if (otherGeometry.boundsTree) {
				const otherBvh = otherGeometry.boundsTree;
				return otherBvh.shapecast({
					boundsTraverseOrder: (box) => {
						return obb2.distanceToBox(box);
					},
					intersectsBounds: (box, isLeaf, score) => {
						return score < closestDistance && score < maxThreshold;
					},
					intersectsRange: (otherOffset, otherCount) => {
						for (let i2 = otherOffset, l2 = otherOffset + otherCount; i2 < l2; i2++) {
							const ti2 = otherBvh.resolveTriangleIndex(i2);
							setTriangle(triangle2, 3 * ti2, otherIndex, otherPos);
							triangle2.a.applyMatrix4(geometryToBvh);
							triangle2.b.applyMatrix4(geometryToBvh);
							triangle2.c.applyMatrix4(geometryToBvh);
							triangle2.needsUpdate = true;
							for (let i = offset, l = offset + count; i < l; i++) {
								const ti = bvh.resolveTriangleIndex(i);
								setTriangle(triangle, 3 * ti, index, pos);
								triangle.needsUpdate = true;
								const dist = triangle.distanceToTriangle(triangle2, tempTarget1, tempTarget2);
								if (dist < closestDistance) {
									tempTargetDest1.copy(tempTarget1);
									if (tempTargetDest2) tempTargetDest2.copy(tempTarget2);
									closestDistance = dist;
									closestDistanceTriIndex = i;
									closestDistanceOtherTriIndex = i2;
								}
								if (dist < minThreshold) return true;
							}
						}
					}
				});
			} else {
				const triCount = getTriCount(otherGeometry);
				for (let i2 = 0, l2 = triCount; i2 < l2; i2++) {
					setTriangle(triangle2, 3 * i2, otherIndex, otherPos);
					triangle2.a.applyMatrix4(geometryToBvh);
					triangle2.b.applyMatrix4(geometryToBvh);
					triangle2.c.applyMatrix4(geometryToBvh);
					triangle2.needsUpdate = true;
					for (let i = offset, l = offset + count; i < l; i++) {
						const ti = bvh.resolveTriangleIndex(i);
						setTriangle(triangle, 3 * ti, index, pos);
						triangle.needsUpdate = true;
						const dist = triangle.distanceToTriangle(triangle2, tempTarget1, tempTarget2);
						if (dist < closestDistance) {
							tempTargetDest1.copy(tempTarget1);
							if (tempTargetDest2) tempTargetDest2.copy(tempTarget2);
							closestDistance = dist;
							closestDistanceTriIndex = i;
							closestDistanceOtherTriIndex = i2;
						}
						if (dist < minThreshold) return true;
					}
				}
			}
		}
	});
	ExtendedTrianglePool.releasePrimitive(triangle);
	ExtendedTrianglePool.releasePrimitive(triangle2);
	if (closestDistance === Infinity) return null;
	if (!target1.point) target1.point = tempTargetDest1.clone();
	else target1.point.copy(tempTargetDest1);
	target1.distance = closestDistance, target1.faceIndex = closestDistanceTriIndex;
	if (target2) {
		if (!target2.point) target2.point = tempTargetDest2.clone();
		else target2.point.copy(tempTargetDest2);
		target2.point.applyMatrix4(tempMatrix);
		tempTargetDest1.applyMatrix4(tempMatrix);
		target2.distance = tempTargetDest1.sub(target2.point).length();
		target2.faceIndex = closestDistanceOtherTriIndex;
	}
	return target1;
}
// ../../node_modules/three-mesh-bvh/src/utils/GeometryRayIntersectUtilities.js
function convertRaycastIntersect(hit, object, raycaster) {
	if (hit === null) return null;
	hit.point.applyMatrix4(object.matrixWorld);
	hit.distance = hit.point.distanceTo(raycaster.ray.origin);
	hit.object = object;
	return hit;
}
// ../../node_modules/three-mesh-bvh/src/core/MeshBVH.js
/** @import { BufferGeometry, Sphere, Box3, Intersection, Material, Object3D, Raycaster } from 'threepipe' */
/** @import { ExtendedTriangle } from '../math/ExtendedTriangle.js' */
/** @import { IntersectsBoundsCallback, IntersectsRangeCallback, BoundsTraverseOrderCallback, IntersectsRangesCallback } from './BVH.js' */
var _obb = /* @__PURE__ */ new OrientedBox();
var _ray = /* @__PURE__ */ new Ray();
var _direction$1 = /* @__PURE__ */ new Vector3();
var _inverseMatrix = /* @__PURE__ */ new Matrix4();
var _worldScale = /* @__PURE__ */ new Vector3();
var _getters = [
	"getX",
	"getY",
	"getZ"
];
/**
* @callback IntersectsTriangleCallback
* @param {ExtendedTriangle} triangle - The triangle primitive in local space.
* @param {number} triangleIndex - The index of the triangle in the geometry.
* @param {boolean} contained - Whether the node bounds are fully contained by the query shape.
* @param {number} depth - The depth of the node in the tree.
* @returns {boolean} Return `true` to stop traversal.
*/
/**
* @callback IntersectsTrianglesCallback
* @param {ExtendedTriangle} triangle1 - Triangle from this BVH in local space.
* @param {ExtendedTriangle} triangle2 - Triangle from `otherBvh`, transformed into local space.
* @param {number} triangleIndex1 - Triangle index in the first geometry.
* @param {number} triangleIndex2 - Triangle index in the second geometry.
* @param {number} depth1 - Depth of the node in the first BVH.
* @param {number} nodeIndex1 - Node index in the first BVH.
* @param {number} depth2 - Depth of the node in the second BVH.
* @param {number} nodeIndex2 - Node index in the second BVH.
* @returns {boolean} Return `true` to stop traversal.
*/
/**
* Plain-object representation of a `MeshBVH` produced by `MeshBVH.serialize` and
* consumed by `MeshBVH.deserialize`. Suitable for transfer across WebWorker boundaries
* or storage, with optional buffer sharing via `SharedArrayBuffer`.
*
* @typedef {Object} SerializedBVH
* @property {Array<ArrayBuffer>} roots - BVH root node buffers.
* @property {Int32Array|Uint32Array|Uint16Array|null} index - Serialized geometry index buffer.
* @property {Uint32Array|Uint16Array|null} indirectBuffer - Indirect primitive index buffer, or `null`
*   if the BVH was not built in indirect mode.
*/
/**
* @typedef {Object} HitPointInfo
* @property {Vector3} point - The closest point on the mesh surface.
* @property {number} distance - Distance from the query point to the closest point.
* @property {number} faceIndex - Index of the triangle containing the closest point. Can be
*   passed to `getTriangleHitPointInfo` to retrieve UV, normal, and material index.
*/
/**
* The MeshBVH generation process modifies the geometry's index bufferAttribute in place to save
* memory. The BVH construction will use the geometry's boundingBox if it exists or set it if it
* does not. The BVH will no longer work correctly if the index buffer is modified.
*
* Only triangles within the geometry's draw range (or provided `range` option) are included in the
* BVH. When a geometry has multiple groups, only triangles within the defined group ranges are
* included. Triangles in gaps between groups are excluded.
*
* Note that all query functions expect arguments in local space of the BVH and return results in
* local space, as well. If world space results are needed they must be transformed into world space
* using `object.matrixWorld`.
*
* @param {BufferGeometry} geometry
* @param {Object} [options] - Same options as {@link GeometryBVH}.
* @extends GeometryBVH
*/
var MeshBVH = class MeshBVH extends GeometryBVH {
	/**
	* Generates a representation of the complete bounds tree and the geometry index buffer which
	* can be used to recreate a bounds tree using the `deserialize` function. The `serialize` and
	* `deserialize` functions can be used to generate a MeshBVH asynchronously in a background web
	* worker to prevent the main thread from stuttering. The BVH roots buffer stored in the
	* serialized representation are the same as the ones used by the original BVH so they should
	* not be modified. If `SharedArrayBuffers` are used then the same BVH memory can be used for
	* multiple BVH in multiple WebWorkers.
	*
	* @static
	* @param {MeshBVH} bvh - The BVH to serialize.
	* @param {Object} [options]
	* @param {boolean} [options.cloneBuffers=true] - If `true`, the index and BVH root buffers
	*   are cloned so the serialized data is independent of the live BVH.
	* @returns {SerializedBVH}
	*/
	static serialize(bvh, options = {}) {
		options = {
			cloneBuffers: true,
			...options
		};
		const geometry = bvh.geometry;
		const rootData = bvh._roots;
		const indirectBuffer = bvh._indirectBuffer;
		const indexAttribute = geometry.getIndex();
		const result = {
			version: 1,
			roots: null,
			index: null,
			indirectBuffer: null
		};
		if (options.cloneBuffers) {
			result.roots = rootData.map((root) => root.slice());
			result.index = indexAttribute ? indexAttribute.array.slice() : null;
			result.indirectBuffer = indirectBuffer ? indirectBuffer.slice() : null;
		} else {
			result.roots = rootData;
			result.index = indexAttribute ? indexAttribute.array : null;
			result.indirectBuffer = indirectBuffer;
		}
		return result;
	}
	/**
	* Returns a new MeshBVH instance from the serialized data. `geometry` is the geometry used
	* to generate the original BVH `data` was derived from. The root buffers stored in `data`
	* are set directly on the new BVH so the memory is shared.
	*
	* @static
	* @param {SerializedBVH} data - Serialized BVH data.
	* @param {BufferGeometry} geometry - The geometry the BVH was originally built from.
	* @param {Object} [options]
	* @param {boolean} [options.setIndex=true] - If `true`, sets `geometry.index` from the
	*   serialized index buffer (creating one if none exists).
	* @returns {MeshBVH}
	*/
	static deserialize(data, geometry, options = {}) {
		options = {
			setIndex: true,
			indirect: Boolean(data.indirectBuffer),
			...options
		};
		const { index, roots, indirectBuffer } = data;
		if (!data.version) {
			console.warn("MeshBVH.deserialize: Serialization format has been changed and will be fixed up. It is recommended to regenerate any stored serialized data.");
			fixupVersion0(roots);
		}
		const bvh = new MeshBVH(geometry, {
			...options,
			[SKIP_GENERATION]: true
		});
		bvh._roots = roots;
		bvh._indirectBuffer = indirectBuffer || null;
		if (options.setIndex) {
			const indexAttribute = geometry.getIndex();
			if (indexAttribute === null) {
				const newIndex = new BufferAttribute(data.index, 1, false);
				geometry.setIndex(newIndex);
			} else if (indexAttribute.array !== index) {
				indexAttribute.array.set(index);
				indexAttribute.needsUpdate = true;
			}
		}
		return bvh;
		function fixupVersion0(roots) {
			for (let rootIndex = 0; rootIndex < roots.length; rootIndex++) {
				const root = roots[rootIndex];
				const uint32Array = new Uint32Array(root);
				const uint16Array = new Uint16Array(root);
				for (let node = 0, l = root.byteLength / 32; node < l; node++) {
					const node32Index = 8 * node;
					if (!IS_LEAF(2 * node32Index, uint16Array)) uint32Array[node32Index + 6] = uint32Array[node32Index + 6] / 8 - node;
				}
			}
		}
	}
	get primitiveStride() {
		return 3;
	}
	/**
	* Helper function for use when `indirect` is set to true. This function takes a triangle
	* index in the BVH layout and returns the associated triangle index in the geometry index
	* buffer or position attribute.
	* @type {function(number): number}
	* @readonly
	*/
	get resolveTriangleIndex() {
		return this.resolvePrimitiveIndex;
	}
	constructor(geometry, options = {}) {
		if (options.maxLeafTris) {
			console.warn("MeshBVH: \"maxLeafTris\" option has been deprecated. Use \"targetLeafSize\", instead.");
			options = {
				...options,
				targetLeafSize: options.maxLeafTris
			};
		}
		super(geometry, options);
	}
	/**
	* Adjusts all triangle offsets stored in the BVH by the given offset. This is useful when the
	* triangle data has been compacted or shifted in the geometry buffers (e.g. in `BatchedMesh`
	* when geometries are compacted using the 'optimize' function or constructing a 'merged' BVH).
	* This function only adjusts the BVH to point to different triangles in the geometry. The
	* geometry's index buffer and/or position attributes must be updated separately to match.
	*
	* @param {number} offset
	* @returns {void}
	*/
	shiftTriangleOffsets(offset) {
		return super.shiftPrimitiveOffsets(offset);
	}
	writePrimitiveBounds(i, targetBuffer, baseIndex) {
		const geometry = this.geometry;
		const indirectBuffer = this._indirectBuffer;
		const posAttr = geometry.attributes.position;
		const index = geometry.index ? geometry.index.array : null;
		const tri3 = (indirectBuffer ? indirectBuffer[i] : i) * 3;
		let ai = tri3 + 0;
		let bi = tri3 + 1;
		let ci = tri3 + 2;
		if (index) {
			ai = index[ai];
			bi = index[bi];
			ci = index[ci];
		}
		for (let el = 0; el < 3; el++) {
			const a = posAttr[_getters[el]](ai);
			const b = posAttr[_getters[el]](bi);
			const c = posAttr[_getters[el]](ci);
			let min = a;
			if (b < min) min = b;
			if (c < min) min = c;
			let max = a;
			if (b > max) max = b;
			if (c > max) max = c;
			targetBuffer[baseIndex + el] = min;
			targetBuffer[baseIndex + el + 3] = max;
		}
		return targetBuffer;
	}
	computePrimitiveBounds(offset, count, targetBuffer) {
		const geometry = this.geometry;
		const indirectBuffer = this._indirectBuffer;
		const posAttr = geometry.attributes.position;
		const index = geometry.index ? geometry.index.array : null;
		const normalized = posAttr.normalized;
		if (offset < 0 || count + offset - targetBuffer.offset > targetBuffer.length / 6) throw new Error("MeshBVH: compute triangle bounds range is invalid.");
		const posArr = posAttr.array;
		const bufferOffset = posAttr.offset || 0;
		let stride = 3;
		if (posAttr.isInterleavedBufferAttribute) stride = posAttr.data.stride;
		const getters = [
			"getX",
			"getY",
			"getZ"
		];
		const writeOffset = targetBuffer.offset;
		for (let i = offset, l = offset + count; i < l; i++) {
			const tri3 = (indirectBuffer ? indirectBuffer[i] : i) * 3;
			const boundsIndexOffset = (i - writeOffset) * 6;
			let ai = tri3 + 0;
			let bi = tri3 + 1;
			let ci = tri3 + 2;
			if (index) {
				ai = index[ai];
				bi = index[bi];
				ci = index[ci];
			}
			if (!normalized) {
				ai = ai * stride + bufferOffset;
				bi = bi * stride + bufferOffset;
				ci = ci * stride + bufferOffset;
			}
			for (let el = 0; el < 3; el++) {
				let a, b, c;
				if (normalized) {
					a = posAttr[getters[el]](ai);
					b = posAttr[getters[el]](bi);
					c = posAttr[getters[el]](ci);
				} else {
					a = posArr[ai + el];
					b = posArr[bi + el];
					c = posArr[ci + el];
				}
				let min = a;
				if (b < min) min = b;
				if (c < min) min = c;
				let max = a;
				if (b > max) max = b;
				if (c > max) max = c;
				const halfExtents = (max - min) / 2;
				const el2 = el * 2;
				targetBuffer[boundsIndexOffset + el2 + 0] = min + halfExtents;
				targetBuffer[boundsIndexOffset + el2 + 1] = halfExtents + (Math.abs(min) + halfExtents) * FLOAT32_EPSILON;
			}
		}
		return targetBuffer;
	}
	/**
	* A convenience function for performing a raycast based on a mesh. Results are formed like
	* three.js raycast results in world frame.
	*
	* @param {Object3D} object
	* @param {Raycaster} raycaster
	* @param {Array<Intersection>} [intersects=[]]
	* @returns {Array<Intersection>}
	*/
	raycastObject3D(object, raycaster, intersects = []) {
		const { material } = object;
		if (material === void 0) return;
		_inverseMatrix.copy(object.matrixWorld).invert();
		_ray.copy(raycaster.ray).applyMatrix4(_inverseMatrix);
		_worldScale.setFromMatrixScale(object.matrixWorld);
		_direction$1.copy(_ray.direction).multiply(_worldScale);
		const scaleFactor = _direction$1.length();
		const near = raycaster.near / scaleFactor;
		const far = raycaster.far / scaleFactor;
		if (raycaster.firstHitOnly === true) {
			let hit = this.raycastFirst(_ray, material, near, far);
			hit = convertRaycastIntersect(hit, object, raycaster);
			if (hit) intersects.push(hit);
		} else {
			const hits = this.raycast(_ray, material, near, far);
			for (let i = 0, l = hits.length; i < l; i++) {
				const hit = convertRaycastIntersect(hits[i], object, raycaster);
				if (hit) intersects.push(hit);
			}
		}
		return intersects;
	}
	/**
	* Refit the node bounds to the current triangle positions. This is quicker than regenerating
	* a new BVH but will not be optimal after significant changes to the vertices. `nodeIndices`
	* is a set of node indices (provided by the `shapecast` function) that need to be refit
	* including all internal nodes.
	*
	* @param {Set<number>|Array<number>|null} [nodeIndices=null]
	*/
	refit(nodeIndices = null) {
		return (this.indirect ? refit_indirect : refit)(this, nodeIndices);
	}
	/**
	* Returns all raycast triangle hits in unsorted order. It is expected that `ray` is in the
	* frame of the BVH already. Likewise the returned results are also provided in the local
	* frame of the BVH. The `side` identifier is used to determine the side to check when
	* raycasting or a material with the given side field can be passed. If an array of materials
	* is provided then it is expected that the geometry has groups and the appropriate material
	* side is used per group.
	*
	* Note that unlike three.js' Raycaster results the points and distances in the intersections
	* returned from this function are relative to the local frame of the MeshBVH. When using the
	* `acceleratedRaycast` function as an override for `Mesh.raycast` they are transformed into
	* world space to be consistent with three's results.
	*
	* @param {Ray} ray
	* @param {number|Material|Array<Material>} [materialOrSide=FrontSide]
	* @param {number} [near=0]
	* @param {number} [far=Infinity]
	* @returns {Array<Intersection>}
	*/
	raycast(ray, materialOrSide = FrontSide, near = 0, far = Infinity) {
		const roots = this._roots;
		const intersects = [];
		const raycastFunc = this.indirect ? raycast_indirect : raycast;
		for (let i = 0, l = roots.length; i < l; i++) raycastFunc(this, i, materialOrSide, ray, intersects, near, far);
		return intersects;
	}
	/**
	* Returns the first raycast hit in the model. This is typically much faster than returning
	* all hits. See `raycast` for information on the side and material options as well as the
	* frame of the returned intersections.
	*
	* @param {Ray} ray
	* @param {number|Material|Array<Material>} [materialOrSide=FrontSide]
	* @param {number} [near=0]
	* @param {number} [far=Infinity]
	* @returns {Intersection|null}
	*/
	raycastFirst(ray, materialOrSide = FrontSide, near = 0, far = Infinity) {
		const roots = this._roots;
		let closestResult = null;
		const raycastFirstFunc = this.indirect ? raycastFirst_indirect : raycastFirst;
		for (let i = 0, l = roots.length; i < l; i++) {
			const result = raycastFirstFunc(this, i, materialOrSide, ray, near, far);
			if (result != null && (closestResult == null || result.distance < closestResult.distance)) closestResult = result;
		}
		return closestResult;
	}
	/**
	* Returns whether or not the mesh intersects the given geometry.
	*
	* The `geometryToBvh` parameter is the transform of the geometry in the BVH's local frame.
	*
	* Performance improves considerably if the provided geometry also has a `boundsTree`.
	*
	* @param {BufferGeometry} otherGeometry
	* @param {Matrix4} geometryToBvh - Transform of `otherGeometry` into the local space of
	*   this BVH.
	* @returns {boolean}
	*/
	intersectsGeometry(otherGeometry, geomToMesh) {
		let result = false;
		const roots = this._roots;
		const intersectsGeometryFunc = this.indirect ? intersectsGeometry_indirect : intersectsGeometry;
		for (let i = 0, l = roots.length; i < l; i++) {
			result = intersectsGeometryFunc(this, i, otherGeometry, geomToMesh);
			if (result) break;
		}
		return result;
	}
	/**
	* A generalized cast function that can be used to implement intersection logic for custom
	* shapes. This is used internally for `intersectsBox`, `intersectsSphere`, and more. The
	* function returns as soon as a triangle has been reported as intersected and returns `true`
	* if a triangle has been intersected.
	*
	* @param {Object} callbacks
	* @param {IntersectsBoundsCallback} callbacks.intersectsBounds
	* @param {IntersectsTriangleCallback} [callbacks.intersectsTriangle]
	* @param {IntersectsRangeCallback} [callbacks.intersectsRange]
	* @param {BoundsTraverseOrderCallback} [callbacks.boundsTraverseOrder]
	* @returns {boolean}
	*/
	shapecast(callbacks) {
		const triangle = ExtendedTrianglePool.getPrimitive();
		const result = super.shapecast({
			...callbacks,
			intersectsPrimitive: callbacks.intersectsTriangle,
			scratchPrimitive: triangle,
			iterate: this.indirect ? iterateOverTriangles_indirect : iterateOverTriangles
		});
		ExtendedTrianglePool.releasePrimitive(triangle);
		return result;
	}
	/**
	* A generalized cast function that traverses two BVH structures simultaneously to perform
	* intersection tests between them. This is used internally by `intersectsGeometry`. The
	* function returns `true` as soon as a triangle pair has been reported as intersected by
	* the callbacks.
	*
	* `matrixToLocal` is a Matrix4 that transforms `otherBvh` into the local space of this BVH.
	* The other BVH's triangles are transformed by this matrix before intersection tests.
	*
	* @param {MeshBVH} otherBvh
	* @param {Matrix4} matrixToLocal - Transforms `otherBvh` into the local space of this BVH.
	* @param {Object} callbacks
	* @param {IntersectsRangesCallback} [callbacks.intersectsRanges]
	* @param {IntersectsTrianglesCallback} [callbacks.intersectsTriangles]
	* @returns {boolean}
	*/
	bvhcast(otherBvh, matrixToLocal, callbacks) {
		let { intersectsRanges, intersectsTriangles } = callbacks;
		const triangle1 = ExtendedTrianglePool.getPrimitive();
		const indexAttr1 = this.geometry.index;
		const positionAttr1 = this.geometry.attributes.position;
		const assignTriangle1 = this.indirect ? (i1) => {
			const ti = this.resolveTriangleIndex(i1);
			setTriangle(triangle1, ti * 3, indexAttr1, positionAttr1);
		} : (i1) => {
			setTriangle(triangle1, i1 * 3, indexAttr1, positionAttr1);
		};
		const triangle2 = ExtendedTrianglePool.getPrimitive();
		const indexAttr2 = otherBvh.geometry.index;
		const positionAttr2 = otherBvh.geometry.attributes.position;
		const assignTriangle2 = otherBvh.indirect ? (i2) => {
			const ti2 = otherBvh.resolveTriangleIndex(i2);
			setTriangle(triangle2, ti2 * 3, indexAttr2, positionAttr2);
		} : (i2) => {
			setTriangle(triangle2, i2 * 3, indexAttr2, positionAttr2);
		};
		if (intersectsTriangles) {
			if (!(otherBvh instanceof MeshBVH)) throw new Error("MeshBVH: \"intersectsTriangles\" callback can only be used with another MeshBVH.");
			const iterateOverDoubleTriangles = (offset1, count1, offset2, count2, depth1, nodeIndex1, depth2, nodeIndex2) => {
				for (let i2 = offset2, l2 = offset2 + count2; i2 < l2; i2++) {
					assignTriangle2(i2);
					triangle2.a.applyMatrix4(matrixToLocal);
					triangle2.b.applyMatrix4(matrixToLocal);
					triangle2.c.applyMatrix4(matrixToLocal);
					triangle2.needsUpdate = true;
					for (let i1 = offset1, l1 = offset1 + count1; i1 < l1; i1++) {
						assignTriangle1(i1);
						triangle1.needsUpdate = true;
						if (intersectsTriangles(triangle1, triangle2, i1, i2, depth1, nodeIndex1, depth2, nodeIndex2)) return true;
					}
				}
				return false;
			};
			if (intersectsRanges) {
				const originalIntersectsRanges = intersectsRanges;
				intersectsRanges = function(offset1, count1, offset2, count2, depth1, nodeIndex1, depth2, nodeIndex2) {
					if (!originalIntersectsRanges(offset1, count1, offset2, count2, depth1, nodeIndex1, depth2, nodeIndex2)) return iterateOverDoubleTriangles(offset1, count1, offset2, count2, depth1, nodeIndex1, depth2, nodeIndex2);
					return true;
				};
			} else intersectsRanges = iterateOverDoubleTriangles;
		}
		return super.bvhcast(otherBvh, matrixToLocal, { intersectsRanges });
	}
	/**
	* Returns whether or not the mesh intersects the given box.
	*
	* The `boxToBvh` parameter is the transform of the box in the meshes frame.
	*
	* @param {Box3} box
	* @param {Matrix4} boxToBvh - Transform of the box in the local space of this BVH.
	* @returns {boolean}
	*/
	intersectsBox(box, boxToMesh) {
		_obb.set(box.min, box.max, boxToMesh);
		_obb.needsUpdate = true;
		return this.shapecast({
			intersectsBounds: (box) => _obb.intersectsBox(box),
			intersectsTriangle: (tri) => _obb.intersectsTriangle(tri)
		});
	}
	/**
	* Returns whether or not the mesh intersects the given sphere.
	*
	* @param {Sphere} sphere
	* @returns {boolean}
	*/
	intersectsSphere(sphere) {
		return this.shapecast({
			intersectsBounds: (box) => sphere.intersectsBox(box),
			intersectsTriangle: (tri) => tri.intersectsSphere(sphere)
		});
	}
	/**
	* Computes the closest distance from the geometry to the mesh and puts the closest point on
	* the mesh in `target1` (in the frame of the BVH) and the closest point on the other
	* geometry in `target2` (in the geometry frame). If `target1` is not provided a new Object
	* is created and returned from the function.
	*
	* The `geometryToBvh` parameter is the transform of the geometry in the BVH's local frame.
	*
	* If a point is found that is closer than `minThreshold` then the function will return that
	* result early. Any triangles or points outside of `maxThreshold` are ignored. If no point
	* is found within the min / max thresholds then `null` is returned and the target objects
	* are not modified.
	*
	* The returned faceIndex in `target1` and `target2` can be used with the standalone function
	* `getTriangleHitPointInfo` to obtain more information like UV coordinates, triangle normal
	* and materialIndex.
	*
	* @note This function can be very slow if `geometry` does not have a `geometry.boundsTree`
	* computed.
	*
	* @param {BufferGeometry} otherGeometry
	* @param {Matrix4} geometryToBvh - Transform of `otherGeometry` into the local space of
	*   this BVH.
	* @param {HitPointInfo} [target1={}]
	* @param {HitPointInfo} [target2={}]
	* @param {number} [minThreshold=0]
	* @param {number} [maxThreshold=Infinity]
	* @returns {HitPointInfo|null}
	*/
	closestPointToGeometry(otherGeometry, geometryToBvh, target1 = {}, target2 = {}, minThreshold = 0, maxThreshold = Infinity) {
		return (this.indirect ? closestPointToGeometry_indirect : closestPointToGeometry)(this, otherGeometry, geometryToBvh, target1, target2, minThreshold, maxThreshold);
	}
	/**
	* Computes the closest distance from the point to the mesh and gives additional information
	* in `target`. The target can be left undefined to default to a new object which is
	* ultimately returned by the function.
	*
	* If a point is found that is closer than `minThreshold` then the function will return that
	* result early. Any triangles or points outside of `maxThreshold` are ignored. If no point
	* is found within the min / max thresholds then `null` is returned and the `target` object
	* is not modified.
	*
	* The returned faceIndex can be used with the standalone function `getTriangleHitPointInfo`
	* to obtain more information like UV coordinates, triangle normal and materialIndex.
	*
	* @param {Vector3} point
	* @param {HitPointInfo} [target={}]
	* @param {number} [minThreshold=0]
	* @param {number} [maxThreshold=Infinity]
	* @returns {HitPointInfo|null}
	*/
	closestPointToPoint(point, target = {}, minThreshold = 0, maxThreshold = Infinity) {
		return closestPointToPoint(this, point, target, minThreshold, maxThreshold);
	}
};
// ../../node_modules/three-mesh-bvh/src/webgl/VertexAttributeTexture.js
/** @import { BufferAttribute } from 'threepipe' */
function countToStringFormat(count) {
	switch (count) {
		case 1: return "R";
		case 2: return "RG";
		case 3: return "RGBA";
		case 4: return "RGBA";
	}
	throw new Error();
}
function countToFormat(count) {
	switch (count) {
		case 1: return RedFormat;
		case 2: return RGFormat;
		case 3: return RGBAFormat;
		case 4: return RGBAFormat;
	}
}
function countToIntFormat(count) {
	switch (count) {
		case 1: return RedIntegerFormat;
		case 2: return RGIntegerFormat;
		case 3: return RGBAIntegerFormat;
		case 4: return RGBAIntegerFormat;
	}
}
/**
* Float, Uint, and Int VertexAttributeTexture implementations are designed to simplify the
* efficient packing of a three.js BufferAttribute into a texture. An instance can be treated as a
* texture and when passing as a uniform to a shader they should be used as a `sampler2d`,
* `usampler2d`, and `isampler2d` when using the Float, Uint, and Int texture types respectively.
*
* _extends THREE.DataTexture_
*
* @section Shader and Texture Packing API
*/
var VertexAttributeTexture = class extends DataTexture {
	constructor() {
		super();
		this.minFilter = NearestFilter;
		this.magFilter = NearestFilter;
		this.generateMipmaps = false;
		/**
		* Treats `BufferAttribute.itemSize` as though it were set to this value when packing the
		* buffer attribute texture. Throws an error if the value does not divide evenly into the
		* length of the BufferAttribute buffer (`count * itemSize % overrideItemSize`).
		*
		* Specifically used to pack geometry indices into an RGB texture rather than an Red texture.
		* @type {number}
		*/
		this.overrideItemSize = null;
		this._forcedType = null;
	}
	/**
	* Updates the texture to have the data contained in the passed BufferAttribute using the
	* BufferAttribute `itemSize` field, `normalized` field, and TypedArray layout to determine
	* the appropriate texture layout, format, and type. The texture dimensions will always be
	* square. Because these are intended to be sampled as 1D arrays the width of the texture must
	* be taken into account to derive a sampling uv. See `texelFetch1D` in shaderFunctions.
	*
	* @param {BufferAttribute} attribute
	* @returns {void}
	*/
	updateFrom(attr) {
		const overrideItemSize = this.overrideItemSize;
		const originalItemSize = attr.itemSize;
		const originalCount = attr.count;
		if (overrideItemSize !== null) {
			if (originalItemSize * originalCount % overrideItemSize !== 0) throw new Error("VertexAttributeTexture: overrideItemSize must divide evenly into buffer length.");
			attr.itemSize = overrideItemSize;
			attr.count = originalCount * originalItemSize / overrideItemSize;
		}
		const itemSize = attr.itemSize;
		const count = attr.count;
		const normalized = attr.normalized;
		const originalBufferCons = attr.array.constructor;
		const byteCount = originalBufferCons.BYTES_PER_ELEMENT;
		let targetType = this._forcedType;
		let finalStride = itemSize;
		if (targetType === null) switch (originalBufferCons) {
			case Float32Array:
				targetType = FloatType;
				break;
			case Uint8Array:
			case Uint16Array:
			case Uint32Array:
				targetType = UnsignedIntType;
				break;
			case Int8Array:
			case Int16Array:
			case Int32Array: targetType = IntType;
		}
		let type, format, normalizeValue, targetBufferCons;
		let internalFormat = countToStringFormat(itemSize);
		switch (targetType) {
			case FloatType:
				normalizeValue = 1;
				format = countToFormat(itemSize);
				if (normalized && byteCount === 1) {
					targetBufferCons = originalBufferCons;
					internalFormat += "8";
					if (originalBufferCons === Uint8Array) type = UnsignedByteType;
					else {
						type = ByteType;
						internalFormat += "_SNORM";
					}
				} else {
					targetBufferCons = Float32Array;
					internalFormat += "32F";
					type = FloatType;
				}
				break;
			case IntType:
				internalFormat += byteCount * 8 + "I";
				normalizeValue = normalized ? Math.pow(2, originalBufferCons.BYTES_PER_ELEMENT * 8 - 1) : 1;
				format = countToIntFormat(itemSize);
				if (byteCount === 1) {
					targetBufferCons = Int8Array;
					type = ByteType;
				} else if (byteCount === 2) {
					targetBufferCons = Int16Array;
					type = ShortType;
				} else {
					targetBufferCons = Int32Array;
					type = IntType;
				}
				break;
			case UnsignedIntType:
				internalFormat += byteCount * 8 + "UI";
				normalizeValue = normalized ? Math.pow(2, originalBufferCons.BYTES_PER_ELEMENT * 8 - 1) : 1;
				format = countToIntFormat(itemSize);
				if (byteCount === 1) {
					targetBufferCons = Uint8Array;
					type = UnsignedByteType;
				} else if (byteCount === 2) {
					targetBufferCons = Uint16Array;
					type = UnsignedShortType;
				} else {
					targetBufferCons = Uint32Array;
					type = UnsignedIntType;
				}
		}
		if (finalStride === 3 && (format === RGBAFormat || format === RGBAIntegerFormat)) finalStride = 4;
		const dimension = Math.ceil(Math.sqrt(count)) || 1;
		const length = finalStride * dimension * dimension;
		const dataArray = new targetBufferCons(length);
		const originalNormalized = attr.normalized;
		attr.normalized = false;
		for (let i = 0; i < count; i++) {
			const ii = finalStride * i;
			dataArray[ii] = attr.getX(i) / normalizeValue;
			if (itemSize >= 2) dataArray[ii + 1] = attr.getY(i) / normalizeValue;
			if (itemSize >= 3) {
				dataArray[ii + 2] = attr.getZ(i) / normalizeValue;
				if (finalStride === 4) dataArray[ii + 3] = 1;
			}
			if (itemSize >= 4) dataArray[ii + 3] = attr.getW(i) / normalizeValue;
		}
		attr.normalized = originalNormalized;
		this.internalFormat = internalFormat;
		this.format = format;
		this.type = type;
		this.image.width = dimension;
		this.image.height = dimension;
		this.image.data = dataArray;
		this.needsUpdate = true;
		this.dispose();
		attr.itemSize = originalItemSize;
		attr.count = originalCount;
	}
};
/**
* A VertexAttributeTexture that forces the unsigned integer texture type.
* @extends VertexAttributeTexture
* @section Shader and Texture Packing API
*/
var UIntVertexAttributeTexture = class extends VertexAttributeTexture {
	constructor() {
		super();
		this._forcedType = UnsignedIntType;
	}
};
/**
* A VertexAttributeTexture that forces the float texture type.
* @extends VertexAttributeTexture
* @section Shader and Texture Packing API
*/
var FloatVertexAttributeTexture = class extends VertexAttributeTexture {
	constructor() {
		super();
		this._forcedType = FloatType;
	}
};
// ../../node_modules/three-mesh-bvh/src/webgl/MeshBVHUniformStruct.js
/** @import { MeshBVH } from '../core/MeshBVH.js' */
/**
* A shader uniform object corresponding to the `BVH` shader struct defined in shaderStructs. The
* object contains four textures containing information about the BVH and geometry so it can be
* queried in a shader using the bvh intersection functions defined in shaderFunctions. This object
* is intended to be used as a shader uniform and read in the shader as a `BVH` struct.
*
* @section Shader and Texture Packing API
*/
var MeshBVHUniformStruct = class {
	constructor() {
		this.index = new UIntVertexAttributeTexture();
		this.position = new FloatVertexAttributeTexture();
		this.bvhBounds = new DataTexture();
		this.bvhContents = new DataTexture();
		this._cachedIndexAttr = null;
		this.index.overrideItemSize = 3;
	}
	/**
	* Updates the object and associated textures with data from the provided BVH.
	*
	* @param {MeshBVH} bvh
	* @returns {void}
	*/
	updateFrom(bvh) {
		const { geometry } = bvh;
		bvhToTextures(bvh, this.bvhBounds, this.bvhContents);
		this.position.updateFrom(geometry.attributes.position);
		if (bvh.indirect) {
			const indirectBuffer = bvh._indirectBuffer;
			if (this._cachedIndexAttr === null || this._cachedIndexAttr.count !== indirectBuffer.length) {
				if (geometry.index) this._cachedIndexAttr = geometry.index.clone();
				else {
					const array = getIndexArray(getVertexCount(geometry));
					this._cachedIndexAttr = new BufferAttribute(array, 1, false);
				}
			}
			dereferenceIndex(geometry, indirectBuffer, this._cachedIndexAttr);
			this.index.updateFrom(this._cachedIndexAttr);
		} else this.index.updateFrom(geometry.index);
	}
	/**
	* Dispose of the associated textures.
	*
	* @returns {void}
	*/
	dispose() {
		const { index, position, bvhBounds, bvhContents } = this;
		if (index) index.dispose();
		if (position) position.dispose();
		if (bvhBounds) bvhBounds.dispose();
		if (bvhContents) bvhContents.dispose();
	}
};
function dereferenceIndex(geometry, indirectBuffer, target) {
	const unpacked = target.array;
	const indexArray = geometry.index ? geometry.index.array : null;
	for (let i = 0, l = indirectBuffer.length; i < l; i++) {
		const i3 = 3 * i;
		const v3 = 3 * indirectBuffer[i];
		for (let c = 0; c < 3; c++) unpacked[i3 + c] = indexArray ? indexArray[v3 + c] : v3 + c;
	}
}
function bvhToTextures(bvh, boundsTexture, contentsTexture) {
	const roots = bvh._roots;
	if (roots.length !== 1) throw new Error("MeshBVHUniformStruct: Multi-root BVHs not supported.");
	const root = roots[0];
	const uint16Array = new Uint16Array(root);
	const uint32Array = new Uint32Array(root);
	const float32Array = new Float32Array(root);
	const nodeCount = root.byteLength / 32;
	const boundsDimension = 2 * Math.ceil(Math.sqrt(nodeCount / 2));
	const boundsArray = new Float32Array(4 * boundsDimension * boundsDimension);
	const contentsDimension = Math.ceil(Math.sqrt(nodeCount));
	const contentsArray = new Uint32Array(2 * contentsDimension * contentsDimension);
	for (let i = 0; i < nodeCount; i++) {
		const nodeIndex32 = i * 32 / 4;
		const nodeIndex16 = nodeIndex32 * 2;
		const boundsIndex = BOUNDING_DATA_INDEX(nodeIndex32);
		for (let b = 0; b < 3; b++) {
			boundsArray[8 * i + 0 + b] = float32Array[boundsIndex + 0 + b];
			boundsArray[8 * i + 4 + b] = float32Array[boundsIndex + 3 + b];
		}
		if (IS_LEAF(nodeIndex16, uint16Array)) {
			const count = COUNT(nodeIndex16, uint16Array);
			const offset = OFFSET(nodeIndex32, uint32Array);
			const mergedLeafCount = LEAFNODE_MASK_32 | count;
			contentsArray[i * 2 + 0] = mergedLeafCount;
			contentsArray[i * 2 + 1] = offset;
		} else {
			const rightNodeIndex = uint32Array[nodeIndex32 + 6];
			const splitAxis = SPLIT_AXIS(nodeIndex32, uint32Array);
			contentsArray[i * 2 + 0] = splitAxis;
			contentsArray[i * 2 + 1] = rightNodeIndex;
		}
	}
	boundsTexture.image.data = boundsArray;
	boundsTexture.image.width = boundsDimension;
	boundsTexture.image.height = boundsDimension;
	boundsTexture.format = RGBAFormat;
	boundsTexture.type = FloatType;
	boundsTexture.internalFormat = "RGBA32F";
	boundsTexture.minFilter = NearestFilter;
	boundsTexture.magFilter = NearestFilter;
	boundsTexture.generateMipmaps = false;
	boundsTexture.needsUpdate = true;
	boundsTexture.dispose();
	contentsTexture.image.data = contentsArray;
	contentsTexture.image.width = contentsDimension;
	contentsTexture.image.height = contentsDimension;
	contentsTexture.format = RGIntegerFormat;
	contentsTexture.type = UnsignedIntType;
	contentsTexture.internalFormat = "RG32UI";
	contentsTexture.minFilter = NearestFilter;
	contentsTexture.magFilter = NearestFilter;
	contentsTexture.generateMipmaps = false;
	contentsTexture.needsUpdate = true;
	contentsTexture.dispose();
}
// ../../node_modules/three-mesh-bvh/src/webgl/glsl/common_functions.glsl.js
/**
* Set of shader functions used for interacting with the packed BVH in a shader and sampling
* VertexAttributeTextures. Provides common utility functions including `texelFetch1D`. See
* [src/webgl/glsl](https://github.com/gkjohnson/three-mesh-bvh/tree/master/src/webgl/glsl)
* for full implementations and declarations.
*
* Accessed as `BVHShaderGLSL.common_functions`.
*
* @section Shader and Texture Packing API
* @type {string}
*/
var common_functions = `

// A stack of uint32 indices can can store the indices for
// a perfectly balanced tree with a depth up to 31. Lower stack
// depth gets higher performance.
//
// However not all trees are balanced. Best value to set this to
// is the trees max depth.
#ifndef BVH_STACK_DEPTH
#define BVH_STACK_DEPTH 60
#endif

#ifndef INFINITY
#define INFINITY 1e20
#endif

// Utilities
uvec4 uTexelFetch1D( usampler2D tex, uint index ) {

	uint width = uint( textureSize( tex, 0 ).x );
	uvec2 uv;
	uv.x = index % width;
	uv.y = index / width;

	return texelFetch( tex, ivec2( uv ), 0 );

}

ivec4 iTexelFetch1D( isampler2D tex, uint index ) {

	uint width = uint( textureSize( tex, 0 ).x );
	uvec2 uv;
	uv.x = index % width;
	uv.y = index / width;

	return texelFetch( tex, ivec2( uv ), 0 );

}

vec4 texelFetch1D( sampler2D tex, uint index ) {

	uint width = uint( textureSize( tex, 0 ).x );
	uvec2 uv;
	uv.x = index % width;
	uv.y = index / width;

	return texelFetch( tex, ivec2( uv ), 0 );

}

vec4 textureSampleBarycoord( sampler2D tex, vec3 barycoord, uvec3 faceIndices ) {

	return
		barycoord.x * texelFetch1D( tex, faceIndices.x ) +
		barycoord.y * texelFetch1D( tex, faceIndices.y ) +
		barycoord.z * texelFetch1D( tex, faceIndices.z );

}

void ndcToCameraRay(
	vec2 coord, mat4 cameraWorld, mat4 invProjectionMatrix,
	out vec3 rayOrigin, out vec3 rayDirection
) {

	// get camera look direction and near plane for camera clipping
	vec4 lookDirection = cameraWorld * vec4( 0.0, 0.0, - 1.0, 0.0 );
	vec4 nearVector = invProjectionMatrix * vec4( 0.0, 0.0, - 1.0, 1.0 );
	float near = abs( nearVector.z / nearVector.w );

	// get the camera direction and position from camera matrices
	vec4 origin = cameraWorld * vec4( 0.0, 0.0, 0.0, 1.0 );
	vec4 direction = invProjectionMatrix * vec4( coord, 0.5, 1.0 );
	direction /= direction.w;
	direction = cameraWorld * direction - origin;

	// slide the origin along the ray until it sits at the near clip plane position
	origin.xyz += direction.xyz * near / dot( direction, lookDirection );

	rayOrigin = origin.xyz;
	rayDirection = direction.xyz;

}
`;
// ../../node_modules/three-mesh-bvh/src/webgl/glsl/bvh_ray_functions.glsl.js
/**
* Set of shader functions used for interacting with the packed BVH in a shader and sampling
* VertexAttributeTextures. Provides ray intersection functions. See
* [src/webgl/glsl](https://github.com/gkjohnson/three-mesh-bvh/tree/master/src/webgl/glsl)
* for full implementations and declarations.
*
* Accessed as `BVHShaderGLSL.bvh_ray_functions`.
*
* @section Shader and Texture Packing API
* @type {string}
*/
var bvh_ray_functions = `

#ifndef TRI_INTERSECT_EPSILON
#define TRI_INTERSECT_EPSILON 1e-5
#endif

// Raycasting
bool intersectsBounds( vec3 rayOrigin, vec3 rayDirection, vec3 boundsMin, vec3 boundsMax, out float dist ) {

	// https://www.reddit.com/r/opengl/comments/8ntzz5/fast_glsl_ray_box_intersection/
	// https://tavianator.com/2011/ray_box.html
	vec3 invDir = 1.0 / rayDirection;

	// find intersection distances for each plane
	vec3 tMinPlane = invDir * ( boundsMin - rayOrigin );
	vec3 tMaxPlane = invDir * ( boundsMax - rayOrigin );

	// get the min and max distances from each intersection
	vec3 tMinHit = min( tMaxPlane, tMinPlane );
	vec3 tMaxHit = max( tMaxPlane, tMinPlane );

	// get the furthest hit distance
	vec2 t = max( tMinHit.xx, tMinHit.yz );
	float t0 = max( t.x, t.y );

	// get the minimum hit distance
	t = min( tMaxHit.xx, tMaxHit.yz );
	float t1 = min( t.x, t.y );

	// set distance to 0.0 if the ray starts inside the box
	dist = max( t0, 0.0 );

	return t1 >= dist;

}

bool intersectsTriangle(
	vec3 rayOrigin, vec3 rayDirection, vec3 a, vec3 b, vec3 c,
	out vec3 barycoord, out vec3 norm, out float dist, out float side
) {

	// https://stackoverflow.com/questions/42740765/intersection-between-line-and-triangle-in-3d
	vec3 edge1 = b - a;
	vec3 edge2 = c - a;
	norm = cross( edge1, edge2 );

	float det = - dot( rayDirection, norm );
	float invdet = 1.0 / det;

	vec3 AO = rayOrigin - a;
	vec3 DAO = cross( AO, rayDirection );

	vec4 uvt;
	uvt.x = dot( edge2, DAO ) * invdet;
	uvt.y = - dot( edge1, DAO ) * invdet;
	uvt.z = dot( AO, norm ) * invdet;
	uvt.w = 1.0 - uvt.x - uvt.y;

	// set the hit information
	barycoord = uvt.wxy; // arranged in A, B, C order
	dist = uvt.z;
	side = sign( det );
	norm = side * normalize( norm );

	// add an epsilon to avoid misses between triangles
	uvt += vec4( TRI_INTERSECT_EPSILON );

	return all( greaterThanEqual( uvt, vec4( 0.0 ) ) );

}

bool intersectTriangles(
	// geometry info and triangle range
	sampler2D positionAttr, usampler2D indexAttr, uint offset, uint count,

	// ray
	vec3 rayOrigin, vec3 rayDirection,

	// outputs
	inout float minDistance, inout uvec4 faceIndices, inout vec3 faceNormal, inout vec3 barycoord,
	inout float side, inout float dist
) {

	bool found = false;
	vec3 localBarycoord, localNormal;
	float localDist, localSide;
	for ( uint i = offset, l = offset + count; i < l; i ++ ) {

		uvec3 indices = uTexelFetch1D( indexAttr, i ).xyz;
		vec3 a = texelFetch1D( positionAttr, indices.x ).rgb;
		vec3 b = texelFetch1D( positionAttr, indices.y ).rgb;
		vec3 c = texelFetch1D( positionAttr, indices.z ).rgb;

		if (
			intersectsTriangle( rayOrigin, rayDirection, a, b, c, localBarycoord, localNormal, localDist, localSide )
			&& localDist < minDistance
		) {

			found = true;
			minDistance = localDist;

			faceIndices = uvec4( indices.xyz, i );
			faceNormal = localNormal;

			side = localSide;
			barycoord = localBarycoord;
			dist = localDist;

		}

	}

	return found;

}

bool intersectsBVHNodeBounds( vec3 rayOrigin, vec3 rayDirection, sampler2D bvhBounds, uint currNodeIndex, out float dist ) {

	uint cni2 = currNodeIndex * 2u;
	vec3 boundsMin = texelFetch1D( bvhBounds, cni2 ).xyz;
	vec3 boundsMax = texelFetch1D( bvhBounds, cni2 + 1u ).xyz;
	return intersectsBounds( rayOrigin, rayDirection, boundsMin, boundsMax, dist );

}

// use a macro to hide the fact that we need to expand the struct into separate fields
#define\
	bvhIntersectFirstHit(\
		bvh,\
		rayOrigin, rayDirection, faceIndices, faceNormal, barycoord, side, dist\
	)\
	_bvhIntersectFirstHit(\
		bvh.position, bvh.index, bvh.bvhBounds, bvh.bvhContents,\
		rayOrigin, rayDirection, faceIndices, faceNormal, barycoord, side, dist\
	)

bool _bvhIntersectFirstHit(
	// bvh info
	sampler2D bvh_position, usampler2D bvh_index, sampler2D bvh_bvhBounds, usampler2D bvh_bvhContents,

	// ray
	vec3 rayOrigin, vec3 rayDirection,

	// output variables split into separate variables due to output precision
	inout uvec4 faceIndices, inout vec3 faceNormal, inout vec3 barycoord,
	inout float side, inout float dist
) {

	// stack needs to be twice as long as the deepest tree we expect because
	// we push both the left and right child onto the stack every traversal
	int pointer = 0;
	uint stack[ BVH_STACK_DEPTH ];
	stack[ 0 ] = 0u;

	float triangleDistance = INFINITY;
	bool found = false;
	while ( pointer > - 1 && pointer < BVH_STACK_DEPTH ) {

		uint currNodeIndex = stack[ pointer ];
		pointer --;

		// check if we intersect the current bounds
		float boundsHitDistance;
		if (
			! intersectsBVHNodeBounds( rayOrigin, rayDirection, bvh_bvhBounds, currNodeIndex, boundsHitDistance )
			|| boundsHitDistance > triangleDistance
		) {

			continue;

		}

		uvec2 boundsInfo = uTexelFetch1D( bvh_bvhContents, currNodeIndex ).xy;
		bool isLeaf = bool( boundsInfo.x & 0xffff0000u );

		if ( isLeaf ) {

			uint count = boundsInfo.x & 0x0000ffffu;
			uint offset = boundsInfo.y;

			found = intersectTriangles(
				bvh_position, bvh_index, offset, count,
				rayOrigin, rayDirection, triangleDistance,
				faceIndices, faceNormal, barycoord, side, dist
			) || found;

		} else {

			uint leftIndex = currNodeIndex + 1u;
			uint splitAxis = boundsInfo.x & 0x0000ffffu;
			uint rightIndex = currNodeIndex + boundsInfo.y;

			bool leftToRight = rayDirection[ splitAxis ] >= 0.0;
			uint c1 = leftToRight ? leftIndex : rightIndex;
			uint c2 = leftToRight ? rightIndex : leftIndex;

			// set c2 in the stack so we traverse it later. We need to keep track of a pointer in
			// the stack while we traverse. The second pointer added is the one that will be
			// traversed first
			pointer ++;
			stack[ pointer ] = c2;

			pointer ++;
			stack[ pointer ] = c1;

		}

	}

	return found;

}
`;
// ../../node_modules/three-mesh-bvh/src/webgl/glsl/bvh_struct_definitions.glsl.js
/**
* Set of shader structs and defined constants used for interacting with the packed BVH in a
* shader. See [src/webgl/glsl/bvh_struct_definitions.glsl.js](https://github.com/gkjohnson/three-mesh-bvh/blob/master/src/webgl/glsl/bvh_struct_definitions.glsl.js)
* for full implementations and declarations.
*
* Accessed as `BVHShaderGLSL.bvh_struct_definitions`.
*
* @section Shader and Texture Packing API
* @type {string}
*/
var bvh_struct_definitions = `
struct BVH {

	usampler2D index;
	sampler2D position;

	sampler2D bvhBounds;
	usampler2D bvhContents;

};
`;
// ../../node_modules/three-gpu-pathtracer/src/core/utils/BufferAttributeUtils.js
function copyAttributeContents(attr, target, targetOffset = 0) {
	if (attr.isInterleavedBufferAttribute) {
		const itemSize = attr.itemSize;
		for (let i = 0, l = attr.count; i < l; i++) {
			const io = i + targetOffset;
			target.setX(io, attr.getX(i));
			if (itemSize >= 2) target.setY(io, attr.getY(i));
			if (itemSize >= 3) target.setZ(io, attr.getZ(i));
			if (itemSize >= 4) target.setW(io, attr.getW(i));
		}
	} else {
		const array = target.array;
		const cons = array.constructor;
		const byteOffset = array.BYTES_PER_ELEMENT * attr.itemSize * targetOffset;
		new cons(array.buffer, byteOffset, attr.array.length).set(attr.array);
	}
}
function createAttributeClone(attr, countOverride = null) {
	const cons = attr.array.constructor;
	const normalized = attr.normalized;
	const itemSize = attr.itemSize;
	const count = countOverride === null ? attr.count : countOverride;
	return new BufferAttribute(new cons(itemSize * count), itemSize, normalized);
}
function validateAttributes(attr1, attr2) {
	if (!attr1 && !attr2) return true;
	if (Boolean(attr1) !== Boolean(attr2)) return false;
	const sameCount = attr1.count === attr2.count;
	const sameNormalized = attr1.normalized === attr2.normalized;
	const sameType = attr1.array.constructor === attr2.array.constructor;
	const sameItemSize = attr1.itemSize === attr2.itemSize;
	if (!sameCount || !sameNormalized || !sameType || !sameItemSize) return false;
	return true;
}
// ../../node_modules/three-gpu-pathtracer/src/core/utils/mergeGeometries.js
function validateMergeability(geometries) {
	const isIndexed = geometries[0].index !== null;
	const attributesUsed = new Set(Object.keys(geometries[0].attributes));
	if (!geometries[0].getAttribute("position")) throw new Error("StaticGeometryGenerator: position attribute is required.");
	for (let i = 0; i < geometries.length; ++i) {
		const geometry = geometries[i];
		let attributesCount = 0;
		if (isIndexed !== (geometry.index !== null)) throw new Error("StaticGeometryGenerator: All geometries must have compatible attributes; make sure index attribute exists among all geometries, or in none of them.");
		for (const name in geometry.attributes) {
			if (!attributesUsed.has(name)) throw new Error("StaticGeometryGenerator: All geometries must have compatible attributes; make sure \"" + name + "\" attribute exists among all geometries, or in none of them.");
			attributesCount++;
		}
		if (attributesCount !== attributesUsed.size) throw new Error("StaticGeometryGenerator: All geometries must have the same number of attributes.");
	}
}
function getTotalIndexCount(geometries) {
	let result = 0;
	for (let i = 0, l = geometries.length; i < l; i++) result += geometries[i].getIndex().count;
	return result;
}
function getTotalAttributeCount(geometries) {
	let result = 0;
	for (let i = 0, l = geometries.length; i < l; i++) result += geometries[i].getAttribute("position").count;
	return result;
}
function trimMismatchedAttributes(target, indexCount, attrCount) {
	if (target.index && target.index.count !== indexCount) target.setIndex(null);
	const attributes = target.attributes;
	for (const key in attributes) if (attributes[key].count !== attrCount) target.deleteAttribute(key);
}
function mergeGeometries(geometries, options = {}, targetGeometry = new BufferGeometry()) {
	const { useGroups = false, forceUpdate = false, skipAssigningAttributes = [], overwriteIndex = true } = options;
	validateMergeability(geometries);
	const isIndexed = geometries[0].index !== null;
	const totalIndexCount = isIndexed ? getTotalIndexCount(geometries) : -1;
	const totalAttributeCount = getTotalAttributeCount(geometries);
	trimMismatchedAttributes(targetGeometry, totalIndexCount, totalAttributeCount);
	if (useGroups) {
		let offset = 0;
		for (let i = 0, l = geometries.length; i < l; i++) {
			const geometry = geometries[i];
			let primitiveCount;
			if (isIndexed) primitiveCount = geometry.getIndex().count;
			else primitiveCount = geometry.getAttribute("position").count;
			targetGeometry.addGroup(offset, primitiveCount, i);
			offset += primitiveCount;
		}
	}
	if (isIndexed) {
		let forceUpdateIndex = false;
		if (!targetGeometry.index) {
			targetGeometry.setIndex(new BufferAttribute(new Uint32Array(totalIndexCount), 1, false));
			forceUpdateIndex = true;
		}
		if (forceUpdateIndex || overwriteIndex) {
			let targetOffset = 0;
			let indexOffset = 0;
			const targetIndex = targetGeometry.getIndex();
			for (let i = 0, l = geometries.length; i < l; i++) {
				const geometry = geometries[i];
				const index = geometry.getIndex();
				if (!(!forceUpdate && !forceUpdateIndex && skipAssigningAttributes[i])) for (let j = 0; j < index.count; ++j) targetIndex.setX(targetOffset + j, index.getX(j) + indexOffset);
				targetOffset += index.count;
				indexOffset += geometry.getAttribute("position").count;
			}
		}
	}
	const attributes = Object.keys(geometries[0].attributes);
	for (let i = 0, l = attributes.length; i < l; i++) {
		let forceUpdateAttr = false;
		const key = attributes[i];
		if (!targetGeometry.getAttribute(key)) {
			const firstAttr = geometries[0].getAttribute(key);
			targetGeometry.setAttribute(key, createAttributeClone(firstAttr, totalAttributeCount));
			forceUpdateAttr = true;
		}
		let offset = 0;
		const targetAttribute = targetGeometry.getAttribute(key);
		for (let g = 0, l = geometries.length; g < l; g++) {
			const geometry = geometries[g];
			const skip = !forceUpdate && !forceUpdateAttr && skipAssigningAttributes[g];
			const attr = geometry.getAttribute(key);
			if (!skip) copyAttributeContents(attr, targetAttribute, offset);
			offset += attr.count;
		}
	}
}
// ../../node_modules/three-gpu-pathtracer/src/core/utils/GeometryPreparationUtils.js
function updateMaterialIndexAttribute(geometry, materials, allMaterials) {
	const indexAttr = geometry.index;
	const vertCount = geometry.attributes.position.count;
	const totalCount = indexAttr ? indexAttr.count : vertCount;
	let groups = geometry.groups;
	if (groups.length === 0) groups = [{
		count: totalCount,
		start: 0,
		materialIndex: 0
	}];
	let materialIndexAttribute = geometry.getAttribute("materialIndex");
	if (!materialIndexAttribute || materialIndexAttribute.count !== vertCount) {
		let array;
		if (allMaterials.length <= 255) array = new Uint8Array(vertCount);
		else array = new Uint16Array(vertCount);
		materialIndexAttribute = new BufferAttribute(array, 1, false);
		geometry.deleteAttribute("materialIndex");
		geometry.setAttribute("materialIndex", materialIndexAttribute);
	}
	const materialArray = materialIndexAttribute.array;
	for (let i = 0; i < groups.length; i++) {
		const group = groups[i];
		const start = group.start;
		const count = group.count;
		const endCount = Math.min(count, totalCount - start);
		const mat = Array.isArray(materials) ? materials[group.materialIndex] : materials;
		const materialIndex = allMaterials.indexOf(mat);
		for (let j = 0; j < endCount; j++) {
			let index = start + j;
			if (indexAttr) index = indexAttr.getX(index);
			materialArray[index] = materialIndex;
		}
	}
}
function setCommonAttributes(geometry, attributes) {
	if (!geometry.index) {
		const indexCount = geometry.attributes.position.count;
		const array = new Array(indexCount);
		for (let i = 0; i < indexCount; i++) array[i] = i;
		geometry.setIndex(array);
	}
	if (!geometry.attributes.normal && attributes && attributes.includes("normal")) geometry.computeVertexNormals();
	if (!geometry.attributes.uv && attributes && attributes.includes("uv")) {
		const vertCount = geometry.attributes.position.count;
		geometry.setAttribute("uv", new BufferAttribute(new Float32Array(vertCount * 2), 2, false));
	}
	if (!geometry.attributes.uv2 && attributes && attributes.includes("uv2")) {
		const vertCount = geometry.attributes.position.count;
		geometry.setAttribute("uv2", new BufferAttribute(new Float32Array(vertCount * 2), 2, false));
	}
	if (!geometry.attributes.tangent && attributes && attributes.includes("tangent")) {
		if (geometry.attributes.uv && geometry.attributes.normal) geometry.computeTangents();
		else {
			const vertCount = geometry.attributes.position.count;
			geometry.setAttribute("tangent", new BufferAttribute(new Float32Array(vertCount * 4), 4, false));
		}
	}
	if (!geometry.attributes.color && attributes && attributes.includes("color")) {
		const vertCount = geometry.attributes.position.count;
		const array = new Float32Array(vertCount * 4);
		array.fill(1);
		geometry.setAttribute("color", new BufferAttribute(array, 4));
	}
}
// ../../node_modules/three-gpu-pathtracer/src/utils/bufferToHash.js
function bufferToHash(buffer) {
	let hash = 0;
	if (buffer.byteLength !== 0) {
		const uintArray = new Uint8Array(buffer);
		for (let i = 0; i < buffer.byteLength; i++) {
			const byte = uintArray[i];
			hash = (hash << 5) - hash + byte;
			hash |= 0;
		}
	}
	return hash;
}
// ../../node_modules/three-gpu-pathtracer/src/core/utils/MeshDiff.js
function getGeometryHash(geometry) {
	let hash = geometry.uuid;
	const attributes = Object.values(geometry.attributes);
	if (geometry.index) {
		attributes.push(geometry.index);
		hash += `index|${geometry.index.version}`;
	}
	const keys = Object.keys(attributes).sort();
	for (const key of keys) {
		const attr = attributes[key];
		hash += `${key}_${attr.version}|`;
	}
	return hash;
}
function getSkeletonHash(mesh) {
	const skeleton = mesh.skeleton;
	if (skeleton) {
		if (!skeleton.boneTexture) skeleton.computeBoneTexture();
		return `${bufferToHash(skeleton.boneTexture.image.data.buffer)}_${skeleton.boneTexture.uuid}`;
	} else return null;
}
var MeshDiff = class {
	constructor(mesh = null) {
		this.matrixWorld = new Matrix4();
		this.geometryHash = null;
		this.skeletonHash = null;
		this.primitiveCount = -1;
		if (mesh !== null) this.updateFrom(mesh);
	}
	updateFrom(mesh) {
		const geometry = mesh.geometry;
		const primitiveCount = (geometry.index ? geometry.index.count : geometry.attributes.position.count) / 3;
		this.matrixWorld.copy(mesh.matrixWorld);
		this.geometryHash = getGeometryHash(geometry);
		this.primitiveCount = primitiveCount;
		this.skeletonHash = getSkeletonHash(mesh);
	}
	didChange(mesh) {
		const geometry = mesh.geometry;
		const primitiveCount = (geometry.index ? geometry.index.count : geometry.attributes.position.count) / 3;
		return !(this.matrixWorld.equals(mesh.matrixWorld) && this.geometryHash === getGeometryHash(geometry) && this.skeletonHash === getSkeletonHash(mesh) && this.primitiveCount === primitiveCount);
	}
};
// ../../node_modules/three-gpu-pathtracer/src/core/utils/convertToStaticGeometry.js
var _positionVector = /*@__PURE__*/ new Vector3();
var _normalVector = /*@__PURE__*/ new Vector3();
var _tangentVector = /*@__PURE__*/ new Vector3();
var _tangentVector4 = /*@__PURE__*/ new Vector4();
var _morphVector = /*@__PURE__*/ new Vector3();
var _temp = /*@__PURE__*/ new Vector3();
var _skinIndex = /*@__PURE__*/ new Vector4();
var _skinWeight = /*@__PURE__*/ new Vector4();
var _matrix = /*@__PURE__*/ new Matrix4();
var _boneMatrix = /*@__PURE__*/ new Matrix4();
function boneNormalTransform(mesh, index, target) {
	const skeleton = mesh.skeleton;
	const geometry = mesh.geometry;
	const bones = skeleton.bones;
	const boneInverses = skeleton.boneInverses;
	_skinIndex.fromBufferAttribute(geometry.attributes.skinIndex, index);
	_skinWeight.fromBufferAttribute(geometry.attributes.skinWeight, index);
	_matrix.elements.fill(0);
	for (let i = 0; i < 4; i++) {
		const weight = _skinWeight.getComponent(i);
		if (weight !== 0) {
			const boneIndex = _skinIndex.getComponent(i);
			_boneMatrix.multiplyMatrices(bones[boneIndex].matrixWorld, boneInverses[boneIndex]);
			addScaledMatrix(_matrix, _boneMatrix, weight);
		}
	}
	_matrix.multiply(mesh.bindMatrix).premultiply(mesh.bindMatrixInverse);
	target.transformDirection(_matrix);
	return target;
}
function applyMorphTarget(morphData, morphInfluences, morphTargetsRelative, i, target) {
	_morphVector.set(0, 0, 0);
	for (let j = 0, jl = morphData.length; j < jl; j++) {
		const influence = morphInfluences[j];
		const morphAttribute = morphData[j];
		if (influence === 0) continue;
		_temp.fromBufferAttribute(morphAttribute, i);
		if (morphTargetsRelative) _morphVector.addScaledVector(_temp, influence);
		else _morphVector.addScaledVector(_temp.sub(target), influence);
	}
	target.add(_morphVector);
}
function addScaledMatrix(target, matrix, scale) {
	const targetArray = target.elements;
	const matrixArray = matrix.elements;
	for (let i = 0, l = matrixArray.length; i < l; i++) targetArray[i] += matrixArray[i] * scale;
}
function invertGeometry(geometry) {
	const { index, attributes } = geometry;
	if (index) for (let i = 0, l = index.count; i < l; i += 3) {
		const v0 = index.getX(i);
		const v2 = index.getX(i + 2);
		index.setX(i, v2);
		index.setX(i + 2, v0);
	}
	else for (const key in attributes) {
		const attr = attributes[key];
		const itemSize = attr.itemSize;
		for (let i = 0, l = attr.count; i < l; i += 3) for (let j = 0; j < itemSize; j++) {
			const v0 = attr.getComponent(i, j);
			const v2 = attr.getComponent(i + 2, j);
			attr.setComponent(i, j, v2);
			attr.setComponent(i + 2, j, v0);
		}
	}
	return geometry;
}
function convertToStaticGeometry(mesh, options = {}, targetGeometry = new BufferGeometry()) {
	options = {
		applyWorldTransforms: true,
		attributes: [],
		...options
	};
	const geometry = mesh.geometry;
	const applyWorldTransforms = options.applyWorldTransforms;
	const includeNormal = options.attributes.includes("normal");
	const includeTangent = options.attributes.includes("tangent");
	const attributes = geometry.attributes;
	const targetAttributes = targetGeometry.attributes;
	for (const key in targetGeometry.attributes) if (!options.attributes.includes(key) || !(key in geometry.attributes)) targetGeometry.deleteAttribute(key);
	if (!targetGeometry.index && geometry.index) targetGeometry.index = geometry.index.clone();
	if (!targetAttributes.position) targetGeometry.setAttribute("position", createAttributeClone(attributes.position));
	if (includeNormal && !targetAttributes.normal && attributes.normal) targetGeometry.setAttribute("normal", createAttributeClone(attributes.normal));
	if (includeTangent && !targetAttributes.tangent && attributes.tangent) targetGeometry.setAttribute("tangent", createAttributeClone(attributes.tangent));
	validateAttributes(geometry.index, targetGeometry.index);
	validateAttributes(attributes.position, targetAttributes.position);
	if (includeNormal) validateAttributes(attributes.normal, targetAttributes.normal);
	if (includeTangent) validateAttributes(attributes.tangent, targetAttributes.tangent);
	const position = attributes.position;
	const normal = includeNormal ? attributes.normal : null;
	const tangent = includeTangent ? attributes.tangent : null;
	const morphPosition = geometry.morphAttributes.position;
	const morphNormal = geometry.morphAttributes.normal;
	const morphTangent = geometry.morphAttributes.tangent;
	const morphTargetsRelative = geometry.morphTargetsRelative;
	const morphInfluences = mesh.morphTargetInfluences;
	const normalMatrix = new Matrix3();
	normalMatrix.getNormalMatrix(mesh.matrixWorld);
	if (geometry.index) targetGeometry.index.array.set(geometry.index.array);
	for (let i = 0, l = attributes.position.count; i < l; i++) {
		_positionVector.fromBufferAttribute(position, i);
		if (normal) _normalVector.fromBufferAttribute(normal, i);
		if (tangent) {
			_tangentVector4.fromBufferAttribute(tangent, i);
			_tangentVector.fromBufferAttribute(tangent, i);
		}
		if (morphInfluences) {
			if (morphPosition) applyMorphTarget(morphPosition, morphInfluences, morphTargetsRelative, i, _positionVector);
			if (morphNormal) applyMorphTarget(morphNormal, morphInfluences, morphTargetsRelative, i, _normalVector);
			if (morphTangent) applyMorphTarget(morphTangent, morphInfluences, morphTargetsRelative, i, _tangentVector);
		}
		if (mesh.isSkinnedMesh) {
			mesh.applyBoneTransform(i, _positionVector);
			if (normal) boneNormalTransform(mesh, i, _normalVector);
			if (tangent) boneNormalTransform(mesh, i, _tangentVector);
		}
		if (applyWorldTransforms) _positionVector.applyMatrix4(mesh.matrixWorld);
		targetAttributes.position.setXYZ(i, _positionVector.x, _positionVector.y, _positionVector.z);
		if (normal) {
			if (applyWorldTransforms) _normalVector.applyNormalMatrix(normalMatrix);
			targetAttributes.normal.setXYZ(i, _normalVector.x, _normalVector.y, _normalVector.z);
		}
		if (tangent) {
			if (applyWorldTransforms) _tangentVector.transformDirection(mesh.matrixWorld);
			targetAttributes.tangent.setXYZW(i, _tangentVector.x, _tangentVector.y, _tangentVector.z, _tangentVector4.w);
		}
	}
	for (const i in options.attributes) {
		const key = options.attributes[i];
		if (key === "position" || key === "tangent" || key === "normal" || !(key in attributes)) continue;
		if (!targetAttributes[key]) targetGeometry.setAttribute(key, createAttributeClone(attributes[key]));
		validateAttributes(attributes[key], targetAttributes[key]);
		copyAttributeContents(attributes[key], targetAttributes[key]);
	}
	if (mesh.matrixWorld.determinant() < 0) invertGeometry(targetGeometry);
	return targetGeometry;
}
// ../../node_modules/three-gpu-pathtracer/src/core/utils/BakedGeometry.js
var BakedGeometry = class extends BufferGeometry {
	constructor() {
		super();
		this.version = 0;
		this.hash = null;
		this._diff = new MeshDiff();
	}
	isCompatible(mesh, attributes) {
		const geometry = mesh.geometry;
		for (let i = 0; i < attributes.length; i++) {
			const key = attributes[i];
			const attr1 = geometry.attributes[key];
			const attr2 = this.attributes[key];
			if (attr1 && !validateAttributes(attr1, attr2)) return false;
		}
		return true;
	}
	updateFrom(mesh, options) {
		const diff = this._diff;
		if (diff.didChange(mesh)) {
			convertToStaticGeometry(mesh, options, this);
			diff.updateFrom(mesh);
			this.version++;
			this.hash = `${this.uuid}_${this.version}`;
			return true;
		} else return false;
	}
};
function flatTraverseMeshes(objects, cb) {
	for (let i = 0, l = objects.length; i < l; i++) objects[i].traverseVisible((o) => {
		if (o.isMesh) cb(o);
	});
}
function getMaterials(meshes) {
	const materials = [];
	for (let i = 0, l = meshes.length; i < l; i++) {
		const mesh = meshes[i];
		if (Array.isArray(mesh.material)) materials.push(...mesh.material);
		else materials.push(mesh.material);
	}
	return materials;
}
function mergeGeometryList(geometries, target, options) {
	if (geometries.length === 0) {
		target.setIndex(null);
		const attrs = target.attributes;
		for (const key in attrs) target.deleteAttribute(key);
		for (const key in options.attributes) target.setAttribute(options.attributes[key], new BufferAttribute(/* @__PURE__ */ new Float32Array(0), 4, false));
	} else mergeGeometries(geometries, options, target);
	for (const key in target.attributes) target.attributes[key].needsUpdate = true;
}
var StaticGeometryGenerator = class {
	constructor(objects) {
		this.objects = null;
		this.useGroups = true;
		this.applyWorldTransforms = true;
		this.generateMissingAttributes = true;
		this.overwriteIndex = true;
		this.attributes = [
			"position",
			"normal",
			"color",
			"tangent",
			"uv",
			"uv2"
		];
		this._intermediateGeometry = /* @__PURE__ */ new Map();
		this._geometryMergeSets = /* @__PURE__ */ new WeakMap();
		this._mergeOrder = [];
		this._dummyMesh = null;
		this.setObjects(objects || []);
	}
	_getDummyMesh() {
		if (!this._dummyMesh) {
			const dummyMaterial = new MeshBasicMaterial();
			const emptyGeometry = new BufferGeometry();
			emptyGeometry.setAttribute("position", new BufferAttribute(/* @__PURE__ */ new Float32Array(9), 3));
			this._dummyMesh = new Mesh(emptyGeometry, dummyMaterial);
		}
		return this._dummyMesh;
	}
	_getMeshes() {
		const meshes = [];
		flatTraverseMeshes(this.objects, (mesh) => {
			meshes.push(mesh);
		});
		meshes.sort((a, b) => {
			if (a.uuid > b.uuid) return 1;
			if (a.uuid < b.uuid) return -1;
			return 0;
		});
		if (meshes.length === 0) meshes.push(this._getDummyMesh());
		return meshes;
	}
	_updateIntermediateGeometries() {
		const { _intermediateGeometry } = this;
		const meshes = this._getMeshes();
		const unusedMeshKeys = new Set(_intermediateGeometry.keys());
		const convertOptions = {
			attributes: this.attributes,
			applyWorldTransforms: this.applyWorldTransforms
		};
		for (let i = 0, l = meshes.length; i < l; i++) {
			const mesh = meshes[i];
			const meshKey = mesh.uuid;
			unusedMeshKeys.delete(meshKey);
			let geom = _intermediateGeometry.get(meshKey);
			if (!geom || !geom.isCompatible(mesh, this.attributes)) {
				if (geom) geom.dispose();
				geom = new BakedGeometry();
				_intermediateGeometry.set(meshKey, geom);
			}
			if (geom.updateFrom(mesh, convertOptions)) {
				if (this.generateMissingAttributes) setCommonAttributes(geom, this.attributes);
			}
		}
		unusedMeshKeys.forEach((key) => {
			_intermediateGeometry.delete(key);
		});
	}
	setObjects(objects) {
		if (Array.isArray(objects)) this.objects = [...objects];
		else this.objects = [objects];
	}
	generate(targetGeometry = new BufferGeometry()) {
		const { useGroups, overwriteIndex, _intermediateGeometry, _geometryMergeSets } = this;
		const meshes = this._getMeshes();
		const skipAssigningAttributes = [];
		const mergeGeometry = [];
		const previousMergeInfo = _geometryMergeSets.get(targetGeometry) || [];
		this._updateIntermediateGeometries();
		let forceUpdate = false;
		if (meshes.length !== previousMergeInfo.length) forceUpdate = true;
		for (let i = 0, l = meshes.length; i < l; i++) {
			const mesh = meshes[i];
			const geom = _intermediateGeometry.get(mesh.uuid);
			mergeGeometry.push(geom);
			const info = previousMergeInfo[i];
			if (!info || info.uuid !== geom.uuid) {
				skipAssigningAttributes.push(false);
				forceUpdate = true;
			} else if (info.version !== geom.version) skipAssigningAttributes.push(false);
			else skipAssigningAttributes.push(true);
		}
		mergeGeometryList(mergeGeometry, targetGeometry, {
			useGroups,
			forceUpdate,
			skipAssigningAttributes,
			overwriteIndex
		});
		if (forceUpdate) targetGeometry.dispose();
		_geometryMergeSets.set(targetGeometry, mergeGeometry.map((g) => ({
			version: g.version,
			uuid: g.uuid
		})));
		let changeType = 0;
		if (forceUpdate) changeType = 2;
		else if (skipAssigningAttributes.includes(false)) changeType = 1;
		return {
			changeType,
			materials: getMaterials(meshes),
			geometry: targetGeometry
		};
	}
};
// ../../node_modules/three-gpu-pathtracer/src/core/PathTracingSceneGenerator.js
function getTextures$1(materials) {
	const textureSet = /* @__PURE__ */ new Set();
	for (let i = 0, l = materials.length; i < l; i++) {
		const material = materials[i];
		for (const key in material) {
			const value = material[key];
			if (value && value.isTexture) textureSet.add(value);
		}
	}
	return Array.from(textureSet);
}
function getLights$1(objects) {
	const lights = [];
	const iesSet = /* @__PURE__ */ new Set();
	for (let i = 0, l = objects.length; i < l; i++) objects[i].traverse((c) => {
		if (c.visible) {
			if (c.isRectAreaLight || c.isSpotLight || c.isPointLight || c.isDirectionalLight) {
				lights.push(c);
				if (c.iesMap) iesSet.add(c.iesMap);
			}
		}
	});
	return {
		lights,
		iesTextures: Array.from(iesSet).sort((a, b) => {
			if (a.uuid < b.uuid) return 1;
			if (a.uuid > b.uuid) return -1;
			return 0;
		})
	};
}
var PathTracingSceneGenerator = class {
	get initialized() {
		return Boolean(this.bvh);
	}
	constructor(objects) {
		this.bvhOptions = {};
		this.attributes = [
			"position",
			"normal",
			"tangent",
			"color",
			"uv",
			"uv2"
		];
		this.generateBVH = true;
		this.bvh = null;
		this.geometry = new BufferGeometry();
		this.staticGeometryGenerator = new StaticGeometryGenerator(objects);
		this._bvhWorker = null;
		this._pendingGenerate = null;
		this._buildAsync = false;
	}
	setObjects(objects) {
		this.staticGeometryGenerator.setObjects(objects);
	}
	setBVHWorker(bvhWorker) {
		this._bvhWorker = bvhWorker;
	}
	async generateAsync(onProgress = null) {
		if (!this._bvhWorker) throw new Error("PathTracingSceneGenerator: \"setBVHWorker\" must be called before \"generateAsync\" can be called.");
		if (this.bvh instanceof Promise) {
			if (!this._pendingGenerate) this._pendingGenerate = new Promise(async () => {
				await this.bvh;
				this._pendingGenerate = null;
				return this.generateAsync(onProgress);
			});
			return this._pendingGenerate;
		} else {
			this._buildAsync = true;
			const result = this.generate(onProgress);
			this._buildAsync = false;
			result.bvh = this.bvh = await result.bvh;
			return result;
		}
	}
	generate(onProgress = null) {
		const { staticGeometryGenerator, geometry, attributes } = this;
		const objects = staticGeometryGenerator.objects;
		staticGeometryGenerator.attributes = attributes;
		objects.forEach((o) => {
			o.traverse((c) => {
				if (c.isSkinnedMesh && c.skeleton) c.skeleton.update();
			});
		});
		const result = staticGeometryGenerator.generate(geometry);
		const materials = result.materials;
		const textures = getTextures$1(materials);
		const { lights, iesTextures } = getLights$1(objects);
		if (result.changeType !== 0) updateMaterialIndexAttribute(geometry, materials, materials);
		if (this.generateBVH) {
			if (this.bvh instanceof Promise) throw new Error("PathTracingSceneGenerator: BVH is already building asynchronously.");
			if (result.changeType === 2) {
				const bvhOptions = {
					strategy: 2,
					maxLeafTris: 1,
					indirect: true,
					onProgress,
					...this.bvhOptions
				};
				if (this._buildAsync) this.bvh = this._bvhWorker.generate(geometry, bvhOptions);
				else this.bvh = new MeshBVH(geometry, bvhOptions);
			} else if (result.changeType === 1) this.bvh.refit();
		}
		return {
			bvhChanged: result.changeType !== 0,
			bvh: this.bvh,
			lights,
			iesTextures,
			geometry,
			materials,
			textures,
			objects
		};
	}
};
// ../../node_modules/three-gpu-pathtracer/src/materials/MaterialBase.js
var MaterialBase = class extends ShaderMaterial {
	set needsUpdate(v) {
		super.needsUpdate = true;
		this.dispatchEvent({ type: "recompilation" });
	}
	constructor(shader) {
		super(shader);
		for (const key in this.uniforms) Object.defineProperty(this, key, {
			get() {
				return this.uniforms[key].value;
			},
			set(v) {
				this.uniforms[key].value = v;
			}
		});
	}
	setDefine(name, value = void 0) {
		if (value === void 0 || value === null) {
			if (name in this.defines) {
				delete this.defines[name];
				this.needsUpdate = true;
				return true;
			}
		} else if (this.defines[name] !== value) {
			this.defines[name] = value;
			this.needsUpdate = true;
			return true;
		}
		return false;
	}
};
// ../../node_modules/three-gpu-pathtracer/src/materials/fullscreen/BlendMaterial.js
var BlendMaterial = class extends MaterialBase {
	constructor(parameters) {
		super({
			blending: NoBlending,
			uniforms: {
				target1: { value: null },
				target2: { value: null },
				opacity: { value: 1 }
			},
			vertexShader: `

				varying vec2 vUv;

				void main() {

					vUv = uv;
					gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );

				}`,
			fragmentShader: `

				uniform float opacity;

				uniform sampler2D target1;
				uniform sampler2D target2;

				varying vec2 vUv;

				void main() {

					vec4 color1 = texture2D( target1, vUv );
					vec4 color2 = texture2D( target2, vUv );

					float invOpacity = 1.0 - opacity;
					float totalAlpha = color1.a * invOpacity + color2.a * opacity;

					if ( color1.a != 0.0 || color2.a != 0.0 ) {

						gl_FragColor.rgb = color1.rgb * ( invOpacity * color1.a / totalAlpha ) + color2.rgb * ( opacity * color2.a / totalAlpha );
						gl_FragColor.a = totalAlpha;

					} else {

						gl_FragColor = vec4( 0.0 );

					}

				}`
		});
		this.setValues(parameters);
	}
};
// ../../node_modules/three-gpu-pathtracer/src/shader/rand/sobol.glsl.js
function generateSobolFunctionVariants(dim = 1) {
	let type = "uint";
	if (dim > 1) type = "uvec" + dim;
	return `
		${type} sobolReverseBits( ${type} x ) {

			x = ( ( ( x & 0xaaaaaaaau ) >> 1 ) | ( ( x & 0x55555555u ) << 1 ) );
			x = ( ( ( x & 0xccccccccu ) >> 2 ) | ( ( x & 0x33333333u ) << 2 ) );
			x = ( ( ( x & 0xf0f0f0f0u ) >> 4 ) | ( ( x & 0x0f0f0f0fu ) << 4 ) );
			x = ( ( ( x & 0xff00ff00u ) >> 8 ) | ( ( x & 0x00ff00ffu ) << 8 ) );
			return ( ( x >> 16 ) | ( x << 16 ) );

		}

		${type} sobolHashCombine( uint seed, ${type} v ) {

			return seed ^ ( v + ${type}( ( seed << 6 ) + ( seed >> 2 ) ) );

		}

		${type} sobolLaineKarrasPermutation( ${type} x, ${type} seed ) {

			x += seed;
			x ^= x * 0x6c50b47cu;
			x ^= x * 0xb82f1e52u;
			x ^= x * 0xc7afe638u;
			x ^= x * 0x8d22f6e6u;
			return x;

		}

		${type} nestedUniformScrambleBase2( ${type} x, ${type} seed ) {

			x = sobolLaineKarrasPermutation( x, seed );
			x = sobolReverseBits( x );
			return x;

		}
	`;
}
function generateSobolSampleFunctions(dim = 1) {
	let utype = "uint";
	let vtype = "float";
	let num = "";
	let components = ".r";
	let combineValues = "1u";
	if (dim > 1) {
		utype = "uvec" + dim;
		vtype = "vec" + dim;
		num = dim + "";
		if (dim === 2) {
			components = ".rg";
			combineValues = "uvec2( 1u, 2u )";
		} else if (dim === 3) {
			components = ".rgb";
			combineValues = "uvec3( 1u, 2u, 3u )";
		} else {
			components = "";
			combineValues = "uvec4( 1u, 2u, 3u, 4u )";
		}
	}
	return `

		${vtype} sobol${num}( int effect ) {

			uint seed = sobolGetSeed( sobolBounceIndex, uint( effect ) );
			uint index = sobolPathIndex;

			uint shuffle_seed = sobolHashCombine( seed, 0u );
			uint shuffled_index = nestedUniformScrambleBase2( sobolReverseBits( index ), shuffle_seed );
			${vtype} sobol_pt = sobolGetTexturePoint( shuffled_index )${components};
			${utype} result = ${utype}( sobol_pt * 16777216.0 );

			${utype} seed2 = sobolHashCombine( seed, ${combineValues} );
			result = nestedUniformScrambleBase2( result, seed2 );

			return SOBOL_FACTOR * ${vtype}( result >> 8 );

		}
	`;
}
var sobol_common = `

	// Utils
	const float SOBOL_FACTOR = 1.0 / 16777216.0;
	const uint SOBOL_MAX_POINTS = 256u * 256u;

	${generateSobolFunctionVariants(1)}
	${generateSobolFunctionVariants(2)}
	${generateSobolFunctionVariants(3)}
	${generateSobolFunctionVariants(4)}

	uint sobolHash( uint x ) {

		// finalizer from murmurhash3
		x ^= x >> 16;
		x *= 0x85ebca6bu;
		x ^= x >> 13;
		x *= 0xc2b2ae35u;
		x ^= x >> 16;
		return x;

	}

`;
var sobol_point_generation = `

	const uint SOBOL_DIRECTIONS_1[ 32 ] = uint[ 32 ](
		0x80000000u, 0xc0000000u, 0xa0000000u, 0xf0000000u,
		0x88000000u, 0xcc000000u, 0xaa000000u, 0xff000000u,
		0x80800000u, 0xc0c00000u, 0xa0a00000u, 0xf0f00000u,
		0x88880000u, 0xcccc0000u, 0xaaaa0000u, 0xffff0000u,
		0x80008000u, 0xc000c000u, 0xa000a000u, 0xf000f000u,
		0x88008800u, 0xcc00cc00u, 0xaa00aa00u, 0xff00ff00u,
		0x80808080u, 0xc0c0c0c0u, 0xa0a0a0a0u, 0xf0f0f0f0u,
		0x88888888u, 0xccccccccu, 0xaaaaaaaau, 0xffffffffu
	);

	const uint SOBOL_DIRECTIONS_2[ 32 ] = uint[ 32 ](
		0x80000000u, 0xc0000000u, 0x60000000u, 0x90000000u,
		0xe8000000u, 0x5c000000u, 0x8e000000u, 0xc5000000u,
		0x68800000u, 0x9cc00000u, 0xee600000u, 0x55900000u,
		0x80680000u, 0xc09c0000u, 0x60ee0000u, 0x90550000u,
		0xe8808000u, 0x5cc0c000u, 0x8e606000u, 0xc5909000u,
		0x6868e800u, 0x9c9c5c00u, 0xeeee8e00u, 0x5555c500u,
		0x8000e880u, 0xc0005cc0u, 0x60008e60u, 0x9000c590u,
		0xe8006868u, 0x5c009c9cu, 0x8e00eeeeu, 0xc5005555u
	);

	const uint SOBOL_DIRECTIONS_3[ 32 ] = uint[ 32 ](
		0x80000000u, 0xc0000000u, 0x20000000u, 0x50000000u,
		0xf8000000u, 0x74000000u, 0xa2000000u, 0x93000000u,
		0xd8800000u, 0x25400000u, 0x59e00000u, 0xe6d00000u,
		0x78080000u, 0xb40c0000u, 0x82020000u, 0xc3050000u,
		0x208f8000u, 0x51474000u, 0xfbea2000u, 0x75d93000u,
		0xa0858800u, 0x914e5400u, 0xdbe79e00u, 0x25db6d00u,
		0x58800080u, 0xe54000c0u, 0x79e00020u, 0xb6d00050u,
		0x800800f8u, 0xc00c0074u, 0x200200a2u, 0x50050093u
	);

	const uint SOBOL_DIRECTIONS_4[ 32 ] = uint[ 32 ](
		0x80000000u, 0x40000000u, 0x20000000u, 0xb0000000u,
		0xf8000000u, 0xdc000000u, 0x7a000000u, 0x9d000000u,
		0x5a800000u, 0x2fc00000u, 0xa1600000u, 0xf0b00000u,
		0xda880000u, 0x6fc40000u, 0x81620000u, 0x40bb0000u,
		0x22878000u, 0xb3c9c000u, 0xfb65a000u, 0xddb2d000u,
		0x78022800u, 0x9c0b3c00u, 0x5a0fb600u, 0x2d0ddb00u,
		0xa2878080u, 0xf3c9c040u, 0xdb65a020u, 0x6db2d0b0u,
		0x800228f8u, 0x400b3cdcu, 0x200fb67au, 0xb00ddb9du
	);

	uint getMaskedSobol( uint index, uint directions[ 32 ] ) {

		uint X = 0u;
		for ( int bit = 0; bit < 32; bit ++ ) {

			uint mask = ( index >> bit ) & 1u;
			X ^= mask * directions[ bit ];

		}
		return X;

	}

	vec4 generateSobolPoint( uint index ) {

		if ( index >= SOBOL_MAX_POINTS ) {

			return vec4( 0.0 );

		}

		// NOTE: this sobol "direction" is also available but we can't write out 5 components
		// uint x = index & 0x00ffffffu;
		uint x = sobolReverseBits( getMaskedSobol( index, SOBOL_DIRECTIONS_1 ) ) & 0x00ffffffu;
		uint y = sobolReverseBits( getMaskedSobol( index, SOBOL_DIRECTIONS_2 ) ) & 0x00ffffffu;
		uint z = sobolReverseBits( getMaskedSobol( index, SOBOL_DIRECTIONS_3 ) ) & 0x00ffffffu;
		uint w = sobolReverseBits( getMaskedSobol( index, SOBOL_DIRECTIONS_4 ) ) & 0x00ffffffu;

		return vec4( x, y, z, w ) * SOBOL_FACTOR;

	}

`;
var sobol_functions = `

	// Seeds
	uniform sampler2D sobolTexture;
	uint sobolPixelIndex = 0u;
	uint sobolPathIndex = 0u;
	uint sobolBounceIndex = 0u;

	uint sobolGetSeed( uint bounce, uint effect ) {

		return sobolHash(
			sobolHashCombine(
				sobolHashCombine(
					sobolHash( bounce ),
					sobolPixelIndex
				),
				effect
			)
		);

	}

	vec4 sobolGetTexturePoint( uint index ) {

		if ( index >= SOBOL_MAX_POINTS ) {

			index = index % SOBOL_MAX_POINTS;

		}

		uvec2 dim = uvec2( textureSize( sobolTexture, 0 ).xy );
		uint y = index / dim.x;
		uint x = index - y * dim.x;
		vec2 uv = vec2( x, y ) / vec2( dim );
		return texture( sobolTexture, uv );

	}

	${generateSobolSampleFunctions(1)}
	${generateSobolSampleFunctions(2)}
	${generateSobolSampleFunctions(3)}
	${generateSobolSampleFunctions(4)}

`;
// ../../node_modules/three-gpu-pathtracer/src/utils/SobolNumberMapGenerator.js
var SobolNumbersMaterial = class extends MaterialBase {
	constructor() {
		super({
			blending: NoBlending,
			uniforms: { resolution: { value: new Vector2() } },
			vertexShader: `

				varying vec2 vUv;
				void main() {

					vUv = uv;
					gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );

				}
			`,
			fragmentShader: `

				${sobol_common}
				${sobol_point_generation}

				varying vec2 vUv;
				uniform vec2 resolution;
				void main() {

					uint index = uint( gl_FragCoord.y ) * uint( resolution.x ) + uint( gl_FragCoord.x );
					gl_FragColor = generateSobolPoint( index );

				}
			`
		});
	}
};
var SobolNumberMapGenerator = class {
	generate(renderer, dimensions = 256) {
		const target = new WebGLRenderTarget(dimensions, dimensions, {
			type: FloatType,
			format: RGBAFormat,
			minFilter: NearestFilter,
			magFilter: NearestFilter,
			generateMipmaps: false
		});
		const ogTarget = renderer.getRenderTarget();
		renderer.setRenderTarget(target);
		const quad = new FullScreenQuad(new SobolNumbersMaterial());
		quad.material.resolution.set(dimensions, dimensions);
		quad.render(renderer);
		renderer.setRenderTarget(ogTarget);
		quad.dispose();
		return target;
	}
};
// ../../node_modules/three-gpu-pathtracer/src/objects/PhysicalCamera.js
var PhysicalCamera = class extends PerspectiveCamera {
	set bokehSize(size) {
		this.fStop = this.getFocalLength() / size;
	}
	get bokehSize() {
		return this.getFocalLength() / this.fStop;
	}
	constructor(...args) {
		super(...args);
		this.fStop = 1.4;
		this.apertureBlades = 0;
		this.apertureRotation = 0;
		this.focusDistance = 25;
		this.anamorphicRatio = 1;
	}
	copy(source, recursive) {
		super.copy(source, recursive);
		this.fStop = source.fStop;
		this.apertureBlades = source.apertureBlades;
		this.apertureRotation = source.apertureRotation;
		this.focusDistance = source.focusDistance;
		this.anamorphicRatio = source.anamorphicRatio;
		return this;
	}
};
// ../../node_modules/three-gpu-pathtracer/src/uniforms/PhysicalCameraUniform.js
var PhysicalCameraUniform = class {
	constructor() {
		this.bokehSize = 0;
		this.apertureBlades = 0;
		this.apertureRotation = 0;
		this.focusDistance = 10;
		this.anamorphicRatio = 1;
	}
	updateFrom(camera) {
		if (camera instanceof PhysicalCamera) {
			this.bokehSize = camera.bokehSize;
			this.apertureBlades = camera.apertureBlades;
			this.apertureRotation = camera.apertureRotation;
			this.focusDistance = camera.focusDistance;
			this.anamorphicRatio = camera.anamorphicRatio;
		} else {
			this.bokehSize = 0;
			this.apertureRotation = 0;
			this.apertureBlades = 0;
			this.focusDistance = 10;
			this.anamorphicRatio = 1;
		}
	}
};
// ../../node_modules/three-gpu-pathtracer/src/utils/TextureUtils.js
function toHalfFloatArray(f32Array) {
	const f16Array = new Uint16Array(f32Array.length);
	for (let i = 0, n = f32Array.length; i < n; ++i) f16Array[i] = DataUtils.toHalfFloat(f32Array[i]);
	return f16Array;
}
// ../../node_modules/three-gpu-pathtracer/src/uniforms/EquirectHdrInfoUniform.js
function binarySearchFindClosestIndexOf(array, targetValue, offset = 0, count = array.length) {
	let lower = offset;
	let upper = offset + count - 1;
	while (lower < upper) {
		const mid = lower + upper >> 1;
		if (array[mid] < targetValue) lower = mid + 1;
		else upper = mid;
	}
	return lower - offset;
}
function colorToLuminance(r, g, b) {
	return .2126 * r + .7152 * g + .0722 * b;
}
function preprocessEnvMap(envMap, targetType = HalfFloatType) {
	const map = envMap.clone();
	map.source = new Source({ ...map.image });
	const { width, height, data } = map.image;
	let newData = data;
	if (map.type !== targetType) {
		if (targetType === HalfFloatType) newData = new Uint16Array(data.length);
		else newData = new Float32Array(data.length);
		let maxIntValue;
		if (data instanceof Int8Array || data instanceof Int16Array || data instanceof Int32Array) maxIntValue = 2 ** (8 * data.BYTES_PER_ELEMENT - 1) - 1;
		else maxIntValue = 2 ** (8 * data.BYTES_PER_ELEMENT) - 1;
		for (let i = 0, l = data.length; i < l; i++) {
			let v = data[i];
			if (map.type === HalfFloatType) v = DataUtils.fromHalfFloat(data[i]);
			if (map.type !== FloatType && map.type !== HalfFloatType) v /= maxIntValue;
			if (targetType === HalfFloatType) newData[i] = DataUtils.toHalfFloat(v);
		}
		map.image.data = newData;
		map.type = targetType;
	}
	if (map.flipY) {
		const ogData = newData;
		newData = newData.slice();
		for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
			const newY = height - y - 1;
			const ogIndex = 4 * (y * width + x);
			const newIndex = 4 * (newY * width + x);
			newData[newIndex + 0] = ogData[ogIndex + 0];
			newData[newIndex + 1] = ogData[ogIndex + 1];
			newData[newIndex + 2] = ogData[ogIndex + 2];
			newData[newIndex + 3] = ogData[ogIndex + 3];
		}
		map.flipY = false;
		map.image.data = newData;
	}
	return map;
}
var EquirectHdrInfoUniform = class {
	constructor() {
		const blackTex = new DataTexture(toHalfFloatArray(new Float32Array([
			0,
			0,
			0,
			0
		])), 1, 1);
		blackTex.type = HalfFloatType;
		blackTex.format = RGBAFormat;
		blackTex.minFilter = LinearFilter;
		blackTex.magFilter = LinearFilter;
		blackTex.wrapS = RepeatWrapping;
		blackTex.wrapT = RepeatWrapping;
		blackTex.generateMipmaps = false;
		blackTex.needsUpdate = true;
		const marginalWeights = new DataTexture(toHalfFloatArray(new Float32Array([0, 1])), 1, 2);
		marginalWeights.type = HalfFloatType;
		marginalWeights.format = RedFormat;
		marginalWeights.minFilter = LinearFilter;
		marginalWeights.magFilter = LinearFilter;
		marginalWeights.generateMipmaps = false;
		marginalWeights.needsUpdate = true;
		const conditionalWeights = new DataTexture(toHalfFloatArray(new Float32Array([
			0,
			0,
			1,
			1
		])), 2, 2);
		conditionalWeights.type = HalfFloatType;
		conditionalWeights.format = RedFormat;
		conditionalWeights.minFilter = LinearFilter;
		conditionalWeights.magFilter = LinearFilter;
		conditionalWeights.generateMipmaps = false;
		conditionalWeights.needsUpdate = true;
		this.map = blackTex;
		this.marginalWeights = marginalWeights;
		this.conditionalWeights = conditionalWeights;
		this.totalSum = 0;
	}
	dispose() {
		this.marginalWeights.dispose();
		this.conditionalWeights.dispose();
		this.map.dispose();
	}
	updateFrom(hdr) {
		const map = preprocessEnvMap(hdr);
		map.wrapS = RepeatWrapping;
		map.wrapT = ClampToEdgeWrapping;
		const { width, height, data } = map.image;
		const pdfConditional = new Float32Array(width * height);
		const cdfConditional = new Float32Array(width * height);
		const pdfMarginal = new Float32Array(height);
		const cdfMarginal = new Float32Array(height);
		let totalSumValue = 0;
		let cumulativeWeightMarginal = 0;
		for (let y = 0; y < height; y++) {
			let cumulativeRowWeight = 0;
			for (let x = 0; x < width; x++) {
				const i = y * width + x;
				const weight = colorToLuminance(DataUtils.fromHalfFloat(data[4 * i + 0]), DataUtils.fromHalfFloat(data[4 * i + 1]), DataUtils.fromHalfFloat(data[4 * i + 2]));
				cumulativeRowWeight += weight;
				totalSumValue += weight;
				pdfConditional[i] = weight;
				cdfConditional[i] = cumulativeRowWeight;
			}
			if (cumulativeRowWeight !== 0) for (let i = y * width, l = y * width + width; i < l; i++) {
				pdfConditional[i] /= cumulativeRowWeight;
				cdfConditional[i] /= cumulativeRowWeight;
			}
			cumulativeWeightMarginal += cumulativeRowWeight;
			pdfMarginal[y] = cumulativeRowWeight;
			cdfMarginal[y] = cumulativeWeightMarginal;
		}
		if (cumulativeWeightMarginal !== 0) for (let i = 0, l = pdfMarginal.length; i < l; i++) {
			pdfMarginal[i] /= cumulativeWeightMarginal;
			cdfMarginal[i] /= cumulativeWeightMarginal;
		}
		const marginalDataArray = new Uint16Array(height);
		const conditionalDataArray = new Uint16Array(width * height);
		for (let i = 0; i < height; i++) {
			const row = binarySearchFindClosestIndexOf(cdfMarginal, (i + 1) / height);
			marginalDataArray[i] = DataUtils.toHalfFloat((row + .5) / height);
		}
		for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
			const i = y * width + x;
			const col = binarySearchFindClosestIndexOf(cdfConditional, (x + 1) / width, y * width, width);
			conditionalDataArray[i] = DataUtils.toHalfFloat((col + .5) / width);
		}
		this.dispose();
		const { marginalWeights, conditionalWeights } = this;
		marginalWeights.image = {
			width: height,
			height: 1,
			data: marginalDataArray
		};
		marginalWeights.needsUpdate = true;
		conditionalWeights.image = {
			width,
			height,
			data: conditionalDataArray
		};
		conditionalWeights.needsUpdate = true;
		this.totalSum = totalSumValue;
		this.map = map;
	}
};
// ../../node_modules/three-gpu-pathtracer/src/uniforms/LightsInfoUniformStruct.js
var LIGHT_PIXELS = 6;
var RECT_AREA_LIGHT = 0;
var CIRC_AREA_LIGHT = 1;
var SPOT_LIGHT = 2;
var DIR_LIGHT = 3;
var POINT_LIGHT = 4;
var u = new Vector3();
var v = new Vector3();
var m = new Matrix4();
var worldQuaternion = new Quaternion();
var eye = new Vector3();
var target = new Vector3();
var up = new Vector3(0, 1, 0);
var LightsInfoUniformStruct = class {
	constructor() {
		const tex = new DataTexture(/* @__PURE__ */ new Float32Array(4), 1, 1);
		tex.format = RGBAFormat;
		tex.type = FloatType;
		tex.wrapS = ClampToEdgeWrapping;
		tex.wrapT = ClampToEdgeWrapping;
		tex.generateMipmaps = false;
		tex.minFilter = NearestFilter;
		tex.magFilter = NearestFilter;
		this.tex = tex;
		this.count = 0;
	}
	updateFrom(lights, iesTextures = []) {
		const tex = this.tex;
		const pixelCount = Math.max(lights.length * LIGHT_PIXELS, 1);
		const dimension = Math.ceil(Math.sqrt(pixelCount));
		if (tex.image.width !== dimension) {
			tex.dispose();
			tex.image.data = new Float32Array(dimension * dimension * 4);
			tex.image.width = dimension;
			tex.image.height = dimension;
		}
		const floatArray = tex.image.data;
		for (let i = 0, l = lights.length; i < l; i++) {
			const l = lights[i];
			const baseIndex = i * LIGHT_PIXELS * 4;
			let index = 0;
			for (let p = 0; p < 24; p++) floatArray[baseIndex + p] = 0;
			l.getWorldPosition(v);
			floatArray[baseIndex + index++] = v.x;
			floatArray[baseIndex + index++] = v.y;
			floatArray[baseIndex + index++] = v.z;
			let type = RECT_AREA_LIGHT;
			if (l.isRectAreaLight && l.isCircular) type = CIRC_AREA_LIGHT;
			else if (l.isSpotLight) type = SPOT_LIGHT;
			else if (l.isDirectionalLight) type = DIR_LIGHT;
			else if (l.isPointLight) type = POINT_LIGHT;
			floatArray[baseIndex + index++] = type;
			floatArray[baseIndex + index++] = l.color.r;
			floatArray[baseIndex + index++] = l.color.g;
			floatArray[baseIndex + index++] = l.color.b;
			floatArray[baseIndex + index++] = l.intensity;
			l.getWorldQuaternion(worldQuaternion);
			if (l.isRectAreaLight) {
				u.set(l.width, 0, 0).applyQuaternion(worldQuaternion);
				floatArray[baseIndex + index++] = u.x;
				floatArray[baseIndex + index++] = u.y;
				floatArray[baseIndex + index++] = u.z;
				index++;
				v.set(0, l.height, 0).applyQuaternion(worldQuaternion);
				floatArray[baseIndex + index++] = v.x;
				floatArray[baseIndex + index++] = v.y;
				floatArray[baseIndex + index++] = v.z;
				floatArray[baseIndex + index++] = u.cross(v).length() * (l.isCircular ? Math.PI / 4 : 1);
			} else if (l.isSpotLight) {
				const radius = l.radius || 0;
				eye.setFromMatrixPosition(l.matrixWorld);
				target.setFromMatrixPosition(l.target.matrixWorld);
				m.lookAt(eye, target, up);
				worldQuaternion.setFromRotationMatrix(m);
				u.set(1, 0, 0).applyQuaternion(worldQuaternion);
				floatArray[baseIndex + index++] = u.x;
				floatArray[baseIndex + index++] = u.y;
				floatArray[baseIndex + index++] = u.z;
				index++;
				v.set(0, 1, 0).applyQuaternion(worldQuaternion);
				floatArray[baseIndex + index++] = v.x;
				floatArray[baseIndex + index++] = v.y;
				floatArray[baseIndex + index++] = v.z;
				floatArray[baseIndex + index++] = Math.PI * radius * radius;
				floatArray[baseIndex + index++] = radius;
				floatArray[baseIndex + index++] = l.decay;
				floatArray[baseIndex + index++] = l.distance;
				floatArray[baseIndex + index++] = Math.cos(l.angle);
				floatArray[baseIndex + index++] = Math.cos(l.angle * (1 - l.penumbra));
				floatArray[baseIndex + index++] = l.iesMap ? iesTextures.indexOf(l.iesMap) : -1;
			} else if (l.isPointLight) {
				const worldPosition = u.setFromMatrixPosition(l.matrixWorld);
				floatArray[baseIndex + index++] = worldPosition.x;
				floatArray[baseIndex + index++] = worldPosition.y;
				floatArray[baseIndex + index++] = worldPosition.z;
				index++;
				index += 4;
				index += 1;
				floatArray[baseIndex + index++] = l.decay;
				floatArray[baseIndex + index++] = l.distance;
			} else if (l.isDirectionalLight) {
				const worldPosition = u.setFromMatrixPosition(l.matrixWorld);
				const targetPosition = v.setFromMatrixPosition(l.target.matrixWorld);
				target.subVectors(worldPosition, targetPosition).normalize();
				floatArray[baseIndex + index++] = target.x;
				floatArray[baseIndex + index++] = target.y;
				floatArray[baseIndex + index++] = target.z;
			}
		}
		this.count = lights.length;
		const hash = bufferToHash(floatArray.buffer);
		if (this.hash !== hash) {
			this.hash = hash;
			tex.needsUpdate = true;
			return true;
		}
		return false;
	}
};
// ../../node_modules/three-gpu-pathtracer/src/uniforms/FloatAttributeTextureArray.js
function copyArrayToArray(fromArray, fromStride, toArray, toStride, offset) {
	if (fromStride > toStride) throw new Error();
	const count = fromArray.length / fromStride;
	const bpe = fromArray.constructor.BYTES_PER_ELEMENT * 8;
	let maxValue = 1;
	switch (fromArray.constructor) {
		case Uint8Array:
		case Uint16Array:
		case Uint32Array:
			maxValue = 2 ** bpe - 1;
			break;
		case Int8Array:
		case Int16Array:
		case Int32Array: maxValue = 2 ** (bpe - 1) - 1;
	}
	for (let i = 0; i < count; i++) {
		const i4 = 4 * i;
		const is = fromStride * i;
		for (let j = 0; j < toStride; j++) toArray[offset + i4 + j] = fromStride >= j + 1 ? fromArray[is + j] / maxValue : 0;
	}
}
var FloatAttributeTextureArray = class extends DataArrayTexture {
	constructor() {
		super();
		this._textures = [];
		this.type = FloatType;
		this.format = RGBAFormat;
		this.internalFormat = "RGBA32F";
	}
	updateAttribute(index, attr) {
		const tex = this._textures[index];
		tex.updateFrom(attr);
		const baseImage = tex.image;
		const image = this.image;
		if (baseImage.width !== image.width || baseImage.height !== image.height) throw new Error("FloatAttributeTextureArray: Attribute must be the same dimensions when updating single layer.");
		const { width, height, data } = image;
		const offset = width * height * 4 * index;
		let itemSize = attr.itemSize;
		if (itemSize === 3) itemSize = 4;
		copyArrayToArray(tex.image.data, itemSize, data, 4, offset);
		this.dispose();
		this.needsUpdate = true;
	}
	setAttributes(attrs) {
		const itemCount = attrs[0].count;
		const attrsLength = attrs.length;
		for (let i = 0, l = attrsLength; i < l; i++) if (attrs[i].count !== itemCount) throw new Error("FloatAttributeTextureArray: All attributes must have the same item count.");
		const textures = this._textures;
		while (textures.length < attrsLength) {
			const tex = new FloatVertexAttributeTexture();
			textures.push(tex);
		}
		while (textures.length > attrsLength) textures.pop();
		for (let i = 0, l = attrsLength; i < l; i++) textures[i].updateFrom(attrs[i]);
		const baseImage = textures[0].image;
		const image = this.image;
		if (baseImage.width !== image.width || baseImage.height !== image.height || baseImage.depth !== attrsLength) {
			image.width = baseImage.width;
			image.height = baseImage.height;
			image.depth = attrsLength;
			image.data = new Float32Array(image.width * image.height * image.depth * 4);
		}
		const { data, width, height } = image;
		for (let i = 0, l = attrsLength; i < l; i++) {
			const tex = textures[i];
			const offset = width * height * 4 * i;
			let itemSize = attrs[i].itemSize;
			if (itemSize === 3) itemSize = 4;
			copyArrayToArray(tex.image.data, itemSize, data, 4, offset);
		}
		this.dispose();
		this.needsUpdate = true;
	}
};
// ../../node_modules/three-gpu-pathtracer/src/uniforms/AttributesTextureArray.js
var AttributesTextureArray = class extends FloatAttributeTextureArray {
	updateNormalAttribute(attr) {
		this.updateAttribute(0, attr);
	}
	updateTangentAttribute(attr) {
		this.updateAttribute(1, attr);
	}
	updateUvAttribute(attr) {
		this.updateAttribute(2, attr);
	}
	updateColorAttribute(attr) {
		this.updateAttribute(3, attr);
	}
	updateFrom(normal, tangent, uv, color) {
		this.setAttributes([
			normal,
			tangent,
			uv,
			color
		]);
	}
};
// ../../node_modules/three-gpu-pathtracer/src/core/utils/sceneUpdateUtils.js
function uuidSort(a, b) {
	if (a.uuid < b.uuid) return 1;
	if (a.uuid > b.uuid) return -1;
	return 0;
}
function getTextureHash$1(t) {
	return `${t.source.uuid}:${t.colorSpace}`;
}
function reduceTexturesToUniqueSources(textures) {
	const sourceSet = /* @__PURE__ */ new Set();
	const result = [];
	for (let i = 0, l = textures.length; i < l; i++) {
		const tex = textures[i];
		const hash = getTextureHash$1(tex);
		if (!sourceSet.has(hash)) {
			sourceSet.add(hash);
			result.push(tex);
		}
	}
	return result;
}
function getIesTextures(lights) {
	const textures = lights.map((l) => l.iesMap || null).filter((t) => t);
	const textureSet = new Set(textures);
	return Array.from(textureSet).sort(uuidSort);
}
function getTextures(materials) {
	const textureSet = /* @__PURE__ */ new Set();
	for (let i = 0, l = materials.length; i < l; i++) {
		const material = materials[i];
		for (const key in material) {
			const value = material[key];
			if (value && value.isTexture) textureSet.add(value);
		}
	}
	return reduceTexturesToUniqueSources(Array.from(textureSet)).sort(uuidSort);
}
function getLights(scene) {
	const lights = [];
	scene.traverse((c) => {
		if (c.visible) {
			if (c.isRectAreaLight || c.isSpotLight || c.isPointLight || c.isDirectionalLight) lights.push(c);
		}
	});
	return lights.sort(uuidSort);
}
// ../../node_modules/three-gpu-pathtracer/src/uniforms/MaterialsTexture.js
var MATERIAL_PIXELS = 45;
var MATERIAL_STRIDE = 180;
var MaterialFeatures = class {
	constructor() {
		this._features = {};
	}
	isUsed(feature) {
		return feature in this._features;
	}
	setUsed(feature, used = true) {
		if (used === false) delete this._features[feature];
		else this._features[feature] = true;
	}
	reset() {
		this._features = {};
	}
};
var MaterialsTexture = class extends DataTexture {
	constructor() {
		super(/* @__PURE__ */ new Float32Array(4), 1, 1);
		this.format = RGBAFormat;
		this.type = FloatType;
		this.wrapS = ClampToEdgeWrapping;
		this.wrapT = ClampToEdgeWrapping;
		this.minFilter = NearestFilter;
		this.magFilter = NearestFilter;
		this.generateMipmaps = false;
		this.features = new MaterialFeatures();
	}
	updateFrom(materials, textures) {
		function getTexture(material, key, def = -1) {
			if (key in material && material[key]) {
				const hash = getTextureHash$1(material[key]);
				return textureLookUp[hash];
			} else return def;
		}
		function getField(material, key, def) {
			return key in material ? material[key] : def;
		}
		function writeTextureMatrixToArray(material, textureKey, array, offset) {
			const texture = material[textureKey] && material[textureKey].isTexture ? material[textureKey] : null;
			if (texture) {
				if (texture.matrixAutoUpdate) texture.updateMatrix();
				const elements = texture.matrix.elements;
				let i = 0;
				array[offset + i++] = elements[0];
				array[offset + i++] = elements[3];
				array[offset + i++] = elements[6];
				i++;
				array[offset + i++] = elements[1];
				array[offset + i++] = elements[4];
				array[offset + i++] = elements[7];
				i++;
			}
			return 8;
		}
		let index = 0;
		const pixelCount = materials.length * MATERIAL_PIXELS;
		const dimension = Math.ceil(Math.sqrt(pixelCount)) || 1;
		const { image, features } = this;
		const textureLookUp = {};
		for (let i = 0, l = textures.length; i < l; i++) textureLookUp[getTextureHash$1(textures[i])] = i;
		if (image.width !== dimension) {
			this.dispose();
			image.data = new Float32Array(dimension * dimension * 4);
			image.width = dimension;
			image.height = dimension;
		}
		const floatArray = image.data;
		features.reset();
		for (let i = 0, l = materials.length; i < l; i++) {
			const m = materials[i];
			if (m.isFogVolumeMaterial) {
				features.setUsed("FOG");
				for (let j = 0; j < MATERIAL_STRIDE; j++) floatArray[index + j] = 0;
				floatArray[index + 0 + 0] = m.color.r;
				floatArray[index + 0 + 1] = m.color.g;
				floatArray[index + 0 + 2] = m.color.b;
				floatArray[index + 8 + 3] = getField(m, "emissiveIntensity", 0);
				floatArray[index + 12 + 0] = m.emissive.r;
				floatArray[index + 12 + 1] = m.emissive.g;
				floatArray[index + 12 + 2] = m.emissive.b;
				floatArray[index + 52 + 1] = m.density;
				floatArray[index + 52 + 3] = 0;
				floatArray[index + 56 + 2] = 4;
				index += MATERIAL_STRIDE;
				continue;
			}
			floatArray[index++] = m.color.r;
			floatArray[index++] = m.color.g;
			floatArray[index++] = m.color.b;
			floatArray[index++] = getTexture(m, "map");
			floatArray[index++] = getField(m, "metalness", 0);
			floatArray[index++] = getTexture(m, "metalnessMap");
			floatArray[index++] = getField(m, "roughness", 0);
			floatArray[index++] = getTexture(m, "roughnessMap");
			floatArray[index++] = getField(m, "ior", 1.5);
			floatArray[index++] = getField(m, "transmission", 0);
			floatArray[index++] = getTexture(m, "transmissionMap");
			floatArray[index++] = getField(m, "emissiveIntensity", 0);
			if ("emissive" in m) {
				floatArray[index++] = m.emissive.r;
				floatArray[index++] = m.emissive.g;
				floatArray[index++] = m.emissive.b;
			} else {
				floatArray[index++] = 0;
				floatArray[index++] = 0;
				floatArray[index++] = 0;
			}
			floatArray[index++] = getTexture(m, "emissiveMap");
			floatArray[index++] = getTexture(m, "normalMap");
			if ("normalScale" in m) {
				floatArray[index++] = m.normalScale.x;
				floatArray[index++] = m.normalScale.y;
			} else {
				floatArray[index++] = 1;
				floatArray[index++] = 1;
			}
			floatArray[index++] = getField(m, "clearcoat", 0);
			floatArray[index++] = getTexture(m, "clearcoatMap");
			floatArray[index++] = getField(m, "clearcoatRoughness", 0);
			floatArray[index++] = getTexture(m, "clearcoatRoughnessMap");
			floatArray[index++] = getTexture(m, "clearcoatNormalMap");
			if ("clearcoatNormalScale" in m) {
				floatArray[index++] = m.clearcoatNormalScale.x;
				floatArray[index++] = m.clearcoatNormalScale.y;
			} else {
				floatArray[index++] = 1;
				floatArray[index++] = 1;
			}
			index++;
			floatArray[index++] = getField(m, "sheen", 0);
			if ("sheenColor" in m) {
				floatArray[index++] = m.sheenColor.r;
				floatArray[index++] = m.sheenColor.g;
				floatArray[index++] = m.sheenColor.b;
			} else {
				floatArray[index++] = 0;
				floatArray[index++] = 0;
				floatArray[index++] = 0;
			}
			floatArray[index++] = getTexture(m, "sheenColorMap");
			floatArray[index++] = getField(m, "sheenRoughness", 0);
			floatArray[index++] = getTexture(m, "sheenRoughnessMap");
			floatArray[index++] = getTexture(m, "iridescenceMap");
			floatArray[index++] = getTexture(m, "iridescenceThicknessMap");
			floatArray[index++] = getField(m, "iridescence", 0);
			floatArray[index++] = getField(m, "iridescenceIOR", 1.3);
			const iridescenceThicknessRange = getField(m, "iridescenceThicknessRange", [100, 400]);
			floatArray[index++] = iridescenceThicknessRange[0];
			floatArray[index++] = iridescenceThicknessRange[1];
			if ("specularColor" in m) {
				floatArray[index++] = m.specularColor.r;
				floatArray[index++] = m.specularColor.g;
				floatArray[index++] = m.specularColor.b;
			} else {
				floatArray[index++] = 1;
				floatArray[index++] = 1;
				floatArray[index++] = 1;
			}
			floatArray[index++] = getTexture(m, "specularColorMap");
			floatArray[index++] = getField(m, "specularIntensity", 1);
			floatArray[index++] = getTexture(m, "specularIntensityMap");
			const isThinFilm = getField(m, "thickness", 0) === 0 && getField(m, "attenuationDistance", Infinity) === Infinity;
			floatArray[index++] = Number(isThinFilm);
			index++;
			if ("attenuationColor" in m) {
				floatArray[index++] = m.attenuationColor.r;
				floatArray[index++] = m.attenuationColor.g;
				floatArray[index++] = m.attenuationColor.b;
			} else {
				floatArray[index++] = 1;
				floatArray[index++] = 1;
				floatArray[index++] = 1;
			}
			floatArray[index++] = getField(m, "attenuationDistance", Infinity);
			floatArray[index++] = getTexture(m, "alphaMap");
			floatArray[index++] = m.opacity;
			floatArray[index++] = m.alphaTest;
			if (!isThinFilm && m.transmission > 0) floatArray[index++] = 0;
			else switch (m.side) {
				case FrontSide:
					floatArray[index++] = 1;
					break;
				case BackSide:
					floatArray[index++] = -1;
					break;
				case DoubleSide: floatArray[index++] = 0;
			}
			floatArray[index++] = Number(getField(m, "matte", false));
			floatArray[index++] = Number(getField(m, "castShadow", true));
			floatArray[index++] = Number(m.vertexColors) | Number(m.flatShading) << 1;
			floatArray[index++] = Number(m.transparent);
			index += writeTextureMatrixToArray(m, "map", floatArray, index);
			index += writeTextureMatrixToArray(m, "metalnessMap", floatArray, index);
			index += writeTextureMatrixToArray(m, "roughnessMap", floatArray, index);
			index += writeTextureMatrixToArray(m, "transmissionMap", floatArray, index);
			index += writeTextureMatrixToArray(m, "emissiveMap", floatArray, index);
			index += writeTextureMatrixToArray(m, "normalMap", floatArray, index);
			index += writeTextureMatrixToArray(m, "clearcoatMap", floatArray, index);
			index += writeTextureMatrixToArray(m, "clearcoatNormalMap", floatArray, index);
			index += writeTextureMatrixToArray(m, "clearcoatRoughnessMap", floatArray, index);
			index += writeTextureMatrixToArray(m, "sheenColorMap", floatArray, index);
			index += writeTextureMatrixToArray(m, "sheenRoughnessMap", floatArray, index);
			index += writeTextureMatrixToArray(m, "iridescenceMap", floatArray, index);
			index += writeTextureMatrixToArray(m, "iridescenceThicknessMap", floatArray, index);
			index += writeTextureMatrixToArray(m, "specularColorMap", floatArray, index);
			index += writeTextureMatrixToArray(m, "specularIntensityMap", floatArray, index);
		}
		const hash = bufferToHash(floatArray.buffer);
		if (this.hash !== hash) {
			this.hash = hash;
			this.needsUpdate = true;
			return true;
		}
		return false;
	}
};
// ../../node_modules/three-gpu-pathtracer/src/uniforms/RenderTarget2DArray.js
var prevColor = new Color();
function getTextureHash(texture) {
	return texture ? `${texture.uuid}:${texture.version}` : null;
}
function assignOptions(target, options) {
	for (const key in options) if (key in target) target[key] = options[key];
}
var RenderTarget2DArray = class extends WebGLArrayRenderTarget {
	constructor(width, height, options) {
		const textureOptions = {
			format: RGBAFormat,
			type: UnsignedByteType,
			minFilter: LinearFilter,
			magFilter: LinearFilter,
			wrapS: RepeatWrapping,
			wrapT: RepeatWrapping,
			generateMipmaps: false,
			...options
		};
		super(width, height, 1, textureOptions);
		assignOptions(this.texture, textureOptions);
		this.texture.setTextures = (...args) => {
			this.setTextures(...args);
		};
		this.hashes = [null];
		const fsQuad = new FullScreenQuad(new CopyMaterial());
		this.fsQuad = fsQuad;
	}
	setTextures(renderer, textures, width = this.width, height = this.height) {
		const prevRenderTarget = renderer.getRenderTarget();
		const prevToneMapping = renderer.toneMapping;
		const prevAlpha = renderer.getClearAlpha();
		renderer.getClearColor(prevColor);
		const depth = textures.length || 1;
		if (width !== this.width || height !== this.height || this.depth !== depth) {
			this.setSize(width, height, depth);
			this.hashes = new Array(depth).fill(null);
		}
		renderer.setClearColor(0, 0);
		renderer.toneMapping = NoToneMapping;
		const fsQuad = this.fsQuad;
		const hashes = this.hashes;
		let updated = false;
		for (let i = 0, l = depth; i < l; i++) {
			const texture = textures[i];
			const hash = getTextureHash(texture);
			if (texture && (hashes[i] !== hash || texture.isWebGLRenderTarget)) {
				texture.matrixAutoUpdate = false;
				texture.matrix.identity();
				fsQuad.material.map = texture;
				renderer.setRenderTarget(this, i);
				fsQuad.render(renderer);
				texture.updateMatrix();
				texture.matrixAutoUpdate = true;
				hashes[i] = hash;
				updated = true;
			}
		}
		fsQuad.material.map = null;
		renderer.setClearColor(prevColor, prevAlpha);
		renderer.setRenderTarget(prevRenderTarget);
		renderer.toneMapping = prevToneMapping;
		return updated;
	}
	dispose() {
		super.dispose();
		this.fsQuad.dispose();
	}
};
var CopyMaterial = class extends ShaderMaterial {
	get map() {
		return this.uniforms.map.value;
	}
	set map(v) {
		this.uniforms.map.value = v;
	}
	constructor() {
		super({
			uniforms: { map: { value: null } },
			vertexShader: `
				varying vec2 vUv;
				void main() {

					vUv = uv;
					gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );

				}
			`,
			fragmentShader: `
				uniform sampler2D map;
				varying vec2 vUv;
				void main() {

					gl_FragColor = texture2D( map, vUv );

				}
			`
		});
	}
};
// ../../node_modules/three-gpu-pathtracer/src/uniforms/stratified/StratifiedSampler.js
function shuffle(arr, random = Math.random()) {
	for (let i = arr.length - 1; i > 0; i--) {
		const j = Math.floor(random() * (i + 1));
		const x = arr[i];
		arr[i] = arr[j];
		arr[j] = x;
	}
	return arr;
}
var StratifiedSampler = class {
	constructor(strataCount, dimensions, random = Math.random) {
		const l = strataCount ** dimensions;
		const strata = new Uint16Array(l);
		let index = l;
		for (let i = 0; i < l; i++) strata[i] = i;
		this.samples = new Float32Array(dimensions);
		this.strataCount = strataCount;
		this.reset = function() {
			for (let i = 0; i < l; i++) strata[i] = i;
			index = 0;
		};
		this.reshuffle = function() {
			index = 0;
		};
		this.next = function() {
			const { samples } = this;
			if (index >= strata.length) {
				shuffle(strata, random);
				this.reshuffle();
			}
			let stratum = strata[index++];
			for (let i = 0; i < dimensions; i++) {
				samples[i] = (stratum % strataCount + random()) / strataCount;
				stratum = Math.floor(stratum / strataCount);
			}
			return samples;
		};
	}
};
// ../../node_modules/three-gpu-pathtracer/src/uniforms/stratified/StratifiedSamplerCombined.js
var StratifiedSamplerCombined = class {
	constructor(strataCount, listOfDimensions, random = Math.random) {
		let totalDim = 0;
		for (const dim of listOfDimensions) totalDim += dim;
		const combined = new Float32Array(totalDim);
		const strataObjs = [];
		let offset = 0;
		for (const dim of listOfDimensions) {
			const sampler = new StratifiedSampler(strataCount, dim, random);
			sampler.samples = new Float32Array(combined.buffer, offset, sampler.samples.length);
			offset += sampler.samples.length * 4;
			strataObjs.push(sampler);
		}
		this.samples = combined;
		this.strataCount = strataCount;
		this.next = function() {
			for (const strata of strataObjs) strata.next();
			return combined;
		};
		this.reshuffle = function() {
			for (const strata of strataObjs) strata.reshuffle();
		};
		this.reset = function() {
			for (const strata of strataObjs) strata.reset();
		};
	}
};
// ../../node_modules/three-gpu-pathtracer/src/uniforms/StratifiedSamplesTexture.js
var RandomGenerator = class {
	constructor(seed = 0) {
		this.m = 2147483648;
		this.a = 1103515245;
		this.c = 12345;
		this.seed = seed;
	}
	nextInt() {
		this.seed = (this.a * this.seed + this.c) % this.m;
		return this.seed;
	}
	nextFloat() {
		return this.nextInt() / (this.m - 1);
	}
};
var StratifiedSamplesTexture = class extends DataTexture {
	constructor(count = 1, depth = 1, strata = 8) {
		super(/* @__PURE__ */ new Float32Array(1), 1, 1, RGBAFormat, FloatType);
		this.minFilter = NearestFilter;
		this.magFilter = NearestFilter;
		this.strata = strata;
		this.sampler = null;
		this.generator = new RandomGenerator();
		this.stableNoise = false;
		this.random = () => {
			if (this.stableNoise) return this.generator.nextFloat();
			else return Math.random();
		};
		this.init(count, depth, strata);
	}
	init(count = this.image.height, depth = this.image.width, strata = this.strata) {
		const { image } = this;
		if (image.width === depth && image.height === count && this.sampler !== null) return;
		const sampler = new StratifiedSamplerCombined(strata, new Array(count * depth).fill(4), this.random);
		image.width = depth;
		image.height = count;
		image.data = sampler.samples;
		this.sampler = sampler;
		this.dispose();
		this.next();
	}
	next() {
		this.sampler.next();
		this.needsUpdate = true;
	}
	reset() {
		this.sampler.reset();
		this.generator.seed = 0;
	}
};
// ../../node_modules/three-gpu-pathtracer/src/textures/blueNoise/utils.js
function shuffleArray(array, random = Math.random) {
	for (let i = array.length - 1; i > 0; i--) {
		const replaceIndex = ~~((random() - 1e-6) * i);
		const tmp = array[i];
		array[i] = array[replaceIndex];
		array[replaceIndex] = tmp;
	}
}
function fillWithOnes(array, count) {
	array.fill(0);
	for (let i = 0; i < count; i++) array[i] = 1;
}
// ../../node_modules/three-gpu-pathtracer/src/textures/blueNoise/BlueNoiseSamples.js
var BlueNoiseSamples = class {
	constructor(size) {
		this.count = 0;
		this.size = -1;
		this.sigma = -1;
		this.radius = -1;
		this.lookupTable = null;
		this.score = null;
		this.binaryPattern = null;
		this.resize(size);
		this.setSigma(1.5);
	}
	findVoid() {
		const { score, binaryPattern } = this;
		let currValue = Infinity;
		let currIndex = -1;
		for (let i = 0, l = binaryPattern.length; i < l; i++) {
			if (binaryPattern[i] !== 0) continue;
			const pScore = score[i];
			if (pScore < currValue) {
				currValue = pScore;
				currIndex = i;
			}
		}
		return currIndex;
	}
	findCluster() {
		const { score, binaryPattern } = this;
		let currValue = -Infinity;
		let currIndex = -1;
		for (let i = 0, l = binaryPattern.length; i < l; i++) {
			if (binaryPattern[i] !== 1) continue;
			const pScore = score[i];
			if (pScore > currValue) {
				currValue = pScore;
				currIndex = i;
			}
		}
		return currIndex;
	}
	setSigma(sigma) {
		if (sigma === this.sigma) return;
		const radius = ~~(Math.sqrt(20 * sigma ** 2) + 1);
		const lookupWidth = 2 * radius + 1;
		const lookupTable = new Float32Array(lookupWidth * lookupWidth);
		const sigma2 = sigma * sigma;
		for (let x = -radius; x <= radius; x++) for (let y = -radius; y <= radius; y++) {
			const index = (radius + y) * lookupWidth + x + radius;
			const dist2 = x * x + y * y;
			lookupTable[index] = Math.E ** (-dist2 / (2 * sigma2));
		}
		this.lookupTable = lookupTable;
		this.sigma = sigma;
		this.radius = radius;
	}
	resize(size) {
		if (this.size !== size) {
			this.size = size;
			this.score = new Float32Array(size * size);
			this.binaryPattern = new Uint8Array(size * size);
		}
	}
	invert() {
		const { binaryPattern, score, size } = this;
		score.fill(0);
		for (let i = 0, l = binaryPattern.length; i < l; i++) if (binaryPattern[i] === 0) {
			const y = ~~(i / size);
			const x = i - y * size;
			this.updateScore(x, y, 1);
			binaryPattern[i] = 1;
		} else binaryPattern[i] = 0;
	}
	updateScore(x, y, multiplier) {
		const { size, score, lookupTable } = this;
		const radius = this.radius;
		const lookupWidth = 2 * radius + 1;
		for (let px = -radius; px <= radius; px++) for (let py = -radius; py <= radius; py++) {
			const value = lookupTable[(radius + py) * lookupWidth + px + radius];
			let sx = x + px;
			sx = sx < 0 ? size + sx : sx % size;
			let sy = y + py;
			sy = sy < 0 ? size + sy : sy % size;
			const sindex = sy * size + sx;
			score[sindex] += multiplier * value;
		}
	}
	addPointIndex(index) {
		this.binaryPattern[index] = 1;
		const size = this.size;
		const y = ~~(index / size);
		const x = index - y * size;
		this.updateScore(x, y, 1);
		this.count++;
	}
	removePointIndex(index) {
		this.binaryPattern[index] = 0;
		const size = this.size;
		const y = ~~(index / size);
		const x = index - y * size;
		this.updateScore(x, y, -1);
		this.count--;
	}
	copy(source) {
		this.resize(source.size);
		this.score.set(source.score);
		this.binaryPattern.set(source.binaryPattern);
		this.setSigma(source.sigma);
		this.count = source.count;
	}
};
// ../../node_modules/three-gpu-pathtracer/src/textures/blueNoise/BlueNoiseGenerator.js
var BlueNoiseGenerator = class {
	constructor() {
		this.random = Math.random;
		this.sigma = 1.5;
		this.size = 64;
		this.majorityPointsRatio = .1;
		this.samples = new BlueNoiseSamples(1);
		this.savedSamples = new BlueNoiseSamples(1);
	}
	generate() {
		const { samples, savedSamples, sigma, majorityPointsRatio, size } = this;
		samples.resize(size);
		samples.setSigma(sigma);
		const pointCount = Math.floor(size * size * majorityPointsRatio);
		const initialSamples = samples.binaryPattern;
		fillWithOnes(initialSamples, pointCount);
		shuffleArray(initialSamples, this.random);
		for (let i = 0, l = initialSamples.length; i < l; i++) if (initialSamples[i] === 1) samples.addPointIndex(i);
		while (true) {
			const clusterIndex = samples.findCluster();
			samples.removePointIndex(clusterIndex);
			const voidIndex = samples.findVoid();
			if (clusterIndex === voidIndex) {
				samples.addPointIndex(clusterIndex);
				break;
			}
			samples.addPointIndex(voidIndex);
		}
		const ditherArray = new Uint32Array(size * size);
		savedSamples.copy(samples);
		let rank;
		rank = samples.count - 1;
		while (rank >= 0) {
			const clusterIndex = samples.findCluster();
			samples.removePointIndex(clusterIndex);
			ditherArray[clusterIndex] = rank;
			rank--;
		}
		const totalSize = size * size;
		rank = savedSamples.count;
		while (rank < totalSize / 2) {
			const voidIndex = savedSamples.findVoid();
			savedSamples.addPointIndex(voidIndex);
			ditherArray[voidIndex] = rank;
			rank++;
		}
		savedSamples.invert();
		while (rank < totalSize) {
			const clusterIndex = savedSamples.findCluster();
			savedSamples.removePointIndex(clusterIndex);
			ditherArray[clusterIndex] = rank;
			rank++;
		}
		return {
			data: ditherArray,
			maxValue: totalSize
		};
	}
};
// ../../node_modules/three-gpu-pathtracer/src/textures/BlueNoiseTexture.js
function getStride(channels) {
	if (channels >= 3) return 4;
	else return channels;
}
function getFormat(channels) {
	switch (channels) {
		case 1: return RedFormat;
		case 2: return RGFormat;
		default: return RGBAFormat;
	}
}
var BlueNoiseTexture = class extends DataTexture {
	constructor(size = 64, channels = 1) {
		super(/* @__PURE__ */ new Float32Array(4), 1, 1, RGBAFormat, FloatType);
		this.minFilter = NearestFilter;
		this.magFilter = NearestFilter;
		this.size = size;
		this.channels = channels;
		this.update();
	}
	update() {
		const channels = this.channels;
		const size = this.size;
		const generator = new BlueNoiseGenerator();
		generator.channels = channels;
		generator.size = size;
		const stride = getStride(channels);
		const format = getFormat(stride);
		if (this.image.width !== size || format !== this.format) {
			this.image.width = size;
			this.image.height = size;
			this.image.data = new Float32Array(size ** 2 * stride);
			this.format = format;
			this.dispose();
		}
		const data = this.image.data;
		for (let i = 0, l = channels; i < l; i++) {
			const result = generator.generate();
			const bin = result.data;
			const maxValue = result.maxValue;
			for (let j = 0, l2 = bin.length; j < l2; j++) {
				const value = bin[j] / maxValue;
				data[j * stride + i] = value;
			}
		}
		this.needsUpdate = true;
	}
};
// ../../node_modules/three-gpu-pathtracer/src/shader/structs/camera_struct.glsl.js
var camera_struct = `

	struct PhysicalCamera {

		float focusDistance;
		float anamorphicRatio;
		float bokehSize;
		int apertureBlades;
		float apertureRotation;

	};

`;
// ../../node_modules/three-gpu-pathtracer/src/shader/structs/equirect_struct.glsl.js
var equirect_struct = `

	struct EquirectHdrInfo {

		sampler2D marginalWeights;
		sampler2D conditionalWeights;
		sampler2D map;

		float totalSum;

	};

`;
// ../../node_modules/three-gpu-pathtracer/src/shader/structs/lights_struct.glsl.js
var lights_struct = `

	#define RECT_AREA_LIGHT_TYPE 0
	#define CIRC_AREA_LIGHT_TYPE 1
	#define SPOT_LIGHT_TYPE 2
	#define DIR_LIGHT_TYPE 3
	#define POINT_LIGHT_TYPE 4

	struct LightsInfo {

		sampler2D tex;
		uint count;

	};

	struct Light {

		vec3 position;
		int type;

		vec3 color;
		float intensity;

		vec3 u;
		vec3 v;
		float area;

		// spot light fields
		float radius;
		float near;
		float decay;
		float distance;
		float coneCos;
		float penumbraCos;
		int iesProfile;

	};

	Light readLightInfo( sampler2D tex, uint index ) {

		uint i = index * 6u;

		vec4 s0 = texelFetch1D( tex, i + 0u );
		vec4 s1 = texelFetch1D( tex, i + 1u );
		vec4 s2 = texelFetch1D( tex, i + 2u );
		vec4 s3 = texelFetch1D( tex, i + 3u );

		Light l;
		l.position = s0.rgb;
		l.type = int( round( s0.a ) );

		l.color = s1.rgb;
		l.intensity = s1.a;

		l.u = s2.rgb;
		l.v = s3.rgb;
		l.area = s3.a;

		if ( l.type == SPOT_LIGHT_TYPE || l.type == POINT_LIGHT_TYPE ) {

			vec4 s4 = texelFetch1D( tex, i + 4u );
			vec4 s5 = texelFetch1D( tex, i + 5u );
			l.radius = s4.r;
			l.decay = s4.g;
			l.distance = s4.b;
			l.coneCos = s4.a;

			l.penumbraCos = s5.r;
			l.iesProfile = int( round( s5.g ) );

		} else {

			l.radius = 0.0;
			l.decay = 0.0;
			l.distance = 0.0;

			l.coneCos = 0.0;
			l.penumbraCos = 0.0;
			l.iesProfile = - 1;

		}

		return l;

	}

`;
// ../../node_modules/three-gpu-pathtracer/src/shader/structs/material_struct.glsl.js
var material_struct = `

	struct Material {

		vec3 color;
		int map;

		float metalness;
		int metalnessMap;

		float roughness;
		int roughnessMap;

		float ior;
		float transmission;
		int transmissionMap;

		float emissiveIntensity;
		vec3 emissive;
		int emissiveMap;

		int normalMap;
		vec2 normalScale;

		float clearcoat;
		int clearcoatMap;
		int clearcoatNormalMap;
		vec2 clearcoatNormalScale;
		float clearcoatRoughness;
		int clearcoatRoughnessMap;

		int iridescenceMap;
		int iridescenceThicknessMap;
		float iridescence;
		float iridescenceIor;
		float iridescenceThicknessMinimum;
		float iridescenceThicknessMaximum;

		vec3 specularColor;
		int specularColorMap;

		float specularIntensity;
		int specularIntensityMap;
		bool thinFilm;

		vec3 attenuationColor;
		float attenuationDistance;

		int alphaMap;

		bool castShadow;
		float opacity;
		float alphaTest;

		float side;
		bool matte;

		float sheen;
		vec3 sheenColor;
		int sheenColorMap;
		float sheenRoughness;
		int sheenRoughnessMap;

		bool vertexColors;
		bool flatShading;
		bool transparent;
		bool fogVolume;

		mat3 mapTransform;
		mat3 metalnessMapTransform;
		mat3 roughnessMapTransform;
		mat3 transmissionMapTransform;
		mat3 emissiveMapTransform;
		mat3 normalMapTransform;
		mat3 clearcoatMapTransform;
		mat3 clearcoatNormalMapTransform;
		mat3 clearcoatRoughnessMapTransform;
		mat3 sheenColorMapTransform;
		mat3 sheenRoughnessMapTransform;
		mat3 iridescenceMapTransform;
		mat3 iridescenceThicknessMapTransform;
		mat3 specularColorMapTransform;
		mat3 specularIntensityMapTransform;

	};

	mat3 readTextureTransform( sampler2D tex, uint index ) {

		mat3 textureTransform;

		vec4 row1 = texelFetch1D( tex, index );
		vec4 row2 = texelFetch1D( tex, index + 1u );

		textureTransform[0] = vec3(row1.r, row2.r, 0.0);
		textureTransform[1] = vec3(row1.g, row2.g, 0.0);
		textureTransform[2] = vec3(row1.b, row2.b, 1.0);

		return textureTransform;

	}

	Material readMaterialInfo( sampler2D tex, uint index ) {

		uint i = index * 45u;

		vec4 s0 = texelFetch1D( tex, i + 0u );
		vec4 s1 = texelFetch1D( tex, i + 1u );
		vec4 s2 = texelFetch1D( tex, i + 2u );
		vec4 s3 = texelFetch1D( tex, i + 3u );
		vec4 s4 = texelFetch1D( tex, i + 4u );
		vec4 s5 = texelFetch1D( tex, i + 5u );
		vec4 s6 = texelFetch1D( tex, i + 6u );
		vec4 s7 = texelFetch1D( tex, i + 7u );
		vec4 s8 = texelFetch1D( tex, i + 8u );
		vec4 s9 = texelFetch1D( tex, i + 9u );
		vec4 s10 = texelFetch1D( tex, i + 10u );
		vec4 s11 = texelFetch1D( tex, i + 11u );
		vec4 s12 = texelFetch1D( tex, i + 12u );
		vec4 s13 = texelFetch1D( tex, i + 13u );
		vec4 s14 = texelFetch1D( tex, i + 14u );

		Material m;
		m.color = s0.rgb;
		m.map = int( round( s0.a ) );

		m.metalness = s1.r;
		m.metalnessMap = int( round( s1.g ) );
		m.roughness = s1.b;
		m.roughnessMap = int( round( s1.a ) );

		m.ior = s2.r;
		m.transmission = s2.g;
		m.transmissionMap = int( round( s2.b ) );
		m.emissiveIntensity = s2.a;

		m.emissive = s3.rgb;
		m.emissiveMap = int( round( s3.a ) );

		m.normalMap = int( round( s4.r ) );
		m.normalScale = s4.gb;

		m.clearcoat = s4.a;
		m.clearcoatMap = int( round( s5.r ) );
		m.clearcoatRoughness = s5.g;
		m.clearcoatRoughnessMap = int( round( s5.b ) );
		m.clearcoatNormalMap = int( round( s5.a ) );
		m.clearcoatNormalScale = s6.rg;

		m.sheen = s6.a;
		m.sheenColor = s7.rgb;
		m.sheenColorMap = int( round( s7.a ) );
		m.sheenRoughness = s8.r;
		m.sheenRoughnessMap = int( round( s8.g ) );

		m.iridescenceMap = int( round( s8.b ) );
		m.iridescenceThicknessMap = int( round( s8.a ) );
		m.iridescence = s9.r;
		m.iridescenceIor = s9.g;
		m.iridescenceThicknessMinimum = s9.b;
		m.iridescenceThicknessMaximum = s9.a;

		m.specularColor = s10.rgb;
		m.specularColorMap = int( round( s10.a ) );

		m.specularIntensity = s11.r;
		m.specularIntensityMap = int( round( s11.g ) );
		m.thinFilm = bool( s11.b );

		m.attenuationColor = s12.rgb;
		m.attenuationDistance = s12.a;

		m.alphaMap = int( round( s13.r ) );

		m.opacity = s13.g;
		m.alphaTest = s13.b;
		m.side = s13.a;

		m.matte = bool( s14.r );
		m.castShadow = bool( s14.g );
		m.vertexColors = bool( int( s14.b ) & 1 );
		m.flatShading = bool( int( s14.b ) & 2 );
		m.fogVolume = bool( int( s14.b ) & 4 );
		m.transparent = bool( s14.a );

		uint firstTextureTransformIdx = i + 15u;

		// mat3( 1.0 ) is an identity matrix
		m.mapTransform = m.map == - 1 ? mat3( 1.0 ) : readTextureTransform( tex, firstTextureTransformIdx );
		m.metalnessMapTransform = m.metalnessMap == - 1 ? mat3( 1.0 ) : readTextureTransform( tex, firstTextureTransformIdx + 2u );
		m.roughnessMapTransform = m.roughnessMap == - 1 ? mat3( 1.0 ) : readTextureTransform( tex, firstTextureTransformIdx + 4u );
		m.transmissionMapTransform = m.transmissionMap == - 1 ? mat3( 1.0 ) : readTextureTransform( tex, firstTextureTransformIdx + 6u );
		m.emissiveMapTransform = m.emissiveMap == - 1 ? mat3( 1.0 ) : readTextureTransform( tex, firstTextureTransformIdx + 8u );
		m.normalMapTransform = m.normalMap == - 1 ? mat3( 1.0 ) : readTextureTransform( tex, firstTextureTransformIdx + 10u );
		m.clearcoatMapTransform = m.clearcoatMap == - 1 ? mat3( 1.0 ) : readTextureTransform( tex, firstTextureTransformIdx + 12u );
		m.clearcoatNormalMapTransform = m.clearcoatNormalMap == - 1 ? mat3( 1.0 ) : readTextureTransform( tex, firstTextureTransformIdx + 14u );
		m.clearcoatRoughnessMapTransform = m.clearcoatRoughnessMap == - 1 ? mat3( 1.0 ) : readTextureTransform( tex, firstTextureTransformIdx + 16u );
		m.sheenColorMapTransform = m.sheenColorMap == - 1 ? mat3( 1.0 ) : readTextureTransform( tex, firstTextureTransformIdx + 18u );
		m.sheenRoughnessMapTransform = m.sheenRoughnessMap == - 1 ? mat3( 1.0 ) : readTextureTransform( tex, firstTextureTransformIdx + 20u );
		m.iridescenceMapTransform = m.iridescenceMap == - 1 ? mat3( 1.0 ) : readTextureTransform( tex, firstTextureTransformIdx + 22u );
		m.iridescenceThicknessMapTransform = m.iridescenceThicknessMap == - 1 ? mat3( 1.0 ) : readTextureTransform( tex, firstTextureTransformIdx + 24u );
		m.specularColorMapTransform = m.specularColorMap == - 1 ? mat3( 1.0 ) : readTextureTransform( tex, firstTextureTransformIdx + 26u );
		m.specularIntensityMapTransform = m.specularIntensityMap == - 1 ? mat3( 1.0 ) : readTextureTransform( tex, firstTextureTransformIdx + 28u );

		return m;

	}

`;
// ../../node_modules/three-gpu-pathtracer/src/shader/structs/surface_record_struct.glsl.js
var surface_record_struct = `

	struct SurfaceRecord {

		// surface type
		bool volumeParticle;

		// geometry
		vec3 faceNormal;
		bool frontFace;
		vec3 normal;
		mat3 normalBasis;
		mat3 normalInvBasis;

		// cached properties
		float eta;
		float f0;

		// material
		float roughness;
		float filteredRoughness;
		float metalness;
		vec3 color;
		vec3 emission;

		// transmission
		float ior;
		float transmission;
		bool thinFilm;
		vec3 attenuationColor;
		float attenuationDistance;

		// clearcoat
		vec3 clearcoatNormal;
		mat3 clearcoatBasis;
		mat3 clearcoatInvBasis;
		float clearcoat;
		float clearcoatRoughness;
		float filteredClearcoatRoughness;

		// sheen
		float sheen;
		vec3 sheenColor;
		float sheenRoughness;

		// iridescence
		float iridescence;
		float iridescenceIor;
		float iridescenceThickness;

		// specular
		vec3 specularColor;
		float specularIntensity;
	};

	struct ScatterRecord {
		float specularPdf;
		float pdf;
		vec3 direction;
		vec3 color;
	};

`;
// ../../node_modules/three-gpu-pathtracer/src/shader/sampling/equirect_sampling_functions.glsl.js
var equirect_functions = `

	// samples the the given environment map in the given direction
	vec3 sampleEquirectColor( sampler2D envMap, vec3 direction ) {

		return texture2D( envMap, equirectDirectionToUv( direction ) ).rgb;

	}

	// gets the pdf of the given direction to sample
	float equirectDirectionPdf( vec3 direction ) {

		vec2 uv = equirectDirectionToUv( direction );
		float theta = uv.y * PI;
		float sinTheta = sin( theta );
		if ( sinTheta == 0.0 ) {

			return 0.0;

		}

		return 1.0 / ( 2.0 * PI * PI * sinTheta );

	}

	// samples the color given env map with CDF and returns the pdf of the direction
	float sampleEquirect( vec3 direction, inout vec3 color ) {

		float totalSum = envMapInfo.totalSum;
		if ( totalSum == 0.0 ) {

			color = vec3( 0.0 );
			return 1.0;

		}

		vec2 uv = equirectDirectionToUv( direction );
		color = texture2D( envMapInfo.map, uv ).rgb;

		float lum = luminance( color );
		ivec2 resolution = textureSize( envMapInfo.map, 0 );
		float pdf = lum / totalSum;

		return float( resolution.x * resolution.y ) * pdf * equirectDirectionPdf( direction );

	}

	// samples a direction of the envmap with color and retrieves pdf
	float sampleEquirectProbability( vec2 r, inout vec3 color, inout vec3 direction ) {

		// sample env map cdf
		float v = texture2D( envMapInfo.marginalWeights, vec2( r.x, 0.0 ) ).x;
		float u = texture2D( envMapInfo.conditionalWeights, vec2( r.y, v ) ).x;
		vec2 uv = vec2( u, v );

		vec3 derivedDirection = equirectUvToDirection( uv );
		direction = derivedDirection;
		color = texture2D( envMapInfo.map, uv ).rgb;

		float totalSum = envMapInfo.totalSum;
		float lum = luminance( color );
		ivec2 resolution = textureSize( envMapInfo.map, 0 );
		float pdf = lum / totalSum;

		return float( resolution.x * resolution.y ) * pdf * equirectDirectionPdf( direction );

	}
`;
// ../../node_modules/three-gpu-pathtracer/src/shader/sampling/light_sampling_functions.glsl.js
var light_sampling_functions = `

	float getSpotAttenuation( const in float coneCosine, const in float penumbraCosine, const in float angleCosine ) {

		return smoothstep( coneCosine, penumbraCosine, angleCosine );

	}

	float getDistanceAttenuation( const in float lightDistance, const in float cutoffDistance, const in float decayExponent ) {

		// based upon Frostbite 3 Moving to Physically-based Rendering
		// page 32, equation 26: E[window1]
		// https://seblagarde.files.wordpress.com/2015/07/course_notes_moving_frostbite_to_pbr_v32.pdf
		float distanceFalloff = 1.0 / max( pow( lightDistance, decayExponent ), EPSILON );

		if ( cutoffDistance > 0.0 ) {

			distanceFalloff *= pow2( saturate( 1.0 - pow4( lightDistance / cutoffDistance ) ) );

		}

		return distanceFalloff;

	}

	float getPhotometricAttenuation( sampler2DArray iesProfiles, int iesProfile, vec3 posToLight, vec3 lightDir, vec3 u, vec3 v ) {

		float cosTheta = dot( posToLight, lightDir );
		float angle = acos( cosTheta ) / PI;

		return texture2D( iesProfiles, vec3( angle, 0.0, iesProfile ) ).r;

	}

	${projectionGLSL}
    uniform mat4 pupil[8];
    uniform vec4 cutoff[8];
    float pupilTransmission(uint i,vec3 p){
        if(i>=8u)return 1.;
        return beamMask((pupil[i]*vec4(p,1.)).xyz,cutoff[i]);
    }
    struct LightRecord {

		float dist;
		vec3 direction;
		float pdf;
		vec3 emission;
		int type;

	};

	bool intersectLightAtIndex( sampler2D lights, vec3 rayOrigin, vec3 rayDirection, uint l, inout LightRecord lightRec ) {

		bool didHit = false;
		Light light = readLightInfo( lights, l );

		vec3 u = light.u;
		vec3 v = light.v;

		// check for backface
		vec3 normal = normalize( cross( u, v ) );
		if ( dot( normal, rayDirection ) > 0.0 ) {

			u *= 1.0 / dot( u, u );
			v *= 1.0 / dot( v, v );

			float dist;

			// MIS / light intersection is not supported for punctual lights.
			if(
				( light.type == RECT_AREA_LIGHT_TYPE && intersectsRectangle( light.position, normal, u, v, rayOrigin, rayDirection, dist ) ) ||
				( light.type == CIRC_AREA_LIGHT_TYPE && intersectsCircle( light.position, normal, u, v, rayOrigin, rayDirection, dist ) )
			) {

				float cosTheta = dot( rayDirection, normal );
				didHit = true;
				lightRec.dist = dist;
				lightRec.pdf = ( dist * dist ) / ( light.area * cosTheta );
				lightRec.emission = light.color * light.intensity * pupilTransmission(l,rayOrigin);
				lightRec.direction = rayDirection;
				lightRec.type = light.type;

			}

		}

		return didHit;

	}

	LightRecord randomAreaLightSample( Light light, vec3 rayOrigin, vec2 ruv ) {

		vec3 randomPos;
		if( light.type == RECT_AREA_LIGHT_TYPE ) {

			// rectangular area light
			randomPos = light.position + light.u * ( ruv.x - 0.5 ) + light.v * ( ruv.y - 0.5 );

		} else if( light.type == CIRC_AREA_LIGHT_TYPE ) {

			// circular area light
			float r = 0.5 * sqrt( ruv.x );
			float theta = ruv.y * 2.0 * PI;
			float x = r * cos( theta );
			float y = r * sin( theta );

			randomPos = light.position + light.u * x + light.v * y;

		}

		vec3 toLight = randomPos - rayOrigin;
		float lightDistSq = dot( toLight, toLight );
		float dist = sqrt( lightDistSq );
		vec3 direction = toLight / dist;
		vec3 lightNormal = normalize( cross( light.u, light.v ) );

		LightRecord lightRec;
		lightRec.type = light.type;
		lightRec.emission = light.color * light.intensity;
		lightRec.dist = dist;
		lightRec.direction = direction;

		// TODO: the denominator is potentially zero
		lightRec.pdf = lightDistSq / ( light.area * dot( direction, lightNormal ) );

		return lightRec;

	}

	LightRecord randomSpotLightSample( Light light, sampler2DArray iesProfiles, vec3 rayOrigin, vec2 ruv ) {

		float radius = light.radius * sqrt( ruv.x );
		float theta = ruv.y * 2.0 * PI;
		float x = radius * cos( theta );
		float y = radius * sin( theta );

		vec3 u = light.u;
		vec3 v = light.v;
		vec3 normal = normalize( cross( u, v ) );

		float angle = acos( light.coneCos );
		float angleTan = tan( angle );
		float startDistance = light.radius / max( angleTan, EPSILON );

		vec3 randomPos = light.position - normal * startDistance + u * x + v * y;
		vec3 toLight = randomPos - rayOrigin;
		float lightDistSq = dot( toLight, toLight );
		float dist = sqrt( lightDistSq );

		vec3 direction = toLight / max( dist, EPSILON );
		float cosTheta = dot( direction, normal );

		float spotAttenuation = light.iesProfile != - 1 ?
			getPhotometricAttenuation( iesProfiles, light.iesProfile, direction, normal, u, v ) :
			getSpotAttenuation( light.coneCos, light.penumbraCos, cosTheta );

		float distanceAttenuation = getDistanceAttenuation( dist, light.distance, light.decay );
		LightRecord lightRec;
		lightRec.type = light.type;
		lightRec.dist = dist;
		lightRec.direction = direction;
		lightRec.emission = light.color * light.intensity * distanceAttenuation * spotAttenuation;
		lightRec.pdf = 1.0;

		return lightRec;

	}

	LightRecord randomLightSample( sampler2D lights, sampler2DArray iesProfiles, uint lightCount, vec3 rayOrigin, vec3 ruv ) {

		LightRecord result;

		// pick a random light
		uint l = uint( ruv.x * float( lightCount ) );
		Light light = readLightInfo( lights, l );

		if ( light.type == SPOT_LIGHT_TYPE ) {

			result = randomSpotLightSample( light, iesProfiles, rayOrigin, ruv.yz );

		} else if ( light.type == POINT_LIGHT_TYPE ) {

			vec3 lightRay = light.u - rayOrigin;
			float lightDist = length( lightRay );
			float cutoffDistance = light.distance;
			float distanceFalloff = 1.0 / max( pow( lightDist, light.decay ), 0.01 );
			if ( cutoffDistance > 0.0 ) {

				distanceFalloff *= pow2( saturate( 1.0 - pow4( lightDist / cutoffDistance ) ) );

			}

			LightRecord rec;
			rec.direction = normalize( lightRay );
			rec.dist = length( lightRay );
			rec.pdf = 1.0;
			rec.emission = light.color * light.intensity * distanceFalloff;
			rec.type = light.type;
			result = rec;

		} else if ( light.type == DIR_LIGHT_TYPE ) {

			LightRecord rec;
			rec.dist = 1e10;
			rec.direction = light.u;
			rec.pdf = 1.0;
			rec.emission = light.color * light.intensity;
			rec.type = light.type;

			result = rec;

		} else {

			// sample the light
			result = randomAreaLightSample( light, rayOrigin, ruv.yz );
            result.emission *= pupilTransmission(l,rayOrigin);

		}

		return result;

	}

`;
// ../../node_modules/three-gpu-pathtracer/src/shader/sampling/shape_sampling_functions.glsl.js
var shape_sampling_functions = `

	vec3 sampleHemisphere( vec3 n, vec2 uv ) {

		// https://www.rorydriscoll.com/2009/01/07/better-sampling/
		// https://graphics.pixar.com/library/OrthonormalB/paper.pdf
		float sign = n.z == 0.0 ? 1.0 : sign( n.z );
		float a = - 1.0 / ( sign + n.z );
		float b = n.x * n.y * a;
		vec3 b1 = vec3( 1.0 + sign * n.x * n.x * a, sign * b, - sign * n.x );
		vec3 b2 = vec3( b, sign + n.y * n.y * a, - n.y );

		float r = sqrt( uv.x );
		float theta = 2.0 * PI * uv.y;
		float x = r * cos( theta );
		float y = r * sin( theta );
		return x * b1 + y * b2 + sqrt( 1.0 - uv.x ) * n;

	}

	vec2 sampleTriangle( vec2 a, vec2 b, vec2 c, vec2 r ) {

		// get the edges of the triangle and the diagonal across the
		// center of the parallelogram
		vec2 e1 = a - b;
		vec2 e2 = c - b;
		vec2 diag = normalize( e1 + e2 );

		// pick the point in the parallelogram
		if ( r.x + r.y > 1.0 ) {

			r = vec2( 1.0 ) - r;

		}

		return e1 * r.x + e2 * r.y;

	}

	vec2 sampleCircle( vec2 uv ) {

		float angle = 2.0 * PI * uv.x;
		float radius = sqrt( uv.y );
		return vec2( cos( angle ), sin( angle ) ) * radius;

	}

	vec3 sampleSphere( vec2 uv ) {

		float u = ( uv.x - 0.5 ) * 2.0;
		float t = uv.y * PI * 2.0;
		float f = sqrt( 1.0 - u * u );

		return vec3( f * cos( t ), f * sin( t ), u );

	}

	vec2 sampleRegularPolygon( int sides, vec3 uvw ) {

		sides = max( sides, 3 );

		vec3 r = uvw;
		float anglePerSegment = 2.0 * PI / float( sides );
		float segment = floor( float( sides ) * r.x );

		float angle1 = anglePerSegment * segment;
		float angle2 = angle1 + anglePerSegment;
		vec2 a = vec2( sin( angle1 ), cos( angle1 ) );
		vec2 b = vec2( 0.0, 0.0 );
		vec2 c = vec2( sin( angle2 ), cos( angle2 ) );

		return sampleTriangle( a, b, c, r.yz );

	}

	// samples an aperture shape with the given number of sides. 0 means circle
	vec2 sampleAperture( int blades, vec3 uvw ) {

		return blades == 0 ?
			sampleCircle( uvw.xy ) :
			sampleRegularPolygon( blades, uvw );

	}


`;
// ../../node_modules/three-gpu-pathtracer/src/shader/common/fresnel_functions.glsl.js
var fresnel_functions = `

	bool totalInternalReflection( float cosTheta, float eta ) {

		float sinTheta = sqrt( 1.0 - cosTheta * cosTheta );
		return eta * sinTheta > 1.0;

	}

	// https://google.github.io/filament/Filament.md.html#materialsystem/diffusebrdf
	float schlickFresnel( float cosine, float f0 ) {

		return f0 + ( 1.0 - f0 ) * pow( 1.0 - cosine, 5.0 );

	}

	vec3 schlickFresnel( float cosine, vec3 f0 ) {

		return f0 + ( 1.0 - f0 ) * pow( 1.0 - cosine, 5.0 );

	}

	vec3 schlickFresnel( float cosine, vec3 f0, vec3 f90 ) {

		return f0 + ( f90 - f0 ) * pow( 1.0 - cosine, 5.0 );

	}

	float dielectricFresnel( float cosThetaI, float eta ) {

		// https://schuttejoe.github.io/post/disneybsdf/
		float ni = eta;
		float nt = 1.0;

		// Check for total internal reflection
		float sinThetaISq = 1.0f - cosThetaI * cosThetaI;
		float sinThetaTSq = eta * eta * sinThetaISq;
		if( sinThetaTSq >= 1.0 ) {

			return 1.0;

		}

		float sinThetaT = sqrt( sinThetaTSq );

		float cosThetaT = sqrt( max( 0.0, 1.0f - sinThetaT * sinThetaT ) );
		float rParallel = ( ( nt * cosThetaI ) - ( ni * cosThetaT ) ) / ( ( nt * cosThetaI ) + ( ni * cosThetaT ) );
		float rPerpendicular = ( ( ni * cosThetaI ) - ( nt * cosThetaT ) ) / ( ( ni * cosThetaI ) + ( nt * cosThetaT ) );
		return ( rParallel * rParallel + rPerpendicular * rPerpendicular ) / 2.0;

	}

	// https://raytracing.github.io/books/RayTracingInOneWeekend.html#dielectrics/schlickapproximation
	float iorRatioToF0( float eta ) {

		return pow( ( 1.0 - eta ) / ( 1.0 + eta ), 2.0 );

	}

	vec3 evaluateFresnel( float cosTheta, float eta, vec3 f0, vec3 f90 ) {

		if ( totalInternalReflection( cosTheta, eta ) ) {

			return f90;

		}

		return schlickFresnel( cosTheta, f0, f90 );

	}

	// TODO: disney fresnel was removed and replaced with this fresnel function to better align with
	// the glTF but is causing blown out pixels. Should be revisited
	// float evaluateFresnelWeight( float cosTheta, float eta, float f0 ) {

	// 	if ( totalInternalReflection( cosTheta, eta ) ) {

	// 		return 1.0;

	// 	}

	// 	return schlickFresnel( cosTheta, f0 );

	// }

	// https://schuttejoe.github.io/post/disneybsdf/
	float disneyFresnel( vec3 wo, vec3 wi, vec3 wh, float f0, float eta, float metalness ) {

		float dotHV = dot( wo, wh );
		if ( totalInternalReflection( dotHV, eta ) ) {

			return 1.0;

		}

		float dotHL = dot( wi, wh );
		float dielectricFresnel = dielectricFresnel( abs( dotHV ), eta );
		float metallicFresnel = schlickFresnel( dotHL, f0 );

		return mix( dielectricFresnel, metallicFresnel, metalness );

	}

`;
// ../../node_modules/three-gpu-pathtracer/src/shader/common/math_functions.glsl.js
var math_functions = `

	// Fast arccos approximation used to remove banding artifacts caused by numerical errors in acos.
	// This is a cubic Lagrange interpolating polynomial for x = [-1, -1/2, 0, 1/2, 1].
	// For more information see: https://github.com/gkjohnson/three-gpu-pathtracer/pull/171#issuecomment-1152275248
	float acosApprox( float x ) {

		x = clamp( x, -1.0, 1.0 );
		return ( - 0.69813170079773212 * x * x - 0.87266462599716477 ) * x + 1.5707963267948966;

	}

	// An acos with input values bound to the range [-1, 1].
	float acosSafe( float x ) {

		return acos( clamp( x, -1.0, 1.0 ) );

	}

	float saturateCos( float val ) {

		return clamp( val, 0.001, 1.0 );

	}

	float square( float t ) {

		return t * t;

	}

	vec2 square( vec2 t ) {

		return t * t;

	}

	vec3 square( vec3 t ) {

		return t * t;

	}

	vec4 square( vec4 t ) {

		return t * t;

	}

	vec2 rotateVector( vec2 v, float t ) {

		float ac = cos( t );
		float as = sin( t );
		return vec2(
			v.x * ac - v.y * as,
			v.x * as + v.y * ac
		);

	}

	// forms a basis with the normal vector as Z
	mat3 getBasisFromNormal( vec3 normal ) {

		vec3 other;
		if ( abs( normal.x ) > 0.5 ) {

			other = vec3( 0.0, 1.0, 0.0 );

		} else {

			other = vec3( 1.0, 0.0, 0.0 );

		}

		vec3 ortho = normalize( cross( normal, other ) );
		vec3 ortho2 = normalize( cross( normal, ortho ) );
		return mat3( ortho2, ortho, normal );

	}

`;
// ../../node_modules/three-gpu-pathtracer/src/shader/common/shape_intersection_functions.glsl.js
var shape_intersection_functions = `

	// Finds the point where the ray intersects the plane defined by u and v and checks if this point
	// falls in the bounds of the rectangle on that same plane.
	// Plane intersection: https://lousodrome.net/blog/light/2020/07/03/intersection-of-a-ray-and-a-plane/
	bool intersectsRectangle( vec3 center, vec3 normal, vec3 u, vec3 v, vec3 rayOrigin, vec3 rayDirection, inout float dist ) {

		float t = dot( center - rayOrigin, normal ) / dot( rayDirection, normal );

		if ( t > EPSILON ) {

			vec3 p = rayOrigin + rayDirection * t;
			vec3 vi = p - center;

			// check if p falls inside the rectangle
			float a1 = dot( u, vi );
			if ( abs( a1 ) <= 0.5 ) {

				float a2 = dot( v, vi );
				if ( abs( a2 ) <= 0.5 ) {

					dist = t;
					return true;

				}

			}

		}

		return false;

	}

	// Finds the point where the ray intersects the plane defined by u and v and checks if this point
	// falls in the bounds of the circle on that same plane. See above URL for a description of the plane intersection algorithm.
	bool intersectsCircle( vec3 position, vec3 normal, vec3 u, vec3 v, vec3 rayOrigin, vec3 rayDirection, inout float dist ) {

		float t = dot( position - rayOrigin, normal ) / dot( rayDirection, normal );

		if ( t > EPSILON ) {

			vec3 hit = rayOrigin + rayDirection * t;
			vec3 vi = hit - position;

			float a1 = dot( u, vi );
			float a2 = dot( v, vi );

			if( length( vec2( a1, a2 ) ) <= 0.5 ) {

				dist = t;
				return true;

			}

		}

		return false;

	}

`;
// ../../node_modules/three-gpu-pathtracer/src/shader/common/texture_sample_functions.glsl.js
var texture_sample_functions = `

	// add texel fetch functions for texture arrays
	vec4 texelFetch1D( sampler2DArray tex, int layer, uint index ) {

		uint width = uint( textureSize( tex, 0 ).x );
		uvec2 uv;
		uv.x = index % width;
		uv.y = index / width;

		return texelFetch( tex, ivec3( uv, layer ), 0 );

	}

	vec4 textureSampleBarycoord( sampler2DArray tex, int layer, vec3 barycoord, uvec3 faceIndices ) {

		return
			barycoord.x * texelFetch1D( tex, layer, faceIndices.x ) +
			barycoord.y * texelFetch1D( tex, layer, faceIndices.y ) +
			barycoord.z * texelFetch1D( tex, layer, faceIndices.z );

	}

`;
// ../../node_modules/three-gpu-pathtracer/src/shader/common/util_functions.glsl.js
var util_functions = `

	// TODO: possibly this should be renamed something related to material or path tracing logic

	#ifndef RAY_OFFSET
	#define RAY_OFFSET 1e-4
	#endif

	// adjust the hit point by the surface normal by a factor of some offset and the
	// maximum component-wise value of the current point to accommodate floating point
	// error as values increase.
	vec3 stepRayOrigin( vec3 rayOrigin, vec3 rayDirection, vec3 offset, float dist ) {

		vec3 point = rayOrigin + rayDirection * dist;
		vec3 absPoint = abs( point );
		float maxPoint = max( absPoint.x, max( absPoint.y, absPoint.z ) );
		return point + offset * ( maxPoint + 1.0 ) * RAY_OFFSET;

	}

	// https://github.com/KhronosGroup/glTF/blob/main/extensions/2.0/Khronos/KHR_materials_volume/README.md#attenuation
	vec3 transmissionAttenuation( float dist, vec3 attColor, float attDist ) {

		vec3 ot = - log( attColor ) / attDist;
		return exp( - ot * dist );

	}

	vec3 getHalfVector( vec3 wi, vec3 wo, float eta ) {

		// get the half vector - assuming if the light incident vector is on the other side
		// of the that it's transmissive.
		vec3 h;
		if ( wi.z > 0.0 ) {

			h = normalize( wi + wo );

		} else {

			// Scale by the ior ratio to retrieve the appropriate half vector
			// From Section 2.2 on computing the transmission half vector:
			// https://blog.selfshadow.com/publications/s2015-shading-course/burley/s2015_pbs_disney_bsdf_notes.pdf
			h = normalize( wi + wo * eta );

		}

		h *= sign( h.z );
		return h;

	}

	vec3 getHalfVector( vec3 a, vec3 b ) {

		return normalize( a + b );

	}

	// The discrepancy between interpolated surface normal and geometry normal can cause issues when a ray
	// is cast that is on the top side of the geometry normal plane but below the surface normal plane. If
	// we find a ray like that we ignore it to avoid artifacts.
	// This function returns if the direction is on the same side of both planes.
	bool isDirectionValid( vec3 direction, vec3 surfaceNormal, vec3 geometryNormal ) {

		bool aboveSurfaceNormal = dot( direction, surfaceNormal ) > 0.0;
		bool aboveGeometryNormal = dot( direction, geometryNormal ) > 0.0;
		return aboveSurfaceNormal == aboveGeometryNormal;

	}

	// ray sampling x and z are swapped to align with expected background view
	vec2 equirectDirectionToUv( vec3 direction ) {

		// from Spherical.setFromCartesianCoords
		vec2 uv = vec2( atan( direction.z, direction.x ), acos( direction.y ) );
		uv /= vec2( 2.0 * PI, PI );

		// apply adjustments to get values in range [0, 1] and y right side up
		uv.x += 0.5;
		uv.y = 1.0 - uv.y;
		return uv;

	}

	vec3 equirectUvToDirection( vec2 uv ) {

		// undo above adjustments
		uv.x -= 0.5;
		uv.y = 1.0 - uv.y;

		// from Vector3.setFromSphericalCoords
		float theta = uv.x * 2.0 * PI;
		float phi = uv.y * PI;

		float sinPhi = sin( phi );

		return vec3( sinPhi * cos( theta ), cos( phi ), sinPhi * sin( theta ) );

	}

	// power heuristic for multiple importance sampling
	float misHeuristic( float a, float b ) {

		float aa = a * a;
		float bb = b * b;
		return aa / ( aa + bb );

	}

	// tentFilter from Peter Shirley's 'Realistic Ray Tracing (2nd Edition)' book, pg. 60
	// erichlof/THREE.js-PathTracing-Renderer/
	float tentFilter( float x ) {

		return x < 0.5 ? sqrt( 2.0 * x ) - 1.0 : 1.0 - sqrt( 2.0 - ( 2.0 * x ) );

	}
`;
// ../../node_modules/three-gpu-pathtracer/src/shader/rand/pcg.glsl.js
var pcg_functions = `

	// https://www.shadertoy.com/view/wltcRS
	uvec4 WHITE_NOISE_SEED;

	void rng_initialize( vec2 p, int frame ) {

		// white noise seed
		WHITE_NOISE_SEED = uvec4( p, uint( frame ), uint( p.x ) + uint( p.y ) );

	}

	// https://www.pcg-random.org/
	void pcg4d( inout uvec4 v ) {

		v = v * 1664525u + 1013904223u;
		v.x += v.y * v.w;
		v.y += v.z * v.x;
		v.z += v.x * v.y;
		v.w += v.y * v.z;
		v = v ^ ( v >> 16u );
		v.x += v.y*v.w;
		v.y += v.z*v.x;
		v.z += v.x*v.y;
		v.w += v.y*v.z;

	}

	// returns [ 0, 1 ]
	float pcgRand() {

		pcg4d( WHITE_NOISE_SEED );
		return float( WHITE_NOISE_SEED.x ) / float( 0xffffffffu );

	}

	vec2 pcgRand2() {

		pcg4d( WHITE_NOISE_SEED );
		return vec2( WHITE_NOISE_SEED.xy ) / float(0xffffffffu);

	}

	vec3 pcgRand3() {

		pcg4d( WHITE_NOISE_SEED );
		return vec3( WHITE_NOISE_SEED.xyz ) / float( 0xffffffffu );

	}

	vec4 pcgRand4() {

		pcg4d( WHITE_NOISE_SEED );
		return vec4( WHITE_NOISE_SEED ) / float( 0xffffffffu );

	}
`;
// ../../node_modules/three-gpu-pathtracer/src/shader/rand/stratified.glsl.js
var stratified_functions = `

	uniform sampler2D stratifiedTexture;
	uniform sampler2D stratifiedOffsetTexture;

	uint sobolPixelIndex = 0u;
	uint sobolPathIndex = 0u;
	uint sobolBounceIndex = 0u;
	vec4 pixelSeed = vec4( 0 );

	vec4 rand4( int v ) {

		ivec2 uv = ivec2( v, sobolBounceIndex );
		vec4 stratifiedSample = texelFetch( stratifiedTexture, uv, 0 );
		return fract( stratifiedSample + pixelSeed.r ); // blue noise + stratified samples

	}

	vec3 rand3( int v ) {

		return rand4( v ).xyz;

	}

	vec2 rand2( int v ) {

		return rand4( v ).xy;

	}

	float rand( int v ) {

		return rand4( v ).x;

	}

	void rng_initialize( vec2 screenCoord, int frame ) {

		// tile the small noise texture across the entire screen
		ivec2 noiseSize = ivec2( textureSize( stratifiedOffsetTexture, 0 ) );
		ivec2 pixel = ivec2( screenCoord.xy ) % noiseSize;
		vec2 pixelWidth = 1.0 / vec2( noiseSize );
		vec2 uv = vec2( pixel ) * pixelWidth + pixelWidth * 0.5;

		// note that using "texelFetch" here seems to break Android for some reason
		pixelSeed = texture( stratifiedOffsetTexture, uv );

	}

`;
// ../../node_modules/three-gpu-pathtracer/src/shader/bsdf/bsdf_functions.glsl.js
var bsdf_functions = `

	// diffuse
	float diffuseEval( vec3 wo, vec3 wi, vec3 wh, SurfaceRecord surf, inout vec3 color ) {

		// https://schuttejoe.github.io/post/disneybsdf/
		float fl = schlickFresnel( wi.z, 0.0 );
		float fv = schlickFresnel( wo.z, 0.0 );

		float metalFactor = ( 1.0 - surf.metalness );
		float transFactor = ( 1.0 - surf.transmission );
		float rr = 0.5 + 2.0 * surf.roughness * fl * fl;
		float retro = rr * ( fl + fv + fl * fv * ( rr - 1.0f ) );
		float lambert = ( 1.0f - 0.5f * fl ) * ( 1.0f - 0.5f * fv );

		// TODO: subsurface approx?

		// float F = evaluateFresnelWeight( dot( wo, wh ), surf.eta, surf.f0 );
		float F = disneyFresnel( wo, wi, wh, surf.f0, surf.eta, surf.metalness );
		color = ( 1.0 - F ) * transFactor * metalFactor * wi.z * surf.color * ( retro + lambert ) / PI;

		return wi.z / PI;

	}

	vec3 diffuseDirection( vec3 wo, SurfaceRecord surf ) {

		vec3 lightDirection = sampleSphere( rand2( 11 ) );
		lightDirection.z += 1.0;
		lightDirection = normalize( lightDirection );

		return lightDirection;

	}

	// specular
	float specularEval( vec3 wo, vec3 wi, vec3 wh, SurfaceRecord surf, inout vec3 color ) {

		// if roughness is set to 0 then D === NaN which results in black pixels
		float metalness = surf.metalness;
		float roughness = surf.filteredRoughness;

		float eta = surf.eta;
		float f0 = surf.f0;

		vec3 f0Color = mix( f0 * surf.specularColor * surf.specularIntensity, surf.color, surf.metalness );
		vec3 f90Color = vec3( mix( surf.specularIntensity, 1.0, surf.metalness ) );
		vec3 F = evaluateFresnel( dot( wo, wh ), eta, f0Color, f90Color );

		vec3 iridescenceF = evalIridescence( 1.0, surf.iridescenceIor, dot( wi, wh ), surf.iridescenceThickness, f0Color );
		F = mix( F, iridescenceF,  surf.iridescence );

		// PDF
		// See 14.1.1 Microfacet BxDFs in https://www.pbr-book.org/
		float incidentTheta = acos( wo.z );
		float G = ggxShadowMaskG2( wi, wo, roughness );
		float D = ggxDistribution( wh, roughness );
		float G1 = ggxShadowMaskG1( incidentTheta, roughness );
		float ggxPdf = D * G1 * max( 0.0, abs( dot( wo, wh ) ) ) / abs ( wo.z );

		color = wi.z * F * G * D / ( 4.0 * abs( wi.z * wo.z ) );
		return ggxPdf / ( 4.0 * dot( wo, wh ) );

	}

	vec3 specularDirection( vec3 wo, SurfaceRecord surf ) {

		// sample ggx vndf distribution which gives a new normal
		float roughness = surf.filteredRoughness;
		vec3 halfVector = ggxDirection(
			wo,
			vec2( roughness ),
			rand2( 12 )
		);

		// apply to new ray by reflecting off the new normal
		return - reflect( wo, halfVector );

	}


	// transmission
	/*
	float transmissionEval( vec3 wo, vec3 wi, vec3 wh, SurfaceRecord surf, inout vec3 color ) {

		// See section 4.2 in https://www.cs.cornell.edu/~srm/publications/EGSR07-btdf.pdf

		float filteredRoughness = surf.filteredRoughness;
		float eta = surf.eta;
		bool frontFace = surf.frontFace;
		bool thinFilm = surf.thinFilm;

		color = surf.transmission * surf.color;

		float denom = pow( eta * dot( wi, wh ) + dot( wo, wh ), 2.0 );
		return ggxPDF( wo, wh, filteredRoughness ) / denom;

	}

	vec3 transmissionDirection( vec3 wo, SurfaceRecord surf ) {

		float filteredRoughness = surf.filteredRoughness;
		float eta = surf.eta;
		bool frontFace = surf.frontFace;

		// sample ggx vndf distribution which gives a new normal
		vec3 halfVector = ggxDirection(
			wo,
			vec2( filteredRoughness ),
			rand2( 13 )
		);

		vec3 lightDirection = refract( normalize( - wo ), halfVector, eta );
		if ( surf.thinFilm ) {

			lightDirection = - refract( normalize( - lightDirection ), - vec3( 0.0, 0.0, 1.0 ), 1.0 / eta );

		}

		return normalize( lightDirection );

	}
	*/

	// TODO: This is just using a basic cosine-weighted specular distribution with an
	// incorrect PDF value at the moment. Update it to correctly use a GGX distribution
	float transmissionEval( vec3 wo, vec3 wi, vec3 wh, SurfaceRecord surf, inout vec3 color ) {

		color = surf.transmission * surf.color;

		// PDF
		// float F = evaluateFresnelWeight( dot( wo, wh ), surf.eta, surf.f0 );
		// float F = disneyFresnel( wo, wi, wh, surf.f0, surf.eta, surf.metalness );
		// if ( F >= 1.0 ) {

		// 	return 0.0;

		// }

		// return 1.0 / ( 1.0 - F );

		// reverted to previous to transmission. The above was causing black pixels
		float eta = surf.eta;
		float f0 = surf.f0;
		float cosTheta = min( wo.z, 1.0 );
		float sinTheta = sqrt( 1.0 - cosTheta * cosTheta );
		float reflectance = schlickFresnel( cosTheta, f0 );
		bool cannotRefract = eta * sinTheta > 1.0;
		if ( cannotRefract ) {

			return 0.0;

		}

		return 1.0 / ( 1.0 - reflectance );

	}

	vec3 transmissionDirection( vec3 wo, SurfaceRecord surf ) {

		float roughness = surf.filteredRoughness;
		float eta = surf.eta;
		vec3 halfVector = normalize( vec3( 0.0, 0.0, 1.0 ) + sampleSphere( rand2( 13 ) ) * roughness );
		vec3 lightDirection = refract( normalize( - wo ), halfVector, eta );

		if ( surf.thinFilm ) {

			lightDirection = - refract( normalize( - lightDirection ), - vec3( 0.0, 0.0, 1.0 ), 1.0 / eta );

		}
		return normalize( lightDirection );

	}

	// clearcoat
	float clearcoatEval( vec3 wo, vec3 wi, vec3 wh, SurfaceRecord surf, inout vec3 color ) {

		float ior = 1.5;
		float f0 = iorRatioToF0( ior );
		bool frontFace = surf.frontFace;
		float roughness = surf.filteredClearcoatRoughness;

		float eta = frontFace ? 1.0 / ior : ior;
		float G = ggxShadowMaskG2( wi, wo, roughness );
		float D = ggxDistribution( wh, roughness );
		float F = schlickFresnel( dot( wi, wh ), f0 );

		float fClearcoat = F * D * G / ( 4.0 * abs( wi.z * wo.z ) );
		color = color * ( 1.0 - surf.clearcoat * F ) + fClearcoat * surf.clearcoat * wi.z;

		// PDF
		// See equation (27) in http://jcgt.org/published/0003/02/03/
		return ggxPDF( wo, wh, roughness ) / ( 4.0 * dot( wi, wh ) );

	}

	vec3 clearcoatDirection( vec3 wo, SurfaceRecord surf ) {

		// sample ggx vndf distribution which gives a new normal
		float roughness = surf.filteredClearcoatRoughness;
		vec3 halfVector = ggxDirection(
			wo,
			vec2( roughness ),
			rand2( 14 )
		);

		// apply to new ray by reflecting off the new normal
		return - reflect( wo, halfVector );

	}

	// sheen
	vec3 sheenColor( vec3 wo, vec3 wi, vec3 wh, SurfaceRecord surf ) {

		float cosThetaO = saturateCos( wo.z );
		float cosThetaI = saturateCos( wi.z );
		float cosThetaH = wh.z;

		float D = velvetD( cosThetaH, surf.sheenRoughness );
		float G = velvetG( cosThetaO, cosThetaI, surf.sheenRoughness );

		// See equation (1) in http://www.aconty.com/pdf/s2017_pbs_imageworks_sheen.pdf
		vec3 color = surf.sheenColor;
		color *= D * G / ( 4.0 * abs( cosThetaO * cosThetaI ) );
		color *= wi.z;

		return color;

	}

	// bsdf
	void getLobeWeights(
		vec3 wo, vec3 wi, vec3 wh, vec3 clearcoatWo, SurfaceRecord surf,
		inout float diffuseWeight, inout float specularWeight, inout float transmissionWeight, inout float clearcoatWeight
	) {

		float metalness = surf.metalness;
		float transmission = surf.transmission;
		// float fEstimate = evaluateFresnelWeight( dot( wo, wh ), surf.eta, surf.f0 );
		float fEstimate = disneyFresnel( wo, wi, wh, surf.f0, surf.eta, surf.metalness );

		float transSpecularProb = mix( max( 0.25, fEstimate ), 1.0, metalness );
		float diffSpecularProb = 0.5 + 0.5 * metalness;

		diffuseWeight = ( 1.0 - transmission ) * ( 1.0 - diffSpecularProb );
		specularWeight = transmission * transSpecularProb + ( 1.0 - transmission ) * diffSpecularProb;
		transmissionWeight = transmission * ( 1.0 - transSpecularProb );
		clearcoatWeight = surf.clearcoat * schlickFresnel( clearcoatWo.z, 0.04 );

		float totalWeight = diffuseWeight + specularWeight + transmissionWeight + clearcoatWeight;
		diffuseWeight /= totalWeight;
		specularWeight /= totalWeight;
		transmissionWeight /= totalWeight;
		clearcoatWeight /= totalWeight;
	}

	float bsdfEval(
		vec3 wo, vec3 clearcoatWo, vec3 wi, vec3 clearcoatWi, SurfaceRecord surf,
		float diffuseWeight, float specularWeight, float transmissionWeight, float clearcoatWeight, inout float specularPdf, inout vec3 color
	) {

		float metalness = surf.metalness;
		float transmission = surf.transmission;

		float spdf = 0.0;
		float dpdf = 0.0;
		float tpdf = 0.0;
		float cpdf = 0.0;
		color = vec3( 0.0 );

		vec3 halfVector = getHalfVector( wi, wo, surf.eta );

		// diffuse
		if ( diffuseWeight > 0.0 && wi.z > 0.0 ) {

			dpdf = diffuseEval( wo, wi, halfVector, surf, color );
			color *= 1.0 - surf.transmission;

		}

		// ggx specular
		if ( specularWeight > 0.0 && wi.z > 0.0 ) {

			vec3 outColor;
			spdf = specularEval( wo, wi, getHalfVector( wi, wo ), surf, outColor );
			color += outColor;

		}

		// transmission
		if ( transmissionWeight > 0.0 && wi.z < 0.0 ) {

			tpdf = transmissionEval( wo, wi, halfVector, surf, color );

		}

		// sheen
		color *= mix( 1.0, sheenAlbedoScaling( wo, wi, surf ), surf.sheen );
		color += sheenColor( wo, wi, halfVector, surf ) * surf.sheen;

		// clearcoat
		if ( clearcoatWi.z >= 0.0 && clearcoatWeight > 0.0 ) {

			vec3 clearcoatHalfVector = getHalfVector( clearcoatWo, clearcoatWi );
			// Keep the base color in the calling scope. The inout helper produced
            // black coated metal on the test device even at moderate roughness.
            float cr = surf.filteredClearcoatRoughness;
            float Gc = ggxShadowMaskG2( clearcoatWi, clearcoatWo, cr );
            float Dc = ggxDistribution( clearcoatHalfVector, cr );
            float Fc = schlickFresnel( dot( clearcoatWi, clearcoatHalfVector ), 0.04 );
            color = color * ( 1.0 - surf.clearcoat * Fc ) + Fc * Dc * Gc * surf.clearcoat / max( 4.0 * abs( clearcoatWo.z ), 1.e-6 );
            cpdf = ggxPDF( clearcoatWo, clearcoatHalfVector, cr ) / max( 4.0 * dot( clearcoatWi, clearcoatHalfVector ), 1.e-6 );

		}

		float pdf =
			dpdf * diffuseWeight
			+ spdf * specularWeight
			+ tpdf * transmissionWeight
			+ cpdf * clearcoatWeight;

		// retrieve specular rays for the shadows flag
		specularPdf = spdf * specularWeight + cpdf * clearcoatWeight;

		return pdf;

	}

	float bsdfResult( vec3 worldWo, vec3 worldWi, SurfaceRecord surf, inout vec3 color ) {

		if ( surf.volumeParticle ) {

			color = surf.color / ( 4.0 * PI );
			return 1.0 / ( 4.0 * PI );

		}

		vec3 wo = normalize( surf.normalInvBasis * worldWo );
		vec3 wi = normalize( surf.normalInvBasis * worldWi );

		vec3 clearcoatWo = normalize( surf.clearcoatInvBasis * worldWo );
		vec3 clearcoatWi = normalize( surf.clearcoatInvBasis * worldWi );

		vec3 wh = getHalfVector( wo, wi, surf.eta );
		float diffuseWeight;
		float specularWeight;
		float transmissionWeight;
		float clearcoatWeight;
		getLobeWeights( wo, wi, wh, clearcoatWo, surf, diffuseWeight, specularWeight, transmissionWeight, clearcoatWeight );

		float specularPdf;
		return bsdfEval( wo, clearcoatWo, wi, clearcoatWi, surf, diffuseWeight, specularWeight, transmissionWeight, clearcoatWeight, specularPdf, color );

	}

	ScatterRecord bsdfSample( vec3 worldWo, SurfaceRecord surf ) {

		if ( surf.volumeParticle ) {

			ScatterRecord sampleRec;
			sampleRec.specularPdf = 0.0;
			sampleRec.pdf = 1.0 / ( 4.0 * PI );
			sampleRec.direction = sampleSphere( rand2( 16 ) );
			sampleRec.color = surf.color / ( 4.0 * PI );
			return sampleRec;

		}

		vec3 wo = normalize( surf.normalInvBasis * worldWo );
		vec3 clearcoatWo = normalize( surf.clearcoatInvBasis * worldWo );
		mat3 normalBasis = surf.normalBasis;
		mat3 invBasis = surf.normalInvBasis;
		mat3 clearcoatNormalBasis = surf.clearcoatBasis;
		mat3 clearcoatInvBasis = surf.clearcoatInvBasis;

		float diffuseWeight;
		float specularWeight;
		float transmissionWeight;
		float clearcoatWeight;
		// using normal and basically-reflected ray since we don't have proper half vector here
		getLobeWeights( wo, wo, vec3( 0, 0, 1 ), clearcoatWo, surf, diffuseWeight, specularWeight, transmissionWeight, clearcoatWeight );

		float pdf[4];
		pdf[0] = diffuseWeight;
		pdf[1] = specularWeight;
		pdf[2] = transmissionWeight;
		pdf[3] = clearcoatWeight;

		float cdf[4];
		cdf[0] = pdf[0];
		cdf[1] = pdf[1] + cdf[0];
		cdf[2] = pdf[2] + cdf[1];
		cdf[3] = pdf[3] + cdf[2];

		if( cdf[3] != 0.0 ) {

			float invMaxCdf = 1.0 / cdf[3];
			cdf[0] *= invMaxCdf;
			cdf[1] *= invMaxCdf;
			cdf[2] *= invMaxCdf;
			cdf[3] *= invMaxCdf;

		} else {

			cdf[0] = 1.0;
			cdf[1] = 0.0;
			cdf[2] = 0.0;
			cdf[3] = 0.0;

		}

		vec3 wi;
		vec3 clearcoatWi;

		float r = rand( 15 );
		if ( r <= cdf[0] ) { // diffuse

			wi = diffuseDirection( wo, surf );
			clearcoatWi = normalize( clearcoatInvBasis * normalize( normalBasis * wi ) );

		} else if ( r <= cdf[1] ) { // specular

			wi = specularDirection( wo, surf );
			clearcoatWi = normalize( clearcoatInvBasis * normalize( normalBasis * wi ) );

		} else if ( r <= cdf[2] ) { // transmission / refraction

			wi = transmissionDirection( wo, surf );
			clearcoatWi = normalize( clearcoatInvBasis * normalize( normalBasis * wi ) );

		} else if ( r <= cdf[3] ) { // clearcoat

			clearcoatWi = clearcoatDirection( clearcoatWo, surf );
			wi = normalize( invBasis * normalize( clearcoatNormalBasis * clearcoatWi ) );

		}

		ScatterRecord result;
		result.pdf = bsdfEval( wo, clearcoatWo, wi, clearcoatWi, surf, diffuseWeight, specularWeight, transmissionWeight, clearcoatWeight, result.specularPdf, result.color );
		result.direction = normalize( surf.normalBasis * wi );

		return result;

	}

`;
// ../../node_modules/three-gpu-pathtracer/src/shader/bsdf/fog_functions.glsl.js
var fog_functions = `

	// returns the hit distance given the material density
	float intersectFogVolume( Material material, float u ) {

		// https://raytracing.github.io/books/RayTracingTheNextWeek.html#volumes/constantdensitymediums
		return material.opacity == 0.0 ? INFINITY : ( - 1.0 / material.opacity ) * log( u );

	}

	ScatterRecord sampleFogVolume( SurfaceRecord surf, vec2 uv ) {

		ScatterRecord sampleRec;
		sampleRec.specularPdf = 0.0;
		sampleRec.pdf = 1.0 / ( 2.0 * PI );
		sampleRec.direction = sampleSphere( uv );
		sampleRec.color = surf.color;
		return sampleRec;

	}

`;
// ../../node_modules/three-gpu-pathtracer/src/shader/bsdf/ggx_functions.glsl.js
var ggx_functions = `

	// The GGX functions provide sampling and distribution information for normals as output so
	// in order to get probability of scatter direction the half vector must be computed and provided.
	// [0] https://www.cs.cornell.edu/~srm/publications/EGSR07-btdf.pdf
	// [1] https://hal.archives-ouvertes.fr/hal-01509746/document
	// [2] http://jcgt.org/published/0007/04/01/
	// [4] http://jcgt.org/published/0003/02/03/

	// trowbridge-reitz === GGX === GTR

	vec3 ggxDirection( vec3 incidentDir, vec2 roughness, vec2 uv ) {

		// TODO: try GGXVNDF implementation from reference [2], here. Needs to update ggxDistribution
		// function below, as well

		// Implementation from reference [1]
		// stretch view
		vec3 V = normalize( vec3( roughness * incidentDir.xy, incidentDir.z ) );

		// orthonormal basis
		vec3 T1 = ( V.z < 0.9999 ) ? normalize( cross( V, vec3( 0.0, 0.0, 1.0 ) ) ) : vec3( 1.0, 0.0, 0.0 );
		vec3 T2 = cross( T1, V );

		// sample point with polar coordinates (r, phi)
		float a = 1.0 / ( 1.0 + V.z );
		float r = sqrt( uv.x );
		float phi = ( uv.y < a ) ? uv.y / a * PI : PI + ( uv.y - a ) / ( 1.0 - a ) * PI;
		float P1 = r * cos( phi );
		float P2 = r * sin( phi ) * ( ( uv.y < a ) ? 1.0 : V.z );

		// compute normal
		vec3 N = P1 * T1 + P2 * T2 + V * sqrt( max( 0.0, 1.0 - P1 * P1 - P2 * P2 ) );

		// unstretch
		N = normalize( vec3( roughness * N.xy, max( 0.0, N.z ) ) );

		return N;

	}

	// Below are PDF and related functions for use in a Monte Carlo path tracer
	// as specified in Appendix B of the following paper
	// See equation (34) from reference [0]
	float ggxLamda( float theta, float roughness ) {

		float tanTheta = tan( theta );
		float tanTheta2 = tanTheta * tanTheta;
		float alpha2 = roughness * roughness;

		float numerator = - 1.0 + sqrt( 1.0 + alpha2 * tanTheta2 );
		return numerator / 2.0;

	}

	// See equation (34) from reference [0]
	float ggxShadowMaskG1( float theta, float roughness ) {

		return 1.0 / ( 1.0 + ggxLamda( theta, roughness ) );

	}

	// See equation (125) from reference [4]
	float ggxShadowMaskG2( vec3 wi, vec3 wo, float roughness ) {

		float incidentTheta = acos( wi.z );
		float scatterTheta = acos( wo.z );
		return 1.0 / ( 1.0 + ggxLamda( incidentTheta, roughness ) + ggxLamda( scatterTheta, roughness ) );

	}

	// See equation (33) from reference [0]
	float ggxDistribution( vec3 halfVector, float roughness ) {

		float a2 = roughness * roughness;
		a2 = max( EPSILON, a2 );
		float cosTheta = halfVector.z;
		float cosTheta4 = pow( cosTheta, 4.0 );

		if ( cosTheta == 0.0 ) return 0.0;

		float theta = acosSafe( halfVector.z );
		float tanTheta = tan( theta );
		float tanTheta2 = pow( tanTheta, 2.0 );

		float denom = PI * cosTheta4 * pow( a2 + tanTheta2, 2.0 );
		return ( a2 / denom );

	}

	// See equation (3) from reference [2]
	float ggxPDF( vec3 wi, vec3 halfVector, float roughness ) {

		float incidentTheta = acos( wi.z );
		float D = ggxDistribution( halfVector, roughness );
		float G1 = ggxShadowMaskG1( incidentTheta, roughness );

		return D * G1 * max( 0.0, dot( wi, halfVector ) ) / wi.z;

	}

`;
// ../../node_modules/three-gpu-pathtracer/src/shader/bsdf/iridescence_functions.glsl.js
var iridescence_functions = `

	// XYZ to sRGB color space
	const mat3 XYZ_TO_REC709 = mat3(
		3.2404542, -0.9692660,  0.0556434,
		-1.5371385,  1.8760108, -0.2040259,
		-0.4985314,  0.0415560,  1.0572252
	);

	vec3 fresnel0ToIor( vec3 fresnel0 ) {

		vec3 sqrtF0 = sqrt( fresnel0 );
		return ( vec3( 1.0 ) + sqrtF0 ) / ( vec3( 1.0 ) - sqrtF0 );

	}

	// Conversion FO/IOR
	vec3 iorToFresnel0( vec3 transmittedIor, float incidentIor ) {

		return square( ( transmittedIor - vec3( incidentIor ) ) / ( transmittedIor + vec3( incidentIor ) ) );

	}

	// ior is a value between 1.0 and 3.0. 1.0 is air interface
	float iorToFresnel0( float transmittedIor, float incidentIor ) {

		return square( ( transmittedIor - incidentIor ) / ( transmittedIor + incidentIor ) );

	}

	// Fresnel equations for dielectric/dielectric interfaces. See https://belcour.github.io/blog/research/2017/05/01/brdf-thin-film.html
	vec3 evalSensitivity( float OPD, vec3 shift ) {

		float phase = 2.0 * PI * OPD * 1.0e-9;

		vec3 val = vec3( 5.4856e-13, 4.4201e-13, 5.2481e-13 );
		vec3 pos = vec3( 1.6810e+06, 1.7953e+06, 2.2084e+06 );
		vec3 var = vec3( 4.3278e+09, 9.3046e+09, 6.6121e+09 );

		vec3 xyz = val * sqrt( 2.0 * PI * var ) * cos( pos * phase + shift ) * exp( - square( phase ) * var );
		xyz.x += 9.7470e-14 * sqrt( 2.0 * PI * 4.5282e+09 ) * cos( 2.2399e+06 * phase + shift[ 0 ] ) * exp( - 4.5282e+09 * square( phase ) );
		xyz /= 1.0685e-7;

		vec3 srgb = XYZ_TO_REC709 * xyz;
		return srgb;

	}

	// See Section 4. Analytic Spectral Integration, A Practical Extension to Microfacet Theory for the Modeling of Varying Iridescence, https://hal.archives-ouvertes.fr/hal-01518344/document
	vec3 evalIridescence( float outsideIOR, float eta2, float cosTheta1, float thinFilmThickness, vec3 baseF0 ) {

		vec3 I;

		// Force iridescenceIor -> outsideIOR when thinFilmThickness -> 0.0
		float iridescenceIor = mix( outsideIOR, eta2, smoothstep( 0.0, 0.03, thinFilmThickness ) );

		// Evaluate the cosTheta on the base layer (Snell law)
		float sinTheta2Sq = square( outsideIOR / iridescenceIor ) * ( 1.0 - square( cosTheta1 ) );

		// Handle TIR:
		float cosTheta2Sq = 1.0 - sinTheta2Sq;
		if ( cosTheta2Sq < 0.0 ) {

			return vec3( 1.0 );

		}

		float cosTheta2 = sqrt( cosTheta2Sq );

		// First interface
		float R0 = iorToFresnel0( iridescenceIor, outsideIOR );
		float R12 = schlickFresnel( cosTheta1, R0 );
		float R21 = R12;
		float T121 = 1.0 - R12;
		float phi12 = 0.0;
		if ( iridescenceIor < outsideIOR ) {

			phi12 = PI;

		}

		float phi21 = PI - phi12;

		// Second interface
		vec3 baseIOR = fresnel0ToIor( clamp( baseF0, 0.0, 0.9999 ) ); // guard against 1.0
		vec3 R1 = iorToFresnel0( baseIOR, iridescenceIor );
		vec3 R23 = schlickFresnel( cosTheta2, R1 );
		vec3 phi23 = vec3( 0.0 );
		if ( baseIOR[0] < iridescenceIor ) {

			phi23[ 0 ] = PI;

		}

		if ( baseIOR[1] < iridescenceIor ) {

			phi23[ 1 ] = PI;

		}

		if ( baseIOR[2] < iridescenceIor ) {

			phi23[ 2 ] = PI;

		}

		// Phase shift
		float OPD = 2.0 * iridescenceIor * thinFilmThickness * cosTheta2;
		vec3 phi = vec3( phi21 ) + phi23;

		// Compound terms
		vec3 R123 = clamp( R12 * R23, 1e-5, 0.9999 );
		vec3 r123 = sqrt( R123 );
		vec3 Rs = square( T121 ) * R23 / ( vec3( 1.0 ) - R123 );

		// Reflectance term for m = 0 (DC term amplitude)
		vec3 C0 = R12 + Rs;
		I = C0;

		// Reflectance term for m > 0 (pairs of diracs)
		vec3 Cm = Rs - T121;
		for ( int m = 1; m <= 2; ++ m ) {

			Cm *= r123;
			vec3 Sm = 2.0 * evalSensitivity( float( m ) * OPD, float( m ) * phi );
			I += Cm * Sm;

		}

		// Since out of gamut colors might be produced, negative color values are clamped to 0.
		return max( I, vec3( 0.0 ) );

	}

`;
// ../../node_modules/three-gpu-pathtracer/src/shader/bsdf/sheen_functions.glsl.js
var sheen_functions = `

	// See equation (2) in http://www.aconty.com/pdf/s2017_pbs_imageworks_sheen.pdf
	float velvetD( float cosThetaH, float roughness ) {

		float alpha = max( roughness, 0.07 );
		alpha = alpha * alpha;

		float invAlpha = 1.0 / alpha;

		float sqrCosThetaH = cosThetaH * cosThetaH;
		float sinThetaH = max( 1.0 - sqrCosThetaH, 0.001 );

		return ( 2.0 + invAlpha ) * pow( sinThetaH, 0.5 * invAlpha ) / ( 2.0 * PI );

	}

	float velvetParamsInterpolate( int i, float oneMinusAlphaSquared ) {

		const float p0[5] = float[5]( 25.3245, 3.32435, 0.16801, -1.27393, -4.85967 );
		const float p1[5] = float[5]( 21.5473, 3.82987, 0.19823, -1.97760, -4.32054 );

		return mix( p1[i], p0[i], oneMinusAlphaSquared );

	}

	float velvetL( float x, float alpha ) {

		float oneMinusAlpha = 1.0 - alpha;
		float oneMinusAlphaSquared = oneMinusAlpha * oneMinusAlpha;

		float a = velvetParamsInterpolate( 0, oneMinusAlphaSquared );
		float b = velvetParamsInterpolate( 1, oneMinusAlphaSquared );
		float c = velvetParamsInterpolate( 2, oneMinusAlphaSquared );
		float d = velvetParamsInterpolate( 3, oneMinusAlphaSquared );
		float e = velvetParamsInterpolate( 4, oneMinusAlphaSquared );

		return a / ( 1.0 + b * pow( abs( x ), c ) ) + d * x + e;

	}

	// See equation (3) in http://www.aconty.com/pdf/s2017_pbs_imageworks_sheen.pdf
	float velvetLambda( float cosTheta, float alpha ) {

		return abs( cosTheta ) < 0.5 ? exp( velvetL( cosTheta, alpha ) ) : exp( 2.0 * velvetL( 0.5, alpha ) - velvetL( 1.0 - cosTheta, alpha ) );

	}

	// See Section 3, Shadowing Term, in http://www.aconty.com/pdf/s2017_pbs_imageworks_sheen.pdf
	float velvetG( float cosThetaO, float cosThetaI, float roughness ) {

		float alpha = max( roughness, 0.07 );
		alpha = alpha * alpha;

		return 1.0 / ( 1.0 + velvetLambda( cosThetaO, alpha ) + velvetLambda( cosThetaI, alpha ) );

	}

	float directionalAlbedoSheen( float cosTheta, float alpha ) {

		cosTheta = saturate( cosTheta );

		float c = 1.0 - cosTheta;
		float c3 = c * c * c;

		return 0.65584461 * c3 + 1.0 / ( 4.16526551 + exp( -7.97291361 * sqrt( alpha ) + 6.33516894 ) );

	}

	float sheenAlbedoScaling( vec3 wo, vec3 wi, SurfaceRecord surf ) {

		float alpha = max( surf.sheenRoughness, 0.07 );
		alpha = alpha * alpha;

		float maxSheenColor = max( max( surf.sheenColor.r, surf.sheenColor.g ), surf.sheenColor.b );

		float eWo = directionalAlbedoSheen( saturateCos( wo.z ), alpha );
		float eWi = directionalAlbedoSheen( saturateCos( wi.z ), alpha );

		return min( 1.0 - maxSheenColor * eWo, 1.0 - maxSheenColor * eWi );

	}

	// See Section 5, Layering, in http://www.aconty.com/pdf/s2017_pbs_imageworks_sheen.pdf
	float sheenAlbedoScaling( vec3 wo, SurfaceRecord surf ) {

		float alpha = max( surf.sheenRoughness, 0.07 );
		alpha = alpha * alpha;

		float maxSheenColor = max( max( surf.sheenColor.r, surf.sheenColor.g ), surf.sheenColor.b );

		float eWo = directionalAlbedoSheen( saturateCos( wo.z ), alpha );

		return 1.0 - maxSheenColor * eWo;

	}

`;
// ../../node_modules/three-gpu-pathtracer/src/shader/bvh/inside_fog_volume_function.glsl.js
var inside_fog_volume_function = `

#ifndef FOG_CHECK_ITERATIONS
#define FOG_CHECK_ITERATIONS 30
#endif

// returns whether the given material is a fog material or not
bool isMaterialFogVolume( sampler2D materials, uint materialIndex ) {

	uint i = materialIndex * 45u;
	vec4 s14 = texelFetch1D( materials, i + 14u );
	return bool( int( s14.b ) & 4 );

}

// returns true if we're within the first fog volume we hit
bool bvhIntersectFogVolumeHit(
	vec3 rayOrigin, vec3 rayDirection,
	usampler2D materialIndexAttribute, sampler2D materials,
	inout Material material
) {

	material.fogVolume = false;

	for ( int i = 0; i < FOG_CHECK_ITERATIONS; i ++ ) {

		// find nearest hit
		uvec4 faceIndices = uvec4( 0u );
		vec3 faceNormal = vec3( 0.0, 0.0, 1.0 );
		vec3 barycoord = vec3( 0.0 );
		float side = 1.0;
		float dist = 0.0;
		bool hit = bvhIntersectFirstHit( bvh, rayOrigin, rayDirection, faceIndices, faceNormal, barycoord, side, dist );
		if ( hit ) {

			// if it's a fog volume return whether we hit the front or back face
			uint materialIndex = uTexelFetch1D( materialIndexAttribute, faceIndices.x ).r;
			if ( isMaterialFogVolume( materials, materialIndex ) ) {

				material = readMaterialInfo( materials, materialIndex );
				return side == - 1.0;

			} else {

				// move the ray forward
				rayOrigin = stepRayOrigin( rayOrigin, rayDirection, - faceNormal, dist );

			}

		} else {

			return false;

		}

	}

	return false;

}

`;
// ../../node_modules/three-gpu-pathtracer/src/materials/pathtracing/glsl/attenuate_hit_function.glsl.js
var attenuate_hit_function = `

	// step through multiple surface hits and accumulate color attenuation based on transmissive surfaces
	// returns true if a solid surface was hit
	bool attenuateHit(
		RenderState state,
		Ray ray, float rayDist,
		out vec3 color
	) {

		// store the original bounce index so we can reset it after
		uint originalBounceIndex = sobolBounceIndex;

		int traversals = state.traversals;
		int transmissiveTraversals = state.transmissiveTraversals;
		bool isShadowRay = state.isShadowRay;
		Material fogMaterial = state.fogMaterial;

		vec3 startPoint = ray.origin;

		// hit results
		SurfaceHit surfaceHit;

		color = vec3( 1.0 );

		bool result = true;
		for ( int i = 0; i < traversals; i ++ ) {

			sobolBounceIndex ++;

			int hitType = traceScene( ray, fogMaterial, surfaceHit );

			if ( hitType == FOG_HIT ) {

				result = true;
				break;

			} else if ( hitType == SURFACE_HIT ) {

				float totalDist = distance( startPoint, ray.origin + ray.direction * surfaceHit.dist );
				if ( totalDist > rayDist ) {

					result = false;
					break;

				}

				// TODO: attenuate the contribution based on the PDF of the resulting ray including refraction values
				// Should be able to work using the material BSDF functions which will take into account specularity, etc.
				// TODO: should we account for emissive surfaces here?

				uint materialIndex = uTexelFetch1D( materialIndexAttribute, surfaceHit.faceIndices.x ).r;
				Material material = readMaterialInfo( materials, materialIndex );

				// adjust the ray to the new surface
				bool isEntering = surfaceHit.side == 1.0;
				ray.origin = stepRayOrigin( ray.origin, ray.direction, - surfaceHit.faceNormal, surfaceHit.dist );

				#if FEATURE_FOG

				if ( material.fogVolume ) {

					fogMaterial = material;
					fogMaterial.fogVolume = surfaceHit.side == 1.0;
					i -= sign( transmissiveTraversals );
					transmissiveTraversals --;
					continue;

				}

				#endif

				if ( ! material.castShadow && isShadowRay ) {

					continue;

				}

				vec2 uv = textureSampleBarycoord( attributesArray, ATTR_UV, surfaceHit.barycoord, surfaceHit.faceIndices.xyz ).xy;
				vec4 vertexColor = textureSampleBarycoord( attributesArray, ATTR_COLOR, surfaceHit.barycoord, surfaceHit.faceIndices.xyz );

				// albedo
				vec4 albedo = vec4( material.color, material.opacity );
				if ( material.map != - 1 ) {

					vec3 uvPrime = material.mapTransform * vec3( uv, 1 );
					albedo *= texture2D( textures, vec3( uvPrime.xy, material.map ) );

				}

				if ( material.vertexColors ) {

					albedo *= vertexColor;

				}

				// alphaMap
				if ( material.alphaMap != - 1 ) {

					albedo.a *= texture2D( textures, vec3( uv, material.alphaMap ) ).x;

				}

				// transmission
				float transmission = material.transmission;
				if ( material.transmissionMap != - 1 ) {

					vec3 uvPrime = material.transmissionMapTransform * vec3( uv, 1 );
					transmission *= texture2D( textures, vec3( uvPrime.xy, material.transmissionMap ) ).r;

				}

				// metalness
				float metalness = material.metalness;
				if ( material.metalnessMap != - 1 ) {

					vec3 uvPrime = material.metalnessMapTransform * vec3( uv, 1 );
					metalness *= texture2D( textures, vec3( uvPrime.xy, material.metalnessMap ) ).b;

				}

				float alphaTest = material.alphaTest;
				bool useAlphaTest = alphaTest != 0.0;
				float transmissionFactor = ( 1.0 - metalness ) * transmission;
				if (
					transmissionFactor < rand( 9 ) && ! (
						// material sidedness
						material.side != 0.0 && surfaceHit.side == material.side

						// alpha test
						|| useAlphaTest && albedo.a < alphaTest

						// opacity
						|| material.transparent && ! useAlphaTest && albedo.a < rand( 10 )
					)
				) {

					result = true;
					break;

				}

				if ( surfaceHit.side == 1.0 && isEntering ) {

					// only attenuate by surface color on the way in
					color *= mix( vec3( 1.0 ), albedo.rgb, transmissionFactor );

				} else if ( surfaceHit.side == - 1.0 ) {

					// attenuate by medium once we hit the opposite side of the model
					color *= transmissionAttenuation( surfaceHit.dist, material.attenuationColor, material.attenuationDistance );

				}

				bool isTransmissiveRay = dot( ray.direction, surfaceHit.faceNormal * surfaceHit.side ) < 0.0;
				if ( ( isTransmissiveRay || isEntering ) && transmissiveTraversals > 0 ) {

					i -= sign( transmissiveTraversals );
					transmissiveTraversals --;

				}

			} else {

				result = false;
				break;

			}

		}

		// reset the bounce index
		sobolBounceIndex = originalBounceIndex;
		return result;

	}

`;
// ../../node_modules/three-gpu-pathtracer/src/materials/pathtracing/glsl/camera_util_functions.glsl.js
var camera_util_functions = `

	vec3 ndcToRayOrigin( vec2 coord ) {

		vec4 rayOrigin4 = cameraWorldMatrix * invProjectionMatrix * vec4( coord, - 1.0, 1.0 );
		return rayOrigin4.xyz / rayOrigin4.w;
	}

	Ray getCameraRay() {

		vec2 ssd = vec2( 1.0 ) / resolution;

		// Jitter the camera ray by finding a uv coordinate at a random sample
		// around this pixel's UV coordinate for AA
		vec2 ruv = rand2( 0 );
		vec2 jitteredUv = vUv + vec2( tentFilter( ruv.x ) * ssd.x, tentFilter( ruv.y ) * ssd.y );
		Ray ray;

		#if CAMERA_TYPE == 2

			// Equirectangular projection
			vec4 rayDirection4 = vec4( equirectUvToDirection( jitteredUv ), 0.0 );
			vec4 rayOrigin4 = vec4( 0.0, 0.0, 0.0, 1.0 );

			rayDirection4 = cameraWorldMatrix * rayDirection4;
			rayOrigin4 = cameraWorldMatrix * rayOrigin4;

			ray.direction = normalize( rayDirection4.xyz );
			ray.origin = rayOrigin4.xyz / rayOrigin4.w;

		#else

			// get [- 1, 1] normalized device coordinates
			vec2 ndc = 2.0 * jitteredUv - vec2( 1.0 );
			ray.origin = ndcToRayOrigin( ndc );

			#if CAMERA_TYPE == 1

				// Orthographic projection
				ray.direction = ( cameraWorldMatrix * vec4( 0.0, 0.0, - 1.0, 0.0 ) ).xyz;
				ray.direction = normalize( ray.direction );

			#else

				// Perspective projection
				ray.direction = normalize( mat3( cameraWorldMatrix ) * ( invProjectionMatrix * vec4( ndc, 0.0, 1.0 ) ).xyz );

			#endif

		#endif

		#if FEATURE_DOF
		{

			// depth of field
			vec3 focalPoint = ray.origin + normalize( ray.direction ) * physicalCamera.focusDistance;

			// get the aperture sample
			// if blades === 0 then we assume a circle
			vec3 shapeUVW= rand3( 1 );
			int blades = physicalCamera.apertureBlades;
			float anamorphicRatio = physicalCamera.anamorphicRatio;
			vec2 apertureSample = blades == 0 ? sampleCircle( shapeUVW.xy ) : sampleRegularPolygon( blades, shapeUVW );
			apertureSample *= physicalCamera.bokehSize * 0.5 * 1e-3;

			// rotate the aperture shape
			apertureSample =
				rotateVector( apertureSample, physicalCamera.apertureRotation ) *
				saturate( vec2( anamorphicRatio, 1.0 / anamorphicRatio ) );

			// create the new ray
			ray.origin += ( cameraWorldMatrix * vec4( apertureSample, 0.0, 0.0 ) ).xyz;
			ray.direction = focalPoint - ray.origin;

		}
		#endif

		ray.direction = normalize( ray.direction );

		return ray;

	}

`;
// ../../node_modules/three-gpu-pathtracer/src/materials/pathtracing/glsl/direct_light_contribution_function.glsl.js
var direct_light_contribution_function = `

	vec3 directLightContribution( vec3 worldWo, SurfaceRecord surf, RenderState state, vec3 rayOrigin ) {

		vec3 result = vec3( 0.0 );

		// uniformly pick a light or environment map
		if( lightsDenom != 0.0 && rand( 5 ) < float( lights.count ) / lightsDenom ) {

			// sample a light or environment
			LightRecord lightRec = randomLightSample( lights.tex, iesProfiles, lights.count, rayOrigin, rand3( 6 ) );

			bool isSampleBelowSurface = ! surf.volumeParticle && dot( surf.faceNormal, lightRec.direction ) < 0.0;
			if ( isSampleBelowSurface ) {

				lightRec.pdf = 0.0;

			}

			// check if a ray could even reach the light area
			Ray lightRay;
			lightRay.origin = rayOrigin;
			lightRay.direction = lightRec.direction;
			vec3 attenuatedColor;
			if (
				lightRec.pdf > 0.0 &&
				isDirectionValid( lightRec.direction, surf.normal, surf.faceNormal ) &&
				! attenuateHit( state, lightRay, lightRec.dist, attenuatedColor )
			) {

				// get the material pdf
				vec3 sampleColor;
				float lightMaterialPdf = bsdfResult( worldWo, lightRec.direction, surf, sampleColor );
				bool isValidSampleColor = all( greaterThanEqual( sampleColor, vec3( 0.0 ) ) );
				if ( lightMaterialPdf > 0.0 && isValidSampleColor ) {

					// weight the direct light contribution
					float lightPdf = lightRec.pdf / lightsDenom;
					float misWeight = lightRec.type == SPOT_LIGHT_TYPE || lightRec.type == DIR_LIGHT_TYPE || lightRec.type == POINT_LIGHT_TYPE ? 1.0 : misHeuristic( lightPdf, lightMaterialPdf );
					result = attenuatedColor * lightRec.emission * state.throughputColor * sampleColor * misWeight / lightPdf;

				}

			}

		} else if ( envMapInfo.totalSum != 0.0 && environmentIntensity != 0.0 ) {

			// find a sample in the environment map to include in the contribution
			vec3 envColor, envDirection;
			float envPdf = sampleEquirectProbability( rand2( 7 ), envColor, envDirection );
			envDirection = invEnvRotation3x3 * envDirection;

			// this env sampling is not set up for transmissive sampling and yields overly bright
			// results so we ignore the sample in this case.
			// TODO: this should be improved but how? The env samples could traverse a few layers?
			bool isSampleBelowSurface = ! surf.volumeParticle && dot( surf.faceNormal, envDirection ) < 0.0;
			if ( isSampleBelowSurface ) {

				envPdf = 0.0;

			}

			// check if a ray could even reach the surface
			Ray envRay;
			envRay.origin = rayOrigin;
			envRay.direction = envDirection;
			vec3 attenuatedColor;
			if (
				envPdf > 0.0 &&
				isDirectionValid( envDirection, surf.normal, surf.faceNormal ) &&
				! attenuateHit( state, envRay, INFINITY, attenuatedColor )
			) {

				// get the material pdf
				vec3 sampleColor;
				float envMaterialPdf = bsdfResult( worldWo, envDirection, surf, sampleColor );
				bool isValidSampleColor = all( greaterThanEqual( sampleColor, vec3( 0.0 ) ) );
				if ( envMaterialPdf > 0.0 && isValidSampleColor ) {

					// weight the direct light contribution
					envPdf /= lightsDenom;
					float misWeight = misHeuristic( envPdf, envMaterialPdf );
					result = attenuatedColor * environmentIntensity * envColor * state.throughputColor * sampleColor * misWeight / envPdf;

				}

			}

		}

		// Function changed to have a single return statement to potentially help with crashes on Mac OS.
		// See issue #470
		return result;

	}

`;
// ../../node_modules/three-gpu-pathtracer/src/materials/pathtracing/glsl/get_surface_record_function.glsl.js
var get_surface_record_function = `

	#define SKIP_SURFACE 0
	#define HIT_SURFACE 1
	int getSurfaceRecord(
		Material material, SurfaceHit surfaceHit, sampler2DArray attributesArray,
		float accumulatedRoughness,
		inout SurfaceRecord surf
	) {

		if ( material.fogVolume ) {

			vec3 normal = vec3( 0, 0, 1 );

			SurfaceRecord fogSurface;
			fogSurface.volumeParticle = true;
			fogSurface.color = material.color;
			fogSurface.emission = material.emissiveIntensity * material.emissive;
			fogSurface.normal = normal;
			fogSurface.faceNormal = normal;
			fogSurface.clearcoatNormal = normal;

			surf = fogSurface;
			return HIT_SURFACE;

		}

		// uv coord for textures
		vec2 uv = textureSampleBarycoord( attributesArray, ATTR_UV, surfaceHit.barycoord, surfaceHit.faceIndices.xyz ).xy;
		vec4 vertexColor = textureSampleBarycoord( attributesArray, ATTR_COLOR, surfaceHit.barycoord, surfaceHit.faceIndices.xyz );

		// albedo
		vec4 albedo = vec4( material.color, material.opacity );
		if ( material.map != - 1 ) {

			vec3 uvPrime = material.mapTransform * vec3( uv, 1 );
			albedo *= texture2D( textures, vec3( uvPrime.xy, material.map ) );

		}

		if ( material.vertexColors ) {

			albedo *= vertexColor;

		}

		// alphaMap
		if ( material.alphaMap != - 1 ) {

			albedo.a *= texture2D( textures, vec3( uv, material.alphaMap ) ).x;

		}

		// possibly skip this sample if it's transparent, alpha test is enabled, or we hit the wrong material side
		// and it's single sided.
		// - alpha test is disabled when it === 0
		// - the material sidedness test is complicated because we want light to pass through the back side but still
		// be able to see the front side. This boolean checks if the side we hit is the front side on the first ray
		// and we're rendering the other then we skip it. Do the opposite on subsequent bounces to get incoming light.
		float alphaTest = material.alphaTest;
		bool useAlphaTest = alphaTest != 0.0;
		if (
			// material sidedness
			material.side != 0.0 && surfaceHit.side != material.side

			// alpha test
			|| useAlphaTest && albedo.a < alphaTest

			// opacity
			|| material.transparent && ! useAlphaTest && albedo.a < rand( 3 )
		) {

			return SKIP_SURFACE;

		}

		// fetch the interpolated smooth normal
		vec3 normal = normalize( textureSampleBarycoord(
			attributesArray,
			ATTR_NORMAL,
			surfaceHit.barycoord,
			surfaceHit.faceIndices.xyz
		).xyz );

		// roughness
		float roughness = material.roughness;
		if ( material.roughnessMap != - 1 ) {

			vec3 uvPrime = material.roughnessMapTransform * vec3( uv, 1 );
			roughness *= texture2D( textures, vec3( uvPrime.xy, material.roughnessMap ) ).g;

		}

		// metalness
		float metalness = material.metalness;
		if ( material.metalnessMap != - 1 ) {

			vec3 uvPrime = material.metalnessMapTransform * vec3( uv, 1 );
			metalness *= texture2D( textures, vec3( uvPrime.xy, material.metalnessMap ) ).b;

		}

		// emission
		vec3 emission = material.emissiveIntensity * material.emissive;
		if ( material.emissiveMap != - 1 ) {

			vec3 uvPrime = material.emissiveMapTransform * vec3( uv, 1 );
			emission *= texture2D( textures, vec3( uvPrime.xy, material.emissiveMap ) ).xyz;

		}

		// transmission
		float transmission = material.transmission;
		if ( material.transmissionMap != - 1 ) {

			vec3 uvPrime = material.transmissionMapTransform * vec3( uv, 1 );
			transmission *= texture2D( textures, vec3( uvPrime.xy, material.transmissionMap ) ).r;

		}

		// normal
		if ( material.flatShading ) {

			// if we're rendering a flat shaded object then use the face normals - the face normal
			// is provided based on the side the ray hits the mesh so flip it to align with the
			// interpolated vertex normals.
			normal = surfaceHit.faceNormal * surfaceHit.side;

		}

		vec3 baseNormal = normal;
		if ( material.normalMap != - 1 ) {

			vec4 tangentSample = textureSampleBarycoord(
				attributesArray,
				ATTR_TANGENT,
				surfaceHit.barycoord,
				surfaceHit.faceIndices.xyz
			);

			// some provided tangents can be malformed (0, 0, 0) causing the normal to be degenerate
			// resulting in NaNs and slow path tracing.
			if ( length( tangentSample.xyz ) > 0.0 ) {

				vec3 tangent = normalize( tangentSample.xyz );
				vec3 bitangent = normalize( cross( normal, tangent ) * tangentSample.w );
				mat3 vTBN = mat3( tangent, bitangent, normal );

				vec3 uvPrime = material.normalMapTransform * vec3( uv, 1 );
				vec3 texNormal = texture2D( textures, vec3( uvPrime.xy, material.normalMap ) ).xyz * 2.0 - 1.0;
				texNormal.xy *= material.normalScale;
				normal = vTBN * texNormal;

			}

		}

		normal *= surfaceHit.side;

		// clearcoat
		float clearcoat = material.clearcoat;
		if ( material.clearcoatMap != - 1 ) {

			vec3 uvPrime = material.clearcoatMapTransform * vec3( uv, 1 );
			clearcoat *= texture2D( textures, vec3( uvPrime.xy, material.clearcoatMap ) ).r;

		}

		// clearcoatRoughness
		float clearcoatRoughness = material.clearcoatRoughness;
		if ( material.clearcoatRoughnessMap != - 1 ) {

			vec3 uvPrime = material.clearcoatRoughnessMapTransform * vec3( uv, 1 );
			clearcoatRoughness *= texture2D( textures, vec3( uvPrime.xy, material.clearcoatRoughnessMap ) ).g;

		}

		// clearcoatNormal
		vec3 clearcoatNormal = baseNormal;
		if ( material.clearcoatNormalMap != - 1 ) {

			vec4 tangentSample = textureSampleBarycoord(
				attributesArray,
				ATTR_TANGENT,
				surfaceHit.barycoord,
				surfaceHit.faceIndices.xyz
			);

			// some provided tangents can be malformed (0, 0, 0) causing the normal to be degenerate
			// resulting in NaNs and slow path tracing.
			if ( length( tangentSample.xyz ) > 0.0 ) {

				vec3 tangent = normalize( tangentSample.xyz );
				vec3 bitangent = normalize( cross( clearcoatNormal, tangent ) * tangentSample.w );
				mat3 vTBN = mat3( tangent, bitangent, clearcoatNormal );

				vec3 uvPrime = material.clearcoatNormalMapTransform * vec3( uv, 1 );
				vec3 texNormal = texture2D( textures, vec3( uvPrime.xy, material.clearcoatNormalMap ) ).xyz * 2.0 - 1.0;
				texNormal.xy *= material.clearcoatNormalScale;
				clearcoatNormal = vTBN * texNormal;

			}

		}

		clearcoatNormal *= surfaceHit.side;

		// sheenColor
		vec3 sheenColor = material.sheenColor;
		if ( material.sheenColorMap != - 1 ) {

			vec3 uvPrime = material.sheenColorMapTransform * vec3( uv, 1 );
			sheenColor *= texture2D( textures, vec3( uvPrime.xy, material.sheenColorMap ) ).rgb;

		}

		// sheenRoughness
		float sheenRoughness = material.sheenRoughness;
		if ( material.sheenRoughnessMap != - 1 ) {

			vec3 uvPrime = material.sheenRoughnessMapTransform * vec3( uv, 1 );
			sheenRoughness *= texture2D( textures, vec3( uvPrime.xy, material.sheenRoughnessMap ) ).a;

		}

		// iridescence
		float iridescence = material.iridescence;
		if ( material.iridescenceMap != - 1 ) {

			vec3 uvPrime = material.iridescenceMapTransform * vec3( uv, 1 );
			iridescence *= texture2D( textures, vec3( uvPrime.xy, material.iridescenceMap ) ).r;

		}

		// iridescence thickness
		float iridescenceThickness = material.iridescenceThicknessMaximum;
		if ( material.iridescenceThicknessMap != - 1 ) {

			vec3 uvPrime = material.iridescenceThicknessMapTransform * vec3( uv, 1 );
			float iridescenceThicknessSampled = texture2D( textures, vec3( uvPrime.xy, material.iridescenceThicknessMap ) ).g;
			iridescenceThickness = mix( material.iridescenceThicknessMinimum, material.iridescenceThicknessMaximum, iridescenceThicknessSampled );

		}

		iridescence = iridescenceThickness == 0.0 ? 0.0 : iridescence;

		// specular color
		vec3 specularColor = material.specularColor;
		if ( material.specularColorMap != - 1 ) {

			vec3 uvPrime = material.specularColorMapTransform * vec3( uv, 1 );
			specularColor *= texture2D( textures, vec3( uvPrime.xy, material.specularColorMap ) ).rgb;

		}

		// specular intensity
		float specularIntensity = material.specularIntensity;
		if ( material.specularIntensityMap != - 1 ) {

			vec3 uvPrime = material.specularIntensityMapTransform * vec3( uv, 1 );
			specularIntensity *= texture2D( textures, vec3( uvPrime.xy, material.specularIntensityMap ) ).a;

		}

		surf.volumeParticle = false;

		surf.faceNormal = surfaceHit.faceNormal;
		surf.normal = normal;

		surf.metalness = metalness;
		surf.color = albedo.rgb;
		surf.emission = emission;

		surf.ior = material.ior;
		surf.transmission = transmission;
		surf.thinFilm = material.thinFilm;
		surf.attenuationColor = material.attenuationColor;
		surf.attenuationDistance = material.attenuationDistance;

		surf.clearcoatNormal = clearcoatNormal;
		surf.clearcoat = clearcoat;

		surf.sheen = material.sheen;
		surf.sheenColor = sheenColor;

		surf.iridescence = iridescence;
		surf.iridescenceIor = material.iridescenceIor;
		surf.iridescenceThickness = iridescenceThickness;

		surf.specularColor = specularColor;
		surf.specularIntensity = specularIntensity;

		// apply perceptual roughness factor from gltf. sheen perceptual roughness is
		// applied by its brdf function
		// https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html#microfacet-surfaces
		surf.roughness = roughness * roughness;
		surf.clearcoatRoughness = clearcoatRoughness * clearcoatRoughness;
		surf.sheenRoughness = sheenRoughness;

		// frontFace is used to determine transmissive properties and PDF. If no transmission is used
		// then we can just always assume this is a front face.
		surf.frontFace = surfaceHit.side == 1.0 || transmission == 0.0;
		surf.eta = material.thinFilm || surf.frontFace ? 1.0 / material.ior : material.ior;
		surf.f0 = iorRatioToF0( surf.eta );

		// Compute the filtered roughness value to use during specular reflection computations.
		// The accumulated roughness value is scaled by a user setting and a "magic value" of 5.0.
		// If we're exiting something transmissive then scale the factor down significantly so we can retain
		// sharp internal reflections
		surf.filteredRoughness = applyFilteredGlossy( surf.roughness, accumulatedRoughness );
		surf.filteredClearcoatRoughness = applyFilteredGlossy( surf.clearcoatRoughness, accumulatedRoughness );

		// get the normal frames
		surf.normalBasis = getBasisFromNormal( surf.normal );
		surf.normalInvBasis = inverse( surf.normalBasis );

		surf.clearcoatBasis = getBasisFromNormal( surf.clearcoatNormal );
		surf.clearcoatInvBasis = inverse( surf.clearcoatBasis );

		return HIT_SURFACE;

	}
`;
// ../../node_modules/three-gpu-pathtracer/src/materials/pathtracing/glsl/render_structs.glsl.js
var render_structs = `

	struct Ray {

		vec3 origin;
		vec3 direction;

	};

	struct SurfaceHit {

		uvec4 faceIndices;
		vec3 barycoord;
		vec3 faceNormal;
		float side;
		float dist;

	};

	struct RenderState {

		bool firstRay;
		bool transmissiveRay;
		bool isShadowRay;
		float accumulatedRoughness;
		int transmissiveTraversals;
		int traversals;
		uint depth;
		vec3 throughputColor;
		Material fogMaterial;

	};

	RenderState initRenderState() {

		RenderState result;
		result.firstRay = true;
		result.transmissiveRay = true;
		result.isShadowRay = false;
		result.accumulatedRoughness = 0.0;
		result.transmissiveTraversals = 0;
		result.traversals = 0;
		result.throughputColor = vec3( 1.0 );
		result.depth = 0u;
		result.fogMaterial.fogVolume = false;
		return result;

	}

`;
// ../../node_modules/three-gpu-pathtracer/src/materials/pathtracing/glsl/trace_scene_function.glsl.js
var trace_scene_function = `

	#define NO_HIT 0
	#define SURFACE_HIT 1
	#define LIGHT_HIT 2
	#define FOG_HIT 3

	// Passing the global variable 'lights' into this function caused shader program errors.
	// So global variables like 'lights' and 'bvh' were moved out of the function parameters.
	// For more information, refer to: https://github.com/gkjohnson/three-gpu-pathtracer/pull/457
	int traceScene(
		Ray ray, Material fogMaterial, inout SurfaceHit surfaceHit
	) {

		int result = NO_HIT;
		bool hit = bvhIntersectFirstHit( bvh, ray.origin, ray.direction, surfaceHit.faceIndices, surfaceHit.faceNormal, surfaceHit.barycoord, surfaceHit.side, surfaceHit.dist );

		#if FEATURE_FOG

		if ( fogMaterial.fogVolume ) {

			// offset the distance so we don't run into issues with particles on the same surface
			// as other objects
			float particleDist = intersectFogVolume( fogMaterial, rand( 1 ) );
			if ( particleDist + RAY_OFFSET < surfaceHit.dist ) {

				surfaceHit.side = 1.0;
				surfaceHit.faceNormal = normalize( - ray.direction );
				surfaceHit.dist = particleDist;
				return FOG_HIT;

			}

		}

		#endif

		if ( hit ) {

			result = SURFACE_HIT;

		}

		return result;

	}

`;
// ../../node_modules/three-gpu-pathtracer/src/materials/pathtracing/PhysicalPathTracingMaterial.js
var PhysicalPathTracingMaterial = class extends MaterialBase {
	onBeforeRender() {
		this.setDefine("FEATURE_DOF", this.physicalCamera.bokehSize === 0 ? 0 : 1);
		this.setDefine("FEATURE_BACKGROUND_MAP", this.backgroundMap ? 1 : 0);
		this.setDefine("FEATURE_FOG", this.materials.features.isUsed("FOG") ? 1 : 0);
	}
	constructor(parameters) {
		super({
			transparent: true,
			depthWrite: false,
			defines: {
				FEATURE_MIS: 1,
				FEATURE_RUSSIAN_ROULETTE: 1,
				FEATURE_DOF: 1,
				FEATURE_BACKGROUND_MAP: 0,
				FEATURE_FOG: 1,
				RANDOM_TYPE: 2,
				CAMERA_TYPE: 0,
				DEBUG_MODE: 0,
				ATTR_NORMAL: 0,
				ATTR_TANGENT: 1,
				ATTR_UV: 2,
				ATTR_COLOR: 3
			},
			uniforms: {
				resolution: { value: new Vector2() },
				opacity: { value: 1 },
				bounces: { value: 10 },
				transmissiveBounces: { value: 10 },
				filterGlossyFactor: { value: 0 },
				physicalCamera: { value: new PhysicalCameraUniform() },
				cameraWorldMatrix: { value: new Matrix4() },
				invProjectionMatrix: { value: new Matrix4() },
				bvh: { value: new MeshBVHUniformStruct() },
				attributesArray: { value: new AttributesTextureArray() },
				materialIndexAttribute: { value: new UIntVertexAttributeTexture() },
				materials: { value: new MaterialsTexture() },
				textures: { value: new RenderTarget2DArray().texture },
				lights: { value: new LightsInfoUniformStruct() },
                pupil: { value: Array.from({length:8},()=>new Matrix4()) },
                cutoff: { value: Array.from({length:8},()=>new Vector4(0,1,0,0)) },
				iesProfiles: { value: new RenderTarget2DArray(360, 180, {
					type: HalfFloatType,
					wrapS: ClampToEdgeWrapping,
					wrapT: ClampToEdgeWrapping
				}).texture },
				environmentIntensity: { value: 1 },
				environmentRotation: { value: new Matrix4() },
				envMapInfo: { value: new EquirectHdrInfoUniform() },
				backgroundBlur: { value: 0 },
				backgroundMap: { value: null },
				backgroundAlpha: { value: 1 },
				backgroundIntensity: { value: 1 },
				backgroundRotation: { value: new Matrix4() },
				seed: { value: 0 },
				sobolTexture: { value: null },
				stratifiedTexture: { value: new StratifiedSamplesTexture() },
				stratifiedOffsetTexture: { value: new BlueNoiseTexture(64, 1) }
			},
			vertexShader: `

				varying vec2 vUv;
				void main() {

					vec4 mvPosition = vec4( position, 1.0 );
					mvPosition = modelViewMatrix * mvPosition;
					gl_Position = projectionMatrix * mvPosition;

					vUv = uv;

				}

			`,
			fragmentShader: `
				#define RAY_OFFSET 1e-4
				#define INFINITY 1e20

				precision highp isampler2D;
				precision highp usampler2D;
				precision highp sampler2DArray;
				vec4 envMapTexelToLinear( vec4 a ) { return a; }
				#include <common>

				// bvh intersection
				${common_functions}
				${bvh_struct_definitions}
				${bvh_ray_functions}

				// uniform structs
				${camera_struct}
				${lights_struct}
				${equirect_struct}
				${material_struct}
				${surface_record_struct}

				// random
				#if RANDOM_TYPE == 2 	// Stratified List

					${stratified_functions}

				#elif RANDOM_TYPE == 1 	// Sobol

					${pcg_functions}
					${sobol_common}
					${sobol_functions}

					#define rand(v) sobol(v)
					#define rand2(v) sobol2(v)
					#define rand3(v) sobol3(v)
					#define rand4(v) sobol4(v)

				#else 					// PCG

				${pcg_functions}

					// Using the sobol functions seems to break the the compiler on MacOS
					// - specifically the "sobolReverseBits" function.
					uint sobolPixelIndex = 0u;
					uint sobolPathIndex = 0u;
					uint sobolBounceIndex = 0u;

					#define rand(v) pcgRand()
					#define rand2(v) pcgRand2()
					#define rand3(v) pcgRand3()
					#define rand4(v) pcgRand4()

				#endif

				// common
				${texture_sample_functions}
				${fresnel_functions}
				${util_functions}
				${math_functions}
				${shape_intersection_functions}

				// environment
				uniform EquirectHdrInfo envMapInfo;
				uniform mat4 environmentRotation;
				uniform float environmentIntensity;

				// lighting
				uniform sampler2DArray iesProfiles;
				uniform LightsInfo lights;

				// background
				uniform float backgroundBlur;
				uniform float backgroundAlpha;
				#if FEATURE_BACKGROUND_MAP

				uniform sampler2D backgroundMap;
				uniform mat4 backgroundRotation;
				uniform float backgroundIntensity;

				#endif

				// camera
				uniform mat4 cameraWorldMatrix;
				uniform mat4 invProjectionMatrix;
				#if FEATURE_DOF

				uniform PhysicalCamera physicalCamera;

				#endif

				// geometry
				uniform sampler2DArray attributesArray;
				uniform usampler2D materialIndexAttribute;
				uniform sampler2D materials;
				uniform sampler2DArray textures;
				uniform BVH bvh;

				// path tracer
				uniform int bounces;
				uniform int transmissiveBounces;
				uniform float filterGlossyFactor;
				uniform int seed;

				// image
				uniform vec2 resolution;
				uniform float opacity;

				varying vec2 vUv;

				// globals
				mat3 envRotation3x3;
				mat3 invEnvRotation3x3;
				float lightsDenom;

				// sampling
				${shape_sampling_functions}
				${equirect_functions}
				${light_sampling_functions}

				${inside_fog_volume_function}
				${ggx_functions}
				${sheen_functions}
				${iridescence_functions}
				${fog_functions}
				${bsdf_functions}

				float applyFilteredGlossy( float roughness, float accumulatedRoughness ) {

					return clamp(
						max(
							roughness,
							accumulatedRoughness * filterGlossyFactor * 5.0 ),
						0.0,
						1.0
					);

				}

				vec3 sampleBackground( vec3 direction, vec2 uv ) {

					vec3 sampleDir = sampleHemisphere( direction, uv ) * 0.5 * backgroundBlur;

					#if FEATURE_BACKGROUND_MAP

					sampleDir = normalize( mat3( backgroundRotation ) * direction + sampleDir );
					return backgroundIntensity * sampleEquirectColor( backgroundMap, sampleDir );

					#else

					sampleDir = normalize( envRotation3x3 * direction + sampleDir );
					return environmentIntensity * sampleEquirectColor( envMapInfo.map, sampleDir );

					#endif

				}

				${render_structs}
				${camera_util_functions}
				${trace_scene_function}
				${attenuate_hit_function}
				${direct_light_contribution_function}
				${get_surface_record_function}

				void main() {

					// init
					rng_initialize( gl_FragCoord.xy, seed );
					sobolPixelIndex = ( uint( gl_FragCoord.x ) << 16 ) | uint( gl_FragCoord.y );
					sobolPathIndex = uint( seed );

					// get camera ray
					Ray ray = getCameraRay();

					// inverse environment rotation
					envRotation3x3 = mat3( environmentRotation );
					invEnvRotation3x3 = inverse( envRotation3x3 );
					lightsDenom =
						( environmentIntensity == 0.0 || envMapInfo.totalSum == 0.0 ) && lights.count != 0u ?
							float( lights.count ) :
							float( lights.count + 1u );

					// final color
					gl_FragColor = vec4( 0, 0, 0, 1 );

					// surface results
					SurfaceHit surfaceHit;
					ScatterRecord scatterRec;

					// path tracing state
					RenderState state = initRenderState();
					state.transmissiveTraversals = transmissiveBounces;
					#if FEATURE_FOG

					state.fogMaterial.fogVolume = bvhIntersectFogVolumeHit(
						ray.origin, - ray.direction,
						materialIndexAttribute, materials,
						state.fogMaterial
					);

					#endif

					for ( int i = 0; i < bounces; i ++ ) {

						sobolBounceIndex ++;

						state.depth ++;
						state.traversals = bounces - i;
						state.firstRay = i == 0 && state.transmissiveTraversals == transmissiveBounces;

						int hitType = traceScene( ray, state.fogMaterial, surfaceHit );

						// check if we intersect any lights and accumulate the light contribution
						// TODO: we can add support for light surface rendering in the else condition if we
						// add the ability to toggle visibility of the the light
						if ( ! state.firstRay && ! state.transmissiveRay ) {

							LightRecord lightRec;
							float lightDist = hitType == NO_HIT ? INFINITY : surfaceHit.dist;
							for ( uint i = 0u; i < lights.count; i ++ ) {

								if (
									intersectLightAtIndex( lights.tex, ray.origin, ray.direction, i, lightRec ) &&
									lightRec.dist < lightDist
								) {

									#if FEATURE_MIS

									// weight the contribution
									// NOTE: Only area lights are supported for forward sampling and can be hit
									float misWeight = misHeuristic( scatterRec.pdf, lightRec.pdf / lightsDenom );
									gl_FragColor.rgb += lightRec.emission * state.throughputColor * misWeight;

									#else

									gl_FragColor.rgb += lightRec.emission * state.throughputColor;

									#endif

								}

							}

						}

						if ( hitType == NO_HIT ) {

							if ( state.firstRay || state.transmissiveRay ) {

								gl_FragColor.rgb += sampleBackground( ray.direction, rand2( 2 ) ) * state.throughputColor;
								gl_FragColor.a = backgroundAlpha;

							} else {

								#if FEATURE_MIS

								// get the PDF of the hit envmap point
								vec3 envColor;
								float envPdf = sampleEquirect( envRotation3x3 * ray.direction, envColor );
								envPdf /= lightsDenom;

								// and weight the contribution
								float misWeight = misHeuristic( scatterRec.pdf, envPdf );
								gl_FragColor.rgb += environmentIntensity * envColor * state.throughputColor * misWeight;

								#else

								gl_FragColor.rgb +=
									environmentIntensity *
									sampleEquirectColor( envMapInfo.map, envRotation3x3 * ray.direction ) *
									state.throughputColor;

								#endif

							}
							break;

						}

						uint materialIndex = uTexelFetch1D( materialIndexAttribute, surfaceHit.faceIndices.x ).r;
						Material material = readMaterialInfo( materials, materialIndex );

						#if FEATURE_FOG

						if ( hitType == FOG_HIT ) {

							material = state.fogMaterial;
							state.accumulatedRoughness += 0.2;

						} else if ( material.fogVolume ) {

							state.fogMaterial = material;
							state.fogMaterial.fogVolume = surfaceHit.side == 1.0;

							ray.origin = stepRayOrigin( ray.origin, ray.direction, - surfaceHit.faceNormal, surfaceHit.dist );

							i -= sign( state.transmissiveTraversals );
							state.transmissiveTraversals -= sign( state.transmissiveTraversals );
							continue;

						}

						#endif

						// early out if this is a matte material
						if ( material.matte && state.firstRay ) {

							gl_FragColor = vec4( 0.0 );
							break;

						}

						// if we've determined that this is a shadow ray and we've hit an item with no shadow casting
						// then skip it
						if ( ! material.castShadow && state.isShadowRay ) {

							ray.origin = stepRayOrigin( ray.origin, ray.direction, - surfaceHit.faceNormal, surfaceHit.dist );
							continue;

						}

						SurfaceRecord surf;
						if (
							getSurfaceRecord(
								material, surfaceHit, attributesArray, state.accumulatedRoughness,
								surf
							) == SKIP_SURFACE
						) {

							// only allow a limited number of transparency discards otherwise we could
							// crash the context with too long a loop.
							i -= sign( state.transmissiveTraversals );
							state.transmissiveTraversals -= sign( state.transmissiveTraversals );

							ray.origin = stepRayOrigin( ray.origin, ray.direction, - surfaceHit.faceNormal, surfaceHit.dist );
							continue;

						}

						scatterRec = bsdfSample( - ray.direction, surf );
						// Sample delta lobes directly for polished glass and cut stones.
                        // Reflection and transmission probabilities cancel their Fresnel weights.
                        if ( surf.transmission > .95 && surf.roughness < .01 && ! surf.thinFilm ) {
                            vec3 refracted = refract( ray.direction, surf.normal, surf.eta );
                            float fr = schlickFresnel( clamp( -dot( ray.direction, surf.normal ), 0., 1. ), surf.f0 );
                            bool mirror = dot( refracted, refracted ) < .001 || rand( 15 ) < fr;
                            scatterRec.direction = mirror ? reflect( ray.direction, surf.normal ) : refracted;
                            scatterRec.color = mirror ? vec3( 1. ) : surf.color;
                            scatterRec.pdf = 1.;
                            scatterRec.specularPdf = 1.;
                        }
                        state.isShadowRay = scatterRec.specularPdf < rand( 4 );

						bool isBelowSurface = ! surf.volumeParticle && dot( scatterRec.direction, surf.faceNormal ) < 0.0;
						vec3 hitPoint = stepRayOrigin( ray.origin, ray.direction, isBelowSurface ? - surf.faceNormal : surf.faceNormal, surfaceHit.dist );

						// next event estimation
						#if FEATURE_MIS

						gl_FragColor.rgb += directLightContribution( - ray.direction, surf, state, hitPoint );

						#endif

						// accumulate a roughness value to offset diffuse, specular, diffuse rays that have high contribution
						// to a single pixel resulting in fireflies
						// TODO: handle transmissive surfaces
						if ( ! surf.volumeParticle && ! isBelowSurface ) {

							// determine if this is a rough normal or not by checking how far off straight up it is
							vec3 halfVector = normalize( - ray.direction + scatterRec.direction );
							state.accumulatedRoughness += max(
								sin( acosApprox( dot( halfVector, surf.normal ) ) ),
								sin( acosApprox( dot( halfVector, surf.clearcoatNormal ) ) )
							);

							state.transmissiveRay = false;

						}

						// accumulate emissive color
						gl_FragColor.rgb += ( surf.emission * state.throughputColor );

						// skip the sample if our PDF or ray is impossible
						if ( scatterRec.pdf <= 0.0 || ! isDirectionValid( scatterRec.direction, surf.normal, surf.faceNormal ) ) {

							break;

						}

						// if we're bouncing around the inside a transmissive material then decrement
						// perform this separate from a bounce
						bool isTransmissiveRay = ! surf.volumeParticle && dot( scatterRec.direction, surf.faceNormal * surfaceHit.side ) < 0.0;
						if ( ( isTransmissiveRay || isBelowSurface ) && state.transmissiveTraversals > 0 ) {

							state.transmissiveTraversals --;
							i --;

						}

						//

						// handle throughput color transformation
						// attenuate the throughput color by the medium color
						if ( ! surf.frontFace ) {

							state.throughputColor *= transmissionAttenuation( surfaceHit.dist, surf.attenuationColor, surf.attenuationDistance );

						}

						#if FEATURE_RUSSIAN_ROULETTE

						// russian roulette path termination
						// https://www.arnoldrenderer.com/research/physically_based_shader_design_in_arnold.pdf
						uint minBounces = 3u;
						float depthProb = float( state.depth < minBounces );

						float rrProb = luminance( state.throughputColor * scatterRec.color / scatterRec.pdf );
						rrProb /= luminance( state.throughputColor );
						rrProb = sqrt( rrProb );
						rrProb = max( rrProb, depthProb );
						rrProb = min( rrProb, 1.0 );
						if ( rand( 8 ) > rrProb ) {

							break;

						}

						// perform sample clamping here to avoid bright pixels
						state.throughputColor *= min( 1.0 / rrProb, 20.0 );

						#endif

						// adjust the throughput and discard and exit if we find discard the sample if there are any NaNs
						state.throughputColor *= scatterRec.color / scatterRec.pdf;
						if ( any( isnan( state.throughputColor ) ) || any( isinf( state.throughputColor ) ) ) {

							break;

						}

						//

						// prepare for next ray
						ray.direction = scatterRec.direction;
						ray.origin = hitPoint;

					}

					gl_FragColor.a *= opacity;

					#if DEBUG_MODE == 1

					// output the number of rays checked in the path and number of
					// transmissive rays encountered.
					gl_FragColor.rgb = vec3(
						float( state.depth ),
						transmissiveBounces - state.transmissiveTraversals,
						0.0
					);
					gl_FragColor.a = 1.0;

					#endif

				}

			`
		});
		this.setValues(parameters);
	}
};
// ../../node_modules/three-gpu-pathtracer/src/core/PathTracingRenderer.js
function* renderTask() {
	const { _renderer, _fsQuad, _blendQuad, _primaryTarget, _blendTargets, _sobolTarget, _subframe, alpha, material } = this;
	const _ogScissor = new Vector4();
	const _ogViewport = new Vector4();
	const blendMaterial = _blendQuad.material;
	let [blendTarget1, blendTarget2] = _blendTargets;
	while (true) {
		if (alpha) {
			blendMaterial.opacity = this._opacityFactor / (this.samples + 1);
			material.blending = NoBlending;
			material.opacity = 1;
		} else {
			material.opacity = this._opacityFactor / (this.samples + 1);
			material.blending = NormalBlending;
		}
		const [subX, subY, subW, subH] = _subframe;
		const w = _primaryTarget.width;
		const h = _primaryTarget.height;
		material.resolution.set(w * subW, h * subH);
		material.sobolTexture = _sobolTarget.texture;
		material.stratifiedTexture.init(20, material.bounces + material.transmissiveBounces + 5);
		material.stratifiedTexture.next();
		material.seed++;
		const tilesX = this.tiles.x || 1;
		const tilesY = this.tiles.y || 1;
		const totalTiles = tilesX * tilesY;
		const pxSubW = Math.ceil(w * subW);
		const pxSubH = Math.ceil(h * subH);
		const pxSubX = Math.floor(subX * w);
		const pxSubY = Math.floor(subY * h);
		const pxTileW = Math.ceil(pxSubW / tilesX);
		const pxTileH = Math.ceil(pxSubH / tilesY);
		for (let y = 0; y < tilesY; y++) for (let x = 0; x < tilesX; x++) {
			const ogRenderTarget = _renderer.getRenderTarget();
			const ogAutoClear = _renderer.autoClear;
			const ogScissorTest = _renderer.getScissorTest();
			_renderer.getScissor(_ogScissor);
			_renderer.getViewport(_ogViewport);
			let tx = x;
			let ty = y;
			if (!this.stableTiles) {
				const tileIndex = this._currentTile % (tilesX * tilesY);
				tx = tileIndex % tilesX;
				ty = ~~(tileIndex / tilesX);
				this._currentTile = tileIndex + 1;
			}
			const reverseTy = tilesY - ty - 1;
			_primaryTarget.scissor.set(pxSubX + tx * pxTileW, pxSubY + reverseTy * pxTileH, Math.min(pxTileW, pxSubW - tx * pxTileW), Math.min(pxTileH, pxSubH - reverseTy * pxTileH));
			_primaryTarget.viewport.set(pxSubX, pxSubY, pxSubW, pxSubH);
			_renderer.setRenderTarget(_primaryTarget);
			_renderer.setScissorTest(true);
			_renderer.autoClear = false;
			_fsQuad.render(_renderer);
			_renderer.setViewport(_ogViewport);
			_renderer.setScissor(_ogScissor);
			_renderer.setScissorTest(ogScissorTest);
			_renderer.setRenderTarget(ogRenderTarget);
			_renderer.autoClear = ogAutoClear;
			if (alpha) {
				blendMaterial.target1 = blendTarget1.texture;
				blendMaterial.target2 = _primaryTarget.texture;
				_renderer.setRenderTarget(blendTarget2);
				_blendQuad.render(_renderer);
				_renderer.setRenderTarget(ogRenderTarget);
			}
			this.samples += 1 / totalTiles;
			if (x === tilesX - 1 && y === tilesY - 1) this.samples = Math.round(this.samples);
			yield;
		}
		[blendTarget1, blendTarget2] = [blendTarget2, blendTarget1];
	}
}
var ogClearColor = new Color();
var PathTracingRenderer = class {
	get material() {
		return this._fsQuad.material;
	}
	set material(v) {
		this._fsQuad.material.removeEventListener("recompilation", this._compileFunction);
		v.addEventListener("recompilation", this._compileFunction);
		this._fsQuad.material = v;
	}
	get target() {
		return this._alpha ? this._blendTargets[1] : this._primaryTarget;
	}
	set alpha(v) {
		if (this._alpha === v) return;
		if (!v) {
			this._blendTargets[0].dispose();
			this._blendTargets[1].dispose();
		}
		this._alpha = v;
		this.reset();
	}
	get alpha() {
		return this._alpha;
	}
	get isCompiling() {
		return Boolean(this._compilePromise);
	}
	constructor(renderer) {
		this.camera = null;
		this.tiles = new Vector2(3, 3);
		this.stableNoise = false;
		this.stableTiles = true;
		this.samples = 0;
		this._subframe = new Vector4(0, 0, 1, 1);
		this._opacityFactor = 1;
		this._renderer = renderer;
		this._alpha = false;
		this._fsQuad = new FullScreenQuad(new PhysicalPathTracingMaterial());
		this._blendQuad = new FullScreenQuad(new BlendMaterial());
		this._task = null;
		this._currentTile = 0;
		this._compilePromise = null;
		this._sobolTarget = new SobolNumberMapGenerator().generate(renderer);
		this._primaryTarget = new WebGLRenderTarget(1, 1, {
			format: RGBAFormat,
			type: FloatType,
			magFilter: NearestFilter,
			minFilter: NearestFilter
		});
		this._blendTargets = [new WebGLRenderTarget(1, 1, {
			format: RGBAFormat,
			type: FloatType,
			magFilter: NearestFilter,
			minFilter: NearestFilter
		}), new WebGLRenderTarget(1, 1, {
			format: RGBAFormat,
			type: FloatType,
			magFilter: NearestFilter,
			minFilter: NearestFilter
		})];
		this._compileFunction = () => {
			const promise = this.compileMaterial(this._fsQuad._mesh);
			promise.then(() => {
				if (this._compilePromise === promise) this._compilePromise = null;
			});
			this._compilePromise = promise;
		};
		this.material.addEventListener("recompilation", this._compileFunction);
	}
	compileMaterial() {
		return this._renderer.compileAsync(this._fsQuad._mesh);
	}
	setCamera(camera) {
		const { material } = this;
		material.cameraWorldMatrix.copy(camera.matrixWorld);
		material.invProjectionMatrix.copy(camera.projectionMatrixInverse);
		material.physicalCamera.updateFrom(camera);
		let cameraType = 0;
		if (camera.projectionMatrix.elements[15] > 0) cameraType = 1;
		if (camera.isEquirectCamera) cameraType = 2;
		material.setDefine("CAMERA_TYPE", cameraType);
		this.camera = camera;
	}
	setSize(w, h) {
		w = Math.ceil(w);
		h = Math.ceil(h);
		if (this._primaryTarget.width === w && this._primaryTarget.height === h) return;
		this._primaryTarget.setSize(w, h);
		this._blendTargets[0].setSize(w, h);
		this._blendTargets[1].setSize(w, h);
		this.reset();
	}
	getSize(target) {
		target.x = this._primaryTarget.width;
		target.y = this._primaryTarget.height;
	}
	dispose() {
		this._primaryTarget.dispose();
		this._blendTargets[0].dispose();
		this._blendTargets[1].dispose();
		this._sobolTarget.dispose();
		this._fsQuad.dispose();
		this._blendQuad.dispose();
		this._task = null;
	}
	reset() {
		const { _renderer, _primaryTarget, _blendTargets } = this;
		const ogRenderTarget = _renderer.getRenderTarget();
		const ogClearAlpha = _renderer.getClearAlpha();
		_renderer.getClearColor(ogClearColor);
		_renderer.setRenderTarget(_primaryTarget);
		_renderer.setClearColor(0, 0);
		_renderer.clearColor();
		_renderer.setRenderTarget(_blendTargets[0]);
		_renderer.setClearColor(0, 0);
		_renderer.clearColor();
		_renderer.setRenderTarget(_blendTargets[1]);
		_renderer.setClearColor(0, 0);
		_renderer.clearColor();
		_renderer.setClearColor(ogClearColor, ogClearAlpha);
		_renderer.setRenderTarget(ogRenderTarget);
		this.samples = 0;
		this._task = null;
		this.material.stratifiedTexture.stableNoise = this.stableNoise;
		if (this.stableNoise) {
			this.material.seed = 0;
			this.material.stratifiedTexture.reset();
		}
	}
	update() {
		this.material.onBeforeRender();
		if (this.isCompiling) return;
		if (!this._task) this._task = renderTask.call(this);
		this._task.next();
	}
};
// ../../node_modules/three-gpu-pathtracer/src/textures/ProceduralEquirectTexture.js
var _uv = new Vector2();
var _coord = new Vector2();
var _polar = new Spherical();
var _color = new Color();
var ProceduralEquirectTexture = class extends DataTexture {
	constructor(width = 512, height = 512) {
		super(new Float32Array(width * height * 4), width, height, RGBAFormat, FloatType, EquirectangularReflectionMapping, RepeatWrapping, ClampToEdgeWrapping, LinearFilter, LinearFilter);
		this.generationCallback = null;
	}
	update() {
		this.dispose();
		this.needsUpdate = true;
		const { data, width, height } = this.image;
		for (let x = 0; x < width; x++) for (let y = 0; y < height; y++) {
			_coord.set(width, height);
			_uv.set(x / width, y / height);
			_uv.x -= .5;
			_uv.y = 1 - _uv.y;
			_polar.theta = _uv.x * 2 * Math.PI;
			_polar.phi = _uv.y * Math.PI;
			_polar.radius = 1;
			this.generationCallback(_polar, _uv, _coord, _color);
			const i4 = 4 * (y * width + x);
			data[i4 + 0] = _color.r;
			data[i4 + 1] = _color.g;
			data[i4 + 2] = _color.b;
			data[i4 + 3] = 1;
		}
	}
	copy(other) {
		super.copy(other);
		this.generationCallback = other.generationCallback;
		return this;
	}
};
// ../../node_modules/three-gpu-pathtracer/src/textures/GradientEquirectTexture.js
var _direction = new Vector3();
var GradientEquirectTexture = class extends ProceduralEquirectTexture {
	constructor(resolution = 512) {
		super(resolution, resolution);
		this.topColor = new Color().set(16777215);
		this.bottomColor = new Color().set(0);
		this.exponent = 2;
		this.generationCallback = (polar, uv, coord, color) => {
			_direction.setFromSpherical(polar);
			const t = _direction.y * .5 + .5;
			color.lerpColors(this.bottomColor, this.topColor, t ** this.exponent);
		};
	}
	copy(other) {
		super.copy(other);
		this.topColor.copy(other.topColor);
		this.bottomColor.copy(other.bottomColor);
		return this;
	}
};
// ../../node_modules/three-gpu-pathtracer/src/materials/fullscreen/ClampedInterpolationMaterial.js
var ClampedInterpolationMaterial = class extends ShaderMaterial {
	get map() {
		return this.uniforms.map.value;
	}
	set map(v) {
		this.uniforms.map.value = v;
	}
	get opacity() {
		return this.uniforms.opacity.value;
	}
	set opacity(v) {
		if (this.uniforms) this.uniforms.opacity.value = v;
	}
	constructor(params) {
		super({
			uniforms: {
				map: { value: null },
				opacity: { value: 1 }
			},
			vertexShader: `
				varying vec2 vUv;
				void main() {

					vUv = uv;
					gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );

				}
			`,
			fragmentShader: `
				uniform sampler2D map;
				uniform float opacity;
				varying vec2 vUv;

				vec4 clampedTexelFatch( sampler2D map, ivec2 px, int lod ) {

					vec4 res = texelFetch( map, ivec2( px.x, px.y ), 0 );

					#if defined( TONE_MAPPING )

					res.xyz = toneMapping( res.xyz );

					#endif

			  		return linearToOutputTexel( res );

				}

				void main() {

					vec2 size = vec2( textureSize( map, 0 ) );
					vec2 pxUv = vUv * size;
					vec2 pxCurr = floor( pxUv );
					vec2 pxFrac = fract( pxUv ) - 0.5;
					vec2 pxOffset;
					pxOffset.x = pxFrac.x > 0.0 ? 1.0 : - 1.0;
					pxOffset.y = pxFrac.y > 0.0 ? 1.0 : - 1.0;

					vec2 pxNext = clamp( pxOffset + pxCurr, vec2( 0.0 ), size - 1.0 );
					vec2 alpha = abs( pxFrac );

					vec4 p1 = mix(
						clampedTexelFatch( map, ivec2( pxCurr.x, pxCurr.y ), 0 ),
						clampedTexelFatch( map, ivec2( pxNext.x, pxCurr.y ), 0 ),
						alpha.x
					);

					vec4 p2 = mix(
						clampedTexelFatch( map, ivec2( pxCurr.x, pxNext.y ), 0 ),
						clampedTexelFatch( map, ivec2( pxNext.x, pxNext.y ), 0 ),
						alpha.x
					);

					gl_FragColor = mix( p1, p2, alpha.y );
					gl_FragColor.a *= opacity;
					#include <premultiplied_alpha_fragment>

				}
			`
		});
		this.setValues(params);
	}
};
// ../../node_modules/three-gpu-pathtracer/src/utils/CubeToEquirectGenerator.js
var CubeToEquirectMaterial = class extends ShaderMaterial {
	constructor() {
		super({
			uniforms: {
				envMap: { value: null },
				flipEnvMap: { value: -1 }
			},
			vertexShader: `
				varying vec2 vUv;
				void main() {

					vUv = uv;
					gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );

				}`,
			fragmentShader: `
				#define ENVMAP_TYPE_CUBE_UV

				uniform samplerCube envMap;
				uniform float flipEnvMap;
				varying vec2 vUv;

				#include <common>
				#include <cube_uv_reflection_fragment>

				${util_functions}

				void main() {

					vec3 rayDirection = equirectUvToDirection( vUv );
					rayDirection.x *= flipEnvMap;
					gl_FragColor = textureCube( envMap, rayDirection );

				}`
		});
		this.depthWrite = false;
		this.depthTest = false;
	}
};
var CubeToEquirectGenerator = class {
	constructor(renderer) {
		this._renderer = renderer;
		this._quad = new FullScreenQuad(new CubeToEquirectMaterial());
	}
	generate(source, width = null, height = null) {
		if (!source.isCubeTexture) throw new Error("CubeToEquirectMaterial: Source can only be cube textures.");
		const image = source.images[0];
		const renderer = this._renderer;
		const quad = this._quad;
		if (width === null) width = 4 * image.height;
		if (height === null) height = 2 * image.height;
		const target = new WebGLRenderTarget(width, height, {
			type: FloatType,
			colorSpace: image.colorSpace
		});
		const imageHeight = image.height;
		const maxMip = Math.log2(imageHeight) - 2;
		const texelHeight = 1 / imageHeight;
		const texelWidth = 1 / (3 * Math.max(Math.pow(2, maxMip), 112));
		quad.material.defines.CUBEUV_MAX_MIP = `${maxMip}.0`;
		quad.material.defines.CUBEUV_TEXEL_WIDTH = texelWidth;
		quad.material.defines.CUBEUV_TEXEL_HEIGHT = texelHeight;
		quad.material.uniforms.envMap.value = source;
		quad.material.uniforms.flipEnvMap.value = source.isRenderTargetTexture ? 1 : -1;
		quad.material.needsUpdate = true;
		const currentTarget = renderer.getRenderTarget();
		const currentAutoClear = renderer.autoClear;
		renderer.autoClear = true;
		renderer.setRenderTarget(target);
		quad.render(renderer);
		renderer.setRenderTarget(currentTarget);
		renderer.autoClear = currentAutoClear;
		const buffer = new Uint16Array(width * height * 4);
		const readBuffer = new Float32Array(width * height * 4);
		renderer.readRenderTargetPixels(target, 0, 0, width, height, readBuffer);
		target.dispose();
		for (let i = 0, l = readBuffer.length; i < l; i++) buffer[i] = DataUtils.toHalfFloat(readBuffer[i]);
		const result = new DataTexture(buffer, width, height, RGBAFormat, HalfFloatType);
		result.minFilter = LinearMipMapLinearFilter;
		result.magFilter = LinearFilter;
		result.wrapS = RepeatWrapping;
		result.wrapT = RepeatWrapping;
		result.mapping = EquirectangularReflectionMapping;
		result.needsUpdate = true;
		return result;
	}
	dispose() {
		this._quad.dispose();
	}
};
// ../../node_modules/three-gpu-pathtracer/src/core/WebGLPathTracer.js
function supportsFloatBlending(renderer) {
	return renderer.extensions.get("EXT_float_blend");
}
var _resolution = new Vector2();
var WebGLPathTracer = class {
	get multipleImportanceSampling() {
		return Boolean(this._pathTracer.material.defines.FEATURE_MIS);
	}
	set multipleImportanceSampling(v) {
		this._pathTracer.material.setDefine("FEATURE_MIS", v ? 1 : 0);
	}
	get transmissiveBounces() {
		return this._pathTracer.material.transmissiveBounces;
	}
	set transmissiveBounces(v) {
		this._pathTracer.material.transmissiveBounces = v;
	}
	get bounces() {
		return this._pathTracer.material.bounces;
	}
	set bounces(v) {
		this._pathTracer.material.bounces = v;
	}
	get filterGlossyFactor() {
		return this._pathTracer.material.filterGlossyFactor;
	}
	set filterGlossyFactor(v) {
		this._pathTracer.material.filterGlossyFactor = v;
	}
	get samples() {
		return this._pathTracer.samples;
	}
	get target() {
		return this._pathTracer.target;
	}
	get tiles() {
		return this._pathTracer.tiles;
	}
	get stableNoise() {
		return this._pathTracer.stableNoise;
	}
	set stableNoise(v) {
		this._pathTracer.stableNoise = v;
	}
	get isCompiling() {
		return Boolean(this._pathTracer.isCompiling);
	}
	constructor(renderer) {
		this._renderer = renderer;
		this._generator = new PathTracingSceneGenerator();
		this._pathTracer = new PathTracingRenderer(renderer);
		this._queueReset = false;
		this._clock = new Clock();
		this._compilePromise = null;
		this._lowResPathTracer = new PathTracingRenderer(renderer);
		this._lowResPathTracer.tiles.set(1, 1);
		this._quad = new FullScreenQuad(new ClampedInterpolationMaterial({
			map: null,
			transparent: true,
			blending: NoBlending,
			premultipliedAlpha: renderer.getContextAttributes().premultipliedAlpha
		}));
		this._materials = null;
		this._previousEnvironment = null;
		this._previousBackground = null;
		this._internalBackground = null;
		this.renderDelay = 100;
		this.minSamples = 5;
		this.fadeDuration = 500;
		this.enablePathTracing = true;
		this.pausePathTracing = false;
		this.dynamicLowRes = false;
		this.lowResScale = .25;
		this.renderScale = 1;
		this.synchronizeRenderSize = true;
		this.rasterizeScene = true;
		this.renderToCanvas = true;
		this.textureSize = new Vector2(1024, 1024);
		this.rasterizeSceneCallback = (scene, camera) => {
			this._renderer.render(scene, camera);
		};
		this.renderToCanvasCallback = (target, renderer, quad) => {
			const currentAutoClear = renderer.autoClear;
			renderer.autoClear = false;
			quad.render(renderer);
			renderer.autoClear = currentAutoClear;
		};
		this.setScene(new Scene(), new PerspectiveCamera());
	}
	setBVHWorker(worker) {
		this._generator.setBVHWorker(worker);
	}
	setScene(scene, camera, options = {}) {
		scene.updateMatrixWorld(true);
		camera.updateMatrixWorld();
		const generator = this._generator;
		generator.setObjects(scene);
		if (this._buildAsync) return generator.generateAsync(options.onProgress).then((result) => {
			return this._updateFromResults(scene, camera, result);
		});
		else {
			const result = generator.generate();
			return this._updateFromResults(scene, camera, result);
		}
	}
	setSceneAsync(...args) {
		this._buildAsync = true;
		const result = this.setScene(...args);
		this._buildAsync = false;
		return result;
	}
	setCamera(camera) {
		this.camera = camera;
		this.updateCamera();
	}
	updateCamera() {
		const camera = this.camera;
		camera.updateMatrixWorld();
		this._pathTracer.setCamera(camera);
		this._lowResPathTracer.setCamera(camera);
		this.reset();
	}
	updateMaterials() {
		const material = this._pathTracer.material;
		const renderer = this._renderer;
		const materials = this._materials;
		const textureSize = this.textureSize;
		const textures = getTextures(materials);
		material.textures.setTextures(renderer, textures, textureSize.x, textureSize.y);
		material.materials.updateFrom(materials, textures);
		this.reset();
	}
	updateLights() {
		const scene = this.scene;
		const renderer = this._renderer;
		const material = this._pathTracer.material;
		const lights = getLights(scene);
		const iesTextures = getIesTextures(lights);
		// Match the light texture's UUID sort order, including when soloing.
        lights.slice(0,8).forEach((lamp,i)=>{
            material.pupil[i].copy(lamp.matrixWorld).invert()
            material.cutoff[i].fromArray(lamp.userData.beam||[0,1,0,0])
        })
        material.lights.updateFrom(lights, iesTextures);
		material.iesProfiles.setTextures(renderer, iesTextures);
		this.reset();
	}
	updateEnvironment() {
		const scene = this.scene;
		const material = this._pathTracer.material;
		if (this._internalBackground) {
			this._internalBackground.dispose();
			this._internalBackground = null;
		}
		material.backgroundBlur = scene.backgroundBlurriness;
		material.backgroundIntensity = scene.backgroundIntensity ?? 1;
		material.backgroundRotation.makeRotationFromEuler(scene.backgroundRotation).invert();
		if (scene.background === null) {
			material.backgroundMap = null;
			material.backgroundAlpha = 0;
		} else if (scene.background.isColor) {
			this._colorBackground = this._colorBackground || new GradientEquirectTexture(16);
			const colorBackground = this._colorBackground;
			if (!colorBackground.topColor.equals(scene.background)) {
				colorBackground.topColor.set(scene.background);
				colorBackground.bottomColor.set(scene.background);
				colorBackground.update();
			}
			material.backgroundMap = colorBackground;
			material.backgroundAlpha = 1;
		} else if (scene.background.isCubeTexture) {
			if (scene.background !== this._previousBackground) {
				const background = new CubeToEquirectGenerator(this._renderer).generate(scene.background);
				this._internalBackground = background;
				material.backgroundMap = background;
				material.backgroundAlpha = 1;
			}
		} else {
			material.backgroundMap = scene.background;
			material.backgroundAlpha = 1;
		}
		material.environmentIntensity = scene.environmentIntensity ?? 1;
		material.environmentRotation.makeRotationFromEuler(scene.environmentRotation).invert();
		if (this._previousEnvironment !== scene.environment) {
			if (scene.environment !== null) {
				if (scene.environment.isCubeTexture) {
					const environment = new CubeToEquirectGenerator(this._renderer).generate(scene.environment);
					material.envMapInfo.updateFrom(environment);
				} else material.envMapInfo.updateFrom(scene.environment);
			} else material.environmentIntensity = 0;
		}
		this._previousEnvironment = scene.environment;
		this._previousBackground = scene.background;
		this.reset();
	}
	_updateFromResults(scene, camera, results) {
		const { materials, geometry, bvh, bvhChanged } = results;
		this._materials = materials;
		const material = this._pathTracer.material;
		if (bvhChanged) {
			material.bvh.updateFrom(bvh);
			material.attributesArray.updateFrom(geometry.attributes.normal, geometry.attributes.tangent, geometry.attributes.uv, geometry.attributes.color);
			material.materialIndexAttribute.updateFrom(geometry.attributes.materialIndex);
		}
		this._previousScene = scene;
		this.scene = scene;
		this.camera = camera;
		this.updateCamera();
		this.updateMaterials();
		this.updateEnvironment();
		this.updateLights();
		return results;
	}
	renderSample() {
		const lowResPathTracer = this._lowResPathTracer;
		const pathTracer = this._pathTracer;
		const renderer = this._renderer;
		const clock = this._clock;
		const quad = this._quad;
		this._updateScale();
		if (this._queueReset) {
			pathTracer.reset();
			lowResPathTracer.reset();
			this._queueReset = false;
			quad.material.opacity = 0;
			clock.start();
		}
		const delta = clock.getDelta() * 1e3;
		const elapsedTime = clock.getElapsedTime() * 1e3;
		if (!this.pausePathTracing && this.enablePathTracing && this.renderDelay <= elapsedTime && !this.isCompiling) pathTracer.update();
		pathTracer.alpha = pathTracer.material.backgroundAlpha !== 1 || !supportsFloatBlending(renderer);
		lowResPathTracer.alpha = pathTracer.alpha;
		if (this.renderToCanvas) {
			const renderer = this._renderer;
			const minSamples = this.minSamples;
			if (elapsedTime >= this.renderDelay && this.samples >= this.minSamples) {
				if (this.fadeDuration !== 0) quad.material.opacity = Math.min(quad.material.opacity + delta / this.fadeDuration, 1);
				else quad.material.opacity = 1;
			}
			if (!this.enablePathTracing || this.samples < minSamples || quad.material.opacity < 1) {
				if (this.dynamicLowRes && !this.isCompiling) {
					if (lowResPathTracer.samples < 1) {
						lowResPathTracer.material = pathTracer.material;
						lowResPathTracer.update();
					}
					const currentOpacity = quad.material.opacity;
					quad.material.opacity = 1 - quad.material.opacity;
					quad.material.map = lowResPathTracer.target.texture;
					quad.render(renderer);
					quad.material.opacity = currentOpacity;
				}
				if (!this.dynamicLowRes && this.rasterizeScene || this.dynamicLowRes && this.isCompiling) this.rasterizeSceneCallback(this.scene, this.camera);
			}
			if (this.enablePathTracing && quad.material.opacity > 0) {
				if (quad.material.opacity < 1) quad.material.blending = this.dynamicLowRes ? AdditiveBlending : NormalBlending;
				quad.material.map = pathTracer.target.texture;
				this.renderToCanvasCallback(pathTracer.target, renderer, quad);
				quad.material.blending = NoBlending;
			}
		}
	}
	reset() {
		this._queueReset = true;
		this._pathTracer.samples = 0;
	}
	dispose() {
		this._renderQuad.dispose();
		this._renderQuad.material.dispose();
		this._pathTracer.dispose();
	}
	_updateScale() {
		if (this.synchronizeRenderSize) {
			this._renderer.getDrawingBufferSize(_resolution);
			const w = Math.floor(this.renderScale * _resolution.x);
			const h = Math.floor(this.renderScale * _resolution.y);
			this._pathTracer.getSize(_resolution);
			if (_resolution.x !== w || _resolution.y !== h) {
				const lowResScale = this.lowResScale;
				this._pathTracer.setSize(w, h);
				this._lowResPathTracer.setSize(Math.floor(w * lowResScale), Math.floor(h * lowResScale));
			}
		}
	}
};
// \0@oxc-project+runtime@0.155.0/helpers/esm/decorate.js
function __decorate(decorators, target, key, desc) {
	var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
	if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
	else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
	return c > 3 && r && Object.defineProperty(target, key, r), r;
}
// src/WebGLPathTracer2.ts
var WebGLPathTracer2 = class WebGLPathTracer2 extends WebGLPathTracer {
	constructor(renderer) {
		super(renderer);
		this.emissiveMultiplier = 1;
		this._materials = [];
		this.rasterizeScene = false;
		this.renderToCanvas = false;
	}
	updateCamera() {
		super.updateCamera();
	}
	updateMaterials() {
		this._materials.forEach((material) => {
			material.userData.__emissiveIntensity = material.emissiveIntensity;
			material.emissiveIntensity *= this.emissiveMultiplier;
			if (material.attenuationDistance < 1e-5) {
				material.userData.__attenuationDistance = material.attenuationDistance;
				material.attenuationDistance = 1e4;
			}
		});
		super.updateMaterials();
		this._materials.forEach((material) => {
			if (material.userData.__emissiveIntensity !== void 0) {
				material.emissiveIntensity = material.userData.__emissiveIntensity;
				delete material.userData.__emissiveIntensity;
			}
			if (material.userData.__attenuationDistance !== void 0) {
				material.attenuationDistance = material.userData.__attenuationDistance;
				delete material.userData.__attenuationDistance;
			}
		});
	}
	updateLights() {
		super.updateLights();
	}
	updateEnvironment() {
		super.updateEnvironment();
	}
	reset() {
		super.reset();
	}
	/**
	* three-gpu-pathtracer 0.0.23 disposes `_renderQuad`, which does not exist (the quad is `_quad`), and throws. Fixed in
	* 0.0.25, which needs three r185. This also disposes the low resolution path tracer.
	*/
	dispose() {
		const self = this;
		self._quad?.dispose();
		self._quad?.material.dispose();
		self._pathTracer?.dispose();
		self._lowResPathTracer?.dispose();
	}
};
__decorate([uiNumber(void 0, { readOnly: true })], WebGLPathTracer2.prototype, "samples", void 0);
__decorate([uiVector(void 0)], WebGLPathTracer2.prototype, "tiles", void 0);
__decorate([uiToggle(), serialize()], WebGLPathTracer2.prototype, "multipleImportanceSampling", void 0);
__decorate([uiSlider(void 0, [1, 100], 1), serialize()], WebGLPathTracer2.prototype, "bounces", void 0);
__decorate([uiSlider(void 0, [1, 100], 1), serialize()], WebGLPathTracer2.prototype, "transmissiveBounces", void 0);
__decorate([uiNumber(), serialize()], WebGLPathTracer2.prototype, "filterGlossyFactor", void 0);
__decorate([uiNumber()], WebGLPathTracer2.prototype, "renderDelay", void 0);
__decorate([uiNumber()], WebGLPathTracer2.prototype, "minSamples", void 0);
__decorate([uiNumber()], WebGLPathTracer2.prototype, "fadeDuration", void 0);
__decorate([uiToggle()], WebGLPathTracer2.prototype, "enablePathTracing", void 0);
__decorate([uiToggle()], WebGLPathTracer2.prototype, "pausePathTracing", void 0);
__decorate([uiToggle()], WebGLPathTracer2.prototype, "dynamicLowRes", void 0);
__decorate([uiNumber()], WebGLPathTracer2.prototype, "lowResScale", void 0);
__decorate([uiNumber()], WebGLPathTracer2.prototype, "renderScale", void 0);
__decorate([uiToggle()], WebGLPathTracer2.prototype, "synchronizeRenderSize", void 0);
__decorate([uiVector(), serialize()], WebGLPathTracer2.prototype, "textureSize", void 0);
__decorate([uiSlider("Emissive Multiplier", [0, 1e3], .1), serialize()], WebGLPathTracer2.prototype, "emissiveMultiplier", void 0);
__decorate([uiButton()], WebGLPathTracer2.prototype, "updateCamera", null);
__decorate([uiButton()], WebGLPathTracer2.prototype, "updateMaterials", null);
__decorate([uiButton()], WebGLPathTracer2.prototype, "updateLights", null);
__decorate([uiButton()], WebGLPathTracer2.prototype, "updateEnvironment", null);
__decorate([uiButton()], WebGLPathTracer2.prototype, "reset", null);
WebGLPathTracer2 = __decorate([uiFolderContainer("Path Tracer")], WebGLPathTracer2);
// src/ThreeGpuPathTracerPlugin.ts
var ThreeGpuPathTracerPlugin = class ThreeGpuPathTracerPlugin extends AViewerPluginSync {
	static {
		this.PluginType = "ThreeGpuPathTracerPlugin";
	}
	get maxFrameCount() {
		return this._viewer?.getPlugin(ProgressivePlugin)?.maxFrameCount ?? 32;
	}
	set maxFrameCount(value) {
		const p = this._viewer?.getPlugin(ProgressivePlugin);
		if (!p) {
			console.warn("ThreeGpuPathTracerPlugin: ProgressivePlugin not found, cannot set maxFrameCount");
			return;
		}
		p.maxFrameCount = value;
	}
	constructor(enabled = true) {
		super();
		this.enabled = true;
		this.samplesPerFrame = 1;
		this.dependencies = [ProgressivePlugin];
		this._materialUpdate = () => {
			if (!this.tracer || this._skipUpdate()) return;
			this.tracer.updateMaterials();
			this.reset();
		};
		this._environmentChanged = () => {
			if (!this.tracer || this._skipUpdate()) return;
			this.tracer.updateEnvironment();
			this.reset();
		};
		this._cameraUpdate = () => {
			if (!this.tracer || this._skipUpdate()) return;
			this.tracer.updateCamera();
			this.reset();
		};
		this._viewerListeners = { preFrame: () => {
			const viewer = this._viewer;
			if (this.isDisabled() || this._refreshing || !viewer || !this.tracer) return;
			const rm = viewer.renderManager;
			const rasterize = rm.frameCount < 15;
			rm.defaultRenderToScreen = rasterize;
			if (rm.frameCount <= 0 || rm.frameCount >= this.maxFrameCount) return;
			if (this._sceneNeedsRefresh) {
				this._refreshScene();
				return;
			}
			viewer.renderEnabled = false;
			const renderer = rm.webglRenderer;
			const colorSpace = renderer.outputColorSpace;
			renderer.outputColorSpace = NoColorSpace;
			for (let i = 0, l = this.samplesPerFrame; i < l; i++) this.tracer.renderSample();
			renderer.outputColorSpace = colorSpace;
			if (!rasterize) {
				rm.screenPass.render(rm.renderer, null, this.tracer.target, 0, false);
				rm.incRenderToScreen();
			}
			viewer.renderEnabled = true;
		} };
		this._refreshing = false;
		this._sceneNeedsRefresh = false;
		this.enabled = enabled;
		this.refreshScene = this.refreshScene.bind(this);
		this.reset = this.reset.bind(this);
		this._enableChange = this._enableChange.bind(this);
	}
	_enableChange() {
		if (!this.isDisabled()) this.refreshScene();
		this.setDirty();
	}
	setDirty() {
		if (!this._viewer) return;
		this._viewer.renderManager.defaultRenderToScreen = this.isDisabled();
		this._viewer.setDirty();
	}
	onAdded(viewer) {
		super.onAdded(viewer);
		this.tracer = new WebGLPathTracer2(viewer.renderManager.webglRenderer);
		this.refreshScene();
		viewer.scene.addEventListener("sceneUpdate", this.refreshScene);
		viewer.scene.addEventListener("mainCameraChange", this.refreshScene);
		viewer.scene.addEventListener("materialUpdate", this._materialUpdate);
		viewer.scene.addEventListener("environmentChanged", this._environmentChanged);
		viewer.scene.addEventListener("mainCameraUpdate", this._cameraUpdate);
		viewer.renderManager.addEventListener("resize", this._cameraUpdate);
	}
	onRemove(viewer) {
		viewer.scene.removeEventListener("sceneUpdate", this.refreshScene);
		viewer.scene.removeEventListener("mainCameraChange", this.refreshScene);
		viewer.scene.removeEventListener("materialUpdate", this._materialUpdate);
		viewer.scene.removeEventListener("environmentChanged", this._environmentChanged);
		viewer.scene.removeEventListener("mainCameraUpdate", this._cameraUpdate);
		viewer.renderManager.removeEventListener("resize", this._cameraUpdate);
		this.tracer?.dispose();
		this.tracer = void 0;
		this._sceneNeedsRefresh = false;
		viewer.renderManager.defaultRenderToScreen = true;
		viewer.renderEnabled = true;
		viewer.setDirty();
		super.onRemove(viewer);
	}
	/** Disabled, or a scene refresh is running or pending (it sets the materials, environment and camera again) */
	_skipUpdate() {
		return this.isDisabled() || this._refreshing || this._sceneNeedsRefresh;
	}
	refreshScene() {
		this._sceneNeedsRefresh = true;
	}
	_refreshScene() {
		const viewer = this._viewer;
		if (!viewer || this.isDisabled() || !this.tracer || !this._sceneNeedsRefresh || this._refreshing) return;
		this._sceneNeedsRefresh = false;
		this._refreshing = true;
		viewer.renderEnabled = false;
		this.tracer.setScene(viewer.scene, viewer.scene.mainCamera);
		viewer.renderEnabled = true;
		this._refreshing = false;
	}
	reset() {
		if (this.isDisabled() || !this.tracer) return;
		this.tracer.reset();
		this.setDirty();
	}
	dispose() {
		this.tracer?.dispose();
		this.tracer = void 0;
		super.dispose();
	}
};
__decorate([
	uiToggle(),
	serialize(),
	onChange(ThreeGpuPathTracerPlugin.prototype._enableChange)
], ThreeGpuPathTracerPlugin.prototype, "enabled", void 0);
__decorate([uiSlider("maxFrameCount", [16, 1e4], 1)], ThreeGpuPathTracerPlugin.prototype, "maxFrameCount", null);
__decorate([uiSlider("samplesPerFrame", [1, 5], 1)], ThreeGpuPathTracerPlugin.prototype, "samplesPerFrame", void 0);
__decorate([uiConfig(void 0, { expanded: true }), serialize()], ThreeGpuPathTracerPlugin.prototype, "tracer", void 0);
__decorate([uiButton()], ThreeGpuPathTracerPlugin.prototype, "refreshScene", null);
ThreeGpuPathTracerPlugin = __decorate([uiFolderContainer("Path Tracing", { expanded: false })], ThreeGpuPathTracerPlugin);
export { ThreeGpuPathTracerPlugin, WebGLPathTracer2 };

//# sourceMappingURL=index.mjs.map