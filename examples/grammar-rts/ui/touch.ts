/** A touch screen (no fine pointer: a phone, a tablet): the guide and the panels say tap, drag, pinch and twist */
export const TOUCH = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches
