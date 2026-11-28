import { advancePracticeSession, callToPit, createPracticeSession, fuelPerLap, setDriverMode, timeToTyreEvent } from "./practice-session.js";
import { weatherTyreChoices, weatherTyreScore } from "./pit-wall-weather.js";

function between(random, min, max) {
  return Math.min(min, max) + random() * Math.abs(max - min);
}

function duration(random, min, max) {
  return Math.max(1000, between(random, min, max));
}

export function practiceTyres(weather, trackCondition) {
  const track = String(trackCondition || "").toLowerCase();
  if (track.includes("soaked") || track.includes("standing water")) return ["Wet"];
  if (track.includes("damp") || track.includes("wet")) return ["Intermediate"];
  return ["Soft", "Medium", "Hard"];
}

export function createPracticeClassification(driver, team, opponents, circuitLength, weather, trackCondition, balance, random = Math.random, qualifying = false, profiles = {}, weatherState = null) {
  const settings = qualifying ? balance.qualifyingAI : balance.practiceAI;
  return {
    driver, team, circuitLength, weather, trackCondition, balance, random, qualifying, weatherState, elapsed: 0,
    opponents: opponents.map((entry) => ({
      ...entry,
      profile: profiles[entry.driver.name],
      events: [],
      eventTimes: [],
      terminated: false,
      weatherPit: false,
      bestLap: null,
      bestLapTyre: null,
      timedLaps: 0,
      currentTyre: null,
      session: null,
      garageRemaining: duration(random, settings.initialDelayMinMs, settings.initialDelayMaxMs),
      modeRemaining: 0,
      stintLaps: 0,
    })),
  };
}

function startStint(classification, entry) {
  const { random, balance, circuitLength, weather, trackCondition, qualifying } = classification;
  const settings = qualifying ? balance.qualifyingAI : balance.practiceAI;
  const tyres = classification.weatherState ? weatherTyreChoices(classification.weatherState, balance)
    : practiceTyres(weather, trackCondition);
  entry.weatherPit = false;
  if (qualifying) {
    const minLaps = Math.max(1, Math.ceil(Math.min(settings.flyingLapsMin, settings.flyingLapsMax)));
    const maxLaps = Math.max(minLaps, Math.floor(Math.max(settings.flyingLapsMin, settings.flyingLapsMax)));
    entry.stintLaps = 1 + minLaps + Math.floor(random() * (maxLaps - minLaps + 1));
    let tyre = tyres[0];
    if (tyres.length > 1) {
      const weights = [settings.softWeight, settings.mediumWeight, settings.hardWeight];
      const total = weights.reduce((sum, weight) => sum + weight, 0);
      if (total <= 0) throw new Error("Qualifying tyre weights must have a positive total");
      const roll = random() * total;
      tyre = tyres[roll < weights[0] ? 0 : roll < weights[0] + weights[1] ? 1 : 2];
    }
    const fuel = Math.max(.1, Math.min(100, Math.ceil((entry.stintLaps * fuelPerLap(balance, "Push", entry.profile?.upgrades || [], circuitLength)
      + settings.fuelReservePercent) * 10) / 10));
    entry.session = createPracticeSession(entry.driver, entry.team, entry.profile?.upgrades || [], circuitLength, random,
      { tyre, fuel }, balance, 0, true, { engine: entry.profile?.engine, weatherState: classification.weatherState });
    setDriverMode(entry.session, "Push");
    entry.modeRemaining = Infinity;
  } else {
    const tyre = tyres[Math.floor(random() * tyres.length)];
    const fuel = Math.max(10, Math.min(100, between(random, settings.fuelMinPercent, settings.fuelMaxPercent)));
    const programme = between(random, -settings.engineVariationMs, settings.engineVariationMs)
      + between(random, -settings.testingVariationMs, settings.testingVariationMs);
    entry.session = createPracticeSession(entry.driver, entry.team, entry.profile?.upgrades || [], circuitLength, random,
      { tyre, fuel }, balance, programme, false, { engine: entry.profile?.engine, weatherState: classification.weatherState });
    const minLaps = Math.max(1, Math.ceil(Math.min(settings.stintMinLaps, settings.stintMaxLaps)));
    const maxLaps = Math.max(minLaps, Math.floor(Math.max(settings.stintMinLaps, settings.stintMaxLaps)));
    entry.stintLaps = minLaps + Math.floor(random() * (maxLaps - minLaps + 1));
    entry.modeRemaining = 0;
  }
  entry.currentTyre = entry.session.tyre;
  entry.session.duration = Infinity;
}

