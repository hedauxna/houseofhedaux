import { ELEMENTAL_ABILITIES } from "./breakfinity-powers.js";

export const SKILL_BRANCHES = Object.freeze([
  branch("power", "POWER", "Damage, critical hits, ricochet and elemental power-ups", "#ef5967"),
  branch("endurance", "ENDURANCE", "Run length, speed, multiball and power-up duration", "#55bff2"),
  branch("fortune", "FORTUNE", "Cash and score multipliers", "#e8bd4d"),
  branch("abundance", "ABUNDANCE", "Brick generation and arena capacity", "#52c985")
]);

export const PREVIOUS_UPGRADE_COSTS = Object.freeze({
  power: Object.freeze({
    damage: [2, 9, 28, 96, 540],
    critical: [3, 14, 42, 144, 810],
    ricochet: [8, 30, 88, 250, 675],
    "power-ups": [30, 113, 350, 1000, 3375]
  }),
  endurance: Object.freeze({
    duration: [3, 14, 42, 144, 810],
    speed: [4, 18, 56, 192, 1080],
    multiball: [30, 113, 350, 1000, 3375],
    "power-up-duration": [5, 23, 70, 240, 1350]
  }),
  fortune: Object.freeze({
    currency: [3, 14, 42, 144, 810],
    score: [4, 18, 56, 192, 1080],
    "ricochet-score": [5, 23, 70, 240, 1350],
    "power-up-score": [10, 45, 140, 480, 2700]
  }),
  abundance: Object.freeze({
    production: [5, 23, 70, 240, 1350],
    "starting-bricks": [4, 18, 56, 192, 1080],
    "expanded-arena": [5, 23, 70, 240, 1350],
    multiplication: [10, 45, 140, 480, 2700]
  })
});

export const PHASE_47_PRICE_ADJUSTMENTS = Object.freeze([1, 2, 5, 10, 20]);

export const UPGRADE_COSTS = Object.freeze({
  power: Object.freeze({
    damage: [2, 18, 140, 960, 10800],
    critical: [3, 28, 210, 1440, 16200],
    ricochet: [8, 60, 440, 2500, 13500],
    "power-ups": [30, 226, 1750, 10000, 67500]
  }),
  endurance: Object.freeze({
    duration: [3, 28, 210, 1440, 16200],
    speed: [4, 36, 280, 1920, 21600],
    multiball: [30, 226, 1750, 10000, 67500],
    "power-up-duration": [5, 46, 350, 2400, 27000]
  }),
  fortune: Object.freeze({
    currency: [3, 28, 210, 1440, 16200],
    score: [4, 36, 280, 1920, 21600],
    "ricochet-score": [5, 46, 350, 2400, 27000],
    "power-up-score": [10, 90, 700, 4800, 54000]
  }),
  abundance: Object.freeze({
    production: [5, 46, 350, 2400, 27000],
    "starting-bricks": [4, 36, 280, 1920, 21600],
    "expanded-arena": [5, 46, 350, 2400, 27000],
    multiplication: [10, 90, 700, 4800, 54000]
  })
});

export const DAMAGE_VALUES = Object.freeze([4, 8, 16, 32, 64]);
export const RUN_DURATIONS = Object.freeze([70, 80, 90, 105, 120]);
export const BALL_SPEED_MULTIPLIERS = Object.freeze([1.1, 1.2, 1.3, 1.4, 1.5]);
export const MULTIBALL_COUNTS = Object.freeze([2, 3, 4, 5, 6]);
export const POWER_UP_DURATION_MULTIPLIERS = Object.freeze([1.25, 1.5, 1.75, 2, 2.25]);
export const FORTUNE_MULTIPLIERS = Object.freeze([1.5, 2, 3, 5, 8]);
export const PRODUCTION_INTERVALS = Object.freeze([10, 8, 6, 4, 3]);
export const STARTING_BRICK_COUNTS = Object.freeze([8, 10, 12, 16, 20]);
export const ARENA_ROWS = Object.freeze([6, 7, 8, 9, 10]);
export const MULTIPLICATION_CHANCES = Object.freeze([0.1, 0.2, 0.3, 0.4, 0.5]);
export const RICOCHET_FACTORS = Object.freeze([1.5, 2, 2.5, 3, 3.5]);

