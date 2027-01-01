import {
    Box3, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, type ICamera, type IMaterial, InstancedMesh, type MaterialExtension, Matrix4, Object3D, type PerspectiveCamera,
    PhysicalMaterial, Quaternion, type Texture, Vector2, Vector3, Vector4,
} from 'threepipe'
import {random} from '../looklab/plants.js'
import {dressMaterial, KIND} from '../looklab/style.js'
import {YEAR_GLSL} from '../motion/year.js'
import {BEYOND, beyondUniforms, TURNS} from './beyond.js'
import {BORDER, borderUniforms, RIPPLES} from './border.js'
import {PICTURES} from './rockface.js'
import {CROP, cropUniforms} from './crop.js'
import {EARTHEN, MARKED, MARKS, Marks, markUniforms, SLOPED} from './marks.js'
import {type Flowers, MEADOW_GLSL, meadowUniforms} from './meadow.js'
import {STATE, streamUniforms} from './stream.js'

// The field's grass: the look lab's turf (looklab/scene.ts: a triangle a blade, dark at the foot and light at the tip,
// longer in the lush patches) over a whole map. Blades grow in tiles where the camera looks. Each knows its rank: far
// off, where a blade is thinner than a pixel, only the first ranks stand, wider, so the field stays as full; a blade
// shrinks away as its rank goes, and nothing pops. What a blade looks like depends on where it stands, not on its tile.

/** metres a side of a tile, tiles different from one another */
export const TILE = 4
const KINDS = 3

/** What grass is like (items/: `grass`, `blade`, `grass-green`); metres */
export interface GrassLike {
    perMetre: number
    /** the shortest and tallest blades, how much longer they are in lush patches */
    low: number
    high: number
    lush: number
    width: number
    lean: number
    /** the light at a blade's foot, and on the ground between them (0..1) */
    foot: number
    between: number
    /** deep, sunny, in the shade */
    greens: [string, string, string]
}
/** the share of the blades a batch draws, most to least */
const SHARES = [1, 0.8, 0.62, 0.48, 0.36, 0.27, 0.2, 0.15, 0.1]