export function advancePracticeClassification(classification, milliseconds) {
  const { random, balance, qualifying } = classification;
  const settings = qualifying ? balance.qualifyingAI : balance.practiceAI;
  for (const entry of classification.opponents) {
    if (entry.terminated) continue;
    let remaining = Math.max(0, milliseconds);
    while (remaining > 0) {
      if (!entry.session) {
        const time = Math.min(remaining, entry.garageRemaining);
        remaining -= time;
        entry.garageRemaining -= time;
        if (entry.garageRemaining > 0) break;
        startStint(classification, entry);
      }
      if (entry.modeRemaining <= 0) {
        const modes = Object.keys(balance.modes);
        setDriverMode(entry.session, modes[Math.floor(random() * modes.length)]);
        entry.modeRemaining = duration(random, balance.practiceAI.modeChangeMinMs, balance.practiceAI.modeChangeMaxMs);
      }
      const session = entry.session;
      if (session.pitState === "stopped" && (session.failure || session.tyrePunctured || entry.weatherPit)) {
        entry.session = null;
        entry.garageRemaining = duration(random, settings.garageMinMs, settings.garageMaxMs);
        continue;
      }
      if (classification.weatherState && session.pitState === "none") {
        const choices = weatherTyreChoices(classification.weatherState, balance);
        if (!choices.includes(session.tyre)
          && weatherTyreScore(classification.weatherState, balance, session.tyre)
            - weatherTyreScore(classification.weatherState, balance, choices[0]) > balance.weather.aiSwitchThresholdMs) {
          entry.weatherPit = callToPit(session);
        }
      }
      const untilLap = session.pitState === "entering" ? session.pitRemaining
        : (1 - session.lapProgress) * session.lapTarget;
      const time = Math.min(remaining, entry.modeRemaining, untilLap, timeToTyreEvent(session));
      const laps = session.lapTimes.length;
      const completed = session.completedLaps;
      const sessionStart = session.elapsed;
      const offset = classification.elapsed + milliseconds - remaining;
      session.onEvent = (_car, _message, time) => entry.eventTimes.push(offset + time - sessionStart);
      advancePracticeSession(session, time);
      entry.events.push(...session.events.splice(0));
      if (entry.events.length > 12) {
        const excess = entry.events.length - 12;
        entry.events.splice(0, excess);
        entry.eventTimes.splice(0, excess);
      }
      remaining -= time;
      entry.modeRemaining -= time;
      if (session.terminated) {
        entry.terminated = true;
        entry.session = null;
        break;
      }
      if (session.lapTimes.length > laps) {
        entry.timedLaps += session.lapTimes.length - laps;
        const lap = session.lapTimes[session.lapTimes.length - 1];
        if (entry.bestLap === null || lap < entry.bestLap) {
          entry.bestLap = lap;
          entry.bestLapTyre = session.tyre;
        }
      }
      if (!session.failure && !session.tyrePunctured && !entry.weatherPit
        && session.completedLaps > completed && session.completedLaps >= entry.stintLaps) {
        entry.session = null;
        entry.garageRemaining = duration(random, settings.garageMinMs, settings.garageMaxMs);
      }
    }
    classification.elapsed += Math.max(0, milliseconds);
  }
}

export function practiceClassification(classification, practice) {
  const laps = practice.lapTimes;
  const bestLap = laps.length ? Math.min(...laps) : null;
  return [
    { driver: classification.driver, team: classification.team, bestLap,
      bestLapTyre: bestLap === null ? null : practice.lapTyres[laps.indexOf(bestLap)],
      currentTyre: practice.tyre,
      inPit: practice.pitState === "stopped" || practice.pitState === "entering", player: true },
    ...classification.opponents.map((entry) => ({
      driver: entry.driver, team: entry.team, bestLap: entry.bestLap, bestLapTyre: entry.bestLapTyre,
      currentTyre: entry.session?.tyre || entry.currentTyre,
      inPit: !entry.session || ["entering", "stopped"].includes(entry.session.pitState), player: false,
    })),
  ].sort((a, b) => (a.bestLap ?? Infinity) - (b.bestLap ?? Infinity));
}