const PATH_DEFINITIONS = Object.freeze({
  power: [
    path("damage", "Damage", DAMAGE_VALUES, value => `${value} total base damage`),
    path("critical", "Critical", [
      "10% critical chance, x2 critical damage",
      "10% critical chance, x2.5 critical damage",
      "15% critical chance, x2.5 critical damage",
      "15% critical chance, x3 critical damage",
      "20% critical chance, x3 critical damage"
    ]),
    path("ricochet", "Ricochet", RICOCHET_FACTORS, value => `x${value} consecutive-hit multiplier`),
    path("power-ups", "Power-ups", [
      "Unlock Flame",
      "Unlock Explosive",
      "Unlock Lightning",
      "Unlock Molten Lead",
      "+50% effectiveness for all elemental abilities"
    ])
  ],
  endurance: [
    path("duration", "Run Duration", RUN_DURATIONS, value => value === 120 ? "120-second cap maintained" : `${value}-second run`),
    path("speed", "Ball Speed", BALL_SPEED_MULTIPLIERS, value => `+${Math.round((value - 1) * 100)}% total ball speed`),
    path("power-up-duration", "Power-up Duration", POWER_UP_DURATION_MULTIPLIERS, value => `+${Math.round((value - 1) * 100)}% total duration`),
    path("multiball", "Multiball", MULTIBALL_COUNTS, value => `${value} starting balls`)
  ],
  fortune: [
    path("currency", "Cash Multiplier", FORTUNE_MULTIPLIERS, value => `x${value} cash`),
    path("score", "Score Multiplier", FORTUNE_MULTIPLIERS, value => `x${value} final score`),
    path("ricochet-score", "Ricochet Score Multiplier", FORTUNE_MULTIPLIERS, value => `x${value} consecutive-hit score`),
    path("power-up-score", "Power-up Score Multiplier", FORTUNE_MULTIPLIERS, value => `x${value} active power-up score`)
  ],
  abundance: [
    path("production", "Brick Production", PRODUCTION_INTERVALS, value => `Spawn every ${value} seconds`),
    path("starting-bricks", "Additional Starting Bricks", STARTING_BRICK_COUNTS, value => `${value} starting bricks`),
    path("expanded-arena", "Expanded Arena", ARENA_ROWS, value => `6 columns x ${value} rows`),
    path("multiplication", "Brick Multiplication", MULTIPLICATION_CHANCES, value => `${Math.round(value * 100)}% extra-brick chance`)
  ]
});

function branch(id, name, description, color) {
  return Object.freeze({ id, name, description, color });
}

function path(id, name, effects, formatter = String) {
  return Object.freeze({
    id,
    name,
    effects: Object.freeze(Array.from(effects, (effect, index) =>
      typeof effect === "number" ? formatter(effect) : effect
    ))
  });
}

function roman(level) {
  return ["I", "II", "III", "IV", "V"][level - 1];
}

export function nodeId(branchId, pathId, level) {
  return `${branchId}-${pathId}-${level}`;
}

export function buildSkillBranch(branchId) {
  const paths = PATH_DEFINITIONS[branchId];
  if (!paths) throw new Error(`Unknown skill branch: ${branchId}`);
  return paths.flatMap((definition, pathIndex) =>
    definition.effects.map((effect, index) => {
      const level = index + 1;
      const id = nodeId(branchId, definition.id, level);
      return {
        id,
        branch: branchId,
        path: definition.id,
        pathIndex,
        level,
        step: index,
        name: `${definition.name} ${roman(level)}`,
        description: `${definition.name} progression level ${roman(level)}.`,
        effect,
        cost: UPGRADE_COSTS[branchId][definition.id][index],
        prerequisites: level === 1 ? [] : [nodeId(branchId, definition.id, index)],
        comingSoon: false
      };
    })
  );
}

export function orderedSkillPaths(branchId, nodes = buildSkillBranch(branchId)) {
  return PATH_DEFINITIONS[branchId].map(path => nodes.filter(node => node.path === path.id));
}

