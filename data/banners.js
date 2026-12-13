/**
 * Gacha banners. Add an object to BANNERS to add a banner — the roller
 * and the banner screen both read this list.
 *
 * rates: weights for Common / Rare / Epic / Legendary. They should sum to 100.
 * pity: hard pity. Epic (or better) is guaranteed at `epic` pulls,
 * Legendary at `legendary` pulls.
 * dailyFreeRolls: set above 0 and the banner offers that many free rolls
 * per calendar day. 0 disables the feature without removing the code path.
 * includeIds: optional weapon and character ids. Omit it to use the full catalog.
 */
export const RARITY_ORDER = ["common", "rare", "epic", "legendary"];

export const RARITY_LABEL = {
  common: "Common",
  rare: "Rare",
  epic: "Epic",
  legendary: "Legendary",
};

/** Popcoins paid when a pull is a duplicate, by rarity. */
export const DUPLICATE_COINS = {
  common: 25,
  rare: 60,
  epic: 150,
  legendary: 340,
};

export const BANNERS = [
  {
    id: "party-crate",
    name: "Party Crate",
    blurb: "Every fighter and blaster in the yard lives in this crate.",
    cost: 100,
    rates: { common: 70, rare: 22, epic: 7, legendary: 1 },
    pity: { epic: 10, legendary: 50 },
    dailyFreeRolls: 0,
    featured: "party-popper",
  },
];

const BY_ID = new Map(BANNERS.map((banner) => [banner.id, banner]));

/** @param {string} id */
export function getBanner(id) {
  return BY_ID.get(id) || BANNERS[0];
}
