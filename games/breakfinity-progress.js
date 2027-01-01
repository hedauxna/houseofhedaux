import { BRICK_TIERS, unlockedTiersForCampaignScore } from "./breakfinity-bricks.js";
import { buildSkillBranch, nodeId, purchasedPathLevel, purchasedPathLevels } from "./breakfinity-skills.js";
import { eligibleLegacyNodes, newCampaignProgress, regressionStage, stageTarget } from "./breakfinity-campaign.js";

export const PROGRESS_KEY = "breakfinity.progress.v1";
export const CURRENCY_SCALE = 4;

export function wholeCash(units) {
  return Math.floor(units / CURRENCY_SCALE);
}

export function cashUnits(units) {
  return wholeCash(units) * CURRENCY_SCALE;
}

export function cashRewardUnits(baseCash, multiplier) {
  return Math.floor(baseCash * multiplier) * CURRENCY_SCALE;
}

export function newProgress() {
  return {
    version: 5,
    currencyUnits: 0,
    runCount: 0,
    totalScore: 0,
    unlockedBrickTiers: ["red"],
    bestRunScore: 0,
    bestCampaignScore: 0,
    lifetimeBestCombo: 0,
    purchasedNodeIds: [],
    levels: emptyLevels(),
    legacyEffects: emptyLegacyEffects(),
    permanentNodeIds: [],
    legacyClaimedNodeIds: [],
    pendingCampaignResults: [],
    ...newCampaignProgress(),
    migrationReport: []
  };
}

export function emptyLevels() {
  return {
    power: { damage: 0, critical: 0, ricochet: 0, "power-ups": 0 },
    endurance: { duration: 0, speed: 0, multiball: 0, "power-up-duration": 0 },
    fortune: { currency: 0, score: 0, "ricochet-score": 0, "power-up-score": 0 },
    abundance: { production: 0, "starting-bricks": 0, "expanded-arena": 0, multiplication: 0 }
  };
}

function emptyLegacyEffects() {
  return {
    damageBonus: 0,
    runDuration: 60,
    criticalChance: 0.05,
    criticalDamageMultiplier: 2,
    ballSpeedMultiplier: 1,
    multiballCount: 1,
    powerUpDurationMultiplier: 1,
    currencyMultiplier: 1,
    scoreMultiplier: 1,
    ricochetScoreMultiplier: 1,
    comboFortuneLevel: 0,
    powerUpScoreMultiplier: 1,
    additionalStartingBricks: 0,
    arenaRows: 5,
    multiplicationChance: 0,
    paddleWidthMultiplier: 1,
    brickReplacementChance: 0,
    brickSurge: null,
    unlockedAbilities: [],
    flameDamagePerSecond: 0,
    flameSpreadChance: 0,
    flameSpreadTargets: 0,
    explosionRadius: 0,
    moltenDamageBonus: 0
  };
}

export function loadProgress(storage, key = PROGRESS_KEY) {
  const raw = storage.getItem(key);
  if (raw === null) return newProgress();
  const parsed = JSON.parse(raw);
  const progress = parsed?.version === 1
    ? migrateProgressV4(migrateProgressV3(migrateProgressV2(migrateProgressV1(parsed))))
    : parsed?.version === 2 ? migrateProgressV4(migrateProgressV3(migrateProgressV2(parsed)))
      : parsed?.version === 3 ? migrateProgressV4(migrateProgressV3(parsed))
        : parsed?.version === 4 ? migrateProgressV4(parsed) : validateProgressV5(parsed);
  if (parsed?.version !== progress.version && typeof storage.setItem === "function") {
    storage.setItem(key, JSON.stringify(progress));
  } else if (parsed?.version === progress.version && typeof storage.setItem === "function" &&
      (parsed.currencyUnits !== progress.currencyUnits ||
       parsed.stageTarget !== progress.stageTarget ||
       parsed.cycle !== progress.cycle ||
       parsed.campaignNumber !== progress.campaignNumber ||
       JSON.stringify(parsed.unlockedBrickTiers || []) !== JSON.stringify(progress.unlockedBrickTiers) ||
       JSON.stringify(parsed.permanentNodeIds || []) !== JSON.stringify(progress.permanentNodeIds || []) ||
      JSON.stringify(parsed.legacyClaimedNodeIds || []) !== JSON.stringify(progress.legacyClaimedNodeIds || []) ||
       parsed.legacyEffects?.runDuration !== progress.legacyEffects?.runDuration)) {
    storage.setItem(key, JSON.stringify(progress));
  }
  if (parsed?.version === 1 && typeof storage.setItem === "function") {
    const backupKey = `${key}.phase4-backup`;
    if (storage.getItem(backupKey) === null) storage.setItem(backupKey, raw);
  }
  if (parsed?.version === 2 && typeof storage.setItem === "function") {
    const backupKey = `${key}.phase5a-backup`;
    if (storage.getItem(backupKey) === null) storage.setItem(backupKey, raw);
  }
  if (parsed?.version === 3 && typeof storage.setItem === "function") {
    const backupKey = `${key}.phase5a2-backup`;
    if (storage.getItem(backupKey) === null) storage.setItem(backupKey, raw);
  }
  if (parsed?.version === 3 && typeof storage.setItem === "function" &&
      (!Array.isArray(parsed.stageRunScores) ||
       !Array.isArray(parsed.campaignRunScores) ||
       typeof parsed.legacyRewardEligible !== "boolean" ||
       parsed.stage === 1 && parsed.stageTarget !== progress.stageTarget)) {
    storage.setItem(key, JSON.stringify(progress));
  }
  if (parsed?.version === 4 && typeof storage.setItem === "function") {
    const backupKey = `${key}.campaign-state-audit-backup`;
    if (storage.getItem(backupKey) === null) storage.setItem(backupKey, raw);
  }
  return progress;
}

