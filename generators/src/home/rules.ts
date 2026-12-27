// The rules of the homes (CGA, the dialect of ../lib/grammar): the lot, the storeys and the setbacks that all styles but
// the timber one share, the other footprints, and a grammar for each style.

export const COMMON = `// A house sits back from the street. Footprint dimensions are resolved in metres.
attr W = 9
attr D = 7
attr Floors = 2
attr WallH = 2.9
attr RoofH = 3
attr Wealth = 0.7
attr Region = 0
Lot --> Split(X) { ~1: Side | W: Centre | ~1: Side }
Side --> Split(Z) { ~1: Shrub | ~2: NIL | ~1: Tree }
Tree --> I("Tree")
Shrub --> I("Shrub")
Centre --> Split(Z) { ~1.3: Approach | D: House | ~0.7: NIL }
Approach --> I("Approach")
House --> Extrude(0.29 + Floors * WallH + RoofH) Split(Y) { 0.29: Base | WallH: Ground | ~1: Above }
Base --> I("Base")
Above --> when(Floors > 1): Split(Y) { (Floors - 1) * WallH: ExtraFloors | ~1: Covering }
        | else: Covering
ExtraFloors --> Repeat(Y, scope.y / (Floors - 1)) { Upper }
`

export const PAVILIONS = `// Alternative footprints use the same lot, storey and setback subdivision.
// Emit architectural courses. The sweep builder maps each course to its plan.
attr Form = 1
attr Profile = 1
Ground --> when(Form <= 2): I("RoundEntry")
         | when(Form == 3): I("OctagonEntry")
         | else: I("GalleryEntry")
Upper --> when(Form <= 2): I("RoundStorey")
        | when(Form == 3): I("OctagonStorey")
        | else: I("GalleryStorey")
Covering --> when(Profile == 1): I("Hipped")
           | when(Profile == 2): I("GlazedDome")
           | when(Profile == 3): I("Mansard")
           | when(Profile == 4): I("Terrace")
           | when(Profile == 5): I("Vault")
           | when(Profile == 6): I("Wave")
           | else: I("Spire")
`

