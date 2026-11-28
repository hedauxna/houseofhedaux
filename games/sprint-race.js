import { practiceTyres } from "./practice-classification.js";
import { advanceWeather, timeToWeatherStep, weatherTyreChoices, weatherTyreScore } from "./pit-wall-weather.js";
import {
  advancePracticeSession, callToPit, createPracticeSession, fuelPerLap, serviceRacePit, setDriverMode, timeToTyreEvent, updateLapTarget,
} from "./practice-session.js";

export const SPRINT_POINTS = [8, 7, 6, 5, 4, 3, 2, 1];
export const GRAND_PRIX_POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];

function between(random, min, max) {
  return Math.min(min, max) + random() * Math.abs(max - min);
}

function raceEvent(race, driver, lap, message, incident = null, time = race.elapsed) {
  const event = { driver: driver.name, lap: Math.max(1, lap), message, time };
  race.events.push(event);
  if (race.events.length > 12) race.events.shift();
  if (incident) race.incidents.push({ ...event, message: incident });
}

export function retireRaceEntry(race, entry, reason) {
  if (entry.retired) return;
  entry.retired = true;
  raceEvent(race, entry.driver, entry.session.completedLaps + 1, `DNF — ${reason}`, `DNF — ${reason}`);
}

export function createSprintRace(grid, circuitLength, weather, trackCondition, setup, upgrades, balance, random = Math.random, options = {}) {
  const laps = options.laps ?? Math.ceil(100 / circuitLength);
  if (!Number.isInteger(laps) || laps < 1) throw new Error("Race lap count must be a positive integer");
  const grandPrix = Boolean(options.grandPrix);
  const settings = balance.sprintRace;
  const weatherState = options.weatherState || null;
  const tyres = weatherState ? weatherTyreChoices(weatherState, balance) : practiceTyres(weather, trackCondition);
  const modes = Object.keys(balance.modes);
  const race = { entries: [], laps, elapsed: 0, flagTime: null, grandPrix, random, tyres, balance, weatherState,
    events: [], incidents: [] };
  const entries = grid.map((entry, index) => {
    const profile = options.profiles?.[entry.driver.name];
    const activeUpgrades = entry.player ? upgrades : profile?.upgrades || [];
    const mode = entry.player ? "Balanced" : modes[Math.floor(random() * modes.length)];
    const tyre = entry.player ? setup.tyre : tyres[Math.floor(random() * tyres.length)];
    const minFuel = Math.min(settings.aiFuelMinFactor, settings.aiFuelMaxFactor);
    const maxFuel = Math.max(settings.aiFuelMinFactor, settings.aiFuelMaxFactor);
    const fuel = entry.player ? setup.fuel : Math.max(10, Math.min(100,
      laps * fuelPerLap(balance, grandPrix ? "Balanced" : mode, activeUpgrades, circuitLength) * (minFuel + random() * (maxFuel - minFuel))));
    const session = createPracticeSession(entry.driver, entry.team, activeUpgrades,
      circuitLength, random, { tyre, fuel }, balance, 0, false, {
        engine: profile?.engine, race: true, weatherState,
        onEvent: (car, message, time) => raceEvent(race, entry.driver, car.completedLaps + (car.lapProgress > 0 ? 1 : 0),
          message, /failure|issue|blowout/i.test(message) ? `DNF — ${message}`
            : /puncture/i.test(message) ? message : null, time),
      });
    session.duration = Infinity;
    setDriverMode(session, mode);
    session.lapProgress = -index * settings.gridGapMs / session.lapTarget;
    const earliest = Math.min(settings.aiPitEarliestFraction, settings.aiPitLatestFraction);
    const latest = Math.max(settings.aiPitEarliestFraction, settings.aiPitLatestFraction);
    const pitLap = !grandPrix && !entry.player && random() < settings.aiPitChance
      ? Math.max(1, Math.min(laps - 1, Math.round(laps * (earliest + random() * (latest - earliest))))) : null;
    const nextTyres = tyres.filter((compound) => compound !== tyre);
    return {
      driver: entry.driver, team: entry.team, player: entry.player, gridPosition: index + 1,
      session, pitLap, pitTyre: nextTyres.length ? nextTyres[Math.floor(random() * nextTyres.length)] : tyre,
      finishedAt: null, retired: false, bestLap: null, pitStops: 0, tyreHistory: [tyre],
      preferredMode: mode, strategyLap: -1, pitReason: null,
      pitWear: grandPrix && !entry.player ? between(random, balance.grandPrix.aiPitWearMin, balance.grandPrix.aiPitWearMax) : null,
      fuelReserve: grandPrix && !entry.player ? between(random, balance.grandPrix.aiFuelReserveMin, balance.grandPrix.aiFuelReserveMax) : 0,
    };
  });
  if (!entries.some((entry) => entry.player)) throw new Error("Sprint grid has no player");
  race.entries = entries;
  return race;
}