export function validateProgressV2(progress) {
  if (!progress || progress.version !== 2) {
    throw new Error("Breakfinity save data is from an unsupported version.");
  }

  const validNumber = value => Number.isFinite(value) && value >= 0;
  if (!Number.isFinite(progress.currencyUnits) || progress.currencyUnits < 0 ||
      progress.currencyUnits > Number.MAX_SAFE_INTEGER ||
      !Number.isSafeInteger(progress.runCount) || progress.runCount < 0 ||
      !validNumber(progress.totalScore) || !validNumber(progress.bestRunScore) ||
      !Number.isSafeInteger(progress.lifetimeBestCombo) || progress.lifetimeBestCombo < 0) {
    throw new Error("Breakfinity save data contains invalid progress values.");
  }
  if (!Array.isArray(progress.unlockedBrickTiers) ||
      !progress.unlockedBrickTiers.length ||
      !progress.unlockedBrickTiers.every((id, index) => id === BRICK_TIERS[index]?.id)) {
    throw new Error("Breakfinity save data contains invalid brick unlocks.");
  }
  if (!Array.isArray(progress.purchasedNodeIds) ||
      progress.purchasedNodeIds.some(id => typeof id !== "string")) {
    throw new Error("Breakfinity save data contains invalid skill ownership.");
  }
  const allNodes = new Map(
    ["power", "endurance", "fortune", "abundance"]
      .flatMap(branch => buildSkillBranch(branch))
      .map(node => [node.id, node])
  );
  const purchased = new Set(progress.purchasedNodeIds);
  for (const id of purchased) {
    const node = allNodes.get(id);
    if (!node) throw new Error(`Breakfinity save data contains an unknown skill node: ${id}`);
    if (!node.prerequisites.every(prerequisite => purchased.has(prerequisite))) {
      throw new Error(`Breakfinity save data violates the prerequisite for: ${id}`);
    }
  }
  const levels = purchasedPathLevels([...purchased]);
  return {
    ...newProgress(),
    ...progress,
    currencyUnits: cashUnits(progress.currencyUnits),
    unlockedBrickTiers: [...progress.unlockedBrickTiers],
    purchasedNodeIds: [...purchased],
    levels,
    legacyEffects: normalizeLegacyEffects(progress.legacyEffects),
    migrationReport: Array.isArray(progress.migrationReport) ? progress.migrationReport : []
  };
}