export function purchasedNodeIdsForLevels(levels) {
  return Object.entries(levels).flatMap(([branchId, paths]) =>
    typeof paths !== "object" || paths === null ? [] :
      Object.entries(paths).flatMap(([pathId, level]) =>
        Array.from({ length: Math.max(0, Math.min(5, level)) }, (_, index) =>
          nodeId(branchId, pathId, index + 1)
        )
      )
  );
}

export function purchasedPathLevel(purchasedNodeIds, branchId, pathId) {
  let level = 0;
  const prefix = `${branchId}-${pathId}-`;
  for (const id of purchasedNodeIds) {
    if (id.startsWith(prefix)) level = Math.max(level, Number(id.slice(prefix.length)) || 0);
  }
  return Math.min(5, level);
}

export function purchasedPathLevels(purchasedNodeIds) {
  return Object.fromEntries(SKILL_BRANCHES.map(branch => [
    branch.id,
    Object.fromEntries(PATH_DEFINITIONS[branch.id].map(path => [
      path.id,
      purchasedPathLevel(purchasedNodeIds, branch.id, path.id)
    ]))
  ]));
}

export function activeNodeIds(progress) {
  return [...new Set([
    ...(progress.permanentNodeIds || []),
    ...(progress.purchasedNodeIds || [])
  ])];
}

export function totalEffect(values, level, fallback) {
  return level ? values[Math.min(level, values.length) - 1] : fallback;
}

export function ballDamage(progress) {
  const upgraded = totalEffect(DAMAGE_VALUES, purchasedPathLevel(activeNodeIds(progress), "power", "damage"), 2);
  return Math.max(upgraded, 2 + (progress.legacyEffects?.damageBonus || 0));
}

export function runDuration(progress) {
  const upgraded = totalEffect(RUN_DURATIONS, purchasedPathLevel(activeNodeIds(progress), "endurance", "duration"), 60);
  return Math.min(120, upgraded);
}

export function durationCalculation(progress) {
  const ids = activeNodeIds(progress);
  const campaignIds = [...new Set(progress.purchasedNodeIds || [])];
  const permanentIds = [...new Set(progress.permanentNodeIds || [])];
  const campaignLevel = purchasedPathLevel(campaignIds, "endurance", "duration");
  const permanentLevel = purchasedPathLevel(permanentIds, "endurance", "duration");
  const activeLevel = purchasedPathLevel(ids, "endurance", "duration");
  const calculatedDuration = Math.min(120, totalEffect(
    RUN_DURATIONS,
    activeLevel,
    60
  ));
  return Object.freeze({
    baseDuration: 60,
    campaignEnduranceLevel: campaignLevel,
    permanentEnduranceLevel: permanentLevel,
    activeEnduranceLevel: activeLevel,
    otherDurationModifiers: 0,
    calculatedDuration
  });
}

export function ballSpeedMultiplier(progress) {
  const upgraded = totalEffect(BALL_SPEED_MULTIPLIERS, purchasedPathLevel(activeNodeIds(progress), "endurance", "speed"), 1);
  return Math.max(upgraded, progress.legacyEffects?.ballSpeedMultiplier || 1);
}

export function multiballCount(progress) {
  const upgraded = totalEffect(MULTIBALL_COUNTS, purchasedPathLevel(activeNodeIds(progress), "endurance", "multiball"), 1);
  return Math.max(upgraded, progress.legacyEffects?.multiballCount || 1);
}

export function powerUpDurationMultiplier(progress) {
  const upgraded = totalEffect(POWER_UP_DURATION_MULTIPLIERS, purchasedPathLevel(activeNodeIds(progress), "endurance", "power-up-duration"), 1);
  return Math.max(upgraded, progress.legacyEffects?.powerUpDurationMultiplier || 1);
}

export function currencyMultiplier(progress) {
  const upgraded = totalEffect(FORTUNE_MULTIPLIERS, purchasedPathLevel(activeNodeIds(progress), "fortune", "currency"), 1);
  return Math.max(upgraded, progress.legacyEffects?.currencyMultiplier || 1);
}

