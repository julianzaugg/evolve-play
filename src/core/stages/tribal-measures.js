// @ts-check
// The Tribal stage's plain numbers: the year, what a tribe begins with and holds, how fast it grows. First guesses, tuned
// with `tools/tribal-metrics.js`. A file of its own because every part of the stage reads them.

/** The fixed step, seconds. */
export const TRIBAL_TICK = 0.1;
export const CAPACITY = 340;
/** Most people in the valley: the rest of the room is for its animals. */
export const MOST_PEOPLE = 270;
/** Seconds of a year. How it is shared out follows from the place (`almanacOf` in people/almanac.js). */
export const YEAR = 600;
/** People a tribe begins with. */
export const FIRST = 10;
/** Goods it begins with, and what a hearth and each store hold of every good. */
export const BEGIN = Object.freeze({ food: 46, wood: 22, stone: 6 });
export const HEAP = 50;
export const STORE = 60;
/** Loads of food a person eats in a year of plenty and want alike. */
export const EATS = YEAR / 45;
/** Seconds between births in a tribe of one, at best; what a birth takes from the store. */
export const BIRTH = 1050;
export const BIRTH_FOOD = 3;
/** How many will have children while they sleep in the open. */
export const OPEN_BEDS = 12;
/** Most tribes at once, bands that split off counted. */
export const MOST_TRIBES = 7;
/** How near its home a tribe builds homes and works, metres. */
export const NEAR_HOME = 26;
export const WORK_REACH = 62;
/** And how far off a town with carts digs, metres. */
export const CART_REACH = 125;
/** How far round a mine the trees go for its props, metres. */
export const PROPPED = 4.5;
/** How far round their camp woodcutters go for trees, metres, and how near by one sent to a tree looks for the next. */
export const WOODS_REACH = 26;
export const NEXT_TREE = 15;
/** Seconds after which a shoot comes up from a stump, and in which it is a full tree again; how far grown it is worth an axe. */
export const SPROUTS = 900;
export const REGROWS = 1800;
export const FELLABLE = 0.4;
/** Share of the work of a tree that is cutting it through: the rest is carrying it off. */
export const CUTTING = 0.3;
/** How rich earth must be for a farm at all. */
export const BARREN = 0.32;
/** How far round a hunting ground its animals need cover, metres, and the most of them that go when it is all felled. */
export const COVER = 42;
export const EXPOSED = 0.6;
/** How far round an outpost its sites are, how far it may be from a hearth or another outpost, and how near a hearth it makes no sense. */
export const OUTPOST_REACH = 38;
export const OUTPOST_FAR = 105;
export const OUTPOST_NEAR = 34;
/** What an outpost adds to the store, and how much dearer each further one is. */
export const OUTPOST_ROOM = 20;
export const OUTPOST_DEARER = 0.35;
/** Loads a farm on good earth gives in a good year, less than when fields lay only where the land had them, for now everybody picks the best there is; the share of it that is sowing, the rest being care in summer. */
export const CROP = 98;
export const SOWN = 0.7;
/** Seconds of one person's work to sow a field and to tend it, the wood its tools and fences take, and loads one reaps a second. */
export const SOWS = 140;
export const TENDS = 160;
export const SOW_WOOD = 5;
export const REAPS = 0.5;
/** Fighters a lodge keeps, seconds to arm one, how far round its middle a palisade stands, metres, and seconds to take an outpost that nobody holds. */
export const LODGE = 10;
export const ARMS_IN = 9;
export const PALISADE = 8.5;
export const TAKES = 12;
/** Metres from the hearth to fresh water that nobody minds, and how many more until fetching it is a hardship in the dry months. */
export const WATER_NEAR = 20;
export const WATER_FAR = 80;
/** How far streams and lakes fall when all the rain fails, metres. */
export const EBB = 0.42;
/** The line number the animals of a site have: a tribe's people have its own. */
export const WILD = 1000;
/** What making a ruin whole takes, of what it cost to build. */
export const MENDS = 0.5;
/** Loads of wood no fire burns, so that a camp for getting more can always be built, and what one with nothing to do picks up a second when there is hardly more than that. */
export const LAST_WOOD = 3;
export const STICKS = 0.012;
