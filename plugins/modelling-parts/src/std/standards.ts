/**
 * Standard-size data tables for the parts library.
 *
 * All values in MILLIMETRES. Imperial sources (lumber, hinges) are converted
 * exactly with 1 in = 25.4 mm; the inch value is kept in a comment.
 *
 * Every value below was read from a page opened on 2026-12-17 (see SOURCES.md
 * next to this file). Values that could not be read from an opened source are
 * left out, not filled in.
 *
 * Fastener heads use the nominal (= max) across-flats `s` and the nominal head
 * height `k` (or max nut height `m`) from the standard's dimension tables.
 */

/* ------------------------------------------------------------------ */
/* Metric coarse thread pitch                                          */
/* ------------------------------------------------------------------ */
/**
 * ISO metric coarse thread: nominal diameter d and pitch P.
 * Source: the P row of ISO 4017:2022 Tables 1 and 2 (M3..M24), cross-checked
 * against the P row of ISO 4762:2004 Table 1 and ISO 4032:2023 Tables 1 and 2.
 *   https://cdn.standards.iteh.ai/samples/72585/1179998ddd594550a909d6e13c416f3e/ISO-4017-2022.pdf
 *   https://cdn.standards.iteh.ai/samples/34460/06335046afaf46fb8e84d91a3eda001d/ISO-4762-2004.pdf
 * Opened 2026-12-17. (ISO 261/262 themselves were not opened.)
 */
export const METRIC_COARSE: Record<string, {d: number, pitch: number}> = {
    M3: {d: 3, pitch: 0.5},
    M4: {d: 4, pitch: 0.7},
    M5: {d: 5, pitch: 0.8},
    M6: {d: 6, pitch: 1},
    M8: {d: 8, pitch: 1.25},
    M10: {d: 10, pitch: 1.5},
    M12: {d: 12, pitch: 1.75},
    M16: {d: 16, pitch: 2},
    M20: {d: 20, pitch: 2.5},
    M24: {d: 24, pitch: 3},
}

/* ------------------------------------------------------------------ */
/* Hex head screw ISO 4017                                             */
/* ------------------------------------------------------------------ */
/**
 * ISO 4017:2022 hexagon head screws, product grade A (M3..M24).
 * s = width across flats (nom. = max.), k = head height (nom.).
 * Source: ISO 4017:2022 Table 1 (M1,6..M7) and Table 2 (M8..M24), official
 * preview: https://cdn.standards.iteh.ai/samples/72585/1179998ddd594550a909d6e13c416f3e/ISO-4017-2022.pdf
 * Opened 2026-12-17.
 *
 * ISO vs DIN 933: ISO 4017 uses s = 16 (M10) and 18 (M12); the withdrawn
 * DIN 933 uses s = 17 (M10) and 19 (M12). k is the same (6.4 / 7.5).
 * DIN 933 values from Westfield Fasteners' DIN 933 sheet, Table 1:
 *   https://westfieldfasteners.co.uk/Standards/ScrewBolt-HexHd-M-THRfull.pdf
 * (The same sheet and the ISO table also differ at M14 and M22, which are
 * outside this table.) See HEX_BOLT_DIN933_S_OVERRIDES.
 */
export const HEX_BOLT_ISO4017: Record<string, {s: number, k: number}> = {
    M3: {s: 5.5, k: 2},
    M4: {s: 7, k: 2.8},
    M5: {s: 8, k: 3.5},
    M6: {s: 10, k: 4},
    M8: {s: 13, k: 5.3},
    M10: {s: 16, k: 6.4},
    M12: {s: 18, k: 7.5},
    M16: {s: 24, k: 10},
    M20: {s: 30, k: 12.5},
    M24: {s: 36, k: 15},
}

/** Across flats where DIN 933 (withdrawn, still common stock) differs from ISO 4017. Source: Westfield DIN 933 sheet above. */
export const HEX_BOLT_DIN933_S_OVERRIDES: Record<string, number> = {
    M10: 17,
    M12: 19,
}

