export const POWER_UP_BALANCE = Object.freeze({
  dropChance: 0.1,
  fallSpeed: 82,
  pickupSize: 16,
  lightning: Object.freeze({ duration: 15, damagePercent: 0.5, minimumDamage: 1, targetCount: 1 }),
  flame: Object.freeze({ duration: 15, damagePerSecond: 1, burnDuration: 5 }),
  explosion: Object.freeze({ duration: 15, damagePercent: 0.5, minimumDamage: 1, radius: 48 }),
  molten: Object.freeze({ duration: 10, damageBonus: 0.25 })
});

export const ELEMENTAL_ABILITIES = Object.freeze([
  Object.freeze({ id: "lightning", nodeId: "power-lightning", name: "Lightning Ball", shortName: "LIGHTNING", color: "#55c8ff", duration: 15, cost: 100 }),
  Object.freeze({ id: "flame", nodeId: "power-flame", name: "Flame Ball", shortName: "FLAME", color: "#ff9b3d", duration: 15, cost: 125 }),
  Object.freeze({ id: "explosion", nodeId: "power-explosion", name: "Explosive Ball", shortName: "EXPLOSIVE", color: "#ff6048", duration: 15, cost: 175 }),
  Object.freeze({ id: "molten", nodeId: "power-molten", name: "Molten Lead Ball", shortName: "MOLTEN LEAD", color: "#d95d36", duration: 10, cost: 250 })
]);

export function abilityDefinition(id) {
  const ability = ELEMENTAL_ABILITIES.find(item => item.id === id);
  if (!ability) throw new Error(`Unknown elemental ability: ${id}`);
  return ability;
}

export function unlockedAbilities(purchasedNodeIds) {
  const owned = new Set(purchasedNodeIds);
  return ELEMENTAL_ABILITIES.filter(ability => owned.has(ability.nodeId));
}
