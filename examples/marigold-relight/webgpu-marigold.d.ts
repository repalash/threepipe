// Types of webgpu-marigold v0.2.0 (https://github.com/repalash/webgpu-marigold), loaded from threepipe cloud by the import map:
// https://files.threepipe.org/p/marigold-webgpu/v0.2.0/marigold-webgpu.d.ts
declare module 'webgpu-marigold' {
    export type MarigoldTask = 'normals' | 'depth' | 'appearance' | 'lighting';
    type TargetSpace = 'normals' | 'depth' | 'srgb' | 'linear' | 'stack';
    interface Target {
        name: string;
        space: TargetSpace;
        sub?: (string | null)[];
    }
    export const MARIGOLD_TASKS: Record<MarigoldTask, {
        unet: string;
        targets: Target[];
    }>;
    export const MARIGOLD_MODELS = "https://files.threepipe.org/p/marigold-webgpu/models/v1.1-fp16-r2.json";
    export interface MarigoldResult {
        width: number;
        height: number;
        /**
         * Rows top to bottom. normals, albedo, shading, residual: H*W*3 interleaved; depth (0 near .. 1 far, affine-invariant),
         * roughness, metallic: H*W. albedo is sRGB from 'appearance' and linear from 'lighting'.
         */
        maps: Record<string, Float32Array>;
        /** ms spent in each stage: pre, encode, unet, decode */
        timings: Record<string, number>;
    }
    export function alphasCumprod(T?: number, b0?: number, b1?: number): Float64Array;
    export const ddimTimesteps: (n: number, T?: number) => number[];
    export function ddimStep(ac: Float64Array, v: ArrayLike<number>, t: number, x: Float32Array, n: number, T?: number): Float32Array<ArrayBuffer>;
    export function gaussian(n: number, seed?: number): Float32Array<ArrayBuffer>;
    /** Resizes planar float images (C x H x W) like PyTorch's bilinear `interpolate` (align_corners false), with `aa` its antialias option. */
    export function resample(src: Float32Array, C: number, H: number, W: number, OH: number, OW: number, aa: boolean): Float32Array<ArrayBuffer>;
    /** RGBA bytes (rows top to bottom) -> the VAE input: planar [-1, 1], long edge resized to `res`, replicate padded to a multiple of 8. */
    export function preprocess(rgba: ArrayLike<number>, W: number, H: number, res: number): {
        data: Float32Array<ArrayBuffer>;
        nh: number;
        nw: number;
        PH: number;
        PW: number;
    };
    export interface MarigoldProgress {
        key: string;
        loaded: number;
        total: number;
        cached: boolean;
    }
    export interface MarigoldWebOptions {
        /** the onnxruntime-web module (`onnxruntime-web/webgpu`) */
        ort: any;
        /** URL of the model set index (models.json). Default {@link MARIGOLD_MODELS} */
        models?: string;
        /** Cache API store for the model files (about 1.9 GB per task); null to not cache. Not available on http or in sandboxed pages */
        cacheName?: string | null;
        /** onnxruntime execution provider. Default 'webgpu' ('wasm' runs, very slowly) */
        provider?: string;
        /** onnxruntime graph optimization level. Default 'all' */
        optimization?: string;
    }
    export interface MarigoldPredictOptions {
        task?: MarigoldTask;
        /** DDIM steps; 4 is the model default (1 to 2 run, but lose detail) */
        steps?: number;
        /** processing resolution of the long edge; 768 is the model default */
        resolution?: number;
        /** seed of the initial noise */
        seed?: number;
        /** the initial noise instead of the seed: targets x 4 x h/8 x w/8 of the padded input (for tests against a reference) */
        noise?: Float32Array | null;
        /** resize the maps to the input size (default), else they are at the processing resolution */
        matchInputResolution?: boolean;
        /** 'full' (the SD VAE) or 'tiny' (TAESD: about 14x faster decode, approximate); load the same one */
        decoder?: 'full' | 'tiny';
        onStep?: (i: number, n: number) => void;
    }
    export class MarigoldWeb {
        readonly ort: any;
        readonly models: string;
        readonly cacheName: string | null;
        readonly provider: string;
        readonly optimization: string;
        sessions: Record<string, any>;
        private _ac;
        private _index;
        constructor({ ort, models, cacheName, provider, optimization }: MarigoldWebOptions);
        /** WebGPU with fp16 shaders is required (the UNets are fp16). */
        static isSupported(): Promise<boolean>;
        /** The model set index: {name, rev, decoderOutput: 'raw', models: {key: {graph, graphSha256, externalData: [{path, url, size, sha256}]}}} */
        index(): Promise<any>;
        /** Download size in bytes of what {@link load} fetches for a task (not counting what is loaded already). */
        downloadSize(task: MarigoldTask, decoder?: 'full' | 'tiny'): Promise<number>;
        private _session;
        /**
         * Loads the shared VAE and the task's UNet. Each UNet holds about 1.7 GB of GPU memory: the other tasks' UNets are
         * released first unless `keepOthers`.
         */
        load(task: MarigoldTask, onProgress?: (p: MarigoldProgress) => void, { keepOthers, decoder }?: {
            keepOthers?: boolean | undefined;
            decoder?: "full" | "tiny" | undefined;
        }): Promise<void>;
        unload(task: MarigoldTask): Promise<void>;
        /** Releases all models (their GPU memory). */
        dispose(): Promise<void>;
        /** Runs one task on an RGBA image (rows top to bottom). Call {@link load} for the task (and decoder) first. */
        predict(rgba: ArrayLike<number>, W: number, H: number, { task, steps, resolution, seed, noise, matchInputResolution, decoder, onStep }?: MarigoldPredictOptions): Promise<MarigoldResult>;
    }
    /** sRGB-encoded value in [0, 1] to linear (the sRGB EOTF). */
    export const srgbToLinear: (c: number) => number;
    /** linear value to sRGB-encoded. */
    export const linearToSrgb: (c: number) => number;
    /**
     * The scale k for which photo ≈ albedo * k * shading (Marigold's shading is up to a scale, its albedo is not): the median
     * of luminance(photo) / luminance(albedo * shading) over the pixels where albedo * shading is not dark, so the residual
     * (highlights) does not pull it up.
     * @param photo - RGBA bytes, sRGB (rows top to bottom), the same size as the maps
     * @param albedo - linear H*W*3, from the 'lighting' task
     * @param shading - linear H*W*3, from the 'lighting' task
     */
    export function shadingScale(photo: ArrayLike<number>, albedo: Float32Array, shading: Float32Array, step?: number): number;
    /**
     * The irradiance basis of three.js `shGetIrradianceAt` / `SphericalHarmonics3.getIrradianceAt` (the cosine-convolved
     * real SH, coefficient order y, z, x, xy, yz, 3z²-1, xz, x²-y²): irradiance(n) = Σ coefficient[i] * basis[i](n).
     */
    export function shIrradianceBasis(x: number, y: number, z: number, out?: Float64Array<ArrayBuffer>): Float64Array<ArrayBuffer>;
    export interface LightingEstimate {
        /** 9 RGB coefficients for a three.js `LightProbe` (`sh.coefficients[i].set(...sh[i])`), in the camera frame of the normals */
        sh: [number, number, number][];
        /** the main light of an ambient + directional fit: direction towards the light (unit, camera frame) */
        direction: [number, number, number];
        /** its irradiance (three.js `DirectionalLight` color * intensity) */
        directional: [number, number, number];
        /** the constant irradiance around it (three.js `AmbientLight` color * intensity) */
        ambient: [number, number, number];
        /** relative RMS error of the SH fit and of the ambient + directional fit (0 is exact) */
        error: {
            sh: number;
            directional: number;
        };
    }
    /**
     * Fits the lighting of a photo from its normals and diffuse shading: a 9-coefficient SH irradiance (three.js `LightProbe`)
     * by least squares, and from its first band the main light direction, with an ambient + directional fit along it.
     * Only the directions the visible surfaces face are constrained; a small ridge keeps the rest near zero.
     * @param normals - H*W*3 camera-space unit normals (the 'normals' task)
     * @param shading - H*W*3 linear shading times its scale (`shadingScale`), so that irradiance = π * shading
     * @param options.step - use every step-th pixel (default 2); options.mask - per pixel weight (0 skips)
     */
    export function fitLighting(normals: Float32Array, shading: Float32Array, { step, mask, ridge }?: {
        step?: number | undefined;
        mask?: ArrayLike<number> | undefined;
        ridge?: number | undefined;
    }): LightingEstimate;
}
