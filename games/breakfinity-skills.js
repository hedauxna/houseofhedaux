import { UPGRADES, upgradeCost } from "./breakfinity-progress.js";

export const SKILL_BRANCHES = Object.freeze([
  branch("power", "POWER", "Ball damage", "#ef5967"),
  branch("endurance", "ENDURANCE", "Run duration", "#55bff2"),
  branch("fortune", "FORTUNE", "Currency earnings", "#e8bd4d"),
  branch("abundance", "ABUNDANCE", "Brick production", "#52c985")
]);

const INITIAL_FUNCTIONAL_LEVELS = Object.freeze({ power: 5, endurance: 5, fortune: 5, abundance: 1 });
const FUTURE_SKILLS = Object.freeze({
  power: [
    future("power-critical-chance", "Critical Chance"),
    future("power-critical-damage", "Critical Damage"),
    future("power-lightning", "Lightning"),
    future("power-chain-lightning", "Chain Lightning"),
    future("power-flame-ball", "Flame Ball"),
    future("power-explosive-impact", "Explosive Impact"),
    future("power-molten-lead", "Molten Lead")
  ],
  endurance: [
    future("endurance-paddle-width", "Paddle Width"),
    future("endurance-ball-recovery", "Ball Recovery"),
    future("endurance-paddle-assistance", "Paddle Assistance"),
    future("endurance-additional-balls", "Additional Balls"),
    future("endurance-multiball", "Multiball")
  ],
  fortune: [
    future("fortune-score-multiplier", "Score Multiplier"),
    future("fortune-bonus-currency-drops", "Bonus Currency Drops"),
    future("fortune-power-drop-chance", "Power-up Drop Chance"),
    future("fortune-rare-brick-rewards", "Rare Brick Rewards"),
    future("fortune-jackpot-chance", "Jackpot Chance")
  ],
  abundance: [
    future("abundance-production-ii", "Brick Production II"),
    future("abundance-multiplication", "Brick Multiplication"),
    future("abundance-starting-bricks", "Additional Starting Bricks"),
    future("abundance-tier-attraction", "Higher-Tier Brick Attraction"),
    future("abundance-capacity", "Increased Brick Capacity")
  ]
});

function branch(id, name, description, color) {
  return Object.freeze({ id, name, description, color });
}

function future(id, name) {
  return Object.freeze({ id, name, comingSoon: true });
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

function functionalEffect(branchId, level) {
  switch (branchId) {
    case "power": return "+1 Permanent Ball Damage";
    case "endurance": return "+5 Seconds Run Duration";
    case "fortune": return "+25% Currency Earnings";
    case "abundance": return level === 1 ? "Unlock 1 brick spawn every 10 seconds" : "Future brick production";
    default: throw new Error(`Unknown skill branch: ${branchId}`);
  }
}

function functionalName(branchId, level) {
  if (branchId === "power") return `Ball Damage ${roman(level)}`;
  if (branchId === "abundance") return "Brick Production I";
  return `${UPGRADES[branchId].name.charAt(0)}${UPGRADES[branchId].name.slice(1).toLowerCase()} ${roman(level)}`;
}

export function buildSkillBranch(branchId, ownedLevel) {
  const configured = UPGRADES[branchId];
  const visibleLevels = Math.max(INITIAL_FUNCTIONAL_LEVELS[branchId], ownedLevel || 0);
  const functional = [];
  for (let level = 1; level <= visibleLevels; level++) {
    const cost = upgradeCost(branchId, level - 1);
    if (cost === null) continue;
    functional.push({
      id: functionalNodeId(branchId, level),
      branch: branchId,
      level,
      name: functionalName(branchId, level),
      description: configured.description,
      effect: functionalEffect(branchId, level),
      cost,
      prerequisites: level === 1 ? [] : [functionalNodeId(branchId, level - 1)],
      comingSoon: false
    });
  }
  const source = functional.length ? functional[functional.length - 1].id : null;
  const future = FUTURE_SKILLS[branchId].map(item => ({
    ...item,
    branch: branchId,
    description: "Future Breakfinity progression",
    effect: "Gameplay effect coming soon",
    cost: null,
    prerequisites: source ? [source] : []
  }));
  return [...functional, ...future];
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
