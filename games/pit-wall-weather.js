const STEP_MS = 30000;
const WEATHER_STATES = ["Sunny", "Cloudy", "Drizzle", "Rain", "Heavy Rain"];
export const WEATHER_GENERATOR_VERSION = 1;

export function weatherEvent(weekend, year, month) {
  if (typeof weekend !== "string" || !weekend || !Number.isInteger(year)
    || !Number.isInteger(month) || month < 1 || month > 12) throw new Error("Invalid weather event");
  let seed = 2166136261;
  for (const character of `pit-wall-weather-v${WEATHER_GENERATOR_VERSION}:${year}:${month}:${weekend}`) {
    seed = Math.imul(seed ^ character.charCodeAt(0), 16777619) >>> 0;
  }
  return { weekend, year, month, seed, version: WEATHER_GENERATOR_VERSION };
}

function seededRandom(seed) {
  let value = seed;
  return () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let result = value;
    result = Math.imul(result ^ result >>> 15, result | 1);
    result ^= result + Math.imul(result ^ result >>> 7, result | 61);
    return ((result ^ result >>> 14) >>> 0) / 4294967296;
  };
}

export function validSessionWeather(state) {
  return Boolean(state && WEATHER_STATES.includes(state.weather)
    && Number.isFinite(state.moisture) && state.moisture >= 0 && state.moisture <= 100
    && Number.isFinite(state.elapsed) && state.elapsed >= 0
    && Number.isFinite(state.nextStep) && state.nextStep > state.elapsed
    && state.nextStep - state.elapsed <= STEP_MS && state.nextStep % STEP_MS === 0
    && Array.isArray(state.changes) && state.changes.length <= 60
    && state.changes.every((change, index) => change && WEATHER_STATES.includes(change.weather)
      && Number.isFinite(change.at) && change.at > 0 && change.at % STEP_MS === 0
      && (!index || change.at > state.changes[index - 1].at))
    && (state.rainIntensity === undefined || (Number.isFinite(state.rainIntensity) && state.rainIntensity >= 0))
    && (state.dryingIntensity === undefined || (Number.isFinite(state.dryingIntensity) && state.dryingIntensity >= 0))
    && Array.isArray(state.events) && state.events.length <= 20
    && state.events.every((event) => typeof event === "string" && event.length <= 120));
}

export function trackCondition(moisture) {
  return moisture < 10 ? "Dry" : moisture < 35 ? "Damp" : moisture < 70 ? "Wet" : "Soaked";
}

export function createSessionWeather(event, sessionIndex, balance) {
  const profile = balance.weatherProfiles[event.weekend];
  const { transitionMinutes, sessionSlotPeriods } = balance.weather;
  if (!profile || event.version !== WEATHER_GENERATOR_VERSION || !Number.isInteger(event.seed)
    || event.seed < 0 || event.seed > 0xffffffff || !Number.isInteger(event.month)
    || event.month < 1 || event.month > 12 || !Number.isInteger(sessionIndex) || sessionIndex < 0 || sessionIndex > 4
    || !Number.isInteger(transitionMinutes) || transitionMinutes < 1 || transitionMinutes > 60
    || !Number.isInteger(sessionSlotPeriods) || sessionSlotPeriods < 1 || sessionSlotPeriods > 60) {
    throw new Error("Invalid seeded weather configuration");
  }
  const random = seededRandom(event.seed);
  const min = Math.min(balance.weather.intensityMin, balance.weather.intensityMax);
  const max = Math.max(balance.weather.intensityMin, balance.weather.intensityMax);
  const rainIntensity = min + random() * (max - min);
  const dryingIntensity = min + random() * (max - min);
  const clamp = (value) => Math.max(0, Math.min(1, value));
  const wetChance = clamp(profile.wetChance * (1 + profile.seasonalVariation
    * Math.cos((event.month - profile.wettestMonth) * Math.PI / 6)));
  const sampleWeather = () => {
    if (random() < wetChance) {
      const intensity = random();
      return intensity < clamp(balance.weather.drizzleShare) ? "Drizzle"
        : intensity < 1 - clamp(balance.weather.heavyRainShare) ? "Rain" : "Heavy Rain";
    }
    return random() < clamp(profile.cloudChance) ? "Cloudy" : "Sunny";
  };
  let weather = sampleWeather();
  let moisture = ["Drizzle", "Rain", "Heavy Rain"].includes(weather)
    ? Math.max(0, Math.min(100, balance.weather.initialWetMoisture)) : 0;
  const intensity = { rainIntensity, dryingIntensity };
  const periodMs = transitionMinutes * 60000;
  const start = sessionIndex * sessionSlotPeriods;
  for (let period = 0; period < start; period += 1) {
    moisture = Math.max(0, Math.min(100, moisture + moistureRate(weather, balance, intensity) * transitionMinutes));
    if (random() < clamp(profile.variability)) weather = sampleWeather();
  }
  const initialWeather = weather;
  const changes = [];
  for (let period = 1; period <= sessionSlotPeriods; period += 1) {
    if (random() < clamp(profile.variability)) {
      const next = sampleWeather();
      if (next !== weather) {
        weather = next;
        changes.push({ at: period * periodMs, weather });
      }
    }
  }
  const state = { weather: initialWeather, moisture, rainIntensity, dryingIntensity,
    elapsed: 0, nextStep: STEP_MS, changes, events: [] };
  if (changes[0]?.weather === "Heavy Rain") state.events.push("Heavy Rain Expected");
  else if (["Drizzle", "Rain"].includes(changes[0]?.weather)) state.events.push("Rain Incoming");
  if (trackCondition(state.moisture) === "Damp" || trackCondition(state.moisture) === "Wet") {
    state.events.push("Intermediate Conditions");
  }
  state.eventTimes = state.events.map(() => 0);
  return state;
}