export function validateProgressV3(progress) {
  if (!progress || progress.version !== 3) {
    throw new Error("Breakfinity save data is from an unsupported version.");
  }
  const base = validateProgressV2({ ...progress, version: 2 });
  const campaign = progress.campaignNumber ?? 1;
  const legacyUpgrades = progress.legacyUpgrades ?? {};
  const normalizedStageRunScores = Array.isArray(progress.stageRunScores)
    ? [...progress.stageRunScores]
    : [
        ...Array.from({ length: Math.max(0, progress.stageRunsCompleted - 1) }, () => 0),
        ...(progress.stageRunsCompleted > 0 ? [progress.stageScore] : [])
      ];
  const campaignRunScores = Array.isArray(progress.campaignRunScores)
    ? [...progress.campaignRunScores] : [...normalizedStageRunScores];
  const normalizedStageScore = normalizedStageRunScores.reduce((sum, score) => sum + score, 0);
  const campaignScore = campaignRunScores.reduce((sum, score) => sum + score, 0);
  const currentStageTarget = stageTarget(progress.stage);
  const legacyRewardEligible = typeof progress.legacyRewardEligible === "boolean"
    ? progress.legacyRewardEligible : progress.campaignComplete;
  const legacyRewardClaimed = typeof progress.legacyRewardClaimed === "boolean"
    ? progress.legacyRewardClaimed : false;
  const legacyRewardsClaimed = Number.isSafeInteger(progress.legacyRewardsClaimed)
    ? progress.legacyRewardsClaimed : 0;
  const suppliedChoices = Array.isArray(progress.pendingLegacyChoices)
    ? progress.pendingLegacyChoices : [];
  if (!Number.isSafeInteger(campaign) || campaign < 0 ||
      !Number.isSafeInteger(progress.stage) || progress.stage < 1 ||
      !Number.isSafeInteger(progress.campaignRunsCompleted) || progress.campaignRunsCompleted < 0 ||
      !Number.isSafeInteger(progress.stageRunsCompleted) || progress.stageRunsCompleted < 0 ||
      progress.stageRunsCompleted > 5 ||
      !Number.isFinite(progress.stageScore) || progress.stageScore < 0 ||
      !Number.isFinite(progress.stageTarget) || progress.stageTarget <= 0 ||
      typeof progress.stageTargetAchieved !== "boolean" ||
      typeof progress.campaignComplete !== "boolean" ||
      normalizedStageRunScores.length > 5 ||
      normalizedStageRunScores.some(score => !Number.isFinite(score) || score < 0) ||
      campaignRunScores.some(score => !Number.isFinite(score) || score < 0) ||
      suppliedChoices.some(id => typeof id !== "string")) {
    throw new Error("Breakfinity save data contains invalid campaign progression.");
  }
  return {
    ...base,
    ...progress,
    version: 3,
    currencyUnits: base.currencyUnits,
    stageTarget: currentStageTarget,
    stageTargetAchieved: !progress.campaignComplete &&
      normalizedStageScore >= currentStageTarget,
    stageScore: normalizedStageScore,
    campaignScore,
    legacyUpgrades: { ...legacyUpgrades },
    stageRunScores: normalizedStageRunScores,
    campaignRunScores,
    preRunShopPending: progress.preRunShopPending === true,
    legacyRewardEligible,
    legacyRewardClaimed,
    legacyRewardsClaimed,
    pendingLegacyChoices: [...suppliedChoices]
  };
}

export function migrateProgressV2(progress) {
  const normalized = validateProgressV2(progress);
  return validateProgressV3({
    ...normalized,
    version: 3,
    ...newCampaignProgress()
  });
}

export function migrateProgressV3(progress) {
  const validated = validateProgressV3(progress);
  const permanentNodeIds = Array.isArray(validated.permanentNodeIds)
    ? [...validated.permanentNodeIds] : [];
  return validateProgressV4({
    ...validated,
    version: 4,
    permanentNodeIds,
    pendingLegacyChoices: validated.campaignComplete && !validated.legacyRewardClaimed
      ? eligibleLegacyNodes(permanentNodeIds, validated.stage)
      : [],
    legacyRewardEligible: validated.campaignComplete && !validated.legacyRewardClaimed,
    legacyRewardClaimed: validated.legacyRewardClaimed,
    legacyEffects: {
      ...validated.legacyEffects,
      runDuration: 60
    }
  });
}

