/** Placement and Popcoin payouts. Kept out of the simulator so rewards can change without touching combat. */

export function rankPlayers(players) {
  return [...players].sort((a, b) => (
    b.kills - a.kills || b.damage - a.damage || a.deaths - b.deaths || a.name.localeCompare(b.name)
  ));
}

export function matchRewards(state, localId) {
  const ranked = rankPlayers(state.players);
  const index = ranked.findIndex((player) => player.id === localId);
  const place = index < 0 ? ranked.length : index + 1;
  const me = state.players.find((player) => player.id === localId);
  const kills = me ? me.kills : 0;
  const deaths = me ? me.deaths : 0;
  let coins = 25 + kills * 14;
  if (place === 1) coins += 90;
  else if (place === 2) coins += 50;
  else if (place === 3) coins += 30;
  return {
    coins,
    place,
    kills,
    deaths,
    damage: me ? me.damage : 0,
    total: ranked.length,
    ranked,
  };
}

export function placeLabel(place) {
  if (place === 1) return "1st";
  if (place === 2) return "2nd";
  if (place === 3) return "3rd";
  return `${place}th`;
}
