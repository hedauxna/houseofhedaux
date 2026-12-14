// Engine condition and reliability are percentages; distance is in kilometres.
const SESSIONS = ["Practice 1", "Practice 2", "Practice 3", "Sprint Qualifying",
  "Sprint Race", "Qualifying", "Grand Prix"];
const MODES = ["Manage", "Balanced", "Push"];

function configuration(balance) {
  const config = balance?.engineAllocation;
  const nonnegative = (value) => Number.isFinite(value) && value >= 0;
  if (!config || !Number.isInteger(config.count) || config.count < 1 || config.count > 100
    || !Number.isFinite(config.lifeKm) || config.lifeKm <= 0
    || !config.modeWear || !MODES.every((mode) => nonnegative(config.modeWear[mode]))
    || !nonnegative(config.wetWearIncrease)
    || !nonnegative(config.freshReliability) || config.freshReliability > 100
    || !nonnegative(config.wornReliability) || config.wornReliability > config.freshReliability
    || !nonnegative(config.maxPacePenaltyMs) || !nonnegative(config.maxFuelPenalty)
    || !nonnegative(config.maxFailurePenalty)) {
    throw new Error("Invalid engine allocation balance");
  }
  return config;
}

function validEngine(engine) {
  return Boolean(engine && typeof engine.id === "string" && engine.id.length > 0
    && Number.isSafeInteger(engine.number) && engine.number > 0
    && Number.isFinite(engine.distance) && engine.distance >= 0
    && Number.isFinite(engine.condition) && engine.condition >= 0 && engine.condition <= 100
    && Number.isFinite(engine.reliability) && engine.reliability >= 0 && engine.reliability <= 100);
}

function validStructure(allocation) {
  if (!allocation || !Array.isArray(allocation.engines) || !allocation.engines.length
    || typeof allocation.selectedId !== "string") return false;
  const ids = new Set();
  const numbers = new Set();
  for (const engine of allocation.engines) {
    if (!validEngine(engine) || ids.has(engine.id) || numbers.has(engine.number)) return false;
    ids.add(engine.id);
    numbers.add(engine.number);
  }
  return ids.has(allocation.selectedId);
}

function reliabilityForCondition(condition, config) {
  return config.wornReliability + (config.freshReliability - config.wornReliability) * condition / 100;
}

export function createEngineAllocation(balance) {
  const config = configuration(balance);
  const engines = Array.from({ length: config.count }, (_, index) => ({
    id: `engine-${index + 1}`,
    number: index + 1,
    distance: 0,
    condition: 100,
    reliability: config.freshReliability,
  }));
  return { engines, selectedId: engines[0].id };
}

export function validEngineAllocation(allocation, balance) {
  try {
    configuration(balance);
  } catch {
    return false;
  }
  return validStructure(allocation);
}

export function selectEngine(allocation, id) {
  if (!validStructure(allocation)) throw new Error("Invalid engine allocation");
  const engine = allocation.engines.find((entry) => entry.id === id);
  if (!engine) throw new Error("Unknown engine");
  allocation.selectedId = engine.id;
  return engine;
}

export function engineReliability(engine, balance) {
  const config = configuration(balance);
  if (!validEngine(engine)) throw new Error("Invalid engine");
  return reliabilityForCondition(engine.condition, config);
}

export function advanceEngine(engine, distanceKm, mode, moisture, balance, wearMultiplier = 1) {
  const config = configuration(balance);
  if (!validEngine(engine)) throw new Error("Invalid engine");
  if (!Number.isFinite(distanceKm) || distanceKm < 0 || !MODES.includes(mode)
    || !Number.isFinite(moisture) || moisture < 0 || moisture > 100
    || !Number.isFinite(wearMultiplier) || wearMultiplier < 0) {
    throw new Error("Invalid engine usage");
  }
  const distance = engine.distance + distanceKm;
  const wear = distanceKm / config.lifeKm * 100 * config.modeWear[mode]
    * (1 + config.wetWearIncrease * moisture / 100) * wearMultiplier;
  if (!Number.isFinite(distance) || !Number.isFinite(wear)) throw new Error("Engine usage overflow");
  const condition = Math.max(0, engine.condition - wear);
  engine.distance = distance;
  engine.condition = condition;
  engine.reliability = reliabilityForCondition(condition, config);
  return engine;
}

export function enginePerformance(engine, balance) {
  const config = configuration(balance);
  if (!validEngine(engine)) throw new Error("Invalid engine");
  const wear = (100 - engine.condition) / 100;
  const result = {
    paceMs: config.maxPacePenaltyMs * wear,
    fuelMultiplier: 1 + config.maxFuelPenalty * wear,
    failureMultiplier: 1 + config.maxFailurePenalty * (1 - engine.reliability / 100),
  };
  if (!Object.values(result).every(Number.isFinite)) throw new Error("Engine performance overflow");
  return result;
}

export function chooseAIEngine(allocation, balance, sessionName) {
  if (!validEngineAllocation(allocation, balance)) throw new Error("Invalid engine allocation");
  if (!SESSIONS.includes(sessionName)) throw new Error("Unknown engine session");
  const engines = [...allocation.engines].sort((a, b) =>
    b.condition - a.condition || a.distance - b.distance || a.number - b.number);
  if (sessionName.startsWith("Practice")) return engines[engines.length - 1];
  if (sessionName.startsWith("Sprint")) return engines[Math.min(1, engines.length - 1)];
  return engines[0];
}