/** how much of the close-up grass stands at a place, by the pixels a metre has there; the ground reckons with it too */
export const SHARE = YEAR_GLSL + BORDER + STATE + CROP + MEADOW_GLSL + BEYOND + /* glsl */`
uniform float grassPixels; // pixels a metre has at one metre from the camera
uniform float grassDense;
uniform vec4 grassLike; // the lush patches' extra height, the lean, and a round place without grass: its radius
uniform vec2 grassClear; // (its middle)
uniform sampler2D landMap; // the land (land.ts): height, cover
uniform vec3 landSize; // metres a side, samples a side, the cells' lines drawn (0..1)
uniform vec4 landPick; // the cells picked: their middle, half a side, 1
uniform float landCell;
uniform vec3 landEarth;
uniform vec4 landRock; uniform sampler2D rkTop, rkFace;
uniform vec4 landBeach; // the Big land: the colour of the sand by the sea, and up to which height
uniform vec4 landHold; // what is held over the land: its middle, half its width and depth
uniform vec2 landHeld; // how much it is there (0..1), and whether it can stand there (1: yes)
uniform vec3 cropRipe, cropGreen;
vec4 landAll(vec2 p) { return texture2D(landMap, ((p / landSize.x + 0.5) * (landSize.y - 1.0) + 0.5) / landSize.y); }
vec2 landAt(vec2 p) { return landAll(p).rg; }
/* the way up: how much it rises a metre along x and z */
vec2 landRise(vec2 p) { return landAll(p).ba * beyondTurn(p); }
/* grass keeps to what is grown over and not too steep */
float landGrown(vec2 p, vec2 rise, float cover) { cover *= 1.0 - smoothstep(0.25, 0.95, meadowBare(meadowAt(p)) + 0.75 * (borderNoise(p * 1.6) - 0.5) + 0.45 * (borderNoise(p * 4.7) - 0.5)) * 0.9; float ragged = 0.16 * sin(p.x * 2.3 + 1.9 * sin(p.y * 1.7)) + 0.12 * sin(p.y * 4.1 + 1.3 * sin(p.x * 3.3)); return smoothstep(0.42, 0.58, cover + ragged * (1.0 - abs(cover * 2.0 - 1.0))) * (1.0 - smoothstep(1.05, 1.4, length(rise))); }
float landGrown(vec2 p, vec2 rise) { return landGrown(p, rise, landAt(p).y); }
/* and what the ground's state takes away: a trodden path, a stream's bed (state.ts) */
float landWorn(vec2 p, vec4 s) { return smoothstep(0.32, 0.62, s.b + 0.30 * (borderNoise(p * 1.9) - 0.5) + 0.22 * (borderNoise(p * 5.3) - 0.5)); }
/* on a relief: rock and loose stone where it is steep, and near the sea (landRock: their colour; 0: no relief; 2: the Big land, whose shore is a beach) */
float landRocky(vec2 p, vec2 rise, float y) { return landRock.w <= 0.0 ? 0.0 : max(smoothstep(0.34, 0.56, length(rise) * (landRock.w > 1.5 ? 0.72 : 1.0) + 0.34 * (borderNoise(p * 0.55) - 0.5) + 0.16 * (borderNoise(p * 2.1) - 0.5)), landRock.w > 1.5 ? 0.0 : 1.0 - smoothstep(1.2, 2.6, y + 1.2 * (borderNoise(p * 0.4) - 0.5))); }
float landBed(vec4 s) { return smoothstep(0.975, 0.992, s.r); }
/* sand by a stream turns green, from the bank outwards, some way and no further: metres of sand left of it */
float landGreens(vec2 p, vec4 s, float metres) {
    if (s.r <= 0.02) return metres;
    float up = smoothstep(1.2, 8.0, streamSince(s)), far = (1.0 - s.r) * 9.0;
    return min(metres, far + 2.2 - up * (3.2 + 2.6 * borderNoise(p / 5.0 + 3.0)));
}
/* the cells, when asked for: their lines, those picked lighter */
vec3 landLines(vec3 c, vec2 p, float px) {
    vec2 f = abs(fract((p + landSize.x * 0.5) / landCell + 0.5) - 0.5) * landCell;
    float w = max(0.025, 1.3 / px), line = (1.0 - smoothstep(w, w * 2.0, min(f.x, f.y))) * landSize.z * step(max(abs(p.x), abs(p.y)), landSize.x * 0.5);
    vec2 q = abs(p - landPick.xy);
    if (landHeld.x > 0.0) {
        // the squares only about what is held, paler outwards; where it would stand, all of it
        vec2 h = abs(p - landHold.xy) - landHold.zw;
        float far = length(max(h, 0.0)), in_ = 1.0 - smoothstep(-0.05, 0.05, max(h.x, h.y)), rim = 1.0 - smoothstep(0.05, 0.12, abs(max(h.x, h.y)));
        float grid = (1.0 - smoothstep(w * 0.6, w * 1.3, min(f.x, f.y))) * (1.0 - smoothstep(0.0, 6.0, far)) * 0.5;
        vec3 yes = mix(vec3(1.0, 0.30, 0.22), vec3(1.0, 0.95, 0.62), landHeld.y);
        c = mix(c, vec3(1.0), grid * landHeld.x);
        c = mix(c, yes, (in_ * 0.42 + rim * 0.5) * landHeld.x);
    }
    c = mix(c, vec3(1.0, 0.86, 0.35), landPick.w * 0.42 * step(max(q.x, q.y), landPick.z));
    return mix(c, vec3(0.93), line * 0.62);
}
uniform vec4 grassDeep; // how much light there is: at a blade's foot, on the ground under thick grass, and where none stands; how blue the dark is
/* what a meadow is there, in its colour; its flowers once they are too small to be drawn one by one */
void meadowOn(inout vec3 c, inout vec3 shade, vec2 p, vec4 m, float px, float grass, float snow) {
    // (snow lies over its tones too: they were stains in it)
    vec3 tone = mix(vec3(1.0), meadowTone(m.r, meadowLong(m)), grass * (1.0 - snow));
    c *= tone;
    shade *= mix(vec3(1.0), tone, 0.6);
    float far = (1.0 - smoothstep(8.0, 26.0, px)) * m.g * grass * (1.0 - labYear.x) * (1.0 - snow);
    if (far > 0.0) {
        vec2 g = p * 2.6, i = floor(g), f = fract(g) - 0.25 - 0.5 * vec2(yearHash(i), yearHash(i + 5.0));
        float dot_ = step(yearHash(i + 11.0), 0.75 * m.g) * (1.0 - smoothstep(0.16, 0.26, length(f))), fine = smoothstep(4.0, 9.0, px);
        vec3 one = flowerColour(m.b, yearHash(i + 23.0));
        float much = far * mix(0.34, 0.95 * dot_, fine);
        c = mix(c, one * 0.85, much);
        shade = mix(shade, one * vec3(0.40, 0.42, 0.62), much);
    }
}
float grassShare(float px) { return clamp(pow(px / 76.0, 1.4), 0.0, 1.0) * smoothstep(7.0, 20.0, px) * grassDense; }
vec3 grassDark(float k) { return k * mix(vec3(1.0), vec3(0.72, 1.0, 1.28), grassDeep.w * (1.0 - k)); }
`
const BROAD = /* glsl */`
#include <color_fragment>
labBroad = 1.0 - smoothstep(16.0, 80.0, grassPixels / max(1.0, length(vViewPosition)));
`
/** (before the look's shading: how much is grown over here, and the earth where it is not) */
/** A wood far off: each crown a dome with its light and its dark side, no tree at all. Past where one can go (beyond.ts) */
const CANOPY = /* glsl */`
if (beyondWood > 0.02) {
    vec2 p = (cameraPosition - vViewPosition * mat3(viewMatrix)).xz;
    float cell = 6.8, dots = grassPixels / max(1.0, length(vViewPosition)) * cell, near = 9.0;
    vec2 g = p / cell, i = floor(g), f = fract(g), to = vec2(0.0), who = vec2(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        vec2 o = vec2(float(x), float(y)), h = vec2(borderHash(i + o), borderHash(i + o + 57.0)), d = o + h - f;
        float l = dot(d, d) / mix(0.35, 1.25, borderHash(i + o + 23.0));
        if (l < near && borderHash(i + o + 91.0) < 0.25 + beyondWood * 1.1) { near = l; to = d; who = i + o; }
    }
    float tone = clamp(borderHash(who + 13.0) * 0.6 + 0.9 * (borderNoise(p / 55.0) - 0.28), 0.0, 1.0), dome = clamp(1.0 - near * 1.6, 0.0, 1.0), fine = smoothstep(2.0, 6.0, dots), there = mix(smoothstep(0.15, 0.6, beyondWood), smoothstep(0.0, 0.12, dome) * smoothstep(0.05, 0.3, beyondWood), fine);
    vec3 leaf = mix(vec3(0.020, 0.105, 0.045), vec3(0.070, 0.190, 0.035), tone * tone);
    leaf = mix(leaf, mix(vec3(0.55, 0.13, 0.015), vec3(0.62, 0.33, 0.02), fract(tone * 7.0)), labYear.x * smoothstep(0.10, 0.28, fract(tone * 13.0)));
    leaf = mix(leaf, vec3(0.62, 0.68, 0.80), 0.72 * labYear.y);
    diffuseColor.rgb = mix(diffuseColor.rgb, leaf * mix(0.80, 0.22 + 1.0 * sqrt(dome), fine), there);
    normal = normalize(mix(normal, normalize((viewMatrix * vec4(-to.x * 1.5, 0.55, -to.y * 1.5, 0.0)).xyz), there * fine * 0.85));
}
`
const EARTH = /* glsl */`
{
    vec2 p = (cameraPosition - vViewPosition * mat3(viewMatrix)).xz, rise = landRise(p);
    // (the Big land goes on past its edge as it is there)
    bool off = landRock.w < 1.5 && beyondHalf <= 0.0 && max(abs(p.x), abs(p.y)) > landSize.x * 0.5;
    vec4 state = off ? vec4(0.0) : stateAt(p);
    // (far past it another one: beyond.ts)
    float away = beyondFar(p), high = landAt(p).x;
    vec4 there = vec4(0.0);
    // (roads, trodden ground and streams are not mirrored: they are somebody's)
    if (beyondHalf > 0.0) { float mine = 1.0 - smoothstep(0.0, 3.0, beyondPast(p)); state.b *= mine; state.rg *= max(mine, beyondRiver); }
    if (away > 0.0) { there = beyondAt(p); state *= 1.0 - away; high = mix(high, there.r, away); rise *= 1.0 - away; }
    float worn = landWorn(p, state), bed = landBed(state), wet = step(0.0, streamSince(state)) * step(0.02, state.r);
    float rocky = off ? 0.0 : mix(landRocky(p, rise, high), smoothstep(0.3, 0.6, there.b + 0.25 * (borderNoise(p * 0.11) - 0.5)), away);
    float grown = off ? 1.0 : landGrown(p, rise) * (1.0 - worn) * (1.0 - bed) * (1.0 - rocky), metres = landGreens(p, state, mix(borderMetres(p), there.g, away));
    // (sand lies on the level: a step's face stays earth)
    float laid = off ? 0.0 : 1.0 - borderGrass(p, metres, fwidth(metres) * 1.5), sandy = laid * (1.0 - smoothstep(0.9, 1.3, length(rise)));
    // (nor does grass cling to it there)
    grown *= 1.0 - laid * smoothstep(0.5, 0.9, length(rise));
    sandy *= 1.0 - bed;
    // a field: tilled in rows; under what stands there little light; stubble leaves its straw about
    vec4 crop = off || beyondPast(p) > 0.0 ? vec4(0.0) : cropAt(p);
    float sown = smoothstep(0.44, 0.56, crop.r + 0.10 * (borderNoise(p * 3.1) - 0.5));
    sandy *= 1.0 - sown;
    grown *= 1.0 - sown;
    labGrass = grown * (1.0 - sandy);
    // (worn thin among grass it is dry and pale, not mud)
    labBare = mix(landEarth, vec3(0.44, 0.335, 0.185) * (0.82 + 0.36 * borderNoise(p * 2.3)), 0.72 * meadowBare(meadowAt(p)));
    // a stream's bed: gravel, each stone a colour of its own, sand between them
    if (bed > 0.0) {
        vec3 gravel = vec3(0.0);
        float top = 0.0;
        for (int k = 0; k < 2; k++) {
            float scale = k == 0 ? 2.1 : 5.2;
            vec2 g = p * scale + 0.25 * vec2(borderNoise(p * 1.7), borderNoise(p * 1.7 + 5.0)) + float(k) * 7.0, i = floor(g), f = fract(g), who = vec2(0.0);
            float near = 9.0;
            for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
                vec2 o = vec2(float(x), float(y)), h = vec2(borderHash(i + o), borderHash(i + o + 57.0)), d = o + 0.15 + 0.7 * h - f;
                d = vec2(d.x * (0.75 + 0.5 * h.y), d.y * (0.75 + 0.5 * h.x));
                float l = dot(d, d);
                if (l < near) { near = l; who = i + o; }
            }
            float pick = borderHash(who + 3.0), there = step(k == 0 ? 0.52 : 0.18, borderHash(who + 13.0)), round_ = smoothstep(0.17, 0.12, near) * there;
            vec3 one = pick < 0.35 ? vec3(0.40, 0.39, 0.37) : pick < 0.6 ? vec3(0.52, 0.44, 0.33) : pick < 0.85 ? vec3(0.30, 0.33, 0.33) : vec3(0.60, 0.56, 0.50);
            one *= 0.72 + 0.42 * smoothstep(0.15, 0.0, near) + 0.15 * borderHash(who + 23.0);
            if (k == 0) { gravel = one; top = round_; } else gravel = mix(mix(vec3(0.46, 0.38, 0.27) * (0.62 + 0.3 * borderNoise(p * 9.0)), one, round_), gravel, top);
        }
        labBare = mix(labBare, gravel, bed);
        labStony *= 1.0 - bed;
    }
    // (loose stone, pale; bare earth where it meets the grass)
    // (high up in the Big land's mountains all of it is stone)
    if (landRock.w > 1.5) rocky = max(rocky, (1.0 - away) * smoothstep(6.0, 12.0, high + 4.0 * (borderNoise(p * 0.06) - 0.5)));
    beyondWood = away * there.a;
    if (landRock.w > 0.0) labBare = mix(landEarth * 1.1, texture2D(rkTop, p / 4.0).rgb * (0.86 + 0.16 * borderNoise(p * 0.4)), smoothstep(0.25, 0.75, rocky + 0.5 * (borderNoise(p * 0.8 + 5.0) - 0.5)));
    labSandy = landBeach.w > 0.0 ? mix(landBeach.rgb, borderSand, smoothstep(landBeach.w * 0.5, landBeach.w, high + 1.5 * (borderNoise(p * 0.11) - 0.5))) : borderSand;
    if (sown > 0.0) {
        float up = cropGrown(crop, 0.5), cut = step(0.5, crop.b), row = 0.5 + 0.5 * cos(p.x / 0.21052632 * 6.2831853), fine = 1.0 - smoothstep(0.05, 0.12, fwidth(p.x));
        vec3 field = landEarth * mix(vec3(0.86), vec3(0.62 + 0.50 * row), fine) * mix(vec3(1.0), vec3(0.26, 0.40, 0.30), smoothstep(0.10, 0.60, up) * (1.0 - cut));
        // (from too far for a stalk: the field's own colour)
        float far = 1.0 - smoothstep(7.0, 16.0, grassPixels / max(1.0, length(vViewPosition)));
        field = mix(field, mix(cropGreen * 0.8, cropRipe * 0.92, smoothstep(0.66, 0.98, up)), far * smoothstep(0.2, 0.6, up) * (1.0 - cut));
        // (straws lie every way, fine ones)
        vec2 q = p * 3.0 + 0.6 * vec2(borderNoise(p * 2.0), borderNoise(p * 2.0 + 7.0));
        float straw = 0.0;
        for (int k = 0; k < 4; k++) { float a = 0.5 + float(k) * 0.83; vec2 d = vec2(cos(a), sin(a)); straw = max(straw, smoothstep(0.70, 0.80, borderNoise(vec2(dot(q, d) * 1.1, dot(q, vec2(-d.y, d.x)) * 13.0) + float(k) * 19.0))); }
        field = mix(field, cropRipe * (0.70 + 0.35 * borderNoise(p * 14.0)), cut * (0.22 + 0.70 * straw * (1.0 - smoothstep(0.02, 0.07, fwidth(p.x)))));
        labBare = mix(labBare, field, sown);
        labStony = 1.0 - 0.92 * sown;
    }
    // a wall of the land: rock in layers, each its own colour, a little aslant; joints across them, dark under each ledge. (Only
    // where it falls as far as a man is high: a bank's edge stays earth)
    float steep = length(rise);
    if (!off && steep > 0.45) {
        vec2 down = rise / steep;
        float falls = landAt(p + down * 0.9).x - landAt(p - down * 0.9).x, far_ = landAt(p + down * 2.4).x - landAt(p - down * 2.4).x, wall = max(smoothstep(0.85, 1.2, steep + 0.35 * (borderNoise(p * 1.1) - 0.5)) * smoothstep(1.1, 1.9, falls), smoothstep(0.45, 0.7, steep) * smoothstep(3.0, 4.4, far_));
        if (wall > 0.0) {
            // (the rock that is carved about it wears the same: rockface.ts)
            float up = (cameraPosition - vViewPosition * mat3(viewMatrix)).y, v = (up + 0.10 * p.x + 0.055 * p.y) / 6.0 + 0.13;
            vec3 stone = mix(texture2D(rkFace, vec2(p.x / 6.0, v)).rgb, texture2D(rkFace, vec2(p.y / 6.0, v)).rgb, smoothstep(0.32, 0.68, down.x * down.x)) * (0.84 + 0.2 * borderNoise(p * 0.3 + up * 0.2));
            labBare = mix(labBare, stone, wall);
            labStony *= 1.0 - wall;
        }
    }
    // (what the feet loosen, and the stones in it: marks.ts)
    labLoose = labStony;
    labTrod = state.b;
    labStony *= 1.0 - 0.9 * worn;
    labSandLike = sandLike;
    if (sandWet.w > 0.0) {
        // how far above the water (it creeps higher here, lower there), and the lines the last tides left
        float above = landAt(p).x - sandWet.x + 0.05 * (borderNoise(p * 0.45) - 0.5) + 0.03 * (borderNoise(p * 1.7) - 0.5);
        labSandWet = 1.0 - smoothstep(sandWet.y, sandWet.y + sandWet.z, above);
        labSandTide = above - sandWet.y;
        // (under water it is seen through water: that makes it dark, not this)
        labSandWet *= mix(1.0, 0.22, smoothstep(0.0, 0.14, sandWet.x - landAt(p).x));
    }
    // (trodden sand lies closer; by water the earth is dark)
    float damp = wet * smoothstep(0.86, 0.97, state.r + 0.05 * (borderNoise(p * 1.3) - 0.5));
    labSandWet = max(labSandWet, max(damp, 0.22 * worn));
    labBare *= 1.0 - 0.45 * damp;
    labSand = sandy / max(0.001, sandy + (1.0 - sandy) * (1.0 - grown));
}
`
const PARS = SHARE + MARKS + /* glsl */`
varying float vGrassTrod;
varying float vGrassUp;
varying float vGrassGust;
varying vec4 vGrassMead;
varying vec3 vGrassAt;
attribute vec4 blade; // a tip's lean (x, z), its height, 1; a foot's place across (x, z), 0, 0
attribute float rank;
`
const RISE = /* glsl */`
#include <beginnormal_vertex>
vec3 grassAt = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
vec4 grassLand = landAll(grassAt.xz);
vec2 grassRise = grassLand.ba;
// (lit as the ground it stands on; a tile is only turned about the upright)
objectNormal = normalize(transpose(mat3(instanceMatrix)) * vec3(-grassRise.x, 1.0, -grassRise.y));
`
const PLACE = /* glsl */`
#include <begin_vertex>
{
    vec3 at = grassAt;
    float ground = grassLand.x;
    vec4 state = stateAt(at.xz);
    at.y = ground;
    float share = grassShare(grassPixels / max(1.0, distance(at, cameraPosition)));
    // it goes over the last tenth of its rank
    float stands = smoothstep(0.0, 0.12 * share + 0.004, share - rank) * smoothstep(grassLike.z, grassLike.z + 0.25, distance(at.xz, grassClear) + 0.001) * landGrown(at.xz, grassRise, grassLand.y) * smoothstep(0.0, 0.12, borderGrass(at.xz, landGreens(at.xz, state, borderMetres(at.xz)), 0.08) - 0.94 * borderHash(at.xz * 7.3)) * (1.0 - smoothstep(0.3, 0.7, texture2D(borderMap, (at.xz - borderFrom) / borderSize).g));
    stands *= (1.0 - landWorn(at.xz, state)) * (1.0 - landBed(state)) * (1.0 - step(0.47, cropAt(at.xz).r));
    stands *= 1.0 - step(0.45, landRocky(at.xz, grassRise, ground));
    // (under snow only the tallest look out)
    stands *= 1.0 - 0.80 * yearSnow(at.xz) * step(0.22, borderHash(at.xz * 3.1));
    // (grass lies down under what is held)
    if (landHeld.x > 0.0) { vec2 h = abs(at.xz - landHold.xy) - landHold.zw; stands *= 1.0 - 0.8 * landHeld.x * (1.0 - smoothstep(-0.6, 0.3, max(h.x, h.y))); }
    vGrassAt = at;
    float wide = min(3.4, 1.0 / max(0.05, share)) * stands;
    float lush = 0.5 + 0.5 * sin(at.x * 1.7 + sin(at.z * 1.3)) * sin(at.z * 1.1);
    // (its rhythm, every few metres, would be a quilt from far off)
    lush = mix(0.55, lush, smoothstep(0.22, 0.75, share / max(0.05, grassDense)));
    // (by water it grows higher)
    float tall = (blade.z + lush * lush * grassLike.x) * (1.0 + 0.75 * smoothstep(0.55, 0.95, state.r) * smoothstep(2.0, 7.0, streamSince(state))) * stands * (1.0 + 0.25 * (min(3.4, 1.0 / max(0.05, share)) - 1.0) / 2.4);
    // where feet go it is short and lies down; under a fresh print flat, and comes up again as that goes
    vGrassTrod = smoothstep(0.03, 0.40, state.b);
    float flat_ = vGrassTrod;
    if (blade.w > 0.5 && share > 0.25 && markAt.w > 0.0) flat_ = max(flat_, 0.95 * clamp(-1.6 * markDeep(at.xz) * markShown(at.xz), 0.0, 1.0));
    tall *= 1.0 - 0.68 * flat_;
    vec2 turned = blade.w > 0.5 ? blade.xy * tall * grassLike.y * (1.0 + 3.2 * flat_) : blade.xy * wide;
    // the wind: gusts run over it, between them it trembles
    vGrassMead = meadowAt(at.xz);
    float longer = meadowLong(vGrassMead);
    tall *= mix(0.72, 1.22, vGrassMead.r) * (1.0 + 1.7 * longer);
    vGrassGust = labAir.y > 0.0 ? yearGust(at.xz, labAir.x) : 0.0;
    if (labAir.y > 0.0 && blade.w > 0.5) { vec2 go = labAir.y * tall * (vec2(0.8, 0.6) * (0.04 + 0.42 * vGrassGust) + 0.09 * vec2(sin(labAir.x * 3.1 + at.x * 2.3 + rank * 20.0), cos(labAir.x * 2.7 + at.z * 2.9 + rank * 31.0))); turned += (vec3(go.x, 0.0, go.y) * mat3(instanceMatrix)).xz; }
    vGrassUp = blade.w * mix(0.75, 1.0, smoothstep(0.06, 0.16, tall));
    transformed = position + vec3(turned.x, ground + blade.w * tall, turned.y);
}
`

