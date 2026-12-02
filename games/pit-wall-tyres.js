import { DEFAULT_BALANCE } from "./pit-wall-balance.js";

export const DRY_TYRES = ["Soft", "Medium", "Hard"];
export const WET_TYRES = ["Intermediate", "Wet"];
const COMPOUNDS = [...DRY_TYRES, ...WET_TYRES];

// Legacy counted usage cannot reconstruct individual set condition or distance;
// migrating it to a new inventory starts all sets fresh.
export function newTyreInventory(balance = DEFAULT_BALANCE) {
  return COMPOUNDS.flatMap((compound) => {
    const count = balance.tyreAllocation[compound];
    if (!Number.isInteger(count) || count < 0 || count > 20) throw new Error(`Invalid ${compound} tyre allocation`);
    return Array.from({ length: count }, (_, index) => ({
      id: `${compound}-${index + 1}`, compound, condition: 100, distanceKm: 0, history: [],
    }));
  });
}

export function validTyreInventory(inventory) {
  if (!Array.isArray(inventory)) return false;
  const ids = new Set();
  return inventory.every((set) => {
    if (!set || typeof set.id !== "string" || !set.id || ids.has(set.id)
      || !COMPOUNDS.includes(set.compound) || !Number.isFinite(set.condition)
      || set.condition < 0 || set.condition > 100 || !Number.isFinite(set.distanceKm)
      || set.distanceKm < 0 || !Array.isArray(set.history)
      || !set.history.every((usage) => usage && typeof usage.sessionName === "string" && usage.sessionName
        && Number.isFinite(usage.condition) && usage.condition > 0 && usage.condition <= 100
        && Number.isFinite(usage.distanceKm) && usage.distanceKm >= 0)) return false;
    ids.add(set.id);
    return true;
  });
}

export function selectTyreSet(inventory, compound, id) {
  if (!Array.isArray(inventory)) return null;
  const usable = inventory.filter((set) => set.compound === compound && set.condition > 0);
  if (id != null) return usable.find((set) => set.id === id) || null;
  return usable.reduce((best, set) => !best || set.condition > best.condition ? set : best, null);
}

export function tyreAvailable(inventory, balance, compound) {
  return Boolean(selectTyreSet(inventory, compound));
}

export function availableTyres(inventory, balance, tyres = COMPOUNDS) {
  return tyres.filter((tyre) => tyreAvailable(inventory, balance, tyre));
}

export function mountTyreSet(session, set, sessionName) {
  if (!set || !COMPOUNDS.includes(set.compound) || !(set.condition > 0)) return false;
  session.tyreSet = set;
  session.tyreSetId = set.id;
  session.tyre = set.compound;
  session.tyreWear = 100 - set.condition;
  session.punctureAt = null;
  session.tyrePunctured = false;
  set.history.push({ sessionName: sessionName || "Session", condition: set.condition, distanceKm: set.distanceKm });
  return true;
}
