export const RUNS_PER_STAGE = 5;

export const STAGE_TARGETS = Object.freeze([
  100_000,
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
    campaignComplete: false,
    pendingLegacyChoices: []
  };
}

export function legacyChoices(legacyUpgrades, campaignNumber, currentStage) {
  const ids = Object.keys(LEGACY_UPGRADES)
    .filter(id => legacyUpgrades[id] < LEGACY_MAX_LEVELS[id]);
  if (ids.length <= 3 || currentStage < 2) {
    return Object.freeze(ids.slice(0, 3));
  }
  const offset = Math.max(0, campaignNumber - 1) % ids.length;
  return Object.freeze(Array.from({ length: 3 }, (_, index) => ids[(offset + index) % ids.length]));
}

export function recordCampaignRun(progress, runScore) {
  const stageScore = progress.stageScore + runScore;
  const stageRunsCompleted = progress.stageRunsCompleted + 1;
  const campaignRunsCompleted = progress.campaignRunsCompleted + 1;
  const stageTargetAchieved = stageScore >= progress.stageTarget;
  if (stageRunsCompleted < RUNS_PER_STAGE) {
    return {
      ...progress,
      campaignRunsCompleted,
      stageRunsCompleted,
      stageScore,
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
    stageTargetAchieved: false,
    campaignComplete: true,
    pendingLegacyChoices: progress.stage >= 2
      ? legacyChoices(progress.legacyUpgrades, progress.campaignNumber, progress.stage)
      : [],
    checkpointOutcome: "campaign-complete"
  };
}
