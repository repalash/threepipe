import {PICK_SOURCE, PICK_UNSURE, Pick, picksOf} from './ranking'

/**
 * What the front page of /catalog shows large (GET /api/v1/catalog/featured): five models a day (UTC), picked by votes
 * (src/ranking.ts picksOf). Until enough assets have votes of their own, these fill up: good ones of different sources, chosen by
 * their pictures (on a transparent ground: one with a background is a square in the wide card). One that isn't listed any more, or
 * that the votes put below average, is left out.
 */
const START = Object.entries({
    'scenario': ['robot-espresso-machine', 'lunar-delivery-rover', 'storybook-cottage', 'five-story-pagoda', 'japanese-street-corner', 'copper-diving-helmet-worn', 'horned-baby-dragon', 'conch-shell-shop'],
    'khronos': ['CarConcept', 'ToyCar', 'AnisotropyBarnLamp', 'SunglassesKhronos', 'StainedGlassLamp', 'ABeautifulGame', 'FlightHelmet', 'IridescentDishWithOlives'],
    'poly-haven': ['ship_pinnace', 'lion_head', 'treasure_chest', 'chess_set', 'cannon_01', 'chemistry_set', 'vintage_grandfather_clock_01', 'filmstrip_projector_8mm'],
    'threepipe': ['tile_alpine', 'tile_autumn', 'tile_glacier', 'tile_savanna', 'tile_valley'],
    'alexwohlbruck-landmarks': ['cologne-cathedral', 'hamburg-elbphilharmonie', 'florence-cathedral', 'dresden-dreikoenigskirche', 'prague-national-theatre', 'singapore-supertree-grove'],
    'threejs': ['LittlestTokyo', 'kira'],
    'openai': ['velocity-loop-atelier-gt'],
    'microsoft-rocketbox': ['Horse_Brown_Saddle_01', 'Bird_Rooster_Brown_01'],
}).flatMap(([source, names]) => names.map(name => `${source}/${name}`))

const LISTED = 'a.kind = \'model\' AND a.status = \'ok\' AND a.thumb_url IS NOT NULL'
/** The keys of a day's picks, the large one first */
export async function featuredKeys(db: D1Database, day: string): Promise<string[]> {
    const [voted, start] = await db.batch<Pick>([
        // the best of each source, before any limit: one with hundreds of good ones would leave the others out
        db.prepare(`SELECT key, source, looks, unsure FROM (SELECT a.key, a.source, s.looks, s.unsure, ROW_NUMBER() OVER (PARTITION BY a.source ORDER BY s.looks DESC, a.key) AS n
            FROM threepipe_asset_scores s JOIN threepipe_assets a ON a.key = s.asset WHERE s.unsure <= ? AND s.looks > 0 AND ${LISTED})
            WHERE n <= ? ORDER BY looks DESC, key LIMIT 200`).bind(PICK_UNSURE, PICK_SOURCE),
        // by key: the planner can't size a json_each list and would scan the table
        db.prepare(`SELECT a.key, a.source, s.looks, s.unsure FROM threepipe_assets a INDEXED BY idx_threepipe_assets_key LEFT JOIN threepipe_asset_scores s ON s.asset = a.key
            WHERE a.key IN (SELECT value FROM json_each(?)) AND ${LISTED} ORDER BY a.key`).bind(JSON.stringify(START)),
    ])
    return picksOf(voted.results, start.results, day)
}