/** Between the blades little of the sky is seen: dark and blue at the foot, full light at the tips */
const DEEP = /* glsl */`
{
    vec3 deep = mix(grassDark(grassDeep.x), vec3(1.0), smoothstep(0.0, 0.7, vGrassUp));
    deep = mix(deep, vec3(1.0), 0.8 * labSnow);
    // (trodden: dry, yellow)
    if (vGrassTrod > 0.0) { vec3 dry = vec3(0.40, 0.385, 0.135) * (0.55 + 0.6 * vGrassUp); diffuseColor.rgb = mix(diffuseColor.rgb, dry, 0.62 * vGrassTrod * (1.0 - labSnow)); labShadeAlbedo = mix(labShadeAlbedo, dry * vec3(0.55, 0.72, 0.9), 0.5 * vGrassTrod * (1.0 - labSnow)); }
    // (where a gust lays it over it is paler)
    meadowOn(diffuseColor.rgb, labShadeAlbedo, vGrassAt.xz, vGrassMead, grassPixels / max(1.0, length(vViewPosition)), 1.0, labSnow);
    // (long grass goes to seed: pale at its tips)
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.52, 0.47, 0.20), 0.55 * meadowLong(vGrassMead) * smoothstep(0.55, 1.0, vGrassUp) * (1.0 - labSnow));
    diffuseColor.rgb *= 1.0 + 0.05 * labAir.y * vGrassGust * vGrassUp;
    diffuseColor.rgb *= deep;
    labShadeAlbedo *= deep;
    diffuseColor.rgb = landLines(diffuseColor.rgb, vGrassAt.xz, grassPixels / max(1.0, length(vViewPosition)));
}
#include <roughnessmap_fragment>
`
/** And under them: the ground as dark as the grass over it is thick; where none stands, the colour the grass has from there */
const UNDER = MARKED + /* glsl */`
{
    float share = grassShare(grassPixels / max(1.0, length(vViewPosition)));
    vec3 deep = mix(vec3(1.0), mix(vec3(grassDeep.z), grassDark(grassDeep.y), smoothstep(0.0, 0.8, share)), labGrass * (1.0 - labSnow));
    diffuseColor.rgb *= deep;
    labShadeAlbedo *= deep;
    meadowOn(diffuseColor.rgb, labShadeAlbedo, labWorld.xz, meadowAt(labWorld.xz), grassPixels / max(1.0, length(vViewPosition)), labGrass, labSnow);
    diffuseColor.rgb = landLines(diffuseColor.rgb, labWorld.xz, grassPixels / max(1.0, length(vViewPosition)));
}
#include <roughnessmap_fragment>
`

