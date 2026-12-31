// The small models of this page, and how large each is to load (megabytes, as the browser gets them).

export const MODELS = {
    /** sentences to numbers: Apache-2.0 */
    sense: {id: 'Xenova/all-MiniLM-L6-v2', task: 'feature-extraction', dtype: 'q8', mb: 23},
    /** speech to words, English: MIT */
    ears: {id: 'onnx-community/moonshine-tiny-ONNX', task: 'automatic-speech-recognition', dtype: 'q8', mb: 28},
    /** words to words: LFM Open License 1.0 */
    voice: {id: 'LiquidAI/LFM2.5-350M-ONNX', task: 'text-generation', dtype: 'q4f16', mb: 255},
} as const
export type ModelId = keyof typeof MODELS
