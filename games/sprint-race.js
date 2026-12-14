import { practiceTyres, selectAIProfileEngine } from "./practice-classification.js";
import { advanceWeather, timeToWeatherStep, weatherTyreChoices, weatherTyreScore } from "./pit-wall-weather.js";
import { DRY_TYRES, WET_TYRES, availableTyres, mountTyreSet, selectTyreSet } from "./pit-wall-tyres.js";
import { advanceTrackEvolution, trackEvolutionPaceMs } from "./pit-wall-track-evolution.js";
import {
  advancePracticeSession, callToPit, createPracticeSession, fuelPerLap, serviceRacePit, setDriverMode, timeToFuelEvent, timeToTyreEvent, updateLapTarget,
} from "./practice-session.js";

export const SPRINT_POINTS = [8, 7, 6, 5, 4, 3, 2, 1];
export const GRAND_PRIX_POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
const TRACK_STEP_MS = 5000;

function between(random, min, max) {
  return Math.min(min, max) + random() * Math.abs(max - min);
}

function usableChoices(inventory, balance, preferred, weatherState) {
  if (!inventory) return preferred;
  const suitable = availableTyres(inventory, balance, preferred);
  if (suitable.length) return suitable;
  const fallback = [...DRY_TYRES, ...WET_TYRES].filter((tyre) => !preferred.includes(tyre));
  if (weatherState) fallback.sort((a, b) => weatherTyreScore(weatherState, balance, a) - weatherTyreScore(weatherState, balance, b));
  else if (preferred.includes("Wet")) fallback.sort((a, b) => (a === "Intermediate" ? -1 : 0) - (b === "Intermediate" ? -1 : 0));
  else if (preferred.includes("Intermediate")) fallback.sort((a, b) => (a === "Wet" ? -1 : 0) - (b === "Wet" ? -1 : 0));
  return availableTyres(inventory, balance, fallback).slice(0, 1);
}

function raceEvent(race, driver, lap, message, incident = null, time = race.elapsed) {
  const event = { driver: driver.name, lap: Math.max(1, lap), message, time };
  race.events.push(event);
  if (race.events.length > 12) race.events.shift();
  if (incident) race.incidents.push({ ...event, message: incident });
}

