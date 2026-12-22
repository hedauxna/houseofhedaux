import { UPGRADES, upgradeCost } from "./breakfinity-progress.js";
import { ELEMENTAL_ABILITIES, POWER_UP_BALANCE } from "./breakfinity-powers.js";

export const SKILL_BRANCHES = Object.freeze([
  branch("power", "POWER", "Ball damage", "#ef5967"),
  branch("endurance", "ENDURANCE", "Run duration", "#55bff2"),
  branch("fortune", "FORTUNE", "Currency earnings", "#e8bd4d"),
  branch("abundance", "ABUNDANCE", "Brick production", "#52c985")
]);
export const SKILL_PATH_ORDER = Object.freeze({
  power: Object.freeze(["damage", "critical-chance", "critical-damage", "ricochet", "lightning", "flame", "explosion", "molten"]),
  endurance: Object.freeze(["duration", "paddle-width", "paddle-assistance", "ball-recovery", "multiball", "ball-speed", "power-up-duration"]),
  fortune: Object.freeze(["currency", "score-multiplier", "combo-fortune", "power-up-amplifier", "bonus-currency", "power-drop"]),
  abundance: Object.freeze(["production", "starting-bricks", "replacement", "multiplication", "expanded-arena", "brick-surge", "tier-attraction"])
});

export function orderedSkillPaths(branchId, nodes) {
  const groups = new Map();
  for (const node of nodes) {
    if (!groups.has(node.path)) groups.set(node.path, []);
    groups.get(node.path).push(node);
  }
  return SKILL_PATH_ORDER[branchId]
    .map(pathId => groups.get(pathId))
    .filter(Boolean);
}

export const ADDITIONAL_STARTING_BRICK_COSTS = Object.freeze([18, 55, 180]);
export const BRICK_PRODUCTION_INTERVALS = Object.freeze([10, 9, 8, 7, 6]);
export const RICOCHET_COSTS = Object.freeze([20, 65, 220]);
export const SCORE_MULTIPLIER_COSTS = Object.freeze([25, 75, 240, 800, 2600]);
export const SCORE_MULTIPLIER_STEP = 0.2;
export const COMBO_FORTUNE_COSTS = Object.freeze([30, 100, 350]);
export const BRICK_REPLACEMENT_COSTS = Object.freeze([30, 100, 350]);
export const BRICK_MULTIPLICATION_COSTS = Object.freeze([45, 150, 500]);
export const PADDLE_WIDTH_COSTS = Object.freeze([20, 65, 220]);
export const BALL_SPEED_COSTS = Object.freeze([35, 120, 400]);
export const MULTIBALL_COSTS = Object.freeze([120, 450, 1600]);
export const EXPANDED_ARENA_COSTS = Object.freeze([1200, 4200, 15000]);
export const BRICK_SURGE_COSTS = Object.freeze([1600, 5600, 20000]);
export const BRICK_SURGE_SETTINGS = Object.freeze([
  Object.freeze({ amount: 3, cooldown: 10 }),
  Object.freeze({ amount: 5, cooldown: 8 }),
  Object.freeze({ amount: 8, cooldown: 6 })
]);
export const POWER_UP_AMPLIFIER_COSTS = Object.freeze([1800, 6500, 24000]);
export const POWER_UP_AMPLIFIERS = Object.freeze([1.5, 2, 3]);
export const POWER_UP_DURATION_COSTS = Object.freeze([1200, 4200, 15000]);
export const POWER_UP_DURATION_BONUSES = Object.freeze([0.25, 0.5, 1]);
export const CRITICAL_CHANCE_COSTS = Object.freeze([20, 60, 190, 600, 1900]);
export const CRITICAL_DAMAGE_COSTS = Object.freeze([25, 75, 240, 800, 2600]);
export const CRITICAL_CHANCES = Object.freeze([0.05, 0.1, 0.15, 0.2, 0.25]);
export const CRITICAL_DAMAGE_MULTIPLIERS = Object.freeze([2, 2.5, 3, 4, 5]);