export function validateProgressV4(progress) {
  const permanentNodeIds = progress.permanentNodeIds ?? [];
  if (!Array.isArray(permanentNodeIds) || permanentNodeIds.some(id => typeof id !== "string")) {
    throw new Error("Breakfinity save data contains invalid permanent Legacy nodes.");
  }

  const allIds = new Map(["power", "endurance", "fortune", "abundance"]
    .flatMap(branch => buildSkillBranch(branch))
    .map(node => [node.id, node]));
  const permanent = new Set(permanentNodeIds);
  for (const id of permanent) {
    const node = allIds.get(id);
    if (!node || !node.prerequisites.every(prerequisite => permanent.has(prerequisite))) {
      throw new Error(`Breakfinity save data contains an invalid permanent Legacy node: ${id}`);
    }
  }
  const normalNodeIds = Array.isArray(progress.purchasedNodeIds) ? progress.purchasedNodeIds : [];
  const validated = validateProgressV3({
    ...progress,
    version: 3,
    purchasedNodeIds: [...new Set([...normalNodeIds, ...permanent])]
  });
  return {
    ...validated,
    version: 4,
    legacyUpgrades: undefined,
    purchasedNodeIds: [...new Set(normalNodeIds)],
    levels: purchasedPathLevels(normalNodeIds),
    permanentNodeIds: [...permanent],
    pendingLegacyChoices: validated.campaignComplete &&
        validated.legacyRewardEligible &&
        !validated.legacyRewardClaimed
      ? [...validated.pendingLegacyChoices] : []
  };
}

export function migrateProgressV4(progress) {
  const validated = validateProgressV4(progress);
  const claimedNodeIds = Array.isArray(validated.legacyClaimedNodeIds)
    ? [...validated.legacyClaimedNodeIds] : [];
  const permanentNodeIds = validated.permanentNodeIds.filter(id =>
    !id.startsWith("endurance-duration-") || claimedNodeIds.includes(id)
  );
  return validateProgressV5({
    ...validated,
    version: 5,
    permanentNodeIds,
    legacyClaimedNodeIds: claimedNodeIds,
    legacyEffects: {
      ...validated.legacyEffects,
      runDuration: 60
    }
  });
}

export function validateProgressV5(progress) {
  if (!progress || progress.version !== 5) {
    throw new Error("Breakfinity save data is from an unsupported version.");
  }
  const validated = validateProgressV4({ ...progress, version: 4 });
  const legacyClaimedNodeIds = Array.isArray(progress.legacyClaimedNodeIds)
    ? [...new Set(progress.legacyClaimedNodeIds.filter(id => typeof id === "string"))]
    : [];
  const claimed = new Set(legacyClaimedNodeIds);
  const claimedDurationLevel = Math.max(0, ...legacyClaimedNodeIds
    .map(id => /^endurance-duration-(\d+)$/.exec(id))
    .filter(Boolean)
    .map(match => Number(match[1])));
  const permanentNodeIds = validated.permanentNodeIds.filter(id =>
    !id.startsWith("endurance-duration-") ||
    claimed.has(id) ||
    Number(id.slice("endurance-duration-".length)) <= claimedDurationLevel
  );
  const savedCampaignCycle = Number.isSafeInteger(progress.cycle) && progress.cycle > 0
    ? progress.cycle
    : validated.campaignNumber;
  const campaignCycle = Number.isSafeInteger(savedCampaignCycle) && savedCampaignCycle > 0
    ? savedCampaignCycle
    : 1;
  const campaignStats = normalizeCampaignStats(
    progress.campaignStats,
    validated
  );
  return {
    ...validated,
    version: 5,
    cycle: campaignCycle,
    campaignNumber: campaignCycle,
    campaignVictory: progress.campaignVictory === true,
    campaignStats,
    bestCampaignScore: Number.isFinite(progress.bestCampaignScore) &&
      progress.bestCampaignScore >= 0
      ? progress.bestCampaignScore
      : 0,
    pendingCampaignResults: Array.isArray(progress.pendingCampaignResults)
      ? progress.pendingCampaignResults.filter(result =>
          result && /^[0-9a-f-]{36}$/i.test(result.submission_id || "")
        )
      : [],
    unlockedBrickTiers: validated.campaignComplete
      ? ["red"] : unlockedTiersForCampaignScore(validated.campaignScore),
    permanentNodeIds,
    legacyClaimedNodeIds,
    legacyEffects: {
      ...validated.legacyEffects,
      runDuration: 60
    }
  };
}

function normalizeCampaignStats(stats, progress) {
  const fallback = {
    highestStage: progress.stage || 1,
    runsCompleted: progress.campaignRunsCompleted || 0,
    campaignScore: progress.campaignScore || 0,
    highestRunScore: Math.max(0, ...(progress.campaignRunScores || [])),
    totalDamage: 0,
    bricksDestroyed: 0,
    bestCombo: 0,
    currencyEarned: 0,
    playtimeSeconds: 0,
    powerUpsCollected: 0
  };
  if (!stats || typeof stats !== "object") return fallback;
  const result = { ...fallback };
  for (const key of Object.keys(result)) {
    const value = stats[key];
    if (Number.isFinite(value) && value >= 0) result[key] = value;
  }
  result.highestStage = Math.max(1, Math.floor(result.highestStage));
  result.runsCompleted = Math.floor(result.runsCompleted);
  result.powerUpsCollected = Math.floor(result.powerUpsCollected);
  return result;
}

