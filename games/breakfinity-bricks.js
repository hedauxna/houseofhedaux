export const BRICK_TIERS = Object.freeze([
  tier("red", "Red", 5, 0, 1, 1, "#b92f40", "#8e2635", "#6e1d2b", "#ed6970", "#ffb5a7"),
  tier("orange", "Orange", 15, 250, 3, 3, "#d96d22", "#a94d17", "#813711", "#ffc17b", "#fff0cf"),
  tier("yellow", "Yellow", 25, 1000, 8, 8, "#c89e18", "#947512", "#6f570d", "#ffe477", "#fffce0"),
  tier("green", "Green", 80, 5000, 20, 20, "#258b59", "#1b673f", "#12482d", "#84e6b0", "#e4fff0"),
  tier("blue", "Blue", 160, 25000, 50, 50, "#2878c8", "#1d588f", "#143e66", "#8dd4ff", "#e7f8ff"),
  tier("purple", "Purple", 320, 125000, 125, 125, "#7548bd", "#57368d", "#3e2765", "#c9a5ff", "#f7eaff"),
  tier("gold", "Gold", 640, 625000, 300, 300, "#d0a72c", "#9c7b1c", "#725812", "#ffe78b", "#fffbe0")
]);

function tier(id, name, health, unlockScore, baseCurrency, scoreBonus, color, damaged, critical, highlight, crack) {
  return Object.freeze({ id, name, health, unlockScore, baseCurrency, scoreBonus, color, damaged, critical, highlight, crack });
}

export function brickTier(id) {
  const found = BRICK_TIERS.find(item => item.id === id);
  if (!found) throw new Error(`Unknown brick tier: ${id}`);
  return found;
}

export function highestUnlockedTier(unlockedTierIds) {
  return BRICK_TIERS[Math.max(0, unlockedTierIds.length - 1)];
}

export function spawnDistribution(unlockedTierIds) {
  const count = unlockedTierIds.length;
  const wholeWeight = Math.floor(100 / count);
  const remainder = 100 - wholeWeight * count;
  return Object.freeze(unlockedTierIds.map((id, index) =>
    Object.freeze({ id, weight: wholeWeight + (index < remainder ? 1 : 0) })
  ));
}

export function chooseBrickTier(unlockedTierIds, random = Math.random) {
  const roll = random() * 100;
  let cursor = 0;
  for (const entry of spawnDistribution(unlockedTierIds)) {
    cursor += entry.weight;
    if (roll < cursor) return brickTier(entry.id);
  }
  return brickTier(spawnDistribution(unlockedTierIds)[0].id);
}

export const CAMPAIGN_SPAWN_BALANCE = Object.freeze({
  redBaseWeight: 100,
  damageWeight: 2,
  stageWeight: 2,
  healthDivisor: 0.15,
  maximumUnlockedTierWeight: 50
});

export function campaignSpawnDistribution(unlockedTierIds, stage = 1, ballDamage = 2) {
  return Object.freeze(unlockedTierIds.map((id, index) => {
    if (index === 0) return Object.freeze({ id, weight: CAMPAIGN_SPAWN_BALANCE.redBaseWeight });
    const tier = brickTier(id);
    const weight = Math.max(
      0,
      Math.min(
        CAMPAIGN_SPAWN_BALANCE.maximumUnlockedTierWeight,
        ballDamage * CAMPAIGN_SPAWN_BALANCE.damageWeight +
          Math.max(0, stage - 1) * CAMPAIGN_SPAWN_BALANCE.stageWeight -
          tier.health * CAMPAIGN_SPAWN_BALANCE.healthDivisor
      )
    );
    return Object.freeze({ id, weight });
  }));
}

export function campaignSpawnProbabilities(unlockedTierIds, stage = 1, ballDamage = 2) {
  const distribution = campaignSpawnDistribution(unlockedTierIds, stage, ballDamage);
  const total = distribution.reduce((sum, entry) => sum + entry.weight, 0);
  return Object.freeze(distribution.map(entry =>
    Object.freeze({ id: entry.id, weight: total ? entry.weight / total * 100 : 0 })
  ));
}

export function chooseCampaignBrickTier(unlockedTierIds, stage = 1, ballDamage = 2, random = Math.random) {
  const probabilities = campaignSpawnProbabilities(unlockedTierIds, stage, ballDamage);
  const roll = random() * 100;
  let cursor = 0;
  for (const entry of probabilities) {
    cursor += entry.weight;
    if (roll < cursor) return brickTier(entry.id);
  }
  return brickTier(unlockedTierIds[0]);
}

export function newlyUnlockedTiers(runScore, unlockedTierIds) {
  const unlocked = new Set(unlockedTierIds);
  return BRICK_TIERS.filter(tier => !unlocked.has(tier.id) && runScore >= tier.unlockScore);
}

export function nextBrickTier(unlockedTierIds) {
  return BRICK_TIERS[unlockedTierIds.length] || null;
}

export function brickEvolutionProgress(totalScore, unlockedTierIds) {
  const current = highestUnlockedTier(unlockedTierIds);
  const next = nextBrickTier(unlockedTierIds);
  if (!next) {
    return Object.freeze({ current, next: null, previousMilestone: current.unlockScore, nextMilestone: current.unlockScore, percent: 100 });
  }
  const span = next.unlockScore - current.unlockScore;
  const percent = span > 0
    ? Math.max(0, Math.min(100, (totalScore - current.unlockScore) / span * 100))
    : 100;
  return Object.freeze({
    current,
    next,
    previousMilestone: current.unlockScore,
    nextMilestone: next.unlockScore,
    percent
  });
}
