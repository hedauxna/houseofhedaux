import { buildSkillBranch } from "./breakfinity-skills.js";

export const RUNS_PER_STAGE = 5;

export const STAGE_TARGETS = Object.freeze([
  1_000,
  100_000,
  1_000_000,
  10_000_000,
  100_000_000,
  5_000_000_000
]);

export function stageTarget(stage) {
  const index = Math.max(1, Math.floor(stage)) - 1;
  if (index < STAGE_TARGETS.length) return STAGE_TARGETS[index];
  return STAGE_TARGETS.at(-1) * 5 ** (index - STAGE_TARGETS.length + 1);
}

export function regressionStage(failedStage) {
  return Math.max(1, Math.floor(failedStage) - 1);
}

export function newCampaignProgress(campaignNumber = 1, startingStage = 1) {
  const stage = Math.max(1, Math.floor(startingStage));
  return {
    campaignNumber,
    cycle: campaignNumber,
    stage,
    campaignRunsCompleted: 0,
    stageRunsCompleted: 0,
    campaignScore: 0,
    stageScore: 0,
    stageTarget: stageTarget(stage),
    stageTargetAchieved: false,
    stageRunScores: [],
    campaignRunScores: [],
    campaignStats: {
      highestStage: stage,
      runsCompleted: 0,
      campaignScore: 0,
      highestRunScore: 0,
      totalDamage: 0,
      bricksDestroyed: 0,
      bestCombo: 0,
      currencyEarned: 0,
      playtimeSeconds: 0,
      powerUpsCollected: 0
    },
    campaignComplete: false,
    campaignVictory: false,
    legacyRewardEligible: false,
    legacyRewardClaimed: false,
    legacyRewardsClaimed: 0,
    pendingLegacyChoices: [],
    preRunShopPending: false
  };
}

function allNodes() {
  return ["power", "endurance", "fortune", "abundance"]
    .flatMap(branch => buildSkillBranch(branch));
}

export function eligibleLegacyNodes(permanentNodeIds, stage, random = Math.random) {
  const owned = new Set(permanentNodeIds);
  const desiredTier = Math.min(5, Math.max(1, stage));
  const eligible = allNodes().filter(node =>
    node.level === desiredTier && !owned.has(node.id)
  );
  const shuffled = [...eligible];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const swapIndex = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled.slice(0, 3).map(node => node.id);
}

export function recordCampaignRun(progress, runScore) {
  if (progress.campaignComplete) return progress;
  if (!Number.isFinite(runScore) || runScore < 0) {
    throw new Error("Breakfinity stage run score must be non-negative.");
  }
  const stageScore = progress.stageScore + runScore;
  const campaignScore = progress.campaignScore + runScore;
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
      campaignScore,
      stageScore,
      stageRunScores,
      campaignRunScores,
      stageTargetAchieved,
      campaignComplete: false,
      checkpointOutcome: null
    };
  }
  if (stageTargetAchieved) {
    const victory = progress.stage >= 5;
    return {
      ...progress,
      campaignRunsCompleted,
      campaignScore,
      stageRunsCompleted,
      stageScore,
      stageRunScores,
      campaignRunScores,
      stageTargetAchieved: true,
      campaignComplete: victory,
      campaignVictory: victory,
      checkpointOutcome: victory ? "campaign-victory" : "stage-complete"
    };
  }
  return {
    ...progress,
    campaignRunsCompleted,
    campaignScore,
    stageRunsCompleted,
    stageScore,
    stageRunScores,
    campaignRunScores,
    stageTargetAchieved: false,
    unlockedBrickTiers: ["red"],
    campaignComplete: true,
    legacyRewardEligible: true,
    legacyRewardClaimed: false,
    pendingLegacyChoices: eligibleLegacyNodes(progress.permanentNodeIds || [], progress.stage),
    checkpointOutcome: "campaign-complete"
  };
}

export function advanceCampaignCheckpoint(progress) {
  if (progress.campaignComplete || !progress.checkpointOutcome) return progress;
  if (progress.checkpointOutcome === "stage-complete") {
    const nextStage = progress.stage + 1;
    return {
      ...progress,
      stage: nextStage,
      stageRunsCompleted: 0,
      stageScore: 0,
      stageRunScores: [],
      stageTarget: stageTarget(nextStage),
      stageTargetAchieved: false,
      checkpointOutcome: null
    };
  }
  return { ...progress, checkpointOutcome: null };
}
