import { UPGRADES, upgradeCost } from "./breakfinity-progress.js";
import { ELEMENTAL_ABILITIES } from "./breakfinity-powers.js";

export const SKILL_BRANCHES = Object.freeze([
  branch("power", "POWER", "Ball damage", "#ef5967"),
  branch("endurance", "ENDURANCE", "Run duration", "#55bff2"),
  branch("fortune", "FORTUNE", "Currency earnings", "#e8bd4d"),
  branch("abundance", "ABUNDANCE", "Brick production", "#52c985")
]);

export const ADDITIONAL_STARTING_BRICK_COSTS = Object.freeze([7, 12, 18]);
export const BRICK_PRODUCTION_INTERVALS = Object.freeze([10, 9, 8, 7, 6]);
export const RICOCHET_COSTS = Object.freeze([10, 18, 30]);
export const SCORE_MULTIPLIER_COSTS = Object.freeze([8, 14, 22, 34, 52]);
export const SCORE_MULTIPLIER_STEP = 0.2;
export const COMBO_FORTUNE_COSTS = Object.freeze([10, 18, 30]);

const PATHS = Object.freeze({
  power: [
    mainPath("damage", "Ball Damage", 5),
    ricochetPath(),
    futurePath("critical-chance", "Critical Chance", 5),
    futurePath("critical-damage", "Critical Damage", 5),
    elementalPath()
  ],
  endurance: [
    mainPath("duration", "Endurance", 5),
    futurePath("paddle-width", "Paddle Width", 3),
    futurePath("ball-recovery", "Ball Recovery", 3),
    futurePath("paddle-assistance", "Paddle Assistance", 3)
  ],
  fortune: [
    mainPath("currency", "Fortune", 5),
    scoreMultiplierPath(),
    comboFortunePath(),
    futurePath("bonus-currency", "Bonus Currency Drops", 3),
    futurePath("power-drop", "Power-up Drop Chance", 3)
  ],
  abundance: [
    mainPath("production", "Brick Production", 5),
    additionalStartingBricksPath(),
    futurePath("brick-multiplication", "Brick Multiplication", 3),
    futurePath("tier-attraction", "Higher-Tier Attraction", 3)
  ]
});

function branch(id, name, description, color) {
  return Object.freeze({ id, name, description, color });
}

function mainPath(id, name, count) {
  return Object.freeze({ id, name, count, functional: true });
}

function futurePath(id, name, count) {
  return Object.freeze({ id, names: Array.isArray(name) ? name : null, name, count: Array.isArray(name) ? name.length : count, functional: false });
}

function additionalStartingBricksPath() {
  return Object.freeze({ id: "starting-bricks", name: "Additional Starting Bricks", count: 3, functional: true, separate: true });
}

function ricochetPath() {
  return Object.freeze({ id: "ricochet", name: "Ricochet Combo", count: 3, functional: true, separate: true });
}

function scoreMultiplierPath() {
  return Object.freeze({ id: "score-multiplier", name: "Score Multiplier", count: 5, functional: true, separate: true });
}

function elementalPath() {
  return Object.freeze({ id: "elemental", name: "Elemental Balls", count: ELEMENTAL_ABILITIES.length, functional: true, separate: true, elemental: true });
}

function comboFortunePath() {
  return Object.freeze({ id: "combo-fortune", name: "Combo Fortune", count: 3, functional: true, separate: true });
}

function roman(value) {
  const numerals = [
    [1000, "M"], [900, "CM"], [500, "D"], [400, "CD"],
    [100, "C"], [90, "XC"], [50, "L"], [40, "XL"],
    [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]
  ];
  let remaining = value;
  let result = "";
  for (const [amount, symbol] of numerals) {
    while (remaining >= amount) {
      result += symbol;
      remaining -= amount;
    }
  }
  return result;
}

export function functionalNodeId(branchId, level) {
  return `${branchId}-level-${level}`;
}

export function additionalStartingBrickNodeId(level) {
  return `abundance-starting-${level}`;
}

export function additionalStartingBrickLevel(purchasedNodeIds) {
  return purchasedNodeIds.filter(id => /^abundance-starting-[1-3]$/.test(id)).length;
}

export function additionalStartingBrickCount(purchasedNodeIds) {
  return additionalStartingBrickLevel(purchasedNodeIds) * 2;
}

export function brickProductionInterval(level) {
  return BRICK_PRODUCTION_INTERVALS[Math.max(0, Math.min(level, BRICK_PRODUCTION_INTERVALS.length) - 1)] ?? 10;
}

export function ricochetLevel(purchasedNodeIds) {
  return purchasedNodeIds.filter(id => /^power-ricochet-[1-3]$/.test(id)).length;
}

export function ricochetMultiplier(level, combo) {
  if (!level || combo <= 1) return 1;
  const increments = [0.5, 1, 1.5];
  const caps = [5, 8, 12];
  return Math.min(caps[level - 1], 1 + (combo - 1) * increments[level - 1]);
}

export function ricochetNodeId(level) {
  return `power-ricochet-${level}`;
}

export function scoreMultiplierNodeId(level) {
  return `fortune-score-multiplier-${level}`;
}

export function comboFortuneNodeId(level) {
  return `fortune-combo-fortune-${level}`;
}

export function scoreMultiplierLevel(purchasedNodeIds) {
  return purchasedNodeIds.filter(id => /^fortune-score-multiplier-[1-5]$/.test(id)).length;
}

export function permanentScoreMultiplier(purchasedNodeIds) {
  return 1 + scoreMultiplierLevel(purchasedNodeIds) * SCORE_MULTIPLIER_STEP;
}

export function comboFortuneLevel(purchasedNodeIds) {
  return purchasedNodeIds.filter(id => /^fortune-combo-fortune-[1-3]$/.test(id)).length;
}

