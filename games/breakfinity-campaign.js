export const RUNS_PER_STAGE = 5;

export const STAGE_TARGETS = Object.freeze([
  2_500,
  1_000_000,
  25_000_000,
  250_000_000,
  1_000_000_000,
  5_000_000_000
]);

export const LEGACY_MAX_LEVELS = Object.freeze({
  power: 20,
  endurance: 12,
  fortune: 20,
  abundance: 14
});

export const LEGACY_UPGRADES = Object.freeze({
  power: Object.freeze({
    name: "Legacy Power",
    description: "+1 starting ball damage"
  }),
  endurance: Object.freeze({
    name: "Legacy Endurance",
    description: "+5 seconds starting duration"
  }),
  fortune: Object.freeze({
    name: "Legacy Fortune",
    description: "+5% starting score"
  }),
  abundance: Object.freeze({
    name: "Legacy Abundance",
    description: "+1 starting brick"
  })
});

export function stageTarget(stage) {
  const index = Math.max(1, Math.floor(stage)) - 1;
  if (index < STAGE_TARGETS.length) return STAGE_TARGETS[index];
  return STAGE_TARGETS.at(-1) * 5 ** (index - STAGE_TARGETS.length + 1);
}

export function newCampaignProgress(campaignNumber = 1) {
  return {
    campaignNumber,
    stage: 1,
    campaignRunsCompleted: 0,
    stageRunsCompleted: 0,
    stageScore: 0,
    stageTarget: stageTarget(1),
    stageTargetAchieved: false,
    stageRunScores: [],
    campaignRunScores: [],
    campaignComplete: false,
    legacyRewardEligible: false,
    legacyRewardClaimed: false,
    legacyRewardsClaimed: 0,
    pendingLegacyChoices: []
  };
}

export function legacyChoices(legacyUpgrades, campaignNumber, currentStage) {
  const ids = Object.keys(LEGACY_UPGRADES)
    .filter(id => legacyUpgrades[id] < LEGACY_MAX_LEVELS[id]);
  if (ids.length <= 3) {
    return Object.freeze(ids.slice(0, 3));
  }
  const shuffled = [...ids];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return Object.freeze(shuffled.slice(0, 3));
}

export function recordCampaignRun(progress, runScore) {
  if (progress.campaignComplete) return progress;
  if (!Number.isFinite(runScore) || runScore < 0) {
    throw new Error("Breakfinity stage run score must be non-negative.");
  }
  const stageScore = progress.stageScore + runScore;
  const stageRunsCompleted = progress.stageRunsCompleted + 1;
  const campaignRunsCompleted = progress.campaignRunsCompleted + 1;
  const stageRunScores = [...(progress.stageRunScores || []), runScore];
  const campaignRunScores = [...(progress.campaignRunScores || []), runScore];
  const stageTargetAchieved = stageScore >= progress.stageTarget;
  if (stageRunsCompleted < RUNS_PER_STAGE) {
    return {
      ...progress,
      campaignRunsCompleted,
      stageRunsCompleted,
      stageScore,
      stageRunScores,
      campaignRunScores,
      stageTargetAchieved,
      campaignComplete: false,
      checkpointOutcome: null
    };
  }
  if (stageTargetAchieved) {
    const nextStage = progress.stage + 1;
    return {
      ...progress,
      campaignRunsCompleted,
      stage: nextStage,
      stageRunsCompleted: 0,
      stageScore: 0,
      stageRunScores: [],
      campaignRunScores,
      stageTarget: stageTarget(nextStage),
      stageTargetAchieved: false,
      campaignComplete: false,
      checkpointOutcome: "stage-complete"
    };
  }
  return {
    ...progress,
    campaignRunsCompleted,
    stageRunsCompleted,
    stageScore,
    stageRunScores,
    campaignRunScores,
    stageTargetAchieved: false,
    campaignComplete: true,
    legacyRewardEligible: true,
    legacyRewardClaimed: false,
    pendingLegacyChoices: legacyChoices(progress.legacyUpgrades, progress.campaignNumber, progress.stage),
    checkpointOutcome: "campaign-complete"
  };
}