export function permanentScoreMultiplier(progress) {
  const upgraded = totalEffect(FORTUNE_MULTIPLIERS, purchasedPathLevel(activeNodeIds(progress), "fortune", "score"), 1);
  return Math.max(upgraded, progress.legacyEffects?.scoreMultiplier || 1);
}

export function ricochetScoreMultiplier(progress, combo = 1) {
  const upgraded = totalEffect(FORTUNE_MULTIPLIERS, purchasedPathLevel(activeNodeIds(progress), "fortune", "ricochet-score"), 1);
  const legacyLevel = progress.legacyEffects?.comboFortuneLevel || 0;
  const legacy = !legacyLevel || combo <= 1 ? 1
    : legacyLevel === 1 ? Math.min(4, 1 + (combo - 1) * 0.5)
      : legacyLevel === 2 ? Math.min(8, combo)
        : [1, 3, 5, 8, 12][Math.min(combo, 5) - 1] || 12;
  return Math.max(upgraded, legacy, progress.legacyEffects?.ricochetScoreMultiplier || 1);
}

export function powerUpScoreMultiplier(progress) {
  const upgraded = totalEffect(FORTUNE_MULTIPLIERS, purchasedPathLevel(activeNodeIds(progress), "fortune", "power-up-score"), 1);
  return Math.max(upgraded, progress.legacyEffects?.powerUpScoreMultiplier || 1);
}

export function criticalChance(progress) {
  const level = purchasedPathLevel(activeNodeIds(progress), "power", "critical");
  const upgraded = level >= 5 ? 0.2 : level >= 3 ? 0.15 : level >= 1 ? 0.1 : 0.05;
  return Math.max(upgraded, progress.legacyEffects?.criticalChance ?? 0.05);
}

export function criticalDamageMultiplier(progress) {
  const level = purchasedPathLevel(activeNodeIds(progress), "power", "critical");
  const upgraded = level >= 4 ? 3 : level >= 2 ? 2.5 : 2;
  return Math.max(upgraded, progress.legacyEffects?.criticalDamageMultiplier || 2);
}

export function ricochetFactor(progress) {
  return totalEffect(RICOCHET_FACTORS, purchasedPathLevel(activeNodeIds(progress), "power", "ricochet"), 1);
}

export function brickProductionInterval(progress) {
  return totalEffect(PRODUCTION_INTERVALS, purchasedPathLevel(activeNodeIds(progress), "abundance", "production"), null);
}

export function startingBrickCount(progress) {
  const upgraded = totalEffect(STARTING_BRICK_COUNTS, purchasedPathLevel(activeNodeIds(progress), "abundance", "starting-bricks"), 6);
  return Math.max(upgraded, 6 + (progress.legacyEffects?.additionalStartingBricks || 0));
}

export function expandedArenaRows(progress) {
  const upgraded = totalEffect(ARENA_ROWS, purchasedPathLevel(activeNodeIds(progress), "abundance", "expanded-arena"), 5);
  return Math.min(10, Math.max(upgraded, progress.legacyEffects?.arenaRows || 5));
}

export function brickMultiplicationChance(progress) {
  const upgraded = totalEffect(MULTIPLICATION_CHANCES, purchasedPathLevel(activeNodeIds(progress), "abundance", "multiplication"), 0);
  return Math.max(upgraded, progress.legacyEffects?.multiplicationChance || 0);
}

export function hasAbility(progress, abilityId) {
  const index = ELEMENTAL_ABILITIES.findIndex(ability => ability.id === abilityId);
  return index >= 0 && purchasedPathLevel(activeNodeIds(progress), "power", "power-ups") > index;
}

export function elementalEffectiveness(progress) {
  return purchasedPathLevel(activeNodeIds(progress), "power", "power-ups") >= 5 ? 1.5 : 1;
}

export function skillBranch(branchId) {
  const definition = SKILL_BRANCHES.find(item => item.id === branchId);
  if (!definition) throw new Error(`Unknown skill branch: ${branchId}`);
  return definition;
}
