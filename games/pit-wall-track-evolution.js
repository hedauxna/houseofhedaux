const FIELDS = [
  "rubberPerKm", "qualifyingMultiplier", "washPerMinute", "maxPaceGainMs",
  "rubberInThreshold", "wellRubberedThreshold", "washMoistureThreshold",
  "dryLineMoistureThreshold",
];

function settings(balance) {
  const config = balance?.trackEvolution;
  if (!config || typeof config !== "object" || Array.isArray(config)) {
    throw new Error("Missing track evolution configuration");
  }
  const result = {};
  for (const key of FIELDS) {
    result[key] = config[key];
    if (!Number.isFinite(result[key]) || result[key] < 0) {
      throw new Error(`Invalid track evolution ${key}`);
    }
  }
  if (result.rubberInThreshold <= 0 || result.wellRubberedThreshold >= 100
    || result.rubberInThreshold >= result.wellRubberedThreshold
    || result.washMoistureThreshold > 100
    || result.dryLineMoistureThreshold >= result.washMoistureThreshold) {
    throw new Error("Invalid track evolution thresholds");
  }
  return result;
}

export function createTrackEvolution() {
  return { rubber: 0, washing: false };
}

export function validTrackEvolution(state) {
  return Boolean(state && Number.isFinite(state.rubber) && state.rubber >= 0 && state.rubber <= 100
    && typeof state.washing === "boolean");
}

export function advanceTrackEvolution(state, { distanceKm, moisture, milliseconds, qualifying }, balance) {
  if (!validTrackEvolution(state) || !Number.isFinite(distanceKm) || distanceKm < 0
    || !Number.isFinite(moisture) || moisture < 0 || moisture > 100
    || !Number.isFinite(milliseconds) || milliseconds < 0 || typeof qualifying !== "boolean") {
    throw new Error("Invalid track evolution input");
  }
  const tuning = settings(balance);
  const wet = moisture / 100;
  const deposit = distanceKm * tuning.rubberPerKm * (qualifying ? tuning.qualifyingMultiplier : 1) * (1 - wet);
  const wash = milliseconds / 60000 * tuning.washPerMinute * wet;
  if (!Number.isFinite(deposit) || !Number.isFinite(wash) || !Number.isFinite(deposit + wash)) {
    throw new Error("Invalid track evolution exposure");
  }
  const previous = state.rubber;
  const exposure = deposit + wash;
  if (exposure > 0) {
    // Integrate simultaneous deposition and wash exactly for this constant-moisture interval.
    const equilibrium = 100 * (deposit / exposure);
    state.rubber = Math.max(0, Math.min(100,
      previous + (equilibrium - previous) * -Math.expm1(-exposure / 100)));
  }
  const events = [];
  if (!state.washing && moisture >= tuning.washMoistureThreshold && wash > 0) {
    state.washing = true;
    events.push("Rain Washing Track");
  } else if (state.washing && moisture <= tuning.dryLineMoistureThreshold
    && deposit > 0 && state.rubber > previous) {
    state.washing = false;
    events.push("Dry Line Forming");
  }
  if (previous < tuning.rubberInThreshold && state.rubber >= tuning.rubberInThreshold) {
    events.push("Track Rubbering In");
  }
  if (previous < tuning.wellRubberedThreshold && state.rubber >= tuning.wellRubberedThreshold) {
    events.push("Track Fully Rubbered In");
  }
  if (previous >= tuning.wellRubberedThreshold && state.rubber < tuning.wellRubberedThreshold) {
    events.push("Track No Longer Fully Rubbered");
  }
  if (previous >= tuning.rubberInThreshold && state.rubber < tuning.rubberInThreshold) {
    events.push("Track Green Again");
  }
  return events;
}

export function trackEvolutionPaceMs(state, balance) {
  if (!validTrackEvolution(state)) throw new Error("Invalid track evolution state");
  return -settings(balance).maxPaceGainMs * state.rubber / 100 || 0;
}
