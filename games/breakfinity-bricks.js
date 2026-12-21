export const BRICK_TIERS = Object.freeze([
  tier("red", "Red", 5, 0, 1, 1, "#b92f40", "#8e2635", "#6e1d2b", "#ed6970", "#ffb5a7"),
  tier("orange", "Orange", 10, 250, 3, 3, "#d96d22", "#a94d17", "#813711", "#ffc17b", "#fff0cf"),
  tier("yellow", "Yellow", 20, 1000, 8, 8, "#c89e18", "#947512", "#6f570d", "#ffe477", "#fffce0"),
  tier("green", "Green", 40, 5000, 20, 20, "#258b59", "#1b673f", "#12482d", "#84e6b0", "#e4fff0"),
  tier("blue", "Blue", 80, 25000, 50, 50, "#2878c8", "#1d588f", "#143e66", "#8dd4ff", "#e7f8ff"),
  tier("purple", "Purple", 160, 125000, 125, 125, "#7548bd", "#57368d", "#3e2765", "#c9a5ff", "#f7eaff"),
  tier("gold", "Gold", 320, 625000, 300, 300, "#d0a72c", "#9c7b1c", "#725812", "#ffe78b", "#fffbe0")
]);

export const SPAWN_DISTRIBUTIONS = Object.freeze({
  red: weights({ red: 100 }),
  orange: weights({ red: 80, orange: 20 }),
  yellow: weights({ red: 65, orange: 25, yellow: 10 }),
  green: weights({ red: 55, orange: 25, yellow: 15, green: 5 }),
  blue: weights({ red: 48, orange: 24, yellow: 16, green: 8, blue: 4 }),
  purple: weights({ red: 42, orange: 22, yellow: 16, green: 10, blue: 7, purple: 3 }),
  gold: weights({ red: 38, orange: 21, yellow: 16, green: 11, blue: 7, purple: 5, gold: 2 })
});

function tier(id, name, health, unlockScore, baseCurrency, scoreBonus, color, damaged, critical, highlight, crack) {
  return Object.freeze({ id, name, health, unlockScore, baseCurrency, scoreBonus, color, damaged, critical, highlight, crack });
}

function weights(entries) {
  const normalized = Object.entries(entries).map(([id, weight]) => Object.freeze({ id, weight }));
  if (normalized.reduce((sum, entry) => sum + entry.weight, 0) !== 100) {
    throw new Error(`Spawn weights for ${normalized[normalized.length - 1].id} must total 100%.`);
  }
  return Object.freeze(normalized);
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
  return SPAWN_DISTRIBUTIONS[highestUnlockedTier(unlockedTierIds).id];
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

export function newlyUnlockedTiers(runScore, unlockedTierIds) {
  const unlocked = new Set(unlockedTierIds);
  return BRICK_TIERS.filter(tier => !unlocked.has(tier.id) && runScore >= tier.unlockScore);
}

export function nextBrickTier(unlockedTierIds) {
  return BRICK_TIERS[unlockedTierIds.length] || null;
}