/** One tile's blades, in the order they go */
function tile(seed: number, like: GrassLike): BufferGeometry {
    const rand = random(seed), n = Math.round(TILE * TILE * like.perMetre), p = new Float32Array(n * 9), b = new Float32Array(n * 12), c = new Float32Array(n * 9), r = new Float32Array(n * 3), nn = new Float32Array(n * 9)
    for (let i = 0; i < n; i++) {
        const x = rand() * TILE, z = rand() * TILE, a = rand() * Math.PI * 2, w = like.width * (0.353 + rand() * 0.294), h = like.low + rand() * (like.high - like.low), t = 0.72 + rand() * 0.5, dx = Math.cos(a) * w, dz = Math.sin(a) * w
        for (let k = 0; k < 3; k++) {
            p.set([x, 0, z], i * 9 + k * 3)
            nn.set([0, 1, 0], i * 9 + k * 3)
            r[i * 3 + k] = i / n
            b.set(k === 0 ? [-dx, -dz, 0, 0] : k === 1 ? [dx, dz, 0, 0] : [rand() - 0.5, rand() - 0.5, h, 1], i * 12 + k * 4)
            c.set(k < 2 ? [0.066 * t, 0.11 * t, 0.028 * t] : [0.18 * t, 0.3 * t, 0.075 * t], i * 9 + k * 3)
        }
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(p, 3))
    g.setAttribute('normal', new Float32BufferAttribute(nn, 3))
    g.setAttribute('color', new Float32BufferAttribute(c, 3))
    g.setAttribute('blade', new Float32BufferAttribute(b, 4))
    g.setAttribute('rank', new Float32BufferAttribute(r, 1))
    return g
}

