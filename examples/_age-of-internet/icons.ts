import {ResourceId, trait} from './sim.js'

/** What is no thing, but has a picture */
type Sign = 'clock' | 'question' | 'say'

/** Pictures of what there is, 48 wide. Something without one is a square in its colour */
const PICTURES: Partial<Record<ResourceId | Sign, string>> = {
    clock: '<circle cx="24" cy="24" r="19" fill="#fff" stroke="#33586b" stroke-width="4"/><path d="M24 12v12l8 5" fill="none" stroke="#33586b" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>',
    question: '<path d="M6 8h36v25H23l-9 9v-9H6z" fill="#33586b" stroke="#33586b" stroke-width="3" stroke-linejoin="round"/><text x="24" y="28.500" text-anchor="middle" font-size="23" font-weight="800" fill="#fff">?</text>',
    say: '<path d="M6 8h36v25H25l9 9v-9H6z" fill="#0e8a86" stroke="#0e8a86" stroke-width="3" stroke-linejoin="round"/><path d="M13 17h22M13 24h15" stroke="#fff" stroke-width="3.500" stroke-linecap="round"/>',
    cash: '<ellipse cx="24" cy="37" rx="17" ry="7" fill="#c98f0c"/><ellipse cx="24" cy="32" rx="17" ry="7" fill="#ffcf1a"/><ellipse cx="24" cy="25" rx="17" ry="7" fill="#c98f0c"/><ellipse cx="24" cy="20" rx="17" ry="7" fill="#ffcf1a"/><ellipse cx="24" cy="13" rx="17" ry="7" fill="#c98f0c"/><ellipse cx="24" cy="9" rx="17" ry="7" fill="#ffcf1a"/>',
    apples: '<path d="M24 14c-9-6-18 0-16 12 2 11 9 17 16 13 7 4 14-2 16-13 2-12-7-18-16-12z" fill="#c4372a"/><path d="M24 14c0-5 2-8 6-10" fill="none" stroke="#6b4a2a" stroke-width="3" stroke-linecap="round"/>',
    computer: '<rect x="8" y="7" width="32" height="26" rx="4" fill="#e3d9bd"/><rect x="12" y="11" width="24" height="16" rx="2" fill="#0d3a22"/><path d="M15 16h12M15 21h8" stroke="#7dffa8" stroke-width="2.500"/><rect x="5" y="35" width="38" height="7" rx="2.500" fill="#cfc4a2"/>',
    tv: '<path d="M17 4l7 9 7-9" fill="none" stroke="#5a6468" stroke-width="2.500"/><rect x="5" y="13" width="38" height="27" rx="4" fill="#8a5a33"/><rect x="9" y="17" width="23" height="19" rx="4" fill="#5b6f6c"/><circle cx="37.500" cy="21" r="2.500" fill="#efe4c8"/><circle cx="37.500" cy="29" r="2.500" fill="#efe4c8"/>',
    wood: '<g stroke="#8a5a33" stroke-width="1.500"><rect x="4" y="9" width="40" height="9" rx="2" fill="#d3a062"/><rect x="7" y="20" width="37" height="9" rx="2" fill="#c08a4e"/><rect x="4" y="31" width="38" height="9" rx="2" fill="#d3a062"/></g>',
    program: '<rect x="6" y="4" width="36" height="40" rx="3" fill="#22292c"/><path d="M6 18h36v23q0 3-3 3H9q-3 0-3-3z" fill="#b0418c"/><rect x="13" y="23" width="22" height="13" rx="1.500" fill="#fffdf5"/><path d="M17 28h14M17 32h9" stroke="#22292c" stroke-width="2"/><circle cx="24" cy="11" r="3.500" fill="#8b979c"/>',
    book: '<path d="M8 8q0-3 3-3h27v34H11q-3 0-3 3z" fill="#c4372a"/><path d="M38 39H11q-3 0-3 2.500T11 44h27z" fill="#fff" stroke="#c4372a" stroke-width="1.500"/><path d="M16 14h15M16 20h10" stroke="#fff" stroke-width="2.500"/>',
    puzzles: '<rect x="6" y="6" width="36" height="36" rx="2" fill="#fff" stroke="#33434d" stroke-width="2"/><path d="M6 6h12v12H6zM30 6h12v12H30zM18 18h12v12H18zM6 30h12v12H6zM30 30h12v12H30z" fill="#33434d"/>',
    map: '<rect x="5" y="7" width="38" height="34" rx="2" fill="#22305c"/><path d="M12 32l9-14 9 8 7-13" fill="none" stroke="#8fa3e0" stroke-width="1.500"/><g fill="#ffe27a"><circle cx="12" cy="32" r="2.500"/><circle cx="21" cy="18" r="3"/><circle cx="30" cy="26" r="2.500"/><circle cx="37" cy="13" r="3"/></g>',
    fed: '<path d="M12 4v11q0 5 4 5t4-5V4M16 4v40" fill="none" stroke="#c9772b" stroke-width="3.500" stroke-linecap="round"/><path d="M32 44V4q7 4 7 14 0 7-7 8" fill="#c9772b" stroke="#c9772b" stroke-width="3.500" stroke-linecap="round" stroke-linejoin="round"/>',
    energy: '<path d="M28 3L9 27h12l-3 18 20-26H26z" fill="#ffcf1a" stroke="#b87a00" stroke-width="2.500" stroke-linejoin="round"/>',

    // what you can do
    canBuild: '<rect x="8" y="7" width="32" height="26" rx="4" fill="#e3d9bd"/><rect x="12" y="11" width="24" height="16" rx="2" fill="#0d3a22"/><path d="M15 16h12M15 21h8" stroke="#7dffa8" stroke-width="2.500"/><rect x="5" y="35" width="38" height="7" rx="2.500" fill="#cfc4a2"/>',
    canStand: '<path d="M10 14v27M38 14v27" stroke="#8a5a33" stroke-width="3.500"/><rect x="4" y="5" width="40" height="14" rx="2" fill="#fffdf5" stroke="#c43a2c" stroke-width="2.500"/><path d="M10 12h28" stroke="#c43a2c" stroke-width="4" stroke-dasharray="5 2.500"/><rect x="4" y="27" width="40" height="6" rx="1.500" fill="#d3a062"/>',
    canStock: '<rect x="14" y="17" width="20" height="15" rx="3" fill="#e3d9bd"/><rect x="17" y="20" width="14" height="9" rx="1.500" fill="#0d3a22"/><path d="M24 2v11M18.500 8l5.500 5.500L29.500 8" fill="none" stroke="#2f7d3b" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M10 36v9M38 36v9" stroke="#8a5a33" stroke-width="3.500"/><rect x="4" y="32" width="40" height="6" rx="1.500" fill="#d3a062"/>',
    canCode: '<rect x="5" y="6" width="38" height="29" rx="4" fill="#e3d9bd"/><rect x="9" y="10" width="30" height="20" rx="2" fill="#0d3a22"/><path d="M20 15l-5 5 5 5M28 15l5 5-5 5" fill="none" stroke="#7dffa8" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><rect x="3" y="37" width="42" height="7" rx="2.500" fill="#b0418c"/>',
    canFetch: '<path d="M17 4l7 9 7-9" fill="none" stroke="#5a6468" stroke-width="2.500"/><rect x="5" y="13" width="38" height="27" rx="4" fill="#8a5a33"/><rect x="9" y="17" width="23" height="19" rx="4" fill="#5b6f6c"/><circle cx="37.500" cy="21" r="2.500" fill="#efe4c8"/><circle cx="37.500" cy="29" r="2.500" fill="#efe4c8"/>',
    canTend: '<path d="M12 15L24 4l12 11" fill="none" stroke="#8a5a33" stroke-width="3" stroke-linejoin="round"/><rect x="3" y="15" width="42" height="22" rx="4" fill="#2f7d3b"/><text x="24" y="30.500" text-anchor="middle" font-size="12.500" font-weight="800" fill="#fff">OPEN</text>',
    canEat: '<path d="M22 15C14 10 5 15 7 26c2 9 8 15 15 11 7 4 13-2 15-11 2-11-7-16-15-11z" fill="#c4372a"/><path d="M22 15c0-5 2-8 6-10" fill="none" stroke="#6b4a2a" stroke-width="3" stroke-linecap="round"/><circle cx="36" cy="22" r="8" fill="#fffdf5"/><circle cx="30" cy="18" r="4" fill="#fffdf5"/>',
    canSleep: '<path d="M5 12v28M43 28v12" stroke="#8a5a33" stroke-width="4" stroke-linecap="round"/><rect x="5" y="25" width="38" height="10" rx="2" fill="#3f7fc0"/><rect x="8" y="18" width="13" height="8" rx="3" fill="#fff" stroke="#c9c3ae"/>',
    canBuy: '<circle cx="17" cy="17" r="7" fill="#c4372a"/><circle cx="30" cy="16" r="7" fill="#a9bf3a"/><path d="M8 19h32l-3 23H11z" fill="#d9b98a"/><path d="M8 19h32l-1 5H9z" fill="#c19f6d"/>',
}
export const icon = (what: ResourceId | Sign) => `<svg viewBox="0 0 48 48" aria-hidden="true">${PICTURES[what] ?? `<rect x="7" y="7" width="34" height="34" rx="7" fill="${trait(what as ResourceId, 'color')}"/>`}</svg>`
/** Again and again */
export const AGAIN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.500 12a7.500 7.500 0 1 1-2.300-5.400" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/><path d="M20 2.500v6.500h-6.500z" fill="currentColor"/></svg>'