function moistureRate(weather, balance, state = {}) {
  const tuning = balance.weather;
  const rate = {
    Sunny: -tuning.sunnyDryPerMinute,
    Cloudy: -tuning.cloudyDryPerMinute,
    Drizzle: tuning.drizzleWetPerMinute,
    Rain: tuning.rainWetPerMinute,
    "Heavy Rain": tuning.heavyRainWetPerMinute,
  }[weather];
  return rate * (rate < 0 ? state.dryingIntensity ?? 1 : state.rainIntensity ?? 1);
}

export function weatherForecast(state) {
  const next = state.changes.find((change) => change.at > state.elapsed);
  return next ? `${next.weather} in ~${Math.ceil((next.at - state.elapsed) / 60000)} min` : "Stable";
}

export function timeToWeatherStep(state) {
  return state ? Math.max(0, state.nextStep - state.elapsed) : Infinity;
}

export function advanceWeather(state, milliseconds, balance) {
  if (!state) return false;
  state.eventTimes ||= state.events.map(() => state.elapsed);
  state.elapsed += milliseconds;
  if (state.elapsed + 1e-7 < state.nextStep) return false;
  state.elapsed = state.nextStep;
  const previous = trackCondition(state.moisture);
  const oldMoisture = state.moisture;
  state.moisture = Math.max(0, Math.min(100, state.moisture + moistureRate(state.weather, balance, state) * STEP_MS / 60000));
  state.nextStep += STEP_MS;
  const change = state.changes.find((item) => item.at === state.elapsed);
  if (change) {
    state.weather = change.weather;
    const following = state.changes.find((item) => item.at > state.elapsed);
    if (following?.weather === "Heavy Rain") state.events.push("Heavy Rain Expected");
    else if (following && ["Drizzle", "Rain"].includes(following.weather)) state.events.push("Rain Incoming");
  }
  const current = trackCondition(state.moisture);
  if (previous !== current) {
    if (state.moisture < oldMoisture) state.events.push("Track Drying");
    else if (current === "Soaked") state.events.push("Wet Tyres Recommended");
    else if (current === "Damp" || current === "Wet") state.events.push("Intermediate Conditions");
  }
  while (state.eventTimes.length < state.events.length) state.eventTimes.push(state.elapsed);
  return state.moisture !== oldMoisture;
}

export function tyreWeatherPenalty(balance, tyre, moisture) {
  const weather = balance.weather;
  const slick = ["Soft", "Medium", "Hard"].includes(tyre);
  const wetEdge = (weather.wetIntermediatePenaltyMs + weather.wetWetPenaltyMs) / 2;
  const values = slick
    ? [0, weather.dampSlickPenaltyMs, weather.wetSlickPenaltyMs,
      (weather.wetSlickPenaltyMs + weather.soakedSlickPenaltyMs) / 2, weather.soakedSlickPenaltyMs]
    : tyre === "Intermediate"
      ? [weather.dryIntermediatePenaltyMs, weather.dampIntermediatePenaltyMs, weather.wetIntermediatePenaltyMs, wetEdge, weather.soakedIntermediatePenaltyMs]
      : [weather.dryWetPenaltyMs, weather.dampWetPenaltyMs, weather.wetWetPenaltyMs, wetEdge, weather.soakedWetPenaltyMs];
  const points = [0, 10, 35, 70, 100];
  const level = Math.max(0, Math.min(100, moisture));
  let index = 0;
  while (index < points.length - 2 && level > points[index + 1]) index += 1;
  const fraction = (level - points[index]) / (points[index + 1] - points[index]);
  const penalty = values[index] + (values[index + 1] - values[index]) * fraction;
  // Slick compound pace differences fade as the surface becomes damp.
  return penalty - (slick ? balance.tyres[tyre].pace * Math.min(1, level / 10) : 0);
}

export function forecastMoisture(state, balance, horizonMs) {
  if (!state) return 0;
  let moisture = state.moisture;
  let weather = state.weather;
  let time = state.elapsed;
  const end = time + horizonMs;
  for (const change of state.changes) {
    if (change.at <= time || change.at >= end) continue;
    moisture = Math.max(0, Math.min(100, moisture + moistureRate(weather, balance, state) * (change.at - time) / 60000));
    time = change.at;
    weather = change.weather;
  }
  return Math.max(0, Math.min(100, moisture + moistureRate(weather, balance, state) * (end - time) / 60000));
}

export function weatherTyreScore(state, balance, tyre, horizonMs = 180000) {
  const current = state?.moisture || 0;
  const forecast = forecastMoisture(state, balance, horizonMs);
  const weight = Math.max(0, Math.min(1, balance.weather.aiForecastWeight));
  return tyreWeatherPenalty(balance, tyre, current) * (1 - weight)
    + tyreWeatherPenalty(balance, tyre, forecast) * weight;
}

export function weatherTyreChoices(state, balance, horizonMs = 180000) {
  const slick = weatherTyreScore(state, balance, "Medium", horizonMs);
  const intermediate = weatherTyreScore(state, balance, "Intermediate", horizonMs);
  const wet = weatherTyreScore(state, balance, "Wet", horizonMs);
  if (slick <= intermediate && slick <= wet) return ["Soft", "Medium", "Hard"];
  return intermediate <= wet ? ["Intermediate"] : ["Wet"];
}