export function comboScoreMultiplier(level, combo) {
  if (!level || combo <= 1) return 1;
  if (level === 1) return Math.min(4, 1 + (combo - 1) * 0.5);
  if (level === 2) return Math.min(8, combo);
  return [1, 3, 5, 8, 12][Math.min(combo, 5) - 1] ?? 12;
}

function mainEffect(branchId, level) {
  switch (branchId) {
    case "power": return "+1 Permanent Ball Damage";
    case "endurance": return "+5 Seconds Run Duration";
    case "fortune": return "+25% Currency Earnings";
    case "abundance": return `${brickProductionInterval(level)}-second brick spawn interval`;
    default: throw new Error(`Unknown skill branch: ${branchId}`);
  }
}

function futureDescription(pathName) {
  return `${pathName} gameplay is planned for a future Breakfinity phase.`;
}

function functionalNode(branchId, pathIndex, level, path, prerequisites) {
  const isMainPath = !path.separate;
  if (path.elemental) {
    const ability = ELEMENTAL_ABILITIES[level - 1];
    return {
      id: ability.nodeId,
      branch: branchId,
      path: path.id,
      pathIndex,
      step: level - 1,
      level,
      updatesLevel: false,
      name: ability.name,
      description: `Permanently unlock ${ability.name} in the temporary power-up drop pool. Catch a drop to activate it for ${ability.duration} seconds.`,
      effect: ability.id === "lightning" ? "Chain lightning on brick collisions"
        : ability.id === "flame" ? "Burn bricks over time"
          : ability.id === "explosion" ? "Explosive area damage"
            : "Penetrate bricks with +25% damage",
      cost: ability.cost,
      prerequisites,
      comingSoon: false
    };
  }
  const id = path.id === "ricochet"
    ? ricochetNodeId(level)
    : path.id === "score-multiplier"
      ? scoreMultiplierNodeId(level)
      : path.id === "combo-fortune"
        ? comboFortuneNodeId(level)
    : isMainPath ? functionalNodeId(branchId, level) : additionalStartingBrickNodeId(level);
  const cost = isMainPath
    ? upgradeCost(branchId, level - 1)
    : path.id === "ricochet"
      ? RICOCHET_COSTS[level - 1]
      : path.id === "score-multiplier"
        ? SCORE_MULTIPLIER_COSTS[level - 1]
        : path.id === "combo-fortune"
          ? COMBO_FORTUNE_COSTS[level - 1]
      : ADDITIONAL_STARTING_BRICK_COSTS[level - 1];
  return {
    id,
    branch: branchId,
    path: path.id,
    pathIndex,
    step: path.separate ? level - 1 : level - 1,
    level,
    updatesLevel: isMainPath,
    name: path.separate
      ? `${path.name} ${roman(level)}`
      : `${path.name} ${roman(level)}`,
    description: path.id === "ricochet"
      ? "Reward consecutive brick hits between paddle contacts."
      : path.id === "score-multiplier"
        ? "Increase the final score multiplier for every run."
        : path.id === "combo-fortune"
          ? "Multiply score earned by consecutive brick hits."
      : path.separate ? "Increase the weighted starting wall size." : UPGRADES[branchId].description,
    effect: path.id === "ricochet"
      ? `Ricochet damage ${ricochetMultiplier(level, 2)}x on hit 2; maximum ${[5, 8, 12][level - 1]}x`
      : path.id === "score-multiplier"
        ? `Permanent Final Score ${1 + level * SCORE_MULTIPLIER_STEP}x`
        : path.id === "combo-fortune"
          ? `Combo score multiplier, maximum ${[4, 8, 12][level - 1]}x`
      : path.separate ? "+2 Starting Bricks" : mainEffect(branchId, level),
    cost,
    prerequisites,
    comingSoon: false
  };
}

export function buildSkillBranch(branchId, ownedLevel) {
  const paths = PATHS[branchId];
  const nodes = [];
  const maxFunctionalLevel = Math.max(paths[0].count, ownedLevel || 0);
  const gateway = functionalNode(branchId, 0, 1, paths[0], []);
  nodes.push(gateway);

  for (let pathIndex = 0; pathIndex < paths.length; pathIndex++) {
    const path = paths[pathIndex];
    let previousId = gateway.id;
    if (pathIndex === 0) {
      const count = maxFunctionalLevel;
      for (let level = 2; level <= count; level++) {
        const node = functionalNode(branchId, pathIndex, level, path, [previousId]);
        nodes.push(node);
        previousId = node.id;
      }
      continue;
    }
    if (path.functional && path.separate) {
      for (let level = 1; level <= path.count; level++) {
        const node = functionalNode(branchId, pathIndex, level, path, [previousId]);
        nodes.push(node);
        previousId = node.id;
      }
      continue;
    }
    for (let step = 0; step < path.count; step++) {
      const name = path.names ? path.names[step] : `${path.name} ${roman(step + 1)}`;
      const id = `${branchId}-${path.id}-${step + 1}`;
      const node = {
        id,
        branch: branchId,
        path: path.id,
        pathIndex,
        step,
        name,
        description: futureDescription(name),
        effect: "Gameplay effect coming soon",
        cost: null,
        prerequisites: [previousId],
        comingSoon: true
      };
      nodes.push(node);
      previousId = id;
    }
  }
  return nodes;
}

export function purchasedNodeIdsForLevels(levels) {
  return Object.entries(levels).flatMap(([branchId, level]) =>
    Array.from({ length: level }, (_, index) => functionalNodeId(branchId, index + 1))
  );
}

export function skillBranch(branchId) {
  const found = SKILL_BRANCHES.find(item => item.id === branchId);
  if (!found) throw new Error(`Unknown skill branch: ${branchId}`);
  return found;
}