export function setRaceStartingSetup(race, setup) {
  if (race.started) throw new Error("Cannot change starting setup after lights out");
  if (!Object.hasOwn(race.balance.tyres, setup.tyre)) throw new Error(`Unknown tyre compound: ${setup.tyre}`);
  if (!Number.isFinite(setup.fuel) || setup.fuel < 10 || setup.fuel > 100) {
    throw new Error(`Invalid starting fuel: ${setup.fuel}`);
  }
  const player = race.entries.find((entry) => entry.player);
  if (!player) throw new Error("Race grid has no player");
  player.session.tyre = setup.tyre;
  player.session.fuel = setup.fuel;
  player.tyreHistory[0] = setup.tyre;
  updateLapTarget(player.session);
  player.session.lapProgress = -(player.gridPosition - 1) * race.balance.sprintRace.gridGapMs / player.session.lapTarget;
}

function updateGrandPrixStrategy(race, entry) {
  const session = entry.session;
  if (!race.grandPrix || entry.player || entry.strategyLap === session.completedLaps) return;
  entry.strategyLap = session.completedLaps;
  const remaining = Math.max(0, race.laps - session.completedLaps - session.lapProgress);
  const affordable = (mode) => session.fuel >= remaining * fuelPerLap(race.balance, mode, session.upgrades, session.circuitLength)
    * (1 + entry.fuelReserve / 100);
  const mode = affordable(entry.preferredMode) ? entry.preferredMode : affordable("Balanced") ? "Balanced" : "Manage";
  setDriverMode(session, mode);
  if (session.tyreWear >= entry.pitWear && race.laps - session.completedLaps > 1 && session.pitState === "none") {
    const choices = race.tyres.filter((tyre) => tyre !== session.tyre);
    entry.pitTyre = choices.length ? choices[Math.floor(race.random() * choices.length)] : session.tyre;
    callToPit(session);
    entry.pitReason = "tyre wear";
  }
}

function updateWeatherStrategy(race, entry) {
  if (!race.weatherState || entry.player || entry.session.pitState !== "none"
    || race.laps - entry.session.completedLaps <= 1) return;
  const choices = weatherTyreChoices(race.weatherState, race.balance);
  const current = weatherTyreScore(race.weatherState, race.balance, entry.session.tyre);
  const best = weatherTyreScore(race.weatherState, race.balance, choices[0]);
  if (!choices.includes(entry.session.tyre) && current - best > race.balance.weather.aiSwitchThresholdMs) {
    entry.pitTyre = choices[Math.floor(race.random() * choices.length)];
    entry.pitLap = null;
    callToPit(entry.session);
    entry.pitReason = "weather";
  }
}

export function sprintClassification(race) {
  const distance = (entry) => entry.session.completedLaps + entry.session.lapProgress;
  return [...race.entries].sort((a, b) => {
    if (a.retired !== b.retired) return a.retired ? 1 : -1;
    return distance(b) - distance(a)
      || (a.finishedAt ?? Infinity) - (b.finishedAt ?? Infinity)
      || a.gridPosition - b.gridPosition;
  });
}