/* ------------------------------------------------------------------ */
/* Hex nut ISO 4032                                                    */
/* ------------------------------------------------------------------ */
/**
 * ISO 4032 hexagon regular nuts (style 1). s = across flats (nom. = max.),
 * m = nut height (max.).
 * M5..M24: ISO 4032:2023 Table 1 (M5..M16, grade A) and Table 2 (M18..M39,
 *   grade B), official preview:
 *   https://cdn.standards.iteh.ai/samples/75016/5b1f83bd2dc44fc199973e9957a75086/ISO-4032-2023.pdf
 * M3, M4: ISO 4032:2023 moved sizes below M5 to informative Annex A (not in
 *   the preview); these two rows are from ISO 4032:2012 Table 1, official preview:
 *   https://cdn.standards.iteh.ai/samples/61668/93b89b8502a943499386155c44018aaa/ISO-4032-2012.pdf
 *   For M5..M24 the 2012 and 2023 values of s and m max agree.
 * Opened 2026-12-17.
 */
export const HEX_NUT_ISO4032: Record<string, {s: number, m: number}> = {
    M3: {s: 5.5, m: 2.4}, // ISO 4032:2012
    M4: {s: 7, m: 3.2}, // ISO 4032:2012
    M5: {s: 8, m: 4.7},
    M6: {s: 10, m: 5.2},
    M8: {s: 13, m: 6.8},
    M10: {s: 16, m: 8.4},
    M12: {s: 18, m: 10.8},
    M16: {s: 24, m: 14.8},
    M20: {s: 30, m: 18},
    M24: {s: 36, m: 21.5},
}

/* ------------------------------------------------------------------ */
/* Plain washer ISO 7089                                               */
/* ------------------------------------------------------------------ */
/**
 * ISO 7089 plain washers, normal series, product grade A.
 * d1 = hole diameter (nom.), d2 = outside diameter (nom.), h = thickness (nom.).
 * Source: Westfield Fasteners product sheet "Table 1: Dimensions & Tolerances
 * according to ISO 7089": https://westfieldfasteners.co.uk/Standards/Washer-ISO7089-M.pdf
 * Cross-checked against BOLTS data/washer.blt class plainwasher1 (ISO 7089),
 * commit 05a2acd1f77737789a313b4c77f1f8eea35da256, LGPL 2.1+ dataset:
 *   https://github.com/boltsparts/BOLTS/blob/master/data/washer.blt
 * Opened 2026-12-17. The ISO 7089:2000 text itself was not opened.
 *
 * Disagreement: M10 d1 is 10.5 in the Westfield sheet, 10 in BOLTS. 10.5 is
 * used (BOLTS has 10.5 for M10 in its ISO 7092 and DIN 7349 rows, so 10 looks
 * like a BOLTS typo). Every other row agrees.
 */
export const WASHER_ISO7089: Record<string, {d1: number, d2: number, h: number}> = {
    M3: {d1: 3.2, d2: 7, h: 0.5},
    M4: {d1: 4.3, d2: 9, h: 0.8},
    M5: {d1: 5.3, d2: 10, h: 1},
    M6: {d1: 6.4, d2: 12, h: 1.6},
    M8: {d1: 8.4, d2: 16, h: 1.6},
    M10: {d1: 10.5, d2: 20, h: 2},
    M12: {d1: 13, d2: 24, h: 2.5},
    M16: {d1: 17, d2: 30, h: 3},
    M20: {d1: 21, d2: 37, h: 3},
    M24: {d1: 25, d2: 44, h: 4},
}