function trackEventTime(race, message, previous, distanceKm, moisture, milliseconds) {
  const config = race.balance.trackEvolution;
  const thresholds = {
    "Track Rubbering In": config.rubberInThreshold,
    "Track Green Again": config.rubberInThreshold,
    "Track Fully Rubbered In": config.wellRubberedThreshold,
    "Track No Longer Fully Rubbered": config.wellRubberedThreshold,
  };
  if (!Object.hasOwn(thresholds, message)) return race.elapsed;
  const wet = moisture / 100;
  const deposit = distanceKm * config.rubberPerKm * (1 - wet);
  const wash = milliseconds / 60000 * config.washPerMinute * wet;
  const exposure = deposit + wash;
  const equilibrium = 100 * deposit / exposure;
  const ratio = (thresholds[message] - equilibrium) / (previous - equilibrium);
  const fraction = -Math.log(ratio) * 100 / exposure;
  if (!Number.isFinite(fraction)) return race.elapsed + milliseconds;
  return race.elapsed + Math.max(0, Math.min(1, fraction)) * milliseconds;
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
    sessionName: options.sessionName || (grandPrix ? "Grand Prix" : "Sprint Race"),
    events: [], incidents: [] };
  if (options.trackEvolution != null) {
    trackEvolutionPaceMs(options.trackEvolution, balance);
    race.trackEvolution = options.trackEvolution;
  }
  const entries = grid.map((entry, index) => {
    const profile = options.profiles?.[entry.driver.name];
    const engine = entry.player ? profile?.engine : selectAIProfileEngine(profile, balance, race.sessionName);
    const activeUpgrades = entry.player ? upgrades : profile?.upgrades || [];
    const mode = entry.player ? "Balanced" : modes[Math.floor(random() * modes.length)];
    const inventory = options.inventories?.[entry.driver.name];
    let choices = usableChoices(inventory, balance, tyres, weatherState);
    if (inventory && !entry.player && choices.length) {
      const best = Math.max(...choices.map((compound) => selectTyreSet(inventory, compound).condition));
      choices = choices.filter((compound) => selectTyreSet(inventory, compound).condition
        >= Math.min(best, Math.max(settings.aiStartMinCondition, best - settings.aiStartConditionWindow)));
    }
    const noTyres = Boolean(inventory && !entry.player && !choices.length);
    const tyre = entry.player ? setup.tyre : noTyres ? tyres[0] : choices[Math.floor(random() * choices.length)];
    if (inventory && entry.player && !selectTyreSet(inventory, tyre, setup.tyreSetId)) {
      throw new Error(`No usable ${tyre} tyre set available for ${entry.driver.name}`);
    }
    const minFuel = Math.min(settings.aiFuelMinFactor, settings.aiFuelMaxFactor);
    const maxFuel = Math.max(settings.aiFuelMinFactor, settings.aiFuelMaxFactor);
    const fuel = entry.player ? setup.fuel : Math.max(10, Math.min(100,
      laps * fuelPerLap(balance, grandPrix ? "Balanced" : mode, activeUpgrades, circuitLength, engine) * (minFuel + random() * (maxFuel - minFuel))));
    const session = createPracticeSession(entry.driver, entry.team, activeUpgrades,
      circuitLength, random, { tyre, fuel, tyreSetId: entry.player ? setup.tyreSetId : undefined }, balance, 0, false, {
        engine, race: true, weatherState, inventory: noTyres ? null : inventory, sessionName: race.sessionName,
        trackEvolution: race.trackEvolution,
        onEvent: (car, message, time) => raceEvent(race, entry.driver, car.completedLaps + (car.lapProgress > 0 ? 1 : 0),
          message, /failure|issue|blowout/i.test(message) ? `DNF — ${message}`
            : /puncture/i.test(message) ? message : null, time),
      });
    session.duration = Infinity;
    if (noTyres) raceEvent(race, entry.driver, 1, "DNF — No usable tyre sets available", "DNF — No usable tyre sets available");
    setDriverMode(session, mode);
    session.lapProgress = -index * settings.gridGapMs / session.lapTarget;
    const earliest = Math.min(settings.aiPitEarliestFraction, settings.aiPitLatestFraction);
    const latest = Math.max(settings.aiPitEarliestFraction, settings.aiPitLatestFraction);
    const pitLap = !grandPrix && !entry.player && random() < settings.aiPitChance
      ? Math.max(1, Math.min(laps - 1, Math.round(laps * (earliest + random() * (latest - earliest))))) : null;
    const nextTyres = tyres.filter((compound) => compound !== tyre);
    return {
      driver: entry.driver, team: entry.team, player: entry.player, gridPosition: index + 1, inventory,
      session, pitLap, pitTyre: nextTyres.length ? nextTyres[Math.floor(random() * nextTyres.length)] : tyre,
      finishedAt: null, retired: noTyres, bestLap: null, pitStops: 0, tyreHistory: noTyres ? [] : [tyre],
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
  if (player.inventory) {
    const set = selectTyreSet(player.inventory, setup.tyre, setup.tyreSetId);
    if (!set) throw new Error(`No usable ${setup.tyre} tyre set available`);
    if (set !== player.session.tyreSet) {
      player.session.tyreSet.history.pop();
      mountTyreSet(player.session, set, race.sessionName);
    }
  } else {
    player.session.tyre = setup.tyre;
    player.session.tyreWear = 0;
  }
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
  const affordable = (mode) => session.fuel >= remaining * fuelPerLap(race.balance, mode, session.upgrades, session.circuitLength, session.engine)
    * (1 + entry.fuelReserve / 100);
  const mode = affordable(entry.preferredMode) ? entry.preferredMode : affordable("Balanced") ? "Balanced" : "Manage";
  setDriverMode(session, mode);
  const needsCompound = !entry.tyreHistory.some((tyre) => WET_TYRES.includes(tyre))
    && new Set(entry.tyreHistory.filter((tyre) => DRY_TYRES.includes(tyre))).size < 2;
  if ((session.tyreWear >= entry.pitWear || (needsCompound && session.completedLaps >= Math.floor(race.laps / 2)))
    && race.laps - session.completedLaps > 1 && session.pitState === "none") {
    let choices = race.tyres.filter((tyre) => tyre !== session.tyre);
    if (entry.inventory) {
      choices = availableTyres(entry.inventory, race.balance, choices);
      if (!choices.length) choices = availableTyres(entry.inventory, race.balance,
        [...DRY_TYRES, ...WET_TYRES].filter((tyre) => tyre !== session.tyre));
    }
    if (!choices.length) return;
    entry.pitTyre = choices.length ? choices[Math.floor(race.random() * choices.length)] : session.tyre;
    callToPit(session);
    entry.pitReason = "tyre wear";
  }
}

function updateSprintTyreStrategy(race, entry) {
  const session = entry.session;
  if (race.grandPrix || entry.player || entry.sprintStrategyLap === session.completedLaps) return;
  entry.sprintStrategyLap = session.completedLaps;
  if (session.pitState !== "none" || session.tyreWear < race.balance.sprintRace.aiPitWear
    || race.laps - session.completedLaps <= 1) return;
  const choices = usableChoices(entry.inventory, race.balance, race.weatherState
    ? weatherTyreChoices(race.weatherState, race.balance) : race.tyres, race.weatherState);
  if (!choices.length) return;
  entry.pitTyre = choices.reduce((best, tyre) => {
    if (!entry.inventory) return best;
    return selectTyreSet(entry.inventory, tyre).condition > selectTyreSet(entry.inventory, best).condition ? tyre : best;
  }, choices[0]);
  entry.pitLap = null;
  callToPit(session);
  entry.pitReason = "tyre wear";
}

function updateWeatherStrategy(race, entry) {
  if (!race.weatherState || entry.player || entry.session.pitState !== "none"
    || race.laps - entry.session.completedLaps <= 1) return;
  const choices = usableChoices(entry.inventory, race.balance,
    weatherTyreChoices(race.weatherState, race.balance), race.weatherState);
  if (!choices.length) return;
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
    if (Boolean(a.disqualified) !== Boolean(b.disqualified)) return a.disqualified ? 1 : -1;
    if (a.retired !== b.retired) return a.retired ? 1 : -1;
    return distance(b) - distance(a)
      || (a.finishedAt ?? Infinity) - (b.finishedAt ?? Infinity)
      || a.gridPosition - b.gridPosition;
  });
}

