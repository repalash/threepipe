# Parts standards: sources

Data: `standards.ts`, all values in mm. Sources opened on 2026-12-17.
"Preview" means the official free sample of a standard (iTeh Standards hosts the publishers' own sample pages). A value in `standards.ts` comes from one of the pages below. Where no source could be opened, the value is left out.

| Table | Status | Primary source opened | Cross-check |
|---|---|---|---|
| `METRIC_COARSE` | complete (M3–M24) | ISO 4017:2022 preview, Tables 1–2, row P | ISO 4762:2004 preview, ISO 4032:2023 preview (same P) |
| `HEX_BOLT_ISO4017` | complete | ISO 4017:2022 preview, Tables 1–2 | Westfield ISO 4017 sheet; BOLTS `hex.blt` (agrees for the sizes used) |
| `HEX_BOLT_DIN933_S_OVERRIDES` | complete (M10, M12) | Westfield DIN 933 sheet, Table 1 | — |
| `HEX_NUT_ISO4032` | complete | ISO 4032:2023 preview, Tables 1–2 (M5–M24); ISO 4032:2012 preview, Table 1 (M3, M4) | BOLTS `nut.blt` (agrees) |
| `WASHER_ISO7089` | complete, but no standard text | Westfield ISO 7089 sheet, Table 1 | BOLTS `washer.blt` (agrees except at M10) |
| `SOCKET_CAP_ISO4762` | complete | ISO 4762:2004 preview, Table 1 (M3–M12); IS 2269:2006 (identical to ISO 4762:2004), Table 1 (M16–M24) | Westfield DIN 912 sheet; BOLTS `hex_socket.blt` (all agree) |
| `LUMBER_PS20_DRY` | complete | NIST PS 20-25, Table 3 | — |
| `SHS_EN10219` | complete (subset) | ArcelorMittal Hollow Structural Sections 2024, p.5 availability matrix | — |
| `SHS_CORNER_RADIUS_EN10219` | complete, via two mills, not the standard | Tata Steel NL SHS235 page; Nippon Steel ns-kenzai EN 10219 page | the two agree |
| `CHS_EN10219` | complete (subset) | ArcelorMittal 2024, p.4 matrix | — |
| `RHS_EN10219` | complete (subset) | ArcelorMittal 2024, pp.5–6 matrix | — |
| `ANGLE_EN10056` | partial | ArcelorMittal sales programme V2026-3 (L80x8 and larger, r1 only) | BOLTS `lbeam_lnp_equal.yaml` is the only source for sizes under L80 and for all r2 |
| `IPE_EN10365` | complete (IPE 80–300) | ArcelorMittal sales programme V2026-3 | BOLTS `ibeam_ipe.yaml` (agrees) |
| `UPN_EN10365` | complete (UPN 80–300), plus r2 | ArcelorMittal sales programme V2026-3 | BOLTS `cbeam_upn.yaml` disagrees (see below) |
| `BUTT_HINGE_A156_7` | partial | Hager 2016 commercial hinge catalog (BB1279, BB1168) | — |
| `FLOAT_GLASS_THICKNESS` | complete (EN list) | EN 572-2:2004 preview (SIST adoption), Table 1 | — |

## URLs opened

Standards (official previews and government copies)
- ISO 4017:2022 preview: https://cdn.standards.iteh.ai/samples/72585/1179998ddd594550a909d6e13c416f3e/ISO-4017-2022.pdf
- ISO 4032:2023 preview: https://cdn.standards.iteh.ai/samples/75016/5b1f83bd2dc44fc199973e9957a75086/ISO-4032-2023.pdf
- ISO 4032:2012 preview: https://cdn.standards.iteh.ai/samples/61668/93b89b8502a943499386155c44018aaa/ISO-4032-2012.pdf
- ISO 4762:2004 preview: https://cdn.standards.iteh.ai/samples/34460/06335046afaf46fb8e84d91a3eda001d/ISO-4762-2004.pdf
- IS 2269:2006 (BIS, identical to ISO 4762:2004), Public.Resource.Org: https://law.resource.org/pub/in/bis/S01/is.2269.2006.pdf
- SIST EN ISO 7089:2002 preview (front matter only, no table): https://cdn.standards.iteh.ai/samples/8320/b6603c0113ec45c28ba9e4bdc80def87/SIST-EN-ISO-7089-2002.pdf
- SIST EN 572-2:2004 preview: https://cdn.standards.iteh.ai/samples/4160/7d48dc5d08754341abb0144febb8f672/SIST-EN-572-2-2004.pdf
- NIST PS 20-25: https://www.nist.gov/document/ps-20-25-final
- STN EN 10056-1, EN 10219-2, EN 10210-2 previews (front matter only, no tables): https://normy.normoff.gov.sk/norma/124897/nahlad, https://normy.normoff.gov.sk/norma/129220/nahlad, https://normy.normoff.gov.sk/norma/129213/nahlad

Maker and mill data
- Westfield Fasteners, ISO 4017: https://westfieldfasteners.co.uk/Standards/ScrewBolt-HexHd4017-M-THRfull.pdf
- Westfield Fasteners, DIN 933: https://westfieldfasteners.co.uk/Standards/ScrewBolt-HexHd-M-THRfull.pdf
- Westfield Fasteners, ISO 7089: https://westfieldfasteners.co.uk/Standards/Washer-ISO7089-M.pdf
- Westfield Fasteners, DIN 912 / ISO 4762: https://westfieldfasteners.co.uk/Standards/ScrewBolt-SHCap-M.pdf
- ArcelorMittal Sections & Merchant Bars sales programme V2026-3 (from https://constructalia.arcelormittal.com/en/products/i-sections): https://constructalia.arcelormittal.com/files/V2026_3_Sales%20programme_FR_EN_DE--123b7234b68e0b1b5576b03bb791a537.pdf
- ArcelorMittal Hollow Structural Sections 2024: https://projects.arcelormittal.com/media/s01nulza/hollow-structural-sections-new-2024.pdf
- ArcelorMittal Legutio EN 10219 range (availability only, not used): https://tubulareurope.arcelormittal.com/sites/default/files/2026-08/product_range_legutio_en10219.pdf
- Tata Steel Nederland SHS235 (read through a fetch tool; curl got 403): https://products.tatasteelnederland.com/product-ranges/tubes/structural-tubes/shs235
- Nippon Steel (ns-kenzai) EN 10219 hollow sections: https://ns-kenzai.co.jp/english/021hollow_section_EN.html
- Hager Companies commercial hinges catalog 2016: https://hagerco.com/Files/Files/2016_hager_catalog_commhinges_rev5_v151.pdf

Dataset
- BOLTS, https://github.com/boltsparts/BOLTS, shallow clone at commit `05a2acd1f77737789a313b4c77f1f8eea35da256` (2022-11-02). Repo licence GPL-3.0. The data files used (`data/hex.blt`, `nut.blt`, `washer.blt`, `hex_socket.blt`, `profile_i/ibeam_ipe.yaml`, `profile_l/lbeam_lnp_equal.yaml`, `profile_c/cbeam_upn.yaml`) each declare `license: LGPL 2.1+`. The file names in the task (`iso4017`, `iso4032`, `iso7089`) do not exist: the data is grouped by kind (`hex.blt`, `nut.blt`, `washer.blt`). Raw URLs under `data/iso4017.blt` return 404.

## How the hollow-section tables were read

The ArcelorMittal 2024 brochure gives each EN 10219 size as a row and each wall thickness as a column, with a dark-red cell where the size is produced. The PDF text has no cell values. The pages were rendered at 200 dpi, cell centres taken from the PDF word boxes (row labels and thickness headers), and a cell counted as produced when its pixel is dark red (R > 200, G < 120, B < 80). The 42x42 and 50x50 rows were checked by eye against the rendered page and matched. This is the mill's production range, not the EN 10219-2 table of standard sizes.

## Disagreements between sources

1. ISO 4017 vs DIN 933 across flats: M10 16 vs 17, M12 18 vs 19 (ISO 4017:2022 Table 2 and Westfield DIN 933 Table 1). Westfield notes M14 and M22 also differ. Kept both, with ISO as the default.
2. BOLTS `hex.blt` class `hexscrew2` (labelled ISO 4017) has s = 22 for M14 and 32 for M22. ISO 4017:2022 Table 2 has 21 and 34. Those are the DIN 933 values. Outside our range, but it is a BOLTS data bug. Its `e` values for M10/M12 (18.90/21.10) are also the DIN 933 ones; ISO 4017 has 17.77/20.03.
3. ISO 7089 M10 hole d1: Westfield 10.5, BOLTS `washer.blt` 10. Used 10.5. BOLTS has 10.5 for M10 in its ISO 7092 and DIN 7349 classes, so 10 looks like a typo.
4. UPN: BOLTS `profile_c/cbeam_upn.yaml` has values that do not match ArcelorMittal's UPN table. For example UPN 80 is b 50, tw 4, tf 7, r 10 in BOLTS and b 45, tw 6, tf 8, r1 8 at ArcelorMittal. The BOLTS numbers look like UPE (parallel-flange channel). Used ArcelorMittal.
5. Hinge gauge for 3-1/2 in: Hager's BB1279 3-1/2 x 3-1/2 is 0.119 in. The fire-door table in the same catalog (quoting NFPA 80 minimums) lists 0.123 in for 3-1/2 in hinges on 1-3/8 in doors. Used the product value 0.119.

## Could not verify

- ISO 7089:2000 text: no free preview with the table was found. The table rests on one maker sheet (Westfield) and the BOLTS dataset.
- ISO 261/262 (thread pitch) was not opened. Pitches come from the P rows of ISO 4017, 4032 and 4762.
- EN 10219-2 itself: the free preview has only front matter. The sizes come from a mill catalogue, and the corner-radius bands come from two mill pages quoting EN 10219-2 Table 3. The Tata page was read through a summarising fetch tool, but the Nippon Steel page (read directly) gives the same bands.
- EN 10056-1 itself: no table in the free preview. ArcelorMittal's 2026 programme lists only L80x80x8 and larger here, with r1 only. Sizes L20–L70 and L100x10, and every r2 value, come only from the BOLTS dataset (which cites bauforumstahl.de). The r2 = r1/2 pattern in BOLTS was not checked against the standard.
- EN 10365 itself was not opened. IPE and UPN come from ArcelorMittal's programme, which states "Dimensions: EN 10365:2017".
- BHMA A156.7: no preview opened. Hinge sizes come from the Hager catalog, which states conformance to ANSI A156.7. Missing: a heavy-weight 3-1/2 x 3-1/2 (the BB1168 heavy-weight table starts at 4-1/2 x 4) and pin diameters (not in the catalog tables for BB1279/BB1168). The 4x4 standard-weight row was added from the same table.
- EN 572-2:2012 (current edition) and ASTM C1036: not opened. The thickness list is from the 2004 edition.
- PS 20 timbers (6x6): the table gives dry and green sizes for timbers (both 1/2 in off for 5–6 in nominal). Timbers are usually sold green.