/* ------------------------------------------------------------------ */
/* Socket head cap screw ISO 4762                                      */
/* ------------------------------------------------------------------ */
/**
 * ISO 4762:2004 hexagon socket head cap screws.
 * dk = head diameter (max., plain head), k = head height (max.), s = hex key
 * size (nom.).
 * M3..M12: ISO 4762:2004 Table 1, official preview:
 *   https://cdn.standards.iteh.ai/samples/34460/06335046afaf46fb8e84d91a3eda001d/ISO-4762-2004.pdf
 * M16..M24: IS 2269:2006 (Indian Standard, stated "identical with ISO 4762:2004"),
 *   Table 1 continuation, government copy on Public.Resource.Org:
 *   https://law.resource.org/pub/in/bis/S01/is.2269.2006.pdf
 * Cross-checked: Westfield DIN 912 / ISO 4762 sheet
 *   https://westfieldfasteners.co.uk/Standards/ScrewBolt-SHCap-M.pdf
 *   and BOLTS data/hex_socket.blt (LGPL 2.1+). All agree.
 * Opened 2026-12-17.
 */
export const SOCKET_CAP_ISO4762: Record<string, {dk: number, k: number, s: number}> = {
    M3: {dk: 5.5, k: 3, s: 2.5},
    M4: {dk: 7, k: 4, s: 3},
    M5: {dk: 8.5, k: 5, s: 4},
    M6: {dk: 10, k: 6, s: 5},
    M8: {dk: 13, k: 8, s: 6},
    M10: {dk: 16, k: 10, s: 8},
    M12: {dk: 18, k: 12, s: 10},
    M16: {dk: 24, k: 16, s: 14},
    M20: {dk: 30, k: 20, s: 17},
    M24: {dk: 36, k: 24, s: 19},
}

/* ------------------------------------------------------------------ */
/* US softwood lumber, NIST PS 20-25                                   */
/* ------------------------------------------------------------------ */
/**
 * Minimum-dressed DRY sizes (19 % max moisture) for nominal US softwood lumber.
 * Source: Voluntary Product Standard PS 20-25, American Softwood Lumber
 * Standard (NIST, January 2025), Table 3 "Nominal and minimum-dressed sizes of
 * boards, dimension, and timbers": https://www.nist.gov/document/ps-20-25-final
 * Opened 2026-12-17. Inch values are the units of record; mm here are exact
 * conversions (the PS 20 table rounds its own mm column to 0.1, e.g. 19.1).
 *
 * 1xN = boards (1 in nominal -> 3/4 in), 2xN and 4x4 = dimension,
 * 6x6 = timbers (5 and 6 in nominal: 1/2 in off, dry). Timbers are usually
 * sold green; the green 6x6 is also 1/2 in off (Table 3), i.e. the same.
 */
export const LUMBER_PS20_DRY: Record<string, {thickness: number, width: number}> = {
    '1x2': {thickness: 19.05, width: 38.1}, // 3/4 x 1-1/2 in
    '1x3': {thickness: 19.05, width: 63.5}, // 3/4 x 2-1/2 in
    '1x4': {thickness: 19.05, width: 88.9}, // 3/4 x 3-1/2 in
    '1x5': {thickness: 19.05, width: 114.3}, // 3/4 x 4-1/2 in
    '1x6': {thickness: 19.05, width: 139.7}, // 3/4 x 5-1/2 in
    '1x8': {thickness: 19.05, width: 184.15}, // 3/4 x 7-1/4 in
    '1x10': {thickness: 19.05, width: 234.95}, // 3/4 x 9-1/4 in
    '1x12': {thickness: 19.05, width: 285.75}, // 3/4 x 11-1/4 in
    '2x2': {thickness: 38.1, width: 38.1}, // 1-1/2 x 1-1/2 in
    '2x3': {thickness: 38.1, width: 63.5}, // 1-1/2 x 2-1/2 in
    '2x4': {thickness: 38.1, width: 88.9}, // 1-1/2 x 3-1/2 in
    '2x6': {thickness: 38.1, width: 139.7}, // 1-1/2 x 5-1/2 in
    '2x8': {thickness: 38.1, width: 184.15}, // 1-1/2 x 7-1/4 in
    '2x10': {thickness: 38.1, width: 234.95}, // 1-1/2 x 9-1/4 in
    '2x12': {thickness: 38.1, width: 285.75}, // 1-1/2 x 11-1/4 in
    '4x4': {thickness: 88.9, width: 88.9}, // 3-1/2 x 3-1/2 in
    '6x6': {thickness: 139.7, width: 139.7}, // 5-1/2 x 5-1/2 in
}