export type Span = [lowest: number, highest: number]
/** The tiles of the ground in the picture, each with its corner, its place in the grid and how near it is */
export function tilesInSight(c: PerspectiveCamera, size: number, /** the lowest and the highest ground there is */ [lowest, highest]: Span, ground: (x: number, z: number, side: number) => [number, number], each: (x: number, z: number, tx: number, tz: number, near: number) => void, /** so far past the edge too (metres) */ past = 0) {
    // the ground in the picture: its corners' rays down to it
    const v = new Vector3(), p0 = new Vector3(), box = new Box3()
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        v.set(x, y, 0.5).applyMatrix4(c.projectionMatrixInverse).applyMatrix4(c.matrixWorld).sub(c.position).normalize()
        // (a ray that hardly falls: as far as grass shows at all)
        const t = v.y < -0.02 ? Math.min((lowest - c.position.y) / v.y, 420) : 420
        // (high ground comes nearer than low ground does)
        const h = v.y < -0.02 ? Math.max(0, Math.min((highest + 0.5 - c.position.y) / v.y, t)) : 0
        box.expandByPoint(p0.copy(v).multiplyScalar(h).add(c.position))
        box.expandByPoint(v.multiplyScalar(t).add(c.position))
    }
    const planes = c.projectionMatrix.clone().multiply(c.matrixWorldInverse), p = new Vector3(), q = new Vector3(), half = size / 2 + past
    for (let tz = Math.floor(Math.max(-half, box.min.z - 1) / TILE); tz * TILE < Math.min(half, box.max.z + 1); tz++) for (let tx = Math.floor(Math.max(-half, box.min.x - 1) / TILE); tx * TILE < Math.min(half, box.max.x + 1); tx++) {
        const x = tx * TILE, z = tz * TILE
        // out of the picture on one side: all four corners past it
        let l = 0, r = 0, d = 0, u = 0, near = Infinity
        const [y0, y1] = ground(x, z, TILE)
        for (let k = 0; k < 8; k++) {
            p.set(x + (k & 1) * TILE, k & 4 ? y1 + 0.3 : y0, z + (k >> 1 & 1) * TILE)
            near = Math.min(near, p.distanceTo(c.position))
            q.copy(p).applyMatrix4(c.matrixWorldInverse)
            if (q.z > 0) continue
            p.applyMatrix4(planes)
            if (p.x < -1.02) l++
            if (p.x > 1.02) r++
            if (p.y < -1.04) d++
            if (p.y > 1.02) u++
        }
        if (l === 8 || r === 8 || d === 8 || u === 8) continue
        each(x, z, tx, tz, near)
    }
}