export function activeNodeIds(progress) {
  return [...new Set([...(progress.permanentNodeIds || []), ...(progress.purchasedNodeIds || [])])];
}

export function startNewCampaign(progress, legacyNodeId = null) {
  const permanentNodeIds = [...(progress.permanentNodeIds || [])];
  const legacyClaimedNodeIds = [...(progress.legacyClaimedNodeIds || [])];
  if (legacyNodeId !== null) {
    const allNodes = ["power", "endurance", "fortune", "abundance"]
      .flatMap(branch => buildSkillBranch(branch));
    const legacyNode = allNodes.find(node => node.id === legacyNodeId);
    if (progress.legacyRewardClaimed ||
        !progress.legacyRewardEligible ||
        !legacyNode ||
        !progress.pendingLegacyChoices.includes(legacyNodeId) ||
        permanentNodeIds.includes(legacyNodeId)) {
      throw new Error(`Legacy upgrade cannot be selected: ${legacyNodeId}`);
    }

    const grantedNodes = allNodes.filter(node =>
      node.branch === legacyNode.branch &&
      node.path === legacyNode.path &&
      node.level <= legacyNode.level
    );
    permanentNodeIds.push(...grantedNodes.map(node => node.id));
    legacyClaimedNodeIds.push(...grantedNodes.map(node => node.id));
  } else if (progress.legacyRewardEligible && progress.pendingLegacyChoices.length) {
    throw new Error("The eligible Legacy reward cannot be skipped.");
  } else if (progress.pendingLegacyChoices.length) {
    throw new Error("A Legacy upgrade must be selected before starting a new campaign.");
  }
  const currentCycle = Number.isSafeInteger(progress.cycle) && progress.cycle > 0
    ? progress.cycle
    : Number.isSafeInteger(progress.campaignNumber) && progress.campaignNumber > 0
      ? progress.campaignNumber
      : 1;
  const nextStartingStage = regressionStage(progress.stage);
  return {
    ...progress,
    ...newCampaignProgress(currentCycle + 1, nextStartingStage),
    currencyUnits: legacyNodeId === null ? 0 : progress.currencyUnits,
    purchasedNodeIds: [],
    levels: emptyLevels(),
    legacyEffects: emptyLegacyEffects(),
    permanentNodeIds: [...new Set(permanentNodeIds)],
    legacyClaimedNodeIds: [...new Set(legacyClaimedNodeIds)],
    unlockedBrickTiers: ["red"],
    legacyRewardsClaimed: progress.legacyRewardsClaimed + (legacyNodeId === null ? 0 : 1),
    legacyRewardClaimed: false,
    preRunShopPending: legacyNodeId !== null,
    checkpointOutcome: null
  };
}

export function startCampaignAfterVictory(progress) {
  if (!progress.campaignVictory || !progress.campaignComplete) {
    throw new Error("A completed victorious campaign is required.");
  }
  const fresh = newProgress();
  const pendingResults = [
    ...(progress.pendingCampaignResults || []),
    ...(!progress.leaderboardSubmission?.status ||
        progress.leaderboardSubmission.status !== "submitted"
      ? [progress.completedCampaignResult].filter(Boolean)
      : [])
  ];
  return {
    ...fresh,
    totalScore: progress.totalScore,
    bestRunScore: progress.bestRunScore,
    bestCampaignScore: progress.bestCampaignScore,
    lifetimeBestCombo: progress.lifetimeBestCombo,
    runCount: progress.runCount,
    migrationReport: progress.migrationReport || [],
    pendingCampaignResults: pendingResults,
    preRunShopPending: true,
    checkpointOutcome: null
  };
}

export function abandonCampaign(progress = newProgress()) {
  return {
    ...progress,
    ...newCampaignProgress(1),
    currencyUnits: 0,
    purchasedNodeIds: [],
    levels: emptyLevels(),
    legacyEffects: emptyLegacyEffects(),
    unlockedBrickTiers: ["red"],
    permanentNodeIds: [],
    legacyClaimedNodeIds: [],
    legacyRewardsClaimed: 0
  };
}