const PATHS = Object.freeze({
  power: [
    mainPath("damage", "Ball Damage", 15),
    ricochetPath(),
    criticalPath("critical-chance", "Critical Chance"),
    criticalPath("critical-damage", "Critical Damage"),
    ...ELEMENTAL_ABILITIES.map(elementalAbilityPath)
  ],
  endurance: [
    mainPath("duration", "Endurance", 12),
    paddleWidthPath(),
    ballSpeedPath(),
    powerUpDurationPath(),
    multiballPath(),
    futurePath("ball-recovery", "Ball Recovery", 3),
    futurePath("paddle-assistance", "Paddle Assistance", 3)
  ],
  fortune: [
    mainPath("currency", "Fortune", 5),
    scoreMultiplierPath(),
    comboFortunePath(),
    powerUpAmplifierPath(),
    futurePath("bonus-currency", "Bonus Currency Drops", 3),
    futurePath("power-drop", "Power-up Drop Chance", 3)
  ],
  abundance: [
    mainPath("production", "Brick Production", 5),
    additionalStartingBricksPath(),
    brickReplacementPath(),
    brickMultiplicationPath(),
    expandedArenaPath(),
    brickSurgePath(),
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

function criticalPath(id, name) {
  return Object.freeze({ id, name, count: 5, functional: true, separate: true });
}

function scoreMultiplierPath() {
  return Object.freeze({ id: "score-multiplier", name: "Score Multiplier", count: 5, functional: true, separate: true });
}

function elementalAbilityPath(ability) {
  return Object.freeze({ id: ability.id, name: ability.name, count: 3, functional: true, separate: true, elemental: true, ability });
}

function paddleWidthPath() {
  return Object.freeze({ id: "paddle-width", name: "Paddle Width", count: 3, functional: true, separate: true });
}

function ballSpeedPath() {
  return Object.freeze({ id: "ball-speed", name: "Ball Speed", count: 3, functional: true, separate: true });
}

function powerUpDurationPath() {
  return Object.freeze({ id: "power-up-duration", name: "Power-up Duration", count: 3, functional: true, separate: true });
}

function powerUpAmplifierPath() {
  return Object.freeze({ id: "power-up-amplifier", name: "Power-up Amplifier", count: 3, functional: true, separate: true });
}

function expandedArenaPath() {
  return Object.freeze({ id: "expanded-arena", name: "Expanded Arena", count: 3, functional: true, separate: true });
}

function brickSurgePath() {
  return Object.freeze({ id: "brick-surge", name: "Brick Surge", count: 3, functional: true, separate: true });
}

function multiballPath() {
  return Object.freeze({ id: "multiball", name: "Multiball", count: 3, functional: true, separate: true });
}

function brickReplacementPath() {
  return Object.freeze({ id: "replacement", name: "Brick Replacement", count: 3, functional: true, separate: true });
}

function brickMultiplicationPath() {
  return Object.freeze({ id: "multiplication", name: "Brick Multiplication", count: 3, functional: true, separate: true });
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

export function elementalAbilityLevel(purchasedNodeIds, abilityId) {
  const levels = purchasedNodeIds
    .map(id => {
      if (id === `power-${abilityId}`) return 1;
      const match = new RegExp(`^power-${abilityId}-([1-3])$`).exec(id);
      return match ? Number(match[1]) : 0;
    })
    .filter(Boolean);
  return Math.max(0, ...levels);
}

export function brickReplacementChance(purchasedNodeIds) {
  const level = Math.max(0, ...purchasedNodeIds
    .map(id => /^abundance-replacement-([1-3])$/.exec(id)?.[1] || 0)
    .map(Number));
  return [0, 0.1, 0.2, 0.3][level];
}

export function brickMultiplicationChance(purchasedNodeIds) {
  const level = Math.max(0, ...purchasedNodeIds
    .map(id => /^abundance-multiplication-([1-3])$/.exec(id)?.[1] || 0)
    .map(Number));
  return [0, 0.05, 0.1, 0.15][level];
}

export function pathLevel(purchasedNodeIds, pattern) {
  return Math.max(0, ...purchasedNodeIds.map(id => pattern.exec(id)?.[1] || 0).map(Number));
}

export function expandedArenaRows(purchasedNodeIds) {
  return 5 + pathLevel(purchasedNodeIds, /^abundance-expanded-arena-([1-3])$/);
}

export function brickSurgeSettings(purchasedNodeIds) {
  const level = pathLevel(purchasedNodeIds, /^abundance-brick-surge-([1-3])$/);
  return level ? BRICK_SURGE_SETTINGS[level - 1] : null;
}

export function powerUpAmplifier(purchasedNodeIds) {
  const level = pathLevel(purchasedNodeIds, /^fortune-power-up-amplifier-([1-3])$/);
  return level ? POWER_UP_AMPLIFIERS[level - 1] : 1;
}

export function powerUpDurationMultiplier(purchasedNodeIds) {
  const level = pathLevel(purchasedNodeIds, /^endurance-power-up-duration-([1-3])$/);
  return 1 + (level ? POWER_UP_DURATION_BONUSES[level - 1] : 0);
}

export function paddleWidthBonus(purchasedNodeIds) {
  const level = Math.max(0, ...purchasedNodeIds
    .map(id => /^endurance-paddle-width-([1-3])$/.exec(id)?.[1] || 0)
    .map(Number));
  return [0, 0.15, 0.3, 0.45][level];
}

export function ballSpeedMultiplier(purchasedNodeIds) {
  const level = Math.max(0, ...purchasedNodeIds
    .map(id => /^endurance-ball-speed-([1-3])$/.exec(id)?.[1] || 0)
    .map(Number));
  return 1 + level * 0.1;
}

export function multiballCount(purchasedNodeIds) {
  const level = Math.max(0, ...purchasedNodeIds
    .map(id => /^endurance-multiball-([1-3])$/.exec(id)?.[1] || 0)
    .map(Number));
  return level + 1;
}

export function ballDamageForLevel(level) {
  if (level <= 10) return 2 + level;
  const advanced = Math.min(level, 15);
  const bonuses = [0, 2, 2, 5, 5, 10];
  return 12 + bonuses.slice(1, advanced - 9).reduce((sum, value) => sum + value, 0);
}

export function ricochetLevel(purchasedNodeIds) {
  return purchasedNodeIds.filter(id => /^power-ricochet-[1-3]$/.test(id)).length;
}

export function criticalChance(purchasedNodeIds) {
  const level = pathLevel(purchasedNodeIds, /^power-critical-chance-([1-5])$/);
  return level ? CRITICAL_CHANCES[level - 1] : 0;
}

export function criticalDamageMultiplier(purchasedNodeIds) {
  const level = pathLevel(purchasedNodeIds, /^power-critical-damage-([1-5])$/);
  return level ? CRITICAL_DAMAGE_MULTIPLIERS[level - 1] : 1.5;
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
    case "power": return level <= 10 ? "+1 Permanent Ball Damage"
      : `Ball Damage ${ballDamageForLevel(level - 1) - 2} → ${ballDamageForLevel(level) - 2}`;
    case "endurance": return "+5 Seconds Run Duration";
    case "fortune": return "+25% Currency Earnings";
    case "abundance": return `${brickProductionInterval(level)}-second brick spawn interval`;
    default: throw new Error(`Unknown skill branch: ${branchId}`);
  }
}

function elementalEffect(id, level) {
  if (id === "lightning") return `${[1, 2, 3][level - 1]} target${level > 1 ? "s" : ""} at ${[50, 75, 100][level - 1]}% damage`;
  if (id === "flame") {
    const balance = POWER_UP_BALANCE.flame;
    return `${[1, 2, 4][level - 1]} burn damage per second; ${balance.spreadChance[level - 1] * 100}% spread to ${balance.spreadTargets[level - 1]} nearby brick${level > 1 ? "s" : ""}`;
  }
  if (id === "explosion") return `${[50, 75, 100][level - 1]}% splash damage at ${[48, 72, 96][level - 1]} radius`;
  return `+${[25, 40, 60][level - 1]}% penetration damage`;
}

function futureDescription(pathName) {
  return `${pathName} gameplay is planned for a future Breakfinity phase.`;
}

function functionalNode(branchId, pathIndex, level, path, prerequisites) {
  const isMainPath = !path.separate;
  if (path.elemental) {
    const ability = path.ability;
    return {
      id: level === 1 ? `${ability.nodeId}-1` : `${ability.nodeId}-${level}`,
      branch: branchId,
      path: path.id,
      pathIndex,
      step: level - 1,
      level,
      updatesLevel: false,
      name: `${ability.name} ${roman(level)}`,
      description: level === 1
        ? `Permanently unlock ${ability.name} in the temporary power-up drop pool. Catch a drop to activate it for ${ability.duration} seconds.`
        : `Improve the temporary ${ability.name} effect.`,
      effect: elementalEffect(ability.id, level),
      cost: ability.costs[level - 1],
      prerequisites,
      comingSoon: false
    };
  }
  const separateNodeId = {
    ricochet: ricochetNodeId,
    "score-multiplier": scoreMultiplierNodeId,
    "combo-fortune": comboFortuneNodeId,
    "critical-chance": levelValue => `power-critical-chance-${levelValue}`,
    "critical-damage": levelValue => `power-critical-damage-${levelValue}`,
    replacement: levelValue => `abundance-replacement-${levelValue}`,
    multiplication: levelValue => `abundance-multiplication-${levelValue}`,
    "expanded-arena": levelValue => `abundance-expanded-arena-${levelValue}`,
    "brick-surge": levelValue => `abundance-brick-surge-${levelValue}`,
    "power-up-amplifier": levelValue => `fortune-power-up-amplifier-${levelValue}`,
    "power-up-duration": levelValue => `endurance-power-up-duration-${levelValue}`,
    "paddle-width": levelValue => `endurance-paddle-width-${levelValue}`,
    "ball-speed": levelValue => `endurance-ball-speed-${levelValue}`,
    multiball: levelValue => `endurance-multiball-${levelValue}`
  };
  const id = isMainPath
    ? functionalNodeId(branchId, level)
    : separateNodeId[path.id]?.(level) ?? additionalStartingBrickNodeId(level);
  const cost = isMainPath
    ? upgradeCost(branchId, level - 1)
    : path.id === "ricochet"
      ? RICOCHET_COSTS[level - 1]
      : path.id === "score-multiplier"
        ? SCORE_MULTIPLIER_COSTS[level - 1]
        : path.id === "combo-fortune"
          ? COMBO_FORTUNE_COSTS[level - 1]
          : path.id === "replacement"
            ? BRICK_REPLACEMENT_COSTS[level - 1]
            : path.id === "multiplication"
              ? BRICK_MULTIPLICATION_COSTS[level - 1]
              : path.id === "expanded-arena"
                ? EXPANDED_ARENA_COSTS[level - 1]
                : path.id === "brick-surge"
                  ? BRICK_SURGE_COSTS[level - 1]
                  : path.id === "power-up-amplifier"
                    ? POWER_UP_AMPLIFIER_COSTS[level - 1]
                    : path.id === "power-up-duration"
                      ? POWER_UP_DURATION_COSTS[level - 1]
              : path.id === "paddle-width"
                ? PADDLE_WIDTH_COSTS[level - 1]
                : path.id === "ball-speed"
                  ? BALL_SPEED_COSTS[level - 1]
                  : path.id === "multiball"
                    ? MULTIBALL_COSTS[level - 1]
                    : path.id === "critical-chance"
                      ? CRITICAL_CHANCE_COSTS[level - 1]
                      : path.id === "critical-damage"
                        ? CRITICAL_DAMAGE_COSTS[level - 1]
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
          : path.id === "replacement"
            ? "Chance to replace a destroyed brick immediately."
            : path.id === "multiplication"
              ? "Chance to create two bricks when one is destroyed."
              : path.id === "expanded-arena"
                ? "Unlock one additional brick placement row."
                : path.id === "brick-surge"
                  ? "Spawn extra bricks when the wall falls below three."
                  : path.id === "power-up-amplifier"
                    ? "Increase score earned while an elemental ability is active."
                    : path.id === "power-up-duration"
                      ? "Extend all temporary elemental ability durations."
              : path.id === "paddle-width"
                ? "Increase the effective paddle width."
                : path.id === "ball-speed"
                  ? "Increase ball speed without changing direction."
                  : path.id === "multiball"
                    ? "Start each run with an additional ball."
                    : path.id === "critical-chance"
                      ? "Increase the chance for direct ball collisions to critically hit."
                      : path.id === "critical-damage"
                        ? "Increase the total damage multiplier applied by critical hits."
      : path.separate ? "Increase the weighted starting wall size." : UPGRADES[branchId].description,
    effect: path.id === "ricochet"
      ? `Ricochet damage ${ricochetMultiplier(level, 2)}x on hit 2; maximum ${[5, 8, 12][level - 1]}x`
      : path.id === "score-multiplier"
        ? `Permanent Final Score ${1 + level * SCORE_MULTIPLIER_STEP}x`
        : path.id === "combo-fortune"
          ? `Combo score multiplier, maximum ${[4, 8, 12][level - 1]}x`
          : path.id === "replacement"
            ? `${[10, 20, 30][level - 1]}% replacement chance`
            : path.id === "multiplication"
              ? `${[5, 10, 15][level - 1]}% chance for two replacements`
              : path.id === "expanded-arena"
                ? `${5 + level} available brick rows`
                : path.id === "brick-surge"
                  ? `${BRICK_SURGE_SETTINGS[level - 1].amount} bricks, ${BRICK_SURGE_SETTINGS[level - 1].cooldown}s cooldown`
                  : path.id === "power-up-amplifier"
                    ? `x${POWER_UP_AMPLIFIERS[level - 1]} active power-up score`
                    : path.id === "power-up-duration"
                      ? `+${POWER_UP_DURATION_BONUSES[level - 1] * 100}% power-up duration`
              : path.id === "paddle-width"
                ? `+${[15, 30, 45][level - 1]}% total paddle width`
                : path.id === "ball-speed"
                  ? `+${[10, 20, 30][level - 1]}% total ball speed`
                  : path.id === "multiball"
                    ? `Start with ${level + 1} balls`
                    : path.id === "critical-chance"
                      ? `${CRITICAL_CHANCES[level - 1] * 100}% direct collision critical chance`
                      : path.id === "critical-damage"
                        ? `x${CRITICAL_DAMAGE_MULTIPLIERS[level - 1]} critical damage`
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