/* ------------------------------------------------------------------ */
/* Steel hollow sections, EN 10219 (cold formed welded)                */
/* ------------------------------------------------------------------ */
/**
 * Square hollow sections, a common subset. b = outside size, t = wall.
 * Every (b, t) pair below is marked as produced in the ArcelorMittal
 * "Hollow Structural Sections" brochure (2024), page 5, table
 * "EN 10219 - Square": https://projects.arcelormittal.com/media/s01nulza/hollow-structural-sections-new-2024.pdf
 * (availability matrix; cells read from the rendered page by colour).
 * Opened 2026-12-17. EN 10219-2 itself (its Annex size tables) was not opened.
 */
export const SHS_EN10219: {size: string, b: number, t: number}[] = [
    {size: '20x20x2', b: 20, t: 2},
    {size: '25x25x2', b: 25, t: 2},
    {size: '25x25x2.5', b: 25, t: 2.5},
    {size: '30x30x2', b: 30, t: 2},
    {size: '30x30x3', b: 30, t: 3},
    {size: '40x40x2', b: 40, t: 2},
    {size: '40x40x3', b: 40, t: 3},
    {size: '40x40x4', b: 40, t: 4},
    {size: '50x50x3', b: 50, t: 3},
    {size: '50x50x4', b: 50, t: 4},
    {size: '50x50x5', b: 50, t: 5},
    {size: '60x60x3', b: 60, t: 3},
    {size: '60x60x4', b: 60, t: 4},
    {size: '60x60x5', b: 60, t: 5},
    {size: '70x70x4', b: 70, t: 4},
    {size: '80x80x3', b: 80, t: 3},
    {size: '80x80x4', b: 80, t: 4},
    {size: '80x80x5', b: 80, t: 5},
    {size: '90x90x4', b: 90, t: 4},
    {size: '100x100x4', b: 100, t: 4},
    {size: '100x100x5', b: 100, t: 5},
]

/**
 * EN 10219-2 (Table 3) external corner radius R of square and rectangular
 * hollow sections, as a range in multiples of wall thickness t.
 * Sources (both mills quote EN 10219-2; the standard itself was not opened):
 *   Tata Steel Nederland, SHS235 product page, row "External corner profile ...
 *   EN10219: Part 2 Table 3": https://products.tatasteelnederland.com/product-ranges/tubes/structural-tubes/shs235
 *   (read through a fetch tool; direct curl was refused with 403)
 *   Nippon Steel (ns-kenzai) EN 10219 hollow section page:
 *   https://ns-kenzai.co.jp/english/021hollow_section_EN.html
 * Opened 2026-12-17. Both give the same three bands.
 * tMax is inclusive; the last band has no upper limit.
 */
export const SHS_CORNER_RADIUS_EN10219: {tMax: number, rMinPerT: number, rMaxPerT: number}[] = [
    {tMax: 6, rMinPerT: 1.6, rMaxPerT: 2.4},
    {tMax: 10, rMinPerT: 2.0, rMaxPerT: 3.0},
    {tMax: Infinity, rMinPerT: 2.4, rMaxPerT: 3.6},
]

/**
 * Circular hollow sections, a common subset. d = outside diameter, t = wall.
 * Every pair is marked as produced in the ArcelorMittal brochure above, page 4,
 * table "EN 10219 - Round". Opened 2026-12-17.
 */
export const CHS_EN10219: {size: string, d: number, t: number}[] = [
    {size: '21.3x2', d: 21.3, t: 2},
    {size: '26.9x2', d: 26.9, t: 2},
    {size: '33.7x2.5', d: 33.7, t: 2.5},
    {size: '42.4x2.5', d: 42.4, t: 2.5},
    {size: '48.3x3', d: 48.3, t: 3},
    {size: '60.3x3', d: 60.3, t: 3},
    {size: '76.1x3', d: 76.1, t: 3},
    {size: '88.9x3.2', d: 88.9, t: 3.2},
    {size: '114.3x4', d: 114.3, t: 4},
]