export class Grass {
    readonly root = new Object3D()
    readonly material: PhysicalMaterial
    readonly uniforms = {grassPixels: {value: 1000}, grassDense: {value: 1}, grassDeep: {value: new Vector4(0.72, 0.62, 0.8, 1.1)}, grassLike: {value: new Vector4(0.12, 0.9, -1, 0)}, grassClear: {value: new Vector2()},
        ...meadowUniforms(), ...beyondUniforms(), landMap: {value: null as Texture | null}, landSize: {value: new Vector3(256, 1025, 0)}, landPick: {value: new Vector4()}, landCell: {value: 2}, landEarth: {value: new Color()}, landRock: {value: new Vector4()}, rkTop: PICTURES.rkTop, rkFace: PICTURES.rkFace, landBeach: {value: new Vector4()}, landHold: {value: new Vector4()}, landHeld: {value: new Vector2()}, stateMap: {value: null as Texture | null}, ...streamUniforms(), ...cropUniforms(), ...borderUniforms(), ...markUniforms(new Marks(1.6))}
    /** by kind of tile, then by share */
    private _meshes: InstancedMesh[][] = []
    private _key = ''

    /** `dense` 0..1 (a phone grows fewer) */
    constructor(readonly size: number, private _like: GrassLike, dense = 1, /** the lowest and highest ground of a tile, by its corner */
        public ground: (x: number, z: number, side: number) => [number, number] = () => [0, 0], public span: Span = [0, 0]) {
        this.root.name = 'Grass'
        this.uniforms.grassDense.value = dense
        const m = this.material = new PhysicalMaterial({vertexColors: true, side: DoubleSide, roughness: 1})
        m.name = 'Field turf'
        m.userData.disposeOnIdle = false
        // (a blade is only a place there, drawn as nothing: once is enough)
        m.userData.renderToGBuffer = false
        ;(m as unknown as IMaterial).registerMaterialExtensions([{
            extraUniforms: this.uniforms, parsVertexSnippet: PARS, computeCacheKey: 'field-grass-37', isCompatible: () => true,
            parsFragmentSnippet: SHARE + 'varying float vGrassTrod; varying float vGrassUp; varying float vGrassGust; varying vec4 vGrassMead;\nvarying vec3 vGrassAt;',
            shaderExtender: (s: {vertexShader: string, fragmentShader: string}) => {
                s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', RISE).replace('#include <begin_vertex>', PLACE)
                s.fragmentShader = s.fragmentShader.replace('#include <roughnessmap_fragment>', DEEP).replace('#include <color_fragment>', BROAD)
            },
        } as MaterialExtension])
        dressMaterial(m as unknown as IMaterial, {kind: KIND.green, ref: 0.17, greens: _like.greens})
        this._grow()
    }

