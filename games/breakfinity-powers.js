export const POWER_UP_BALANCE = Object.freeze({
  dropChance: 0.1,
  fallSpeed: 164,
  pickupSize: 16,
  flame: Object.freeze({ duration: 10, damageMultiplier: 1.5, tickRate: 1 }),
  explosive: Object.freeze({
    duration: 10,
    radius: 62,
    directDamageMultiplier: 1.2,
    damageMultiplier: 1
  }),
  lightning: Object.freeze({ duration: 10, targetCount: 4, damageMultiplier: 1 }),
  molten: Object.freeze({ duration: 10 })
});

export const ELEMENTAL_ABILITIES = Object.freeze([
  ability("flame", "Flame", "#ff9b3d", POWER_UP_BALANCE.flame.duration),
  ability("explosive", "Explosive", "#ff6048", POWER_UP_BALANCE.explosive.duration),
  ability("lightning", "Lightning", "#55c8ff", POWER_UP_BALANCE.lightning.duration),
  ability("molten", "Molten Lead", "#dce8ef", POWER_UP_BALANCE.molten.duration)
]);

export const POWER_UP_VISUALS = Object.freeze({
  flame: Object.freeze({ base: "#ff9b3d", glow: "#ff8b32", trail: "#ff8b32" }),
  explosive: Object.freeze({ base: "#ff4039", glow: "#ff3b35", trail: "#ffb04a" }),
  lightning: Object.freeze({ base: "#7de6ff", glow: "#55c8ff", arc: "#e5fbff" }),
  molten: Object.freeze({ base: "#e8eef2", glow: "#f5fbff", trail: "#eef7ff" })
});

function ability(id, name, color, duration) {
  return Object.freeze({ id, nodeId: `power-power-ups-${ELEMENTAL_ABILITIES_INDEX(id)}`, name, shortName: name.toUpperCase(), color, duration });
}

function ELEMENTAL_ABILITIES_INDEX(id) {
  return ["flame", "explosive", "lightning", "molten"].indexOf(id) + 1;
}

export function abilityDefinition(id) {
  const definition = ELEMENTAL_ABILITIES.find(ability => ability.id === id);
  if (!definition) throw new Error(`Unknown elemental ability: ${id}`);
  return definition;
}

export function unlockedAbilities(purchasedNodeIds) {
  const owned = new Set(purchasedNodeIds);
  return ELEMENTAL_ABILITIES.filter(ability => owned.has(ability.nodeId));
}
