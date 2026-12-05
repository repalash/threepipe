import type {TypedType} from '../../extras/components/typeSystem'

/**
 * State property types of arrays. Without one, a default like `[0, 0, 0]` types the property as an array of the
 * literal `0`, and assigning `[1, 0, 0]` is refused. Assign a new array to change one (the state keeps the instance).
 */
export const numberArray: TypedType = {arrayOf: 'number', type: 'Array'}
export const booleanArray: TypedType = {arrayOf: 'boolean', type: 'Array'}