    private _grow() {
        const m = this.material, l = this._like
        this.uniforms.grassDeep.value.x = l.foot
        this.uniforms.grassDeep.value.y = l.between
        this.uniforms.grassLike.value.x = l.lush
        this.uniforms.grassLike.value.y = l.lean
        for (const o of this._meshes.flat()) { o.removeFromParent(); o.geometry.dispose(); o.dispose() }
        this._meshes = []
        this._key = ''
        for (let k = 0; k < KINDS; k++) {
            const whole = tile(101 + k, l)
            this._meshes.push(SHARES.map((s, i) => {
                const g = i ? whole.clone() : whole
                // (the same buffers, fewer of them drawn)
                if (i) for (const [n, a] of Object.entries(whole.attributes)) g.setAttribute(n, a)
                g.setDrawRange(0, Math.ceil(whole.attributes.position.count / 3 * s) * 3)
                const mesh = new InstancedMesh(g, m, 900)
                mesh.name = `Grass ${k} ${s}`
                mesh.count = 0
                mesh.castShadow = false
                // (a mesh put into a scene is made to cast one: not this)
                mesh.userData.__keepShadowDef = true
                mesh.receiveShadow = true
                mesh.frustumCulled = false
                mesh.userData.userSelectable = false
                this.root.add(mesh)
                return mesh
            }))
        }
    }