function normalizeLegacyEffects(input = {}) {
  const fallback = emptyLegacyEffects();
  const output = { ...fallback, ...input };
  output.unlockedAbilities = Array.isArray(input.unlockedAbilities) ? [...input.unlockedAbilities] : [];
  output.brickSurge = input.brickSurge && typeof input.brickSurge === "object"
    ? { ...input.brickSurge } : null;
  return output;
}

export function migrateProgressV1(progress) {
  if (!Number.isFinite(progress.currencyUnits) || progress.currencyUnits < 0 ||
      progress.currencyUnits > Number.MAX_SAFE_INTEGER ||
      !progress.levels || typeof progress.levels !== "object" ||
      !["power", "endurance", "fortune", "abundance"].every(branch =>
        Number.isSafeInteger(progress.levels[branch]) && progress.levels[branch] >= 0)) {
    throw new Error("Breakfinity legacy save data is invalid.");
  }
  const purchasedInput = progress.purchasedNodeIds === undefined ? [] : progress.purchasedNodeIds;
  if (!Array.isArray(purchasedInput) || purchasedInput.some(id => typeof id !== "string")) {
    throw new Error("Breakfinity legacy save contains invalid skill ownership.");
  }
  const ids = new Set(purchasedInput);
  const mapped = new Set();
  const report = [];
  const legacy = emptyLegacyEffects();
  const numericLevel = pattern => Math.max(0, ...[...ids].map(id => Number(pattern.exec(id)?.[1] || 0)));
  const ownPath = (branch, path, level) => {
    for (let index = 1; index <= Math.max(0, Math.min(4, level)); index++) {
      mapped.add(nodeId(branch, path, index));
    }
  };
  const record = (previous, previousEffect, next, nextEffect, difference = "Equivalent or improved") =>
    report.push({ previous, previousEffect, next, nextEffect, difference });

  const oldPower = Math.max(progress.levels.power || 0, numericLevel(/^power-level-(\d+)$/));
  const oldEndurance = Math.max(progress.levels.endurance || 0, numericLevel(/^endurance-level-(\d+)$/));
  const oldFortune = Math.max(progress.levels.fortune || 0, numericLevel(/^fortune-level-(\d+)$/));
  const oldProduction = Math.max(progress.levels.abundance || 0, numericLevel(/^abundance-level-(\d+)$/));
  if (oldPower > 15 || oldEndurance > 12 || oldProduction > 5) {
    throw new Error("Breakfinity legacy save exceeds the supported upgrade limits.");
  }
  if (oldPower) {
    ownPath("power", "damage", oldPower >= 4 ? 4 : oldPower);
    const oldDamage = oldPower <= 10 ? 2 + oldPower
      : 12 + [2, 2, 5, 5, 10].slice(0, oldPower - 10).reduce((sum, value) => sum + value, 0);
    legacy.damageBonus = Math.max(0, oldDamage - 2);
    record("Power branch levels", `${oldDamage} damage`, "Damage I-IV", `${[4, 8, 16, 32][Math.min(oldPower, 4) - 1]} base damage`,
      oldDamage > [4, 8, 16, 32][Math.min(oldPower, 4) - 1] ? "Legacy damage retained as compatibility bonus" : "Equivalent or improved");
  }
  if (oldEndurance) {
    ownPath("endurance", "duration", Math.min(4, Math.ceil(oldEndurance / 3)));
    legacy.runDuration = 60;
    record("Endurance branch levels", `Legacy level ${oldEndurance}`, "Run Duration", "70/80/90/105/120s",
      "Duration is now derived once from purchased nodes.");
  }
  if (oldFortune) {
    ownPath("fortune", "currency", Math.min(4, Math.ceil(oldFortune / 4)));
    legacy.currencyMultiplier = 1 + oldFortune * 0.25;
    record("Fortune branch levels", `x${legacy.currencyMultiplier} cash`, "Cash Multiplier", "x1.5/x2/x3/x5", "The stronger legacy multiplier is retained.");
  }
  if (oldProduction) {
    ownPath("abundance", "production", Math.min(4, oldProduction));
    record("Abundance branch levels", `Every ${11 - oldProduction}s`, "Brick Production", "10/8/6/4s", "Migrated to the closest stronger level.");
  }

  const oldRicochet = numericLevel(/^power-ricochet-([1-3])$/);
  ownPath("power", "ricochet", Math.min(4, oldRicochet + (oldRicochet ? 1 : 0)));
  if (oldRicochet) record("Ricochet", `Legacy tier ${oldRicochet}`, "Ricochet", "Four compounding total levels", "Rebalanced to Phase 4.");

  const oldCriticalChance = numericLevel(/^power-critical-chance-([1-5])$/);
  const oldCriticalDamage = numericLevel(/^power-critical-damage-([1-5])$/);
  if (oldCriticalChance || oldCriticalDamage) {
    const mappedLevel = Math.max(oldCriticalChance >= 1 ? 1 : 0, oldCriticalChance >= 3 ? 3 : 0, oldCriticalDamage >= 1 ? 2 : 0, oldCriticalDamage >= 3 ? 4 : 0);
    ownPath("power", "critical", mappedLevel);
    legacy.criticalChance = Math.max(0.05, oldCriticalChance * 0.05);
    legacy.criticalDamageMultiplier = oldCriticalDamage ? [2, 2.5, 3, 4, 5][oldCriticalDamage - 1] : 2;
    record("Critical Chance / Damage", `${legacy.criticalChance * 100}% / x${legacy.criticalDamageMultiplier}`, "Critical", "Combined four-level path", "Legacy values are retained if stronger.");
  }

  const abilityLegacy = ["flame", "explosion", "lightning", "molten"];
  const abilityOrder = ["flame", "explosive", "lightning", "molten"];
  let powerUpLevel = 0;
  for (const oldAbility of abilityLegacy) {
    if ([...ids].some(id => id === `power-${oldAbility}` || /^power-(lightning|flame|explosion|molten)-[1-3]$/.test(id) && id.startsWith(`power-${oldAbility}-`))) {
      const name = oldAbility === "explosion" ? "explosive" : oldAbility;
      const oldLevel = Math.max(
        1,
        numericLevel(new RegExp(`^power-${oldAbility}-([1-3])$`))
      );
      powerUpLevel = Math.max(powerUpLevel, abilityOrder.indexOf(name) + 1);
      legacy.unlockedAbilities.push(name);
      if (name === "flame") {
        legacy.flameDamagePerSecond = [1, 2, 4][oldLevel - 1];
        legacy.flameSpreadChance = [0.2, 0.4, 0.6][oldLevel - 1];
        legacy.flameSpreadTargets = oldLevel;
      }
      if (name === "explosive") legacy.explosionRadius = [48, 72, 96][oldLevel - 1];
      if (name === "molten") legacy.moltenDamageBonus = [0.25, 0.4, 0.6][oldLevel - 1];
      record(`${name} ability`, "Purchased previously", `${name} unlock`, "Unlocked through Power-ups", "No ability discarded.");
    }
  }
  ownPath("power", "power-ups", powerUpLevel);

  for (const entry of [
    ["ball speed", /^endurance-ball-speed-([1-3])$/, "speed", "endurance", level => `+${level * 10}%`],
    ["multiball", /^endurance-multiball-([1-3])$/, "multiball", "endurance", level => `${level + 1} balls`],
    ["power-up duration", /^endurance-power-up-duration-([1-3])$/, "power-up-duration", "endurance", level => `+${[25, 50, 100][level - 1]}%`],
    ["score multiplier", /^fortune-score-multiplier-([1-5])$/, "score", "fortune", level => `x${(1 + level * 0.2).toFixed(1)}`],
    ["combo fortune", /^fortune-combo-fortune-([1-3])$/, "ricochet-score", "fortune", level => `Legacy tier ${level}`],
    ["power-up amplifier", /^fortune-power-up-amplifier-([1-3])$/, "power-up-score", "fortune", level => `x${[1.5, 2, 3][level - 1]}`],
    ["starting bricks", /^abundance-starting-([1-3])$/, "starting-bricks", "abundance", level => `+${level * 2}`],
    ["expanded arena", /^abundance-expanded-arena-([1-3])$/, "expanded-arena", "abundance", level => `${5 + level} rows`],
    ["brick multiplication", /^abundance-multiplication-([1-3])$/, "multiplication", "abundance", level => `${[5, 10, 15][level - 1]}%`]
  ]) {
    const [name, pattern, path, branch, formatter] = entry;
    const oldLevel = numericLevel(pattern);
    if (!oldLevel) continue;
    ownPath(branch, path, Math.min(4, oldLevel));
    record(name, formatter(oldLevel), path, `Four-level ${branch} path`, "Equivalent or rebalanced; stronger legacy behavior retained where needed.");
  }

  legacy.ballSpeedMultiplier = 1 + numericLevel(/^endurance-ball-speed-([1-3])$/) * 0.1;
  legacy.multiballCount = 1 + numericLevel(/^endurance-multiball-([1-3])$/);
  const oldDurationLevel = numericLevel(/^endurance-power-up-duration-([1-3])$/);
  legacy.powerUpDurationMultiplier = 1 + (oldDurationLevel ? [0.25, 0.5, 1][oldDurationLevel - 1] : 0);
  legacy.scoreMultiplier = 1 + numericLevel(/^fortune-score-multiplier-([1-5])$/) * 0.2;
  legacy.comboFortuneLevel = numericLevel(/^fortune-combo-fortune-([1-3])$/);
  const oldAmpLevel = numericLevel(/^fortune-power-up-amplifier-([1-3])$/);
  legacy.powerUpScoreMultiplier = oldAmpLevel ? [1.5, 2, 3][oldAmpLevel - 1] : 1;
  legacy.additionalStartingBricks = numericLevel(/^abundance-starting-([1-3])$/) * 2;
  legacy.arenaRows = 5 + numericLevel(/^abundance-expanded-arena-([1-3])$/);
  const oldMultiplication = numericLevel(/^abundance-multiplication-([1-3])$/);
  legacy.multiplicationChance = oldMultiplication ? [0.05, 0.1, 0.15][oldMultiplication - 1] : 0;
  const oldReplacement = numericLevel(/^abundance-replacement-([1-3])$/);
  legacy.brickReplacementChance = oldReplacement ? [0.1, 0.2, 0.3][oldReplacement - 1] : 0;
  const oldPaddle = numericLevel(/^endurance-paddle-width-([1-3])$/);
  legacy.paddleWidthMultiplier = 1 + oldPaddle * 0.15;
  const oldSurge = numericLevel(/^abundance-brick-surge-([1-3])$/);
  legacy.brickSurge = oldSurge
    ? [{ amount: 3, cooldown: 10 }, { amount: 5, cooldown: 8 }, { amount: 8, cooldown: 6 }][oldSurge - 1]
    : null;
  if (oldReplacement) record("Brick Replacement", `${legacy.brickReplacementChance * 100}%`, "Legacy compatibility effect", "Still active", "No direct Phase 4 path; preserved without a purchase node.");
  if (oldPaddle) record("Paddle Width", `${Math.round((legacy.paddleWidthMultiplier - 1) * 100)}%`, "Legacy compatibility effect", "Still active", "No direct Phase 4 path; preserved without a purchase node.");
  if (legacy.brickSurge) record("Brick Surge", `${legacy.brickSurge.amount} at ${legacy.brickSurge.cooldown}s`, "Legacy compatibility effect", "Still active", "No direct Phase 4 path; preserved without a purchase node.");

  const knownIds = new Set([...ids].filter(id =>
    /^(power|endurance|fortune|abundance)-level-\d+$/.test(id) ||
    /^(power-(ricochet|critical-chance|critical-damage|lightning|flame|explosion|molten)|endurance-(paddle-width|ball-speed|multiball|power-up-duration)|fortune-(score-multiplier|combo-fortune|power-up-amplifier)|abundance-(starting|replacement|multiplication|expanded-arena|brick-surge))(-[1-5])$/.test(id) ||
    /^power-(lightning|flame|explosion|molten)$/.test(id)
  ));
  const unknown = [...ids].filter(id => !knownIds.has(id));
  if (unknown.length) {
    throw new Error(`Breakfinity legacy save contains unmapped skill nodes: ${unknown.join(", ")}`);
  }

  return validateProgressV2({
    version: 2,
    currencyUnits: cashUnits(progress.currencyUnits),
    runCount: progress.runCount || 0,
    totalScore: progress.totalScore || 0,
    unlockedBrickTiers: Array.isArray(progress.unlockedBrickTiers) ? [...progress.unlockedBrickTiers] : ["red"],
    bestRunScore: progress.bestRunScore || 0,
    lifetimeBestCombo: progress.lifetimeBestCombo || 0,
    purchasedNodeIds: [...mapped],
    levels: purchasedPathLevels([...mapped]),
    legacyEffects: legacy,
    migrationReport: report
  });
}

export function displayCurrency(units) {
  return formatWholeNumber(wholeCash(units));
}

export function displayCash(units) {
  return `$${formatWholeNumber(wholeCash(units))}`;
}

export function formatWholeNumber(value) {
  return Math.round(value).toLocaleString();
}
