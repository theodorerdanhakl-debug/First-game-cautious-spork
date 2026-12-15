/**
 * Gacha banners. Add an object to BANNERS to add a banner — the roller
 * and the banner screen both read this list.
 *
 * rates: weights for Common / Rare / Epic / Legendary / Mythic. They should sum to 100.
 * pity: hard pity counts. Epic (or better) at `epic`, Legendary or better at
 * `legendary`, Mythic at `mythic`. softEpic / softLegendary / softMythic are
 * the pull where that rate starts rising. The roller applies the rise.
 * dailyFreeRolls: free rolls per calendar day. 0 turns the path off.
 * includeTypes: "weapon" and/or "character". Omit it for the full catalog.
 * includeIds: optional id filter on top of that.
 * rotation: weekly featured sets. featuredChance is the share of that rarity
 * that lands on the featured ids.
 */
export const RARITY_ORDER = ["common", "rare", "epic", "legendary", "mythic"];

export const RARITY_LABEL = {
  common: "Common",
  rare: "Rare",
  epic: "Epic",
  legendary: "Legendary",
  mythic: "Mythic",
};

/** Popcoins paid when a pull is a duplicate, by rarity. Shards are the live path. */
export const DUPLICATE_COINS = {
  common: 25,
  rare: 60,
  epic: 150,
  legendary: 340,
  mythic: 800,
};

/** Shards a duplicate pays. They spend themselves to level the item. */
export const DUPLICATE_SHARDS = {
  common: 1,
  rare: 2,
  epic: 4,
  legendary: 8,
  mythic: 16,
};

export const FEATURED_WEEKS = [
  {
    id: "nova-week",
    name: "Nova Week",
    blurb: "Star Step and the Charge Cannon are in the spotlight.",
    featuredIds: ["nova", "charge-cannon"],
    featuredChance: 0.55,
  },
  {
    id: "dumpling-week",
    name: "Dumpling Week",
    blurb: "Second Wind and the Boomerang Blaster are visiting.",
    featuredIds: ["dumpling", "boomerang-blaster"],
    featuredChance: 0.55,
  },
  {
    id: "cosmo-week",
    name: "Cosmo Week",
    blurb: "A mythic visitor. Cosmo and the Comet Ladle are boosted.",
    featuredIds: ["cosmo", "comet-ladle"],
    featuredChance: 0.6,
  },
];

export const BANNERS = [
  {
    id: "party-crate",
    name: "Party Crate",
    kind: "standard",
    blurb: "The whole yard. Every fighter and blaster, at the standard odds.",
    cost: 100,
    rates: { common: 68, rare: 22, epic: 7.5, legendary: 2, mythic: 0.5 },
    pity: { epic: 10, legendary: 50, mythic: 90, softEpic: 8, softLegendary: 40, softMythic: 75 },
    dailyFreeRolls: 1,
  },
  {
    id: "limited-spotlight",
    name: "Limited Spotlight",
    kind: "featured",
    blurb: "A rotating guest list. Featured fighters and blasters are much more likely.",
    cost: 120,
    rates: { common: 52, rare: 28, epic: 13, legendary: 5.5, mythic: 1.5 },
    pity: { epic: 10, legendary: 40, mythic: 70, softEpic: 8, softLegendary: 30, softMythic: 55 },
    dailyFreeRolls: 0,
    rotation: FEATURED_WEEKS,
  },
  {
    id: "blaster-rack",
    name: "Blaster Rack",
    kind: "weapon",
    blurb: "Blasters only. No fighters in this crate.",
    cost: 80,
    rates: { common: 62, rare: 25, epic: 9, legendary: 3.4, mythic: 0.6 },
    pity: { epic: 10, legendary: 45, mythic: 80, softEpic: 8, softLegendary: 35, softMythic: 65 },
    dailyFreeRolls: 0,
    includeTypes: ["weapon"],
  },
];

const BY_ID = new Map(BANNERS.map((banner) => [banner.id, banner]));

/** @param {string} id */
export function getBanner(id) {
  return BY_ID.get(id) || BANNERS[0];
}