/**
 * Rectangular hollow sections, a few common ones. h x b x t.
 * Every triple is marked as produced in the ArcelorMittal brochure above,
 * pages 5-6, table "EN 10219 - Rectangular". Corner radius: SHS_CORNER_RADIUS_EN10219.
 * Opened 2026-12-17.
 */
export const RHS_EN10219: {size: string, h: number, b: number, t: number}[] = [
    {size: '40x20x2', h: 40, b: 20, t: 2},
    {size: '50x30x3', h: 50, b: 30, t: 3},
    {size: '60x40x3', h: 60, b: 40, t: 3},
    {size: '80x40x3', h: 80, b: 40, t: 3},
    {size: '100x50x4', h: 100, b: 50, t: 4},
    {size: '100x60x4', h: 100, b: 60, t: 4},
    {size: '120x80x5', h: 120, b: 80, t: 5},
]

/* ------------------------------------------------------------------ */
/* Equal leg angles, EN 10056-1                                        */
/* ------------------------------------------------------------------ */
/**
 * Hot-rolled equal leg angles. a = leg, t = thickness, r1 = root radius,
 * r2 = toe radius.
 * Sources:
 *   ArcelorMittal Sections & Merchant Bars sales programme V2026-3 (equal
 *   angles, "Dimensions: EN 10056-1:2017"), linked from
 *   https://constructalia.arcelormittal.com/en/products/i-sections :
 *   https://constructalia.arcelormittal.com/files/V2026_3_Sales%20programme_FR_EN_DE--123b7234b68e0b1b5576b03bb791a537.pdf
 *   It lists only L80x80x8 and larger here, and r1 only (no r2) for these sizes.
 *   BOLTS data/profile_l/lbeam_lnp_equal.yaml (class lbeam_lnp_equal,
 *   "DINEN10056-1 equal", BOLTS cites bauforumstahl.de), commit 05a2acd,
 *   LGPL 2.1+ dataset: https://github.com/boltsparts/BOLTS/blob/master/data/profile_l/lbeam_lnp_equal.yaml
 * Opened 2026-12-17.
 * Rows marked [BOLTS] have only the BOLTS dataset as source (r1 and r2).
 * Rows marked [AM+BOLTS]: r1 read from ArcelorMittal and equal to BOLTS;
 * r2 from BOLTS only. EN 10056-1 itself was not opened.
 */
export const ANGLE_EN10056: {size: string, a: number, t: number, r1: number, r2: number}[] = [
    {size: 'L20x20x3', a: 20, t: 3, r1: 3.5, r2: 1.75}, // [BOLTS]
    {size: 'L25x25x3', a: 25, t: 3, r1: 3.5, r2: 1.75}, // [BOLTS]
    {size: 'L25x25x4', a: 25, t: 4, r1: 3.5, r2: 1.75}, // [BOLTS]
    {size: 'L30x30x3', a: 30, t: 3, r1: 5, r2: 2.5}, // [BOLTS]
    {size: 'L30x30x4', a: 30, t: 4, r1: 5, r2: 2.5}, // [BOLTS]
    {size: 'L40x40x4', a: 40, t: 4, r1: 6, r2: 3}, // [BOLTS]
    {size: 'L40x40x5', a: 40, t: 5, r1: 6, r2: 3}, // [BOLTS]
    {size: 'L50x50x5', a: 50, t: 5, r1: 7, r2: 3.5}, // [BOLTS]
    {size: 'L50x50x6', a: 50, t: 6, r1: 7, r2: 3.5}, // [BOLTS]
    {size: 'L60x60x6', a: 60, t: 6, r1: 8, r2: 4}, // [BOLTS]
    {size: 'L70x70x7', a: 70, t: 7, r1: 9, r2: 4.5}, // [BOLTS]
    {size: 'L80x80x8', a: 80, t: 8, r1: 10, r2: 5}, // [AM+BOLTS]
    {size: 'L100x100x10', a: 100, t: 10, r1: 12, r2: 6}, // [BOLTS]
    {size: 'L150x150x15', a: 150, t: 15, r1: 16, r2: 8}, // [AM+BOLTS]
]