export function advanceSprintRace(race, milliseconds, playerTyre, playerTyreSetId) {
  let remaining = Math.max(0, milliseconds);
  while (remaining > 0) {
    const active = race.entries.filter((entry) => !entry.retired && entry.finishedAt === null);
    if (!active.length) break;
    for (const entry of active) {
      const session = entry.session;
      updateWeatherStrategy(race, entry);
      updateGrandPrixStrategy(race, entry);
      updateSprintTyreStrategy(race, entry);
      if (entry.pitLap !== null && session.completedLaps >= entry.pitLap - 1 && session.pitState === "none") {
        callToPit(session);
        entry.pitReason = "planned strategy";
        entry.pitLap = null;
      }
      if (session.pitState === "entering" && session.pitRemaining <= 0) session.pitState = "stopped";
      if (session.pitState === "stopped") {
        if (entry.player && race.playerOpportunityPending) continue;
        const oldTyre = session.tyre;
        const reason = session.tyrePunctured ? "puncture" : entry.pitReason || "strategy";
        const suitable = race.weatherState && !entry.player ? weatherTyreChoices(race.weatherState, race.balance) : null;
        let tyre = entry.player ? playerTyre : suitable && !suitable.includes(entry.pitTyre)
          ? suitable[Math.floor(race.random() * suitable.length)] : entry.pitTyre;
        let setId = entry.player ? playerTyreSetId : undefined;
        if (entry.inventory && entry.player && !selectTyreSet(entry.inventory, tyre, setId)) {
          const replacement = selectTyreSet(entry.inventory, tyre);
          if (replacement) {
            setId = replacement.id;
            raceEvent(race, entry.driver, session.completedLaps + 1,
              `Selected tyre set unavailable — fitting ${tyre} ${replacement.id}`);
          }
        }
        if (entry.inventory && !selectTyreSet(entry.inventory, tyre, setId)) {
          if (entry.player) {
            retireRaceEntry(race, entry, `No usable ${tyre} tyre set available`);
            continue;
          }
          let choices = usableChoices(entry.inventory, race.balance, suitable || race.tyres, race.weatherState);
          if (race.grandPrix && !entry.tyreHistory.some((compound) => WET_TYRES.includes(compound))) {
            const different = choices.filter((compound) => compound !== session.tyre);
            if (different.length) choices = different;
            else {
              const other = availableTyres(entry.inventory, race.balance,
                [...DRY_TYRES, ...WET_TYRES].filter((compound) => compound !== session.tyre));
              if (other.length) choices = other;
            }
          }
          if (!choices.length) {
            retireRaceEntry(race, entry, "No usable tyre sets available");
            continue;
          }
          tyre = choices[Math.floor(race.random() * choices.length)];
        }
        if (!entry.player) entry.pitTyre = tyre;
        serviceRacePit(session, tyre, setId);
        entry.pitStops += 1;
        entry.tyreHistory.push(tyre);
        const message = `Pit stop — ${oldTyre} to ${tyre} (${reason})`;
        raceEvent(race, entry.driver, session.completedLaps + 1, message, message);
        entry.pitReason = null;
        if (race.grandPrix && !entry.player) {
          entry.pitWear = between(race.random, race.balance.grandPrix.aiPitWearMin, race.balance.grandPrix.aiPitWearMax);
        }
      }
      const rate = fuelPerLap(session.balance, session.mode, session.upgrades, session.circuitLength, session.engine);
      if (session.pitState !== "entering" && rate > 0 && session.fuel <= 1e-9) {
        retireRaceEntry(race, entry, "Out of fuel");
      }
    }
    const running = active.filter((entry) => !entry.retired);
    if (!running.length) break;
    const untilTrackStep = TRACK_STEP_MS - race.elapsed % TRACK_STEP_MS;
    const time = Math.min(remaining, race.trackEvolution ? (untilTrackStep < 1e-7 ? TRACK_STEP_MS : untilTrackStep) : Infinity,
      timeToWeatherStep(race.weatherState), ...running.map(({ session }) => {
      if (session.pitState === "entering") return session.pitRemaining;
      if (session.pitState === "stopped") return Infinity;
      return Math.min((1 - session.lapProgress) * session.lapTarget,
        timeToFuelEvent(session), timeToTyreEvent(session));
    }));
    const crossed = [];
    let distanceKm = 0;
    const startLap = Math.max(...running.map(({ session }) => session.completedLaps + 1));
    for (const entry of running) {
      const session = entry.session;
      const laps = session.completedLaps;
      const pitState = session.pitState;
      const previousDistance = session.engine.distance;
      advancePracticeSession(session, time);
      if (pitState !== "entering" && session.pitState === "entering" && race.onPitEntry?.(entry)) {
        race.opportunityInterrupted = true;
      }
      distanceKm += session.engine.distance - previousDistance;
      if (session.terminated) entry.retired = true;
      if (session.completedLaps > laps) {
        if (session.failure) entry.retired = true;
        else crossed.push(entry);
        const lap = session.lapTimes[session.lapTimes.length - 1];
        if (lap != null && (entry.bestLap === null || lap < entry.bestLap)) entry.bestLap = lap;
      }
    }
    if (race.trackEvolution) {
      const previous = race.trackEvolution.rubber;
      const moisture = race.weatherState?.moisture ?? 0;
      const events = advanceTrackEvolution(race.trackEvolution, {
        distanceKm, moisture, milliseconds: time, qualifying: false,
      }, race.balance);
      const endLap = Math.max(...running.map(({ session }) => session.completedLaps + 1));
      for (const event of events) {
        const eventTime = trackEventTime(race, event, previous, distanceKm, moisture, time);
        raceEvent(race, { name: "Track" }, eventTime < race.elapsed + time - 1e-7 ? startLap : endLap,
          event, null, eventTime);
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
      crossed.forEach((entry) => {
        entry.finishedAt = race.elapsed;
        if (race.grandPrix && entry.inventory && !entry.tyreHistory.some((tyre) => WET_TYRES.includes(tyre))
          && new Set(entry.tyreHistory.filter((tyre) => DRY_TYRES.includes(tyre))).size < 2) {
          entry.disqualified = true;
          raceEvent(race, entry.driver, entry.session.completedLaps, "Disqualified — two dry compounds required",
            "Disqualified — two dry compounds required");
        }
      });
    }
    for (const entry of running) {
      const session = entry.session;
      if (entry.finishedAt === null && session.pitState !== "entering"
        && fuelPerLap(session.balance, session.mode, session.upgrades, session.circuitLength, session.engine) > 0 && session.fuel <= 1e-9) {
        retireRaceEntry(race, entry, "Out of fuel");
      }
    }
    if (race.opportunityInterrupted) {
      race.opportunityInterrupted = false;
      break;
    }
  }
  return race.entries.every((entry) => entry.retired || entry.finishedAt !== null);
}
