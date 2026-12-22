import { BRICK_TIERS } from "./breakfinity-bricks.js";

export const PROGRESS_KEY = "breakfinity.progress.v1";
export const CURRENCY_SCALE = 4;
export const UPGRADE_COST_MULTIPLIER = 1.5;
export const UPGRADE_COST_FACTORS = Object.freeze([1, 2.5, 5.5, 12, 25, 55, 120, 260, 600, 1400, 3300, 8000, 20000, 50000, 125000]);

export const UPGRADES = Object.freeze({
  power: { name: "POWER", description: "Ball Damage", baseCost: 6, maxLevel: 15 },
  endurance: { name: "ENDURANCE", description: "Run Duration", baseCost: 8, maxLevel: 12 },
  fortune: { name: "FORTUNE", description: "Currency Bonus", baseCost: 10 },
  abundance: { name: "ABUNDANCE", description: "Brick Production", baseCost: 12, maxLevel: 5 }
});

export function newProgress() {
  return {
    version: 1,
    currencyUnits: 0,
    runCount: 0,
    totalScore: 0,
    unlockedBrickTiers: ["red"],
    bestRunScore: 0,
    lifetimeBestCombo: 0,
    purchasedNodeIds: [],
    levels: { power: 0, endurance: 0, fortune: 0, abundance: 0 }
  };
}

