export const OPPORTUNITY_CARDS = [
  { id: "tyre-nursing", name: "Tyre Nursing", rarity: "common", description: "Reduce tyre wear this session." },
  { id: "aggressive-mapping", name: "Aggressive Mapping", rarity: "common", description: "Gain pace at the cost of increased engine wear." },
  { id: "brake-cooling", name: "Brake Cooling", rarity: "common", description: "Reduce mechanical failure risk this session." },
  { id: "fuel-management", name: "Fuel Management", rarity: "common", description: "Reduce fuel consumption this session." },
  { id: "engine-protection", name: "Engine Protection", rarity: "rare", description: "Prevent engine wear this session." },
  { id: "undercut-window", name: "Undercut Window", rarity: "rare", description: "Gain pace for several laps." },
  { id: "perfect-traction", name: "Perfect Traction", rarity: "rare", description: "Improve tyre performance this session." },
  { id: "perfect-stint", name: "Perfect Stint", rarity: "epic", description: "Your current compound performs as if fresh this session." },
  { id: "energy-harvest", name: "Energy Harvest", rarity: "epic", description: "Gain pace through energy management this session." },
  { id: "pit-wall-masterclass", name: "Pit Wall Masterclass", rarity: "epic", description: "Improve strategic pace this session." },
  { id: "perfect-compound", name: "Perfect Compound", rarity: "legendary", description: "Tyres do not degrade this weekend or next weekend." },
  { id: "fuel-anomaly", name: "Fuel Anomaly", rarity: "legendary", description: "No fuel is used this weekend or next weekend." },
  { id: "mechanical-miracle", name: "Mechanical Miracle", rarity: "legendary", elite: true, description: "Mechanical failures are disabled this weekend and next weekend." },
  { id: "wind-tunnel-correlation", name: "Wind Tunnel Correlation", rarity: "legendary", elite: true, description: "Major pace improvement this weekend and next weekend." },
];

export function opportunityOffer(reputation, balance, random = Math.random) {
  const config = balance.opportunity;
  if (!Number.isFinite(reputation) || reputation < 0) throw new Error("Invalid reputation");
  const limits = { common: 0, rare: config.rareThreshold, epic: config.epicThreshold, legendary: config.legendaryThreshold };
  const available = OPPORTUNITY_CARDS.filter((card) => reputation >= (card.elite ? config.eliteThreshold : limits[card.rarity]));
  const offer = [];
  while (offer.length < 3) {
    const weights = available.map((card) => config[`${card.rarity}Weight`]);
    if (weights.some((weight) => !Number.isFinite(weight) || weight < 0)) throw new Error("Invalid opportunity weights");
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    if (total <= 0) throw new Error("No weighted opportunity cards available");
    let roll = random() * total;
    let index = 0;
    while (index < weights.length - 1 && roll >= weights[index]) roll -= weights[index++];
    offer.push(available.splice(index, 1)[0]);
  }
  return offer;
}

export function reputationForResult(reputation, result, balance) {
  const config = balance.opportunity;
  if (!Number.isFinite(reputation) || reputation < 0 || !Number.isInteger(result.position)
    || !Number.isInteger(result.expectation) || result.position < 1 || result.expectation < 1) {
    throw new Error("Invalid reputation result");
  }
  let change = !result.retired && result.position <= result.expectation ? config.expectationGain : -config.expectationLoss;
  if (result.fastest) change += config.fastestLapGain;
  if (result.position <= 3 && !result.retired) change += config.podiumGain;
  if (result.position === 1 && !result.retired) change += result.sprint ? config.sprintWinGain : config.raceWinGain;
  if (result.retired) change -= config.dnfLoss;
  else if (result.position > result.expectation) change -= config.poorResultLoss;
  return Math.max(0, reputation + change);
}
