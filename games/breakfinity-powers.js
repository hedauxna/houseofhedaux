export const POWER_UP_BALANCE = Object.freeze({
  dropChance: 0.1,
  fallSpeed: 164,
  pickupSize: 16,
  lightning: Object.freeze({ duration: 15, damagePercent: Object.freeze([0.5, 0.75, 1]), minimumDamage: 1, targetCount: Object.freeze([1, 2, 3]) }),
  flame: Object.freeze({
    duration: 15,
    damagePerSecond: Object.freeze([1, 2, 4]),
    burnDuration: 5,
    spreadChance: Object.freeze([0.2, 0.4, 0.6]),
    spreadTargets: Object.freeze([1, 2, 3]),
    spreadRadius: 62
  }),
  explosion: Object.freeze({ duration: 15, damagePercent: Object.freeze([0.5, 0.75, 1]), minimumDamage: 1, radius: Object.freeze([48, 72, 96]) }),
  molten: Object.freeze({ duration: 10, damageBonus: Object.freeze([0.25, 0.4, 0.6]) })
});

export const ELEMENTAL_ABILITIES = Object.freeze([
  Object.freeze({ id: "lightning", nodeId: "power-lightning", name: "Lightning Ball", shortName: "LIGHTNING", color: "#55c8ff", duration: 15, cost: 100, costs: Object.freeze([100, 320, 1050]) }),
  Object.freeze({ id: "flame", nodeId: "power-flame", name: "Flame Ball", shortName: "FLAME", color: "#ff9b3d", duration: 15, cost: 125, costs: Object.freeze([125, 400, 1300]) }),
  Object.freeze({ id: "explosion", nodeId: "power-explosion", name: "Explosive Ball", shortName: "EXPLOSIVE", color: "#ff6048", duration: 15, cost: 175, costs: Object.freeze([175, 560, 1800]) }),
  Object.freeze({ id: "molten", nodeId: "power-molten", name: "Molten Lead Ball", shortName: "MOLTEN LEAD", color: "#d95d36", duration: 10, cost: 250, costs: Object.freeze([250, 800, 2600]) })
]);

export function abilityDefinition(id) {
  const ability = ELEMENTAL_ABILITIES.find(item => item.id === id);
  if (!ability) throw new Error(`Unknown elemental ability: ${id}`);
  return ability;
}

export function unlockedAbilities(purchasedNodeIds) {
  const owned = new Set(purchasedNodeIds);
  return ELEMENTAL_ABILITIES.filter(ability =>
    owned.has(ability.nodeId) || owned.has(`${ability.nodeId}-1`));
}