export function advanceSprintRace(race, milliseconds, playerTyre) {
  let remaining = Math.max(0, milliseconds);
  while (remaining > 0) {
    const active = race.entries.filter((entry) => !entry.retired && entry.finishedAt === null);
    if (!active.length) break;
    for (const entry of active) {
      const session = entry.session;
      updateWeatherStrategy(race, entry);
      updateGrandPrixStrategy(race, entry);
      if (entry.pitLap !== null && session.completedLaps >= entry.pitLap - 1 && session.pitState === "none") {
        callToPit(session);
        entry.pitLap = null;
        entry.pitReason = "planned strategy";
      }
      if (session.pitState === "entering" && session.pitRemaining <= 0) session.pitState = "stopped";
      if (session.pitState === "stopped") {
        const oldTyre = session.tyre;
        const reason = session.tyrePunctured ? "puncture" : entry.pitReason || "strategy";
        const suitable = race.weatherState && !entry.player ? weatherTyreChoices(race.weatherState, race.balance) : null;
        const tyre = entry.player ? playerTyre : suitable && !suitable.includes(entry.pitTyre)
          ? suitable[Math.floor(race.random() * suitable.length)] : entry.pitTyre;
        if (!entry.player) entry.pitTyre = tyre;
        serviceRacePit(session, tyre);
        entry.pitStops += 1;
        entry.tyreHistory.push(tyre);
        const message = `Pit stop — ${oldTyre} to ${tyre} (${reason})`;
        raceEvent(race, entry.driver, session.completedLaps + 1, message, message);
        entry.pitReason = null;
        if (race.grandPrix && !entry.player) {
          entry.pitWear = between(race.random, race.balance.grandPrix.aiPitWearMin, race.balance.grandPrix.aiPitWearMax);
        }
      }
      const rate = fuelPerLap(session.balance, session.mode, session.upgrades, session.circuitLength);
      if (session.pitState !== "entering" && rate > 0 && session.fuel <= 1e-9) {
        retireRaceEntry(race, entry, "Out of fuel");
      }
    }
    const running = active.filter((entry) => !entry.retired);
    if (!running.length) break;
    const time = Math.min(remaining, timeToWeatherStep(race.weatherState), ...running.map(({ session }) => {
      if (session.pitState === "entering") return session.pitRemaining;
      const rate = fuelPerLap(session.balance, session.mode, session.upgrades, session.circuitLength);
      return Math.min((1 - session.lapProgress) * session.lapTarget,
        rate > 0 ? session.fuel / rate * session.lapTarget : Infinity, timeToTyreEvent(session));
    }));
    const crossed = [];
    for (const entry of running) {
      const session = entry.session;
      const laps = session.completedLaps;
      advancePracticeSession(session, time);
      if (session.terminated) entry.retired = true;
      if (session.completedLaps > laps) {
        if (session.failure) entry.retired = true;
        else crossed.push(entry);
        const lap = session.lapTimes[session.lapTimes.length - 1];
        if (lap != null && (entry.bestLap === null || lap < entry.bestLap)) entry.bestLap = lap;
      }
    }
    for (const entry of crossed) {
      const session = entry.session;
      const distance = session.completedLaps + session.lapProgress;
      const nearest = Math.min(...race.entries.filter((other) => other !== entry && !other.retired)
        .map((other) => other.session.completedLaps + other.session.lapProgress - distance)
        .filter((gap) => gap > 0));
      session.trafficPenalty = nearest * session.lapTarget / 1000 < race.balance.identity.trafficGapSeconds
        ? race.balance.identity.trafficPenaltyMs : 0;
      updateLapTarget(session);
    }
    race.elapsed += time;
    remaining -= time;
    if (advanceWeather(race.weatherState, time, race.balance)) {
      race.tyres = weatherTyreChoices(race.weatherState, race.balance);
      running.forEach(({ session }) => updateLapTarget(session));
    }
    if (race.flagTime === null && crossed.some((entry) => entry.session.completedLaps >= race.laps)) {
      race.flagTime = race.elapsed;
    }
    if (race.flagTime !== null) {
      crossed.forEach((entry) => { entry.finishedAt = race.elapsed; });
    }
    for (const entry of running) {
      const session = entry.session;
      if (entry.finishedAt === null && session.pitState !== "entering"
        && fuelPerLap(session.balance, session.mode, session.upgrades, session.circuitLength) > 0 && session.fuel <= 1e-9) {
        retireRaceEntry(race, entry, "Out of fuel");
      }
    }
  }
  return race.entries.every((entry) => entry.retired || entry.finishedAt !== null);
}
