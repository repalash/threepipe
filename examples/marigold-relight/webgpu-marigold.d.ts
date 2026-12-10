// Types of webgpu-marigold v0.1.0 (https://github.com/repalash/webgpu-marigold), loaded from threepipe cloud by the import map:
// https://files.threepipe.org/p/marigold-webgpu/v0.1.0/marigold-webgpu.d.ts
declare module 'webgpu-marigold' {
    export type MarigoldTask = 'normals' | 'depth' | 'appearance';
    type TargetSpace = 'normals' | 'depth' | 'srgb' | 'stack';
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
        /** normals and albedo: H*W*3 interleaved, rows top to bottom. depth (0 near .. 1 far, affine-invariant), roughness and metallic: H*W. */
        maps: Record<string, Float32Array>;
        /** ms spent in each stage: pre, encode, unet, decode */
        timings: Record<string, number>;
    }
    export function alphasCumprod(T?: number, b0?: number, b1?: number): Float64Array;
    export const ddimTimesteps: (n: number, T?: number) => number[];
    export function ddimStep(ac: Float64Array, v: ArrayLike<number>, t: number, x: Float32Array, n: number, T?: number): Float32Array<ArrayBuffer>;
    export function gaussian(n: number, seed?: number): Float32Array<ArrayBuffer>;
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
    export {};
}
