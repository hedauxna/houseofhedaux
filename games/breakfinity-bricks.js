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
  const weight = 100 / count;
  return Object.freeze(unlockedTierIds.map(id =>
    Object.freeze({ id, weight })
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

export function campaignSpawnDistribution(unlockedTierIds, stage = 1, ballDamage = 2) {
  return spawnDistribution(unlockedTierIds);
}

export function campaignSpawnProbabilities(unlockedTierIds, stage = 1, ballDamage = 2) {
  return campaignSpawnDistribution(unlockedTierIds, stage, ballDamage);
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

export function unlockedTiersForCampaignScore(campaignScore) {
  return BRICK_TIERS.filter(tier => campaignScore >= tier.unlockScore).map(tier => tier.id);
}

export function nextBrickTier(unlockedTierIds) {
  return BRICK_TIERS[unlockedTierIds.length] || null;
}

export function brickEvolutionProgress(campaignScore, unlockedTierIds = unlockedTiersForCampaignScore(campaignScore)) {
  const normalizedUnlocked = unlockedTiersForCampaignScore(campaignScore);
  const current = highestUnlockedTier(normalizedUnlocked.length ? normalizedUnlocked : unlockedTierIds);
  const next = nextBrickTier(normalizedUnlocked.length ? normalizedUnlocked : unlockedTierIds);
  if (!next) {
    return Object.freeze({ current, next: null, previousMilestone: current.unlockScore, nextMilestone: current.unlockScore, percent: 100 });
  }
  const span = next.unlockScore - current.unlockScore;
  const percent = span > 0
    ? Math.max(0, Math.min(100, (campaignScore - current.unlockScore) / span * 100))
    : 100;
  return Object.freeze({
    current,
    next,
    previousMilestone: current.unlockScore,
    nextMilestone: next.unlockScore,
    percent
  });
}