export const TIMBER = `// @label Cottage
// @doc A small house of a settlement's first age in its yard: a timber frame with plastered panels on a stone plinth, a plank door up two steps, small framed windows (some shuttered), a thatched roof with a ridge roll and a sooty stone chimney; a post-and-rail fence round a meadow with a cobbled path, a woodpile, barrels, a well, a tree and a shrub. Wear weathers the plaster and the thatch and closes shutters; Grass sets the tufts
// @credit threepipe (MIT); materials: Poly Haven and ShareTextures (CC0); meadow and reed images: generated for this study
// @lot 14 x 12
// @seed 7
// @param width 5.5..84 step 0.25 "Width"
// @param depth 5..72 step 0.25 "Depth"
// @param WallH 1.8..27.5 step 0.05 "Wall height (m)"
// @param RoofH 0.55..13 step 0.05 "Roof height (m)"
// @param Wear 0..1 step 0.01 "Wear"
// @param Grass 0..15 step 0.05 "Grass tufts (per m²)"

// The knobs: the walls' and the roof's height, how worn it is, how grassy the yard
attr WallH = 2.6
attr RoofH = 3.3
attr Wear = 0.3
attr Grass = 1.5
attr W = 8.4
attr D = 6.6
attr Open = 0
attr Floors = 1

// Sizes (metres): the fence and the yard round the house, the plinth, the frame's timbers and bays, the openings
const Fence = 0.1
const FenceH = 1.05
const GateW = 1.6
const Side = 2.6
const FrontY = 2.4
const BackY = 1.8
const Plinth = 0.55
const PlinthD = 0.28
const FrameD = 0.16
const InfillD = 0.05
const Beam = 0.16
const PostW = 0.2
attr BayW = 1.5
const DoorBayW = 1.5
const DoorW = 0.95
const DoorH = 1.95
const WinW = 0.72
const WinH = 0.85
const SillH = 0.75
attr Eave = 0.45
const RidgeW = 0.86

// ── The lot: a fence round it (open at the path), a meadow, the house in the middle
Lot        --> Split(Z) { Fence: FrontFence | ~1: LotBody | Fence: BackFence }
LotBody    --> Split(X) { Fence: SideFence(0) | ~1: Grounds | Fence: SideFence(1) }
// the fence on a strip of grass; the front and back runs widened over the corners
FrontFence --> Extrude(FenceH + 0.04) Split(Y) { 0.04: GrassSlab | ~1: FrontRun }
FrontRun   --> Comp(Faces) { Front: FrontFace }
FrontFace  --> Translate(-Fence, 0, 0) Size(scope.x + 2 * Fence, scope.y, 0) Split(X) { ~1: FenceRun | GateW: NIL | ~1: FenceRun }
BackFence  --> Extrude(FenceH + 0.04) Split(Y) { 0.04: GrassSlab | ~1: BackRun }
BackRun    --> Comp(Faces) { Back: BackFace }
BackFace   --> Translate(-Fence, 0, 0) Size(scope.x + 2 * Fence, scope.y, 0) FenceRun
SideFence(r) --> Extrude(FenceH + 0.04) Split(Y) { 0.04: GrassSlab | ~1: SideRun(r) }
SideRun(r) --> when(r == 0): Comp(Faces) { Left: FenceRun }
             | else: Comp(Faces) { Right: FenceRun }
FenceRun   --> Mat("Fence") I("Fence")

// The grounds: the house in the middle, its size a part of the lot's, kept between a small cottage and a long one
// (and never more than leaves a step's room in front); the side yards (a shrub, a woodpile against the house; a well,
// a tree), the front yard with the path, the back yard with barrels by the wall. On a big lot the yards keep their
// pieces near the house and are a field further out: cells of garden beds, trees, shrubs, haystacks and meadow
Grounds    --> Split(X) { ~1: LeftYard | W: Middle | ~1: RightYard }
Middle     --> Split(Z) { ~1.3: FrontYard | D: House | ~0.7: BackYard }
FrontYard  --> Split(X) { ~1: Field | DoorBayW: Path | ~1: Field }
Path       --> Extrude(0.05) Mat("Cobbles") I("Ground")
// a side yard: near the house (its first 4 m by the house) its pieces, further out a field
LeftYard   --> when(scope.x > 7): Split(X) { ~1: Field | 4: LeftNear }
             | else: LeftNear
RightYard  --> when(scope.x > 7): Split(X) { 4: RightNear | ~1: Field }
             | else: RightNear
LeftNear   --> when(scope.x < 1.6): Meadow
             | else: Split(Z) { min(2, scope.z * 0.25): ShrubCorner | ~1: Meadow | min(2.6, scope.z * 0.35): WoodArea | min(0.8, scope.z * 0.1): Meadow }
WoodArea   --> Split(X) { ~1: Meadow | 1.3: WoodPile }
WoodPile   --> Extrude(0.04) Split(Y) { 0.03: EarthSlab | ~1: Logs }
Logs       --> Translate(0, 0, 0.1) Size(0.9, 0.95, scope.z - 0.2) Mat("Logs") I("Logs")
RightNear  --> when(scope.x < 2.2): Meadow
             | else: Split(Z) { min(3, scope.z * 0.35): WellArea | ~1: Meadow | min(4, scope.z * 0.4): TreeArea }
BackYard   --> when(scope.z < 1.3): Meadow
             | when(scope.z < 4): BarrelStrip
             | else: Split(Z) { 1.6: BarrelStrip | ~1: Field }
BarrelStrip --> Split(X) { ~1: Meadow | min(2.4, scope.x * 0.3): BarrelSpot | ~1: Meadow }
BarrelSpot --> Extrude(0.04) Split(Y) { 0.03: EarthSlab | ~1: BarrelRow }
BarrelRow  --> Split(Z) { 0.4: NIL | 0.7: Barrels | ~1: NIL }
Barrels    --> when(scope.x < 1.5): Split(X) { ~1: NIL | 0.62: Barrel | ~1: NIL }
             | else: Split(X) { ~1: NIL | 0.62: Barrel | 0.12: NIL | 0.62: MaybeBarrel | ~1: NIL }
MaybeBarrel --> 60% Barrel | 40% NIL
Barrel     --> Size(scope.x, 0.85, scope.x) Mat("BarrelWood") I("Barrel")

// A field: cells of about 6 m (as many as fit), each a garden bed, a tree, a shrub, a haystack or meadow; a cell
// too small for its piece is meadow
Field      --> Repeat(X, scope.x / max(1, rint(scope.x / 6))) { FieldCol }
FieldCol   --> Repeat(Z, scope.z / max(1, rint(scope.z / 6))) { FieldCell }
FieldCell  --> when(min(scope.x, scope.z) < 3): Meadow
             | else: FieldPick
FieldPick  --> 40% Meadow | 18% TreeCell | 14% ShrubCell | 16% GardenCell | 12% HayCell
TreeCell   --> when(min(scope.x,scope.z) >= 4.4): TreeArea
             | else: ShrubCorner
ShrubCell  --> ShrubCorner
GardenCell --> Extrude(0.04) Split(Y) { 0.03: GrassSlab | ~1: GardenIn }
GardenIn   --> Split(X) { 0.4: NIL | ~1: GardenZ | 0.4: NIL }
GardenZ    --> Split(Z) { 0.4: NIL | ~1: GardenBeds | 0.4: NIL }
GardenBeds --> Repeat(Z, scope.z / max(1, rint(scope.z / 1.2))) { BedSlot }
BedSlot    --> Split(Z) { ~1: Bed | 0.4: NIL }
Bed        --> Extrude(0.2) Split(Y) { 0.18: BedBox | ~1: Crops }
BedBox     --> Split(Z) { 0.05: BedBoard | ~1: BedMid | 0.05: BedBoard }
BedMid     --> Split(X) { 0.05: BedBoard | ~1: Soil | 0.05: BedBoard }
BedBoard   --> Mat("Fence") I("Trim")
Soil       --> Mat("Earth") I("Soil")
Crops      --> Scatter(Top, floor(scope.x * scope.z * 7)) { Crop }
Crop       --> Rotate(1, 0, rand(-1, 1), 0) Size(0.2, 0.24, 0.2) Translate(-0.1, 0, -0.1) Mat("Crop") I("Tuft")
HayCell    --> Extrude(0.04) Split(Y) { 0.03: GrassSlab | ~1: HayLayer }
HayLayer   --> Split(X) { ~1: NIL | 2: HayX | ~1: NIL }
HayX       --> Split(Z) { ~1: NIL | 2: Hay | ~1: NIL }
Hay        --> Size(scope.x, 2.1, scope.z) Mat("Hay") I("Haystack")

// The meadow: grass and tufts of it (\`Grass\` a square metre: a big meadow in cells of about 8 m, each its own
// scatter, as one scatter places at most 1,024), earth under the woodpile and the barrels
Meadow     --> when(scope.x * scope.z > 150): Repeat(X, scope.x / max(1, rint(scope.x / 8))) { MeadowCol }
             | else: MeadowCell
MeadowCol  --> Repeat(Z, scope.z / max(1, rint(scope.z / 8))) { MeadowCell }
MeadowCell --> Extrude(0.04) Split(Y) { 0.03: GrassSlab | ~1: Tufts }
GrassSlab  --> Mat("Grass") I("Ground")
EarthSlab  --> Mat("Earth") I("Ground")
Tufts      --> Scatter(Top, floor(scope.x * scope.z * Grass)) { Tuft }
Tuft       --> Rotate(1, 0, rand(-1, 1), 0) TuftSize
TuftSize   --> 35% Size(0.3, 0.3, 0.3) Translate(-0.15, 0, -0.15) Mat("Tuft") I("Tuft")
             | 35% Size(0.22, 0.2, 0.22) Translate(-0.11, 0, -0.11) Mat("Tuft") I("Tuft")
             | 30% Size(0.4, 0.38, 0.4) Translate(-0.2, 0, -0.2) Mat("TuftDry") I("Tuft")

// A shrub in the front corner, a tree at the back: treegen's, on a point in their area's middle (a tree only where
// its crown has room: else a shrub)
ShrubCorner --> when(min(scope.x, scope.z) < 1.4): Meadow
              | else: Extrude(0.04) Split(Y) { 0.03: GrassSlab | ~1: ShrubLayer }
ShrubLayer  --> Split(X) { ~1: NIL | 0.01: ShrubX | ~1: NIL }
ShrubX      --> Split(Z) { ~1: NIL | 0.01: Shrub | ~1: NIL }
Shrub       --> Translate(-0.73, 0, -0.76) Size(1.46, 1.53, 1.52) I("Shrub")
TreeArea    --> when(min(scope.x, scope.z) < 2.6): ShrubCorner
              | else: Extrude(0.04) Split(Y) { 0.03: GrassSlab | ~1: TreeLayer }
TreeLayer   --> Split(X) { ~1: NIL | 0.01: TreeX | ~1: NIL }
TreeX       --> Split(Z) { ~1: NIL | 0.01: Tree | ~1: NIL }
Tree        --> Translate(-1.8, 0, -1.78) Size(3.6, 5.27, 3.55) I("Tree")

// The well: four stone walls round dark water, two posts and a beam over it
WellArea   --> when(min(scope.x, scope.z) < 2.2): Meadow
             | else: Split(X) { 0.5: Meadow | 1.5: WellCol | ~1: Meadow }
WellCol    --> Split(Z) { ~1: Meadow | 1.5: Well | ~1: Meadow }
Well       --> Extrude(2.1) Split(Y) { 0.75: WellBase | ~1: WellTop }
WellBase   --> Split(Z) { 0.25: WellWall | ~1: WellMid | 0.25: WellWall }
WellMid    --> Split(X) { 0.25: WellWall | ~1: WellWater | 0.25: WellWall }
WellWall   --> Mat("WellStone") I("WellStones")
WellWater  --> Size(scope.x, 0.62, scope.z) Mat("Water") I("Water")
WellTop    --> Split(X) { 0.12: WellPostZ | ~1: WellBeamY | 0.12: WellPostZ }
WellPostZ  --> Split(Z) { ~1: NIL | 0.12: WellTimber | ~1: NIL }
WellBeamY  --> Split(Y) { ~1: NIL | 0.12: WellBeamZ | 0.12: NIL }
WellBeamZ  --> Split(Z) { ~1: NIL | 0.12: WellTimber | ~1: NIL }
WellTimber --> Mat("Timber") I("Timber")

// ── The house: the plinth, the storey, the roof's base (a sliver on top: the roof starts at its bottom)
House     --> Extrude(Plinth + WallH + 0.02) Split(Y) { Plinth: PlinthMass | WallH: Storey | ~1: RoofBase }

// The plinth: stone courses on each side, the front and back widened over the corners; steps at the door
PlinthMass   --> Comp(Faces) { Front: PlinthFront | Back: PlinthLong | Left: PlinthSide | Right: PlinthSide }
PlinthLong   --> Translate(-PlinthD, 0, 0) Size(scope.x + 2 * PlinthD, scope.y, 0) Mat("Stone") I("Plinth")
PlinthSide   --> Mat("Stone") I("Plinth")
PlinthFront  --> Translate(-PlinthD, 0, 0) Size(scope.x + 2 * PlinthD, scope.y, 0) Split(X) { ~1: PlinthSide | DoorBayW: Steps | ~1: PlinthSide }
Steps        --> Extrude(PlinthD + 0.6) Split(Y) { ~1: StepLow | ~1: StepHigh }
StepLow      --> Mat("Stone") I("Step")
StepHigh     --> Split(Z) { PlinthD + 0.3: Step | ~1: NIL }
Step         --> Mat("Stone") I("Step")

// ── The storey: four walls framed in timber, the front and back widened over the corners (their end posts close them)
Storey    --> Comp(Faces) { Front: FrontWall | Back: LongWall | Left: EndWall | Right: EndWall }
LongWall  --> Translate(-FrameD, 0, 0) Size(scope.x + 2 * FrameD, scope.y, 0) Wall(2)
EndWall   --> Wall(2)
FrontWall --> Translate(-FrameD, 0, 0) Size(scope.x + 2 * FrameD, scope.y, 0) Extrude(FrameD) Tiers(1)
FrontMid  --> Split(X) { ~1: Half(1) | DoorBayW: DoorBay | ~1: Half(0) }
// the upper tier of a tall front: a window over the door
FrontUpper --> Split(X) { ~1: Half(1) | DoorBayW: UpperBay | ~1: Half(0) }
UpperBay  --> Split(Z) { InfillD: Infill | ~1: WindowBay }

// A wall: a sill and a plate, posts and bays between them. \`o\` is where its outer ends are: 1 at its start, 0 at its
// end, 2 at both (a whole wall); the bays at an outer end are braced, the others have a window. A tall wall (over
// 3.6 m) is two tiers: a loft's floor beam between them (the ground tier 55% of the height), windows in both
Wall(o)   --> Extrude(FrameD) Tiers(o + 3)
// t: 1 the front (the door in its ground tier), else 3 + o
Tiers(t)  --> when(Floors > 2): Split(Y) { Beam: Beam | scope.y / Floors - Beam: TierLow(t) | ~1: LoftStack(t) }
            | when(Floors > 1): Split(Y) { Beam: Beam | max(2.04, (scope.y - 3 * Beam) * 0.55): TierLow(t) | Beam: Beam | ~1: TierHigh(t) | Beam: Beam }
            | else: Split(Y) { Beam: Beam | ~1: TierLow(t) | Beam: Beam }
TierLow(t)  --> when(t == 1): FrontMid
              | else: Half(t - 3)
TierHigh(t) --> when(t == 1): FrontUpper
              | else: Half(t - 3)
Half(o)   --> Split(X) { ~1: Bays(o) | PostW: Post }
// (a Repeat's rule arguments are evaluated before its tiles are: the tile's index is read in the tile's own rule)
Bays(o)   --> Repeat(X, scope.x / max(1, rint(scope.x / BayW))) { Bay(o) }
Bay(o)            --> Split(X) { PostW: Post | ~1: BayBody(split.i, split.n, o) }
BayBody(i, n, o)  --> Split(Z) { InfillD: Infill | ~1: BayFront(i, n, o) }
BayFront(i, n, o) --> when(i == 0 && o != 0): BraceLeft
                    | when(i == n - 1 && o != 1): BraceRight
                    | else: WindowBay
BraceLeft  --> Mat("Timber") I("BraceLeft")
BraceRight --> Mat("Timber") I("BraceRight")
Beam       --> Mat("Timber") I("Timber")
Post       --> Mat("Timber") I("Timber")
Infill     --> when(rand() < Wear): Mat("PlasterWorn") I("Infill")
             | else: Mat("Plaster") I("Infill")

// A window: a frame of two lights over dark glass, or shut behind plank shutters
WindowBay --> Split(Y) { min(SillH, scope.y * 0.35): NIL | min(WinH, scope.y * 0.45): WinRow | ~1: NIL }
WinRow    --> Split(X) { ~1: NIL | min(WinW, scope.x - 0.2): Window | ~1: NIL }
Window    --> Split(Y) { 0.075: StoneSill | ~1: Casement }
StoneSill --> Translate(-0.07,0,0) Size(scope.x + 0.14,scope.y,0.215) Mat("Stone") I("Trim")
Casement --> when(rand() < Wear * 0.6): Split(Z) { 0.03: Glass | ~1: Shutter }
            | else: Split(Z) { 0.026: Glass | ~1: WinFrame }
Glass     --> Mat("Glass") I("Glass")
Shutter   --> Mat("Shutter") I("Shutter")
WinFrame  --> Mat("Timber") I("WinFrame")

// The door: a plank leaf set back in a timber case, from the sill up
DoorBay      --> Split(Z) { InfillD: Infill | ~1: DoorFront }
DoorFront    --> Split(Y) { min(DoorH, scope.y - 0.04): DoorZone | ~1: NIL }
DoorZone     --> Split(X) { ~1: NIL | DoorW + 0.2: DoorCase | ~1: NIL }
DoorCase     --> Split(X) { 0.1: Jamb | ~1: DoorLeafZone | 0.1: Jamb }
DoorLeafZone --> Split(Y) { ~1: DoorLeaf | 0.1: Jamb }
DoorLeaf     --> Split(Z) { ~1: Leaf | 0.03: NIL }
Leaf         --> Mat("Door") I("Door")
Jamb         --> Mat("Timber") I("Trim")

// ── The roof: thatch on the slopes, plaster in the gables; a ridge roll along the top, broken by the chimney
// (the ridge along the longer side: on a deep, narrow house it runs back, the door in the gable end; \`height=\` sets
// the pitch from the narrower half-span, so the height is scaled to stand the ridge at RoofH)
RoofBase  --> when(Open > 0): NIL
            | else: Split(Y) { 0.01: RoofDeck | ~1: RidgeLine }
RoofDeck  --> when(scope.x >= scope.z): Roof(Gable, height=RoofH * min(scope.x, scope.z) / scope.z, ridge=X, overhang=min(Eave, WallH * min(scope.x,scope.z) / (8 * RoofH))) { Slope: Thatch | GableEnd: Gable }
            | else: Roof(Gable, height=RoofH * min(scope.x, scope.z) / scope.x, ridge=Z, overhang=min(Eave, WallH * min(scope.x,scope.z) / (8 * RoofH))) { Slope: Thatch | GableEnd: Gable }
Thatch    --> when(rand() < Wear): Mat("ThatchOld") I("Thatch")
            | else: Mat("Thatch") I("Thatch")
Gable     --> Extrude(0.15) Split(Z) { 0.05: GableFill | 0.10: GableTruss }
GableFill --> Polygon((0,0),(1,0),(0.5,1)) Mat("Plaster") I("Infill")
GableTruss --> Split(Y) { scope.y * 0.31: GableLow | 0.13: GableTie | ~1: GableHigh }
GableLow --> Split(X) { ~1: NIL | scope.x * 0.17: BraceLeft | 0.16: Post | scope.x * 0.17: BraceRight | ~1: NIL }
GableTie --> Translate(scope.x * 0.15,0,0) Size(scope.x * 0.7,scope.y,scope.z) Beam
GableHigh --> Translate(scope.x * 0.5 - 0.08,0,0) Size(0.16,scope.y,scope.z) Post
RidgeLine --> EaveRun(min(Eave, WallH * min(scope.x,scope.z) / (8 * RoofH)))
EaveRun(e) --> when(scope.x >= scope.z): Translate(-e - 0.03, RoofH + 0.27, 0) Size(scope.x + 2 * e + 0.06, 0, scope.z) RidgeRun
            | else: Translate(0, RoofH + 0.27, -e - 0.03) Size(scope.x, 0, scope.z + 2 * e + 0.06) Split(X) { ~1: NIL | RidgeW: RidgeAlongZ | ~1: NIL }
// the chimney near one end, or (a long ridge) one near each end
RidgeRun  --> when(scope.x > 13): Split(X) { ~1: Ridge | 1.0: Chimney | ~3: Ridge | 1.0: Chimney | ~1: Ridge }
            | else: Split(X) { ~1: Ridge | 1.0: Chimney | 1.4: Ridge }
Ridge     --> Split(Z) { ~1: NIL | RidgeW: RidgeRoll | ~1: NIL }
RidgeRoll --> Translate(0, -RidgeW * 0.4, 0) Extrude(RidgeW * 0.8) Mat("Thatch") I("Ridge")
RidgeAlongZ --> Split(Z) { ~1: RidgeRoll | 1.0: ChimneyZ | 1.4: RidgeRoll }
ChimneyZ  --> Translate(-(0.9 - RidgeW) / 2, 0, 0) Size(0.9, 0, scope.z) ChimneyStack

// The chimney: a stack of stones through the ridge, a slate cap
Chimney      --> Split(Z) { ~1: NIL | 0.9: ChimneyStack | ~1: NIL }
ChimneyStack --> Translate(0, -1.6, 0) Extrude(2.7) Split(Y) { ~1: Chimney2 | 0.12: ChimneyCap }
Chimney2     --> Mat("ChimneyStone") I("ChimneyStones")
ChimneyCap   --> Translate(-0.06, 0, -0.06) Size(scope.x + 0.12, scope.y, scope.z + 0.12) Mat("Slate") I("Cap")
LoftStack(t) --> Repeat(Y, scope.y / (Floors - 1)) { LoftFrame(t) }
LoftFrame(t) --> Split(Y) { Beam: Beam | ~1: TierHigh(t) | Beam: Beam }
`

