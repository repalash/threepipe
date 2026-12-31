// The small models of this page, and how large each is to load (megabytes, as the browser gets them).

/** copies of those the page cannot do without (`ours`); the others come from Hugging Face, which lets one address load only so much in a while */
export const COPIES = 'https://files.threepipe.org/p/grammar-sandbox-models/'
export const MODELS = {
    /** decides what they do: MIT */
    mind: {id: 'MoritzLaurer/deberta-v3-xsmall-zeroshot-v1.1-all-33', task: 'judge', dtype: 'q8', mb: 96, ours: true},
    /** sentences to numbers: Apache-2.0 */
    sense: {id: 'Xenova/all-MiniLM-L6-v2', task: 'feature-extraction', dtype: 'q8', mb: 23, ours: true},
    /** speech to words, English: MIT */
    ears: {id: 'onnx-community/moonshine-tiny-ONNX', task: 'automatic-speech-recognition', dtype: 'q8', mb: 28, ours: false},
    /** words to words: LFM Open License 1.0 */
    voice: {id: 'LiquidAI/LFM2.5-350M-ONNX', task: 'text-generation', dtype: 'q4f16', mb: 255, ours: false},
} as const
export type ModelId = keyof typeof MODELS
