// Ported from bevy_symbios_shape 0.11.0 src/registry.rs (MIT, TheJanusStream; LICENSE-bevy_symbios_shape), lines
// 1–173: the routing table of a shape's terminals to assets. A terminal whose mesh id is registered gets that asset
// (placed by transform.ts, scaled to its scope); the others get a procedural mesh (mesh.ts), with UVs stretched to
// [0, 1] or a round section when their mesh or material id asks for it. A material id resolves to a registered
// material, else to the default material.
//
// The asset and material values are the host's (Bevy's are handles; three.ts's an Object3D to clone and a Material).
/** The default radial tessellation of round sections (`DEFAULT_ROUND_SEGMENTS`) */
export const DEFAULT_ROUND_SEGMENTS = 24;
/** The routing table of terminals to assets (`ShapeRegistry`); `S` a mesh asset, `M` a material. */
export class ShapeRegistry {
    constructor() {
        this._meshes = new Map();
        this._materials = new Map();
        /** The material of terminals whose material id is unset or not registered */
        this.defaultMaterial = undefined;
        this._stretchUvMaterials = new Set();
        this._stretchUvMeshes = new Set();
        this._roundMaterials = new Set();
        this._roundMeshes = new Set();
        this._roundSegments = DEFAULT_ROUND_SEGMENTS;
    }
    /** A mesh asset for a mesh id (a unit-size scene: the placement scales it to the scope) */
    registerMesh(id, asset) {
        this._meshes.set(id, asset);
    }
    /** A material for a material id */
    registerMaterial(id, material) {
        this._materials.set(id, material);
    }
    /**
     * Terminals with this material id get UVs in [0, 1] (the texture once per face: windows, signs, decals) instead of
     * one UV unit per world unit.
     */
    registerStretchMaterial(id) {
        this._stretchUvMaterials.add(id);
    }
    /** As `registerStretchMaterial`, keyed on the mesh id */
    registerStretchMesh(id) {
        this._stretchUvMeshes.add(id);
    }
    /** Whether a terminal of this mesh and material id gets stretched UVs (`should_stretch_uvs`) */
    shouldStretchUvs(meshId, matId) {
        return this._stretchUvMeshes.has(meshId) || (matId !== undefined && this._stretchUvMaterials.has(matId));
    }
    /**
     * Terminals with this mesh id render round: an elliptical prism inscribed in the scope (a cylinder for a
     * `Rectangle`, a frustum for `Taper(t)`, a cone at 1); the scope stays a box for the grammar.
     */
    registerRoundMesh(id) {
        this._roundMeshes.add(id);
    }
    /** As `registerRoundMesh`, keyed on the material id */
    registerRoundMaterial(id) {
        this._roundMaterials.add(id);
    }
    /** The radial tessellation of round sections, clamped to [3, 256] (part of the mesh cache key) */
    setRoundSegments(segments) {
        this._roundSegments = Math.min(Math.max(segments, 3), 256);
    }
    roundSegments() {
        return this._roundSegments;
    }
    /** The segments to build this terminal with: the tessellation when either id is round, else 0 (a box) */
    roundSegmentsFor(meshId, matId) {
        const round = this._roundMeshes.has(meshId) || (matId !== undefined && this._roundMaterials.has(matId));
        return round ? this._roundSegments : 0;
    }
    /** The asset of a mesh id, if registered */
    getMesh(id) {
        return this._meshes.get(id);
    }
    /** Whether a material id is registered (not in bevy_symbios_shape: three.ts asks it before its material callback) */
    hasMaterial(id) {
        return this._materials.has(id);
    }
    /** The material of a material id if registered, else the default material */
    resolveMaterial(id) {
        if (id !== undefined && this._materials.has(id))
            return this._materials.get(id);
        return this.defaultMaterial;
    }
}