export const VICTORIAN = `// Bay, portico and parlour. The projecting bay carries the new cross-gable.
Ground --> Split(X) { ~0.29: Parlour | ~0.29: Portico | ~0.42: Bay }
Parlour --> I("Parlour")
Portico --> I("Portico")
Bay --> when(Wealth >= 0.32): I("CantedBay")
      | else: I("Parlour")
Upper --> Split(X) { ~0.29: Chamber | ~0.29: Chamber | ~0.42: GableRoom }
Chamber --> I("Chamber")
GableRoom --> I("GableRoom")
Covering --> I("SlateRoof")
`

export const SUBURBAN = `// A narrow plot drops the car bay and gives the space back to the house.
Ground --> when(scope.x >= 7.4): Split(X) { ~0.36: Garage | ~0.24: Entry | ~0.40: Living }
         | else: Split(X) { ~0.4: Entry | ~0.6: Living }
Garage --> I("Garage")
Entry --> I("Entry")
Living --> I("Living")
Upper --> when(scope.x >= 7.4): Split(X) { ~0.36: Bedroom | ~0.24: Landing | ~0.4: Rendered }
        | else: Split(X) { ~0.4: Landing | ~0.6: Rendered }
Bedroom --> I("Bedroom")
Landing --> I("Landing")
Rendered --> I("Rendered")
Covering --> I("TileRoof")
`

export const SOLAR = `// Sliding glass bays, an entry core and independently shaded sleeping bays.
Ground --> Split(X) { ~0.44: Lounge | ~0.2: Portal | ~0.36: Lounge }
Lounge --> Repeat(X, 2.2) { Glazed }
Glazed --> I("Glazed")
Portal --> I("Portal")
Upper --> Repeat(X, 2.3) { Suite }
Suite --> I("Suite")
Covering --> Split(X) { ~0.68: Collector | ~0.32: Garden }
Collector --> I("PVWing")
Garden --> I("SedumWing")
`