    /** Other grass from here on (its greens are its material's: new ones need a new Grass) */
    set(like: GrassLike) {
        const same = (['perMetre', 'low', 'high', 'width'] as const).every(k => like[k] === this._like[k])
        this._like = like
        if (!same) { this._grow(); return }
        this.uniforms.grassDeep.value.x = like.foot
        this.uniforms.grassDeep.value.y = like.between
        this.uniforms.grassLike.value.x = like.lush
        this.uniforms.grassLike.value.y = like.lean
    }

    /** the land under it changed: its tiles looked up again */
    refresh() { this._key = '' }

    /** No grass within r metres of a place (r 0: everywhere) */
    clear(x: number, z: number, r: number) {
        this.uniforms.grassClear.value.set(x, z)
        this.uniforms.grassLike.value.z = r ? r : -1
    }

    /** The ground under the grass: shaded by it (its material, dressed already) */
    cover(m: PhysicalMaterial) {
        ;(m as unknown as IMaterial).registerMaterialExtensions([{
            extraUniforms: this.uniforms, parsFragmentSnippet: SHARE + EARTHEN + 'float beyondWood = 0.0;\n', computeCacheKey: 'field-under-34', isCompatible: () => true,
            shaderExtender: (s: {fragmentShader: string}) => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', RIPPLES + SLOPED + CANOPY).replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.roughness = mix(material.roughness, 0.10, labPuddle);').replace('#include <roughnessmap_fragment>', UNDER).replace('#include <color_fragment>', BROAD + EARTH) },
        } as MaterialExtension])
    }

    /** triangles drawn now */
    get triangles() { return this._meshes.flat().reduce((s, m) => s + m.count * m.geometry.drawRange.count / 3, 0) }

    /** what else stands tile by tile where grass does */
    flowers?: Flowers
    /** The tiles in sight, as the camera stands; true when they changed */
    update(camera: ICamera, height: number): boolean {
        const c = camera as unknown as PerspectiveCamera, px = height / (2 * Math.tan(c.fov * Math.PI / 360))
        c.updateMatrixWorld()
        const key = [...c.position.toArray(), ...c.quaternion.toArray(), c.fov, c.aspect, height].map(v => v.toFixed(3)).join()
        if (key === this._key) return false
        this._key = key
        this.uniforms.grassPixels.value = px
        const dense = this.uniforms.grassDense.value, counts = this._meshes.map(m => m.map(() => 0)), at = new Matrix4(), turn = new Quaternion(), UP = new Vector3(0, 1, 0), one = new Vector3(1, 1, 1), p = new Vector3(), q = new Vector3()
        this.flowers?.begin()
        tilesInSight(c, this.size, this.span, this.ground, (x, z, tx, tz, near) => {
            const metre = px / Math.max(1, near)
            this.flowers?.tile(x, z, tx, tz, metre)
            const fade = Math.min(1, Math.max(0, (metre - 7) / 13)), share = Math.min(1, Math.pow(metre / 76, 1.4)) * fade * fade * (3 - 2 * fade) * dense
            if (share < 0.012) return
            let s = 0
            while (s < SHARES.length - 1 && SHARES[s + 1] >= share) s++
            const h = Math.abs((tx * 73856093) ^ (tz * 19349663)), kind = h % KINDS, quarter = (h >> 4) % 4
            // turned by quarters about its own middle, so that the few tiles do not show
            turn.setFromAxisAngle(UP, quarter * Math.PI / 2)
            const mesh = this._meshes[kind][s], i = counts[kind][s]
            if (i >= mesh.instanceMatrix.count) return
            p.set(-TILE / 2, 0, -TILE / 2).applyQuaternion(turn).add(q.set(x + TILE / 2, 0, z + TILE / 2))
            mesh.setMatrixAt(i, at.compose(p, turn, one))
            counts[kind][s]++
        }, this.uniforms.beyondHalf.value ? TURNS[0] + 15 : 0)
        this._meshes.forEach((m, k) => m.forEach((mesh, s) => { mesh.count = counts[k][s]; mesh.visible = mesh.count > 0; mesh.instanceMatrix.needsUpdate = true }))
        this.flowers?.end()
        return true
    }
}
