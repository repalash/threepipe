// The parts of dicom-parser (MIT, cornerstonejs/dicomParser) used by the DICOM loader; the package has no types.
declare module 'dicom-parser' {
    export interface Fragment {
        offset: number
        position: number
        length: number
    }
    export interface Element {
        tag: string
        vr?: string
        length: number
        dataOffset: number
        items?: {dataSet: DataSet}[]
        encapsulatedPixelData?: boolean
        basicOffsetTable?: number[]
        fragments?: Fragment[]
    }
    export interface DataSet {
        byteArray: Uint8Array
        elements: Record<string, Element>
        string(tag: string, index?: number): string | undefined
        floatString(tag: string, index?: number): number | undefined
        intString(tag: string, index?: number): number | undefined
        uint16(tag: string, index?: number): number | undefined
        int16(tag: string, index?: number): number | undefined
        uint32(tag: string, index?: number): number | undefined
        int32(tag: string, index?: number): number | undefined
        numStringValues(tag: string): number | undefined
    }
    export interface ParseDicomOptions {
        untilTag?: string
        inflater?: (byteArray: Uint8Array, position: number) => Uint8Array
    }
    export function parseDicom(byteArray: Uint8Array, options?: ParseDicomOptions): DataSet
    export function readEncapsulatedImageFrame(dataSet: DataSet, pixelDataElement: Element, frameIndex: number, basicOffsetTable?: number[], fragments?: Fragment[]): Uint8Array
    export function readEncapsulatedPixelDataFromFragments(dataSet: DataSet, pixelDataElement: Element, startFragmentIndex: number, numFragments?: number, fragments?: Fragment[]): Uint8Array
    export function createJPEGBasicOffsetTable(dataSet: DataSet, pixelDataElement: Element, fragments?: Fragment[]): number[]
    const dicomParser: {
        parseDicom: typeof parseDicom
        readEncapsulatedImageFrame: typeof readEncapsulatedImageFrame
        readEncapsulatedPixelDataFromFragments: typeof readEncapsulatedPixelDataFromFragments
        createJPEGBasicOffsetTable: typeof createJPEGBasicOffsetTable
    }
    export default dicomParser
}
