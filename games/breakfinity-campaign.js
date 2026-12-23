import { buildSkillBranch } from "./breakfinity-skills.js";

export const RUNS_PER_STAGE = 5;

export const STAGE_TARGETS = Object.freeze([
  1_000,
  1_000_000,
  25_000_000,
  250_000_000,
  1_000_000_000,
  5_000_000_000
]);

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
    campaignScore: 0,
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

function allNodes() {
  return ["power", "endurance", "fortune", "abundance"]
    .flatMap(branch => buildSkillBranch(branch));
}

export function eligibleLegacyNodes(permanentNodeIds, stage, random = Math.random) {
  const owned = new Set(permanentNodeIds);
  const desiredTier = Math.min(5, Math.max(1, stage));
  const nodes = allNodes();
  const eligibleAtTier = tier => nodes.filter(node =>
    node.level === tier &&
    !owned.has(node.id) &&
    node.prerequisites.every(id => owned.has(id))
  );
  let eligible = eligibleAtTier(desiredTier);
  for (let tier = desiredTier - 1; eligible.length < 3 && tier >= 1; tier--) {
    const fallback = eligibleAtTier(tier);
    for (const node of fallback) {
      if (!eligible.some(item => item.id === node.id)) eligible.push(node);
    }
  }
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
    const nextStage = progress.stage + 1;
    return {
      ...progress,
      campaignRunsCompleted,
      campaignScore,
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
    campaignScore,
    stageRunsCompleted,
    stageScore,
    stageRunScores,
    campaignRunScores,
    stageTargetAchieved: false,
    campaignComplete: true,
    legacyRewardEligible: true,
    legacyRewardClaimed: false,
    pendingLegacyChoices: eligibleLegacyNodes(progress.permanentNodeIds || [], progress.stage),
    checkpointOutcome: "campaign-complete"
  };
}