export function loadProgress(storage, key = PROGRESS_KEY) {
  const raw = storage.getItem(key);
  if (raw === null) return newProgress();
  const progress = JSON.parse(raw);
  if (!progress || progress.version !== 1 || !Number.isSafeInteger(progress.currencyUnits) || progress.currencyUnits < 0 ||
      !progress.levels || typeof progress.levels !== "object" ||
      Object.keys(UPGRADES).some(name => !Number.isSafeInteger(progress.levels[name]) || progress.levels[name] < 0 ||
        (UPGRADES[name].maxLevel !== undefined && progress.levels[name] > UPGRADES[name].maxLevel))) {
    throw new Error("Breakfinity save data is invalid or from an unsupported version.");
  }
  const runCount = progress.runCount === undefined ? 0 : progress.runCount;
  if (!Number.isSafeInteger(runCount) || runCount < 0) {
    throw new Error("Breakfinity save data contains an invalid run counter.");
  }
  const totalScore = progress.totalScore === undefined ? 0 : progress.totalScore;
  if (!Number.isFinite(totalScore) || totalScore < 0) {
    throw new Error("Breakfinity save data contains an invalid total score.");
  }
  const unlockedBrickTiers = progress.unlockedBrickTiers === undefined
    ? ["red"]
    : progress.unlockedBrickTiers;
  const validUnlocks = Array.isArray(unlockedBrickTiers) &&
    unlockedBrickTiers.length >= 1 &&
    unlockedBrickTiers.every((id, index) => id === BRICK_TIERS[index]?.id);
  if (!validUnlocks) throw new Error("Breakfinity save data contains invalid brick unlocks.");
  const bestRunScore = progress.bestRunScore === undefined ? 0 : progress.bestRunScore;
  if (!Number.isFinite(bestRunScore) || bestRunScore < 0) {
    throw new Error("Breakfinity save data contains an invalid personal best score.");
  }
  const lifetimeBestCombo = progress.lifetimeBestCombo === undefined ? 0 : progress.lifetimeBestCombo;
  if (!Number.isSafeInteger(lifetimeBestCombo) || lifetimeBestCombo < 0) {
    throw new Error("Breakfinity save data contains an invalid lifetime combo.");
  }
  const levels = Object.fromEntries(Object.keys(UPGRADES).map(name => [name, progress.levels[name]]));
  const purchasedInput = progress.purchasedNodeIds === undefined ? [] : progress.purchasedNodeIds;
  if (!Array.isArray(purchasedInput) || purchasedInput.some(id => typeof id !== "string")) {
    throw new Error("Breakfinity save data contains invalid skill node ownership.");
  }
  const additionalStartingBricks = new Set();
  const ricochetNodes = new Set();
  const criticalChanceNodes = new Set();
  const criticalDamageNodes = new Set();
  const scoreMultiplierNodes = new Set();
  const comboFortuneNodes = new Set();
  const elementalNodes = new Set();
  const replacementNodes = new Set();
  const multiplicationNodes = new Set();
  const paddleWidthNodes = new Set();
  const ballSpeedNodes = new Set();
  const multiballNodes = new Set();
  const expandedArenaNodes = new Set();
  const brickSurgeNodes = new Set();
  const powerUpAmplifierNodes = new Set();
  const powerUpDurationNodes = new Set();
  for (const id of new Set(purchasedInput)) {
    const startingBrickMatch = /^abundance-starting-([1-3])$/.exec(id);
    if (startingBrickMatch) {
      additionalStartingBricks.add(Number(startingBrickMatch[1]));
      continue;
    }
    const ricochetMatch = /^power-ricochet-([1-3])$/.exec(id);
    if (ricochetMatch) {
      ricochetNodes.add(Number(ricochetMatch[1]));
      continue;
    }
    const criticalChanceMatch = /^power-critical-chance-([1-5])$/.exec(id);
    if (criticalChanceMatch) {
      criticalChanceNodes.add(Number(criticalChanceMatch[1]));
      continue;
    }
    const criticalDamageMatch = /^power-critical-damage-([1-5])$/.exec(id);
    if (criticalDamageMatch) {
      criticalDamageNodes.add(Number(criticalDamageMatch[1]));
      continue;
    }
    const elementalMatch = /^power-(lightning|flame|explosion|molten)$/.exec(id);
    if (elementalMatch) {
      elementalNodes.add(id);
      continue;
    }
    const elementalLevelMatch = /^power-(lightning|flame|explosion|molten)-([1-3])$/.exec(id);
    if (elementalLevelMatch) {
      elementalNodes.add(elementalLevelMatch[0]);
      continue;
    }
    const replacementMatch = /^abundance-replacement-([1-3])$/.exec(id);
    if (replacementMatch) {
      replacementNodes.add(Number(replacementMatch[1]));
      continue;
    }
    const multiplicationMatch = /^abundance-multiplication-([1-3])$/.exec(id);
    if (multiplicationMatch) {
      multiplicationNodes.add(Number(multiplicationMatch[1]));
      continue;
    }
    const paddleMatch = /^endurance-paddle-width-([1-3])$/.exec(id);
    if (paddleMatch) {
      paddleWidthNodes.add(Number(paddleMatch[1]));
      continue;
    }
    const speedMatch = /^endurance-ball-speed-([1-3])$/.exec(id);
    if (speedMatch) {
      ballSpeedNodes.add(Number(speedMatch[1]));
      continue;
    }
    const multiballMatch = /^endurance-multiball-([1-3])$/.exec(id);
    if (multiballMatch) {
      multiballNodes.add(Number(multiballMatch[1]));
      continue;
    }
    const expandedArenaMatch = /^abundance-expanded-arena-([1-3])$/.exec(id);
    if (expandedArenaMatch) {
      expandedArenaNodes.add(Number(expandedArenaMatch[1]));
      continue;
    }
    const brickSurgeMatch = /^abundance-brick-surge-([1-3])$/.exec(id);
    if (brickSurgeMatch) {
      brickSurgeNodes.add(Number(brickSurgeMatch[1]));
      continue;
    }
    const amplifierMatch = /^fortune-power-up-amplifier-([1-3])$/.exec(id);
    if (amplifierMatch) {
      powerUpAmplifierNodes.add(Number(amplifierMatch[1]));
      continue;
    }
    const durationMatch = /^endurance-power-up-duration-([1-3])$/.exec(id);
    if (durationMatch) {
      powerUpDurationNodes.add(Number(durationMatch[1]));
      continue;
    }
    const scoreMultiplierMatch = /^fortune-score-multiplier-([1-5])$/.exec(id);
    if (scoreMultiplierMatch) {
      scoreMultiplierNodes.add(Number(scoreMultiplierMatch[1]));
      continue;
    }
    const comboFortuneMatch = /^fortune-combo-fortune-([1-3])$/.exec(id);
    if (comboFortuneMatch) {
      comboFortuneNodes.add(Number(comboFortuneMatch[1]));
      continue;
    }
    const match = /^(power|endurance|fortune|abundance)-level-(\d+)$/.exec(id);
    if (!match) throw new Error(`Breakfinity save data contains an unknown skill node: ${id}`);
    const branch = match[1];
    const level = Number(match[2]);
    if (!Number.isSafeInteger(level) || level < 1 ||
        (UPGRADES[branch].maxLevel !== undefined && level > UPGRADES[branch].maxLevel)) {
      throw new Error(`Breakfinity save data contains an invalid skill node: ${id}`);
    }
    levels[branch] = Math.max(levels[branch], level);
  }
  const maxStartingBrickLevel = Math.max(0, ...additionalStartingBricks);
  const maxRicochetLevel = Math.max(0, ...ricochetNodes);
  const maxCriticalChanceLevel = Math.max(0, ...criticalChanceNodes);
  const maxCriticalDamageLevel = Math.max(0, ...criticalDamageNodes);
  const maxScoreMultiplierLevel = Math.max(0, ...scoreMultiplierNodes);
  const maxComboFortuneLevel = Math.max(0, ...comboFortuneNodes);
  const maxReplacementLevel = Math.max(0, ...replacementNodes);
  const maxMultiplicationLevel = Math.max(0, ...multiplicationNodes);
  const maxPaddleWidthLevel = Math.max(0, ...paddleWidthNodes);
  const maxBallSpeedLevel = Math.max(0, ...ballSpeedNodes);
  const maxMultiballLevel = Math.max(0, ...multiballNodes);
  const maxExpandedArenaLevel = Math.max(0, ...expandedArenaNodes);
  const maxBrickSurgeLevel = Math.max(0, ...brickSurgeNodes);
  const maxAmplifierLevel = Math.max(0, ...powerUpAmplifierNodes);
  const maxPowerUpDurationLevel = Math.max(0, ...powerUpDurationNodes);
  if (maxStartingBrickLevel > 0 && levels.abundance < 1) {
    throw new Error("Breakfinity save data contains starting brick nodes without their Brick Production prerequisite.");
  }
  if (maxRicochetLevel > 0 && levels.power < 1) {
    throw new Error("Breakfinity save data contains ricochet nodes without the Ball Damage I prerequisite.");
  }
  if ((maxCriticalChanceLevel > 0 || maxCriticalDamageLevel > 0) && levels.power < 1) {
    throw new Error("Breakfinity save data contains critical hit nodes without the Ball Damage I prerequisite.");
  }
  if (elementalNodes.size > 0 && levels.power < 1) {
    throw new Error("Breakfinity save data contains elemental nodes without the Ball Damage I prerequisite.");
  }
  if ((maxScoreMultiplierLevel > 0 || maxComboFortuneLevel > 0) && levels.fortune < 1) {
    throw new Error("Breakfinity save data contains score nodes without the Fortune I prerequisite.");
  }
  if ((maxReplacementLevel > 0 || maxMultiplicationLevel > 0) && levels.abundance < 1) {
    throw new Error("Breakfinity save data contains brick spawning nodes without Brick Production I.");
  }
  if ((maxPaddleWidthLevel > 0 || maxBallSpeedLevel > 0 || maxMultiballLevel > 0) && levels.endurance < 1) {
    throw new Error("Breakfinity save data contains Endurance branch nodes without Endurance I.");
  }
  if ((maxExpandedArenaLevel > 0 || maxBrickSurgeLevel > 0) && levels.abundance < 1) {
    throw new Error("Breakfinity save data contains late-game Abundance nodes without Brick Production I.");
  }
  if (maxAmplifierLevel > 0 && levels.fortune < 1) {
    throw new Error("Breakfinity save data contains Power-up Amplifier without Fortune I.");
  }
  if (maxPowerUpDurationLevel > 0 && levels.endurance < 1) {
    throw new Error("Breakfinity save data contains Power-up Duration without Endurance I.");
  }
  const purchasedNodeIds = [
    ...Object.entries(levels).flatMap(([branch, level]) =>
      Array.from({ length: level }, (_, index) => `${branch}-level-${index + 1}`)
    ),
    ...Array.from({ length: maxRicochetLevel }, (_, index) => `power-ricochet-${index + 1}`),
    ...Array.from({ length: maxCriticalChanceLevel }, (_, index) => `power-critical-chance-${index + 1}`),
    ...Array.from({ length: maxCriticalDamageLevel }, (_, index) => `power-critical-damage-${index + 1}`),
    ...["power-lightning", "power-flame", "power-explosion", "power-molten"]
      .flatMap(id => {
        if (elementalNodes.has(id)) return [`${id}-1`];
        const levels = [1, 2, 3].filter(level => elementalNodes.has(`${id}-${level}`));
        return levels.length ? Array.from({ length: Math.max(...levels) }, (_, index) => `${id}-${index + 1}`) : [];
      }),
    ...Array.from({ length: maxScoreMultiplierLevel }, (_, index) => `fortune-score-multiplier-${index + 1}`),
    ...Array.from({ length: maxComboFortuneLevel }, (_, index) => `fortune-combo-fortune-${index + 1}`),
    ...Array.from({ length: maxStartingBrickLevel }, (_, index) => `abundance-starting-${index + 1}`),
    ...Array.from({ length: maxReplacementLevel }, (_, index) => `abundance-replacement-${index + 1}`),
    ...Array.from({ length: maxMultiplicationLevel }, (_, index) => `abundance-multiplication-${index + 1}`),
    ...Array.from({ length: maxPaddleWidthLevel }, (_, index) => `endurance-paddle-width-${index + 1}`),
    ...Array.from({ length: maxBallSpeedLevel }, (_, index) => `endurance-ball-speed-${index + 1}`),
    ...Array.from({ length: maxMultiballLevel }, (_, index) => `endurance-multiball-${index + 1}`),
    ...Array.from({ length: maxExpandedArenaLevel }, (_, index) => `abundance-expanded-arena-${index + 1}`),
    ...Array.from({ length: maxBrickSurgeLevel }, (_, index) => `abundance-brick-surge-${index + 1}`),
    ...Array.from({ length: maxAmplifierLevel }, (_, index) => `fortune-power-up-amplifier-${index + 1}`),
    ...Array.from({ length: maxPowerUpDurationLevel }, (_, index) => `endurance-power-up-duration-${index + 1}`)
  ];
  return {
    version: 1,
    currencyUnits: progress.currencyUnits,
    runCount,
    totalScore,
    unlockedBrickTiers: [...unlockedBrickTiers],
    bestRunScore,
    lifetimeBestCombo,
    purchasedNodeIds,
    levels
  };
}

export function upgradeCost(name, level) {
  const upgrade = UPGRADES[name];
  if (upgrade.maxLevel !== undefined && level >= upgrade.maxLevel) return null;
  const factor = UPGRADE_COST_FACTORS[level] ?? UPGRADE_COST_FACTORS.at(-1) * 1.55 ** (level - UPGRADE_COST_FACTORS.length + 1);
  const cost = Math.round(upgrade.baseCost * factor);
  return Number.isSafeInteger(cost) ? cost : null;
}

export function upgradeEffect(name, level, runDuration) {
  switch (name) {
    case "power": return `${2 + level} damage`;
    case "endurance": return `${runDuration + 5 * level} seconds`;
    case "fortune": return `+${25 * level}% currency`;
    case "abundance": return level ? `1 brick / ${11 - level} sec` : "Disabled";
    default: throw new Error(`Unknown upgrade: ${name}`);
  }
}

export function displayCurrency(units) {
  return formatWholeNumber(units / CURRENCY_SCALE);
}

export function formatWholeNumber(value) {
  return Math.round(value).toLocaleString();
}