/* ------------------------------------------------------------------ */
/* IPE beams, EN 10365                                                 */
/* ------------------------------------------------------------------ */
/**
 * IPE I-beams (parallel flanges). h = depth, b = flange width, tw = web,
 * tf = flange, r = root radius.
 * Source: ArcelorMittal Sections & Merchant Bars sales programme V2026-3, IPE
 * table ("Dimensions: EN 10365:2017", columns G h b tw tf r ...):
 *   https://constructalia.arcelormittal.com/files/V2026_3_Sales%20programme_FR_EN_DE--123b7234b68e0b1b5576b03bb791a537.pdf
 * Cross-checked: BOLTS data/profile_i/ibeam_ipe.yaml (LGPL 2.1+) agrees on every row.
 * Opened 2026-12-17.
 */
export const IPE_EN10365: {size: string, h: number, b: number, tw: number, tf: number, r: number}[] = [
    {size: 'IPE 80', h: 80, b: 46, tw: 3.8, tf: 5.2, r: 5},
    {size: 'IPE 100', h: 100, b: 55, tw: 4.1, tf: 5.7, r: 7},
    {size: 'IPE 120', h: 120, b: 64, tw: 4.4, tf: 6.3, r: 7},
    {size: 'IPE 140', h: 140, b: 73, tw: 4.7, tf: 6.9, r: 7},
    {size: 'IPE 160', h: 160, b: 82, tw: 5.0, tf: 7.4, r: 9},
    {size: 'IPE 180', h: 180, b: 91, tw: 5.3, tf: 8.0, r: 9},
    {size: 'IPE 200', h: 200, b: 100, tw: 5.6, tf: 8.5, r: 12},
    {size: 'IPE 220', h: 220, b: 110, tw: 5.9, tf: 9.2, r: 12},
    {size: 'IPE 240', h: 240, b: 120, tw: 6.2, tf: 9.8, r: 15},
    {size: 'IPE 270', h: 270, b: 135, tw: 6.6, tf: 10.2, r: 15},
    {size: 'IPE 300', h: 300, b: 150, tw: 7.1, tf: 10.7, r: 15},
]

/* ------------------------------------------------------------------ */
/* UPN channels, EN 10365                                              */
/* ------------------------------------------------------------------ */
/**
 * UPN channels (tapered inner flange faces). h, b, tw, tf as for IPE;
 * r = r1 (root radius), r2 = flange toe radius.
 * Source: ArcelorMittal sales programme V2026-3, UPN table ("Dimensions:
 * EN 10365:2017", "Tolerances: EN 10279:2000", columns G h b tw tf r1 r2 d ...),
 * same PDF as IPE above. Opened 2026-12-17.
 * The flange slope is not given in that table and is left out.
 *
 * Disagreement: BOLTS data/profile_c/cbeam_upn.yaml lists different numbers
 * (e.g. UPN 80: b 50, tw 4, tf 7, r 10) which match UPE, not UPN. Not used.
 */
export const UPN_EN10365: {size: string, h: number, b: number, tw: number, tf: number, r: number, r2: number}[] = [
    {size: 'UPN 80', h: 80, b: 45, tw: 6.0, tf: 8.0, r: 8.0, r2: 4.0},
    {size: 'UPN 100', h: 100, b: 50, tw: 6.0, tf: 8.5, r: 8.5, r2: 4.5},
    {size: 'UPN 120', h: 120, b: 55, tw: 7.0, tf: 9.0, r: 9.0, r2: 4.5},
    {size: 'UPN 140', h: 140, b: 60, tw: 7.0, tf: 10.0, r: 10.0, r2: 5.0},
    {size: 'UPN 160', h: 160, b: 65, tw: 7.5, tf: 10.5, r: 10.5, r2: 5.5},
    {size: 'UPN 180', h: 180, b: 70, tw: 8.0, tf: 11.0, r: 11.0, r2: 5.5},
    {size: 'UPN 200', h: 200, b: 75, tw: 8.5, tf: 11.5, r: 11.5, r2: 6.0},
    {size: 'UPN 220', h: 220, b: 80, tw: 9.0, tf: 12.5, r: 12.5, r2: 6.5},
    {size: 'UPN 240', h: 240, b: 85, tw: 9.5, tf: 13.0, r: 13.0, r2: 6.5},
    {size: 'UPN 260', h: 260, b: 90, tw: 10.0, tf: 14.0, r: 14.0, r2: 7.0},
    {size: 'UPN 280', h: 280, b: 95, tw: 10.0, tf: 15.0, r: 15.0, r2: 7.5},
    {size: 'UPN 300', h: 300, b: 100, tw: 10.0, tf: 16.0, r: 16.0, r2: 8.0},
]

