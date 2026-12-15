/** Placement and Popcoin payouts. Kept out of the simulator so rewards can change without touching combat. */

export function rankPlayers(players, state) {
  const list = players || [];
  if (state && state.teams) {
    const score = (team) => list.reduce((sum, player) => sum + (player.team === team ? player.kills : 0), 0);
    return [...list].sort((a, b) => (
      score(b.team) - score(a.team)
      || b.kills - a.kills
      || b.damage - a.damage
      || a.deaths - b.deaths
      || a.name.localeCompare(b.name)
    ));
  }
  return [...list].sort((a, b) => (
    b.kills - a.kills || b.damage - a.damage || a.deaths - b.deaths || a.name.localeCompare(b.name)
  ));
}

export function matchRewards(state, localId) {
  const ranked = rankPlayers(state.players, state);
  const index = ranked.findIndex((player) => player.id === localId);
  const place = index < 0 ? ranked.length : index + 1;
  const me = state.players.find((player) => player.id === localId);
  const kills = me ? me.kills : 0;
  const deaths = me ? me.deaths : 0;
  const teams = !!state.teams;
  const myTeamScore = teams && me ? ranked.filter((player) => player.team === me.team).reduce((sum, player) => sum + player.kills, 0) : 0;
  const enemyScore = teams && me
    ? state.players.reduce((sum, player) => sum + (player.team !== me.team ? player.kills : 0), 0)
    : 0;
  const teamWon = teams && myTeamScore > enemyScore;
  const teamTied = teams && myTeamScore === enemyScore;
  let coins = 25 + kills * 14;
  if (place === 1) coins += 90;
  else if (place === 2) coins += 50;
  else if (place === 3) coins += 30;
  if (teamWon) coins += 40;
  if (state.mode === "race" && place === 1) coins += 25;
  return {
    coins,
    place,
    kills,
    deaths,
    damage: me ? me.damage : 0,
    bestStreak: me ? me.bestStreak || 0 : 0,
    total: ranked.length,
    ranked,
    mode: state.mode || "ffa",
    teams,
    team: me ? me.team : -1,
    myTeamScore,
    enemyScore,
    teamWon,
    teamTied,
  };
}

export function placeLabel(place) {
  if (place === 1) return "1st";
  if (place === 2) return "2nd";
  if (place === 3) return "3rd";
  return `${place}th`;
}