/* ------------------------------------------------------------------ */
/* Butt (template) hinges, ANSI/BHMA A156.7                            */
/* ------------------------------------------------------------------ */
/**
 * Five-knuckle full-mortise template butt hinges. height x width (width =
 * open width, both leaves), gauge = leaf thickness.
 * Source: Hager Companies, Commercial Hinges catalog 2016 (rev5 v151):
 *   https://hagerco.com/Files/Files/2016_hager_catalog_commhinges_rev5_v151.pdf
 *   BB1279 (ball bearing, standard weight, five knuckle) size table, and
 *   BB1168 (ball bearing, heavy weight, five knuckle) size table.
 *   The catalog says "The first dimension indicates the height and the second
 *   dimension indicates the width when the hinge is in the open position" and
 *   that its template hinges conform to ANSI A156.7.
 * Opened 2026-12-17. BHMA A156.7 itself was not opened.
 *
 * Not included: a heavy-weight 3-1/2 x 3-1/2 (the BB1168 heavy table starts at
 * 4-1/2 x 4) and pinDia (the catalog gives no pin diameter for these models).
 */
export const BUTT_HINGE_A156_7: {size: string, height: number, width: number, gauge: number, knuckles: number, pinDia?: number}[] = [
    {size: '3.5x3.5 std', height: 88.9, width: 88.9, gauge: 3.0226, knuckles: 5}, // Hager BB1279, 3-1/2 x 3-1/2 in, 0.119 in
    {size: '4x4 std', height: 101.6, width: 101.6, gauge: 3.2766, knuckles: 5}, // Hager BB1279, 4 x 4 in, 0.129 in
    {size: '4.5x4.5 std', height: 114.3, width: 114.3, gauge: 3.4036, knuckles: 5}, // Hager BB1279, 4-1/2 x 4-1/2 in, 0.134 in
    {size: '4.5x4.5 heavy', height: 114.3, width: 114.3, gauge: 4.572, knuckles: 5}, // Hager BB1168, 4-1/2 x 4-1/2 in, 0.180 in
]

/* ------------------------------------------------------------------ */
/* Float glass thickness, EN 572-2                                     */
/* ------------------------------------------------------------------ */
/**
 * Nominal float glass thicknesses (mm).
 * Source: EN 572-2:2004 Table 1 "Tolerances on nominal thickness", official
 * preview of the Slovenian adoption SIST EN 572-2:2004:
 *   https://cdn.standards.iteh.ai/samples/4160/7d48dc5d08754341abb0144febb8f672/SIST-EN-572-2-2004.pdf
 * Opened 2026-12-17. The 2012 edition and ASTM C1036 were not opened.
 */
export const FLOAT_GLASS_THICKNESS: number[] = [2, 3, 4, 5, 6, 8, 10, 12, 15, 19, 25]

/** Thickness tolerance (±mm) per nominal thickness, same source/table as FLOAT_GLASS_THICKNESS. */
export const FLOAT_GLASS_THICKNESS_TOL_EN572_2: Record<number, number> = {
    2: 0.2, 3: 0.2, 4: 0.2, 5: 0.2, 6: 0.2,
    8: 0.3, 10: 0.3, 12: 0.3,
    15: 0.5,
    19: 1.0, 25: 1.0,
}
