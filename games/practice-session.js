import { DEFAULT_BALANCE, DISCOVERY_PACE_FIELDS } from "./pit-wall-balance.js";
import { tyreWeatherPenalty } from "./pit-wall-weather.js";
import { mountTyreSet, selectTyreSet } from "./pit-wall-tyres.js";
import { advanceEngine, enginePerformance } from "./pit-wall-engines.js";
import { trackEvolutionPaceMs } from "./pit-wall-track-evolution.js";

export const PRACTICE_DURATION = 60 * 60 * 1000;
export const SPRINT_QUALIFYING_DURATION = 15 * 60 * 1000;
export const MINIMUM_LAPS = 3;

export const TYRES = DEFAULT_BALANCE.tyres;

function opportunityActive(session, id) {
  return session.upgrades.some((item) => item.id === id
    && (item.untilLap === undefined || session.completedLaps < item.untilLap));
}

function engineWearMultiplier(session) {
  if (opportunityActive(session, "engine-protection")) return 0;
  return opportunityActive(session, "aggressive-mapping") ? session.balance.opportunity.aggressiveEngineWear : 1;
}

export function identityRatings(balance, driver, team) {
  const driverRatings = balance.driverAttributes[driver.name];
  const teamRatings = balance.teamAttributes[team.name];
  return driverRatings && teamRatings ? { driver: driverRatings, team: teamRatings } : null;
}

function allocatedEngine(engine) {
  return engine && (Object.hasOwn(engine, "condition") || Object.hasOwn(engine, "reliability")
    || Object.hasOwn(engine, "id") || Object.hasOwn(engine, "number"));
}

export function engineCondition(engine, balance) {
  if (allocatedEngine(engine)) {
    enginePerformance(engine, balance);
    return engine.condition;
  }
  return Math.max(0, 100 * (1 - engine.distance / Math.max(1, balance.identity.engineLifeKm)));
}

export function engineFailureRisk(balance, driver, team, upgrades, engine) {
  if (upgrades.some((upgrade) => upgrade.id === "mechanical-miracle")) return 0;
  const ratings = identityRatings(balance, driver, team);
  if (!ratings) return 0;
  const points = upgrades.filter((upgrade) => upgrade.stat === "Reliability")
    .reduce((sum, upgrade) => sum + upgrade.amount, balance.vehicleStats.Reliability.base);
  const multiplier = allocatedEngine(engine) ? enginePerformance(engine, balance).failureMultiplier : 1;
  const opportunityMultiplier = upgrades.some((upgrade) => upgrade.id === "brake-cooling")
    ? balance.opportunity.brakeCoolingFailure : 1;
  return Math.min(1, Math.max(0, opportunityMultiplier * (balance.identity.baseFailurePerLap
    + (1 - engineCondition(engine, balance) / 100) * balance.identity.wornEngineFailurePerLap)
    * (1.5 - ratings.team.Reliability / 100)
    * multiplier / (1 + Math.max(0, points) * balance.identity.reliabilityReductionPerPoint)));
}

function sessionEvent(session, message, time) {
  session.events.push(message);
  if (session.events.length > 12) session.events.shift();
  session.onEvent?.(session, message, time);
}

function traitPace(traits, trait) {
  if (trait === "None") return 0;
  if (!Object.hasOwn(traits, trait)) throw new Error(`Unregistered balance trait: ${trait}`);
  return traits[trait];
}

function baseLapTarget(session) {
  const { driver, team, upgrades, circuitLength, random, balance } = session;
  const { lap, vehicleStats, driverTraits, teamTraits, discoveries } = balance;
  const baseGain = Object.values(vehicleStats).reduce((total, stat) =>
    total + (stat.lapGainMs || 0) * Math.min(stat.base, lap.statPointCap), 0);
  const upgradeGain = upgrades.reduce((total, upgrade) => {
    if (upgrade.stat && !Object.hasOwn(vehicleStats, upgrade.stat)) {
      throw new Error(`Unregistered balance stat: ${upgrade.stat}`);
    }
    const stat = vehicleStats[upgrade.stat];
    if (stat && stat.lapGainMs) {
      return total + Math.min(upgrade.amount, lap.statPointCap) * stat.lapGainMs;
    }
    if (Object.hasOwn(DISCOVERY_PACE_FIELDS, upgrade.id)) {
      const pacePerLevel = discoveries[DISCOVERY_PACE_FIELDS[upgrade.id]];
      if (!Number.isFinite(pacePerLevel)) throw new Error(`Unregistered discovery pace: ${upgrade.id}`);
      return total + (upgrade.level || 1) * pacePerLevel;
    }
    return total;
  }, baseGain);
  const driverGain = driver.strengths.reduce((total, trait) => total + traitPace(driverTraits, trait), 0);
  const weaknessPenalty = traitPace(driverTraits, driver.weakness);
  const teamGain = traitPace(teamTraits, team.bonus);
  const teamPenalty = traitPace(teamTraits, team.weakness);
  const base = lap.baseTimeMs * (circuitLength / lap.referenceLengthKm);
  const reliability = upgrades.filter((upgrade) => upgrade.stat === "Reliability")
    .reduce((total, upgrade) => total + Math.min(upgrade.amount, lap.statPointCap),
      Math.min(vehicleStats.Reliability.base, lap.statPointCap));
  let variation = (random() - .5) * lap.variationMs
    / (1 + reliability * vehicleStats.Reliability.variationReductionPerPoint);
  const ratings = identityRatings(balance, driver, team);
  if (ratings) {
    const d = ratings.driver;
    const t = ratings.team;
    const pace = (d.Setup + d.Development + d.Mental + d.Adaptability + d.Fitness
      + t.Teamwork + t.Innovation + t.Communication - 8 * 50) * balance.identity.attributePaceMs;
    variation += (random() - .5) * balance.identity.varianceMs
      * Math.max(.1, 1 + (d.Aggression - d.Consistency) / 100);
    const roll = random();
    const perfectChance = balance.identity.perfectChance * (d.Mental + d.Adaptability) / 100;
    const moisture = session.weatherState?.moisture || 0;
    const wetRisk = moisture / 100 * balance.weather.wetMistakeMultiplier
      * (1 + (100 - d.Consistency + 100 - d.Mental + d.Aggression) / 300)
      * (1 + tyreWeatherPenalty(balance, session.tyre, moisture) / Math.max(1, balance.weather.wetTyreMistakePenaltyScaleMs));
    const mistakeChance = Math.max(0, balance.identity.mistakeChance
      * (1 + (d.Aggression - d.Consistency + 50 - d.Mental) / 200) * (1 + wetRisk));
    if (roll < perfectChance) {
      variation -= balance.identity.perfectGainMs;
      session.lapEvent = "Perfect Lap";
    } else if (roll < perfectChance + mistakeChance) {
      variation += balance.identity.mistakePenaltyMs;
      const mistakes = ["Minor Mistake", "Lockup", "Track Limits"];
      session.lapEvent = mistakes[Math.floor(random() * mistakes.length)];
      if (session.qualifying && session.lapEvent === "Track Limits") session.lapValid = false;
    }
    variation -= pace;
  }
  const result = base + variation - Math.min(upgradeGain, lap.maxUpgradeGainMs) - driverGain + weaknessPenalty - teamGain + teamPenalty;
  return Math.max(base - lap.baseClampMs, Math.min(base + lap.baseClampMs, result));
}

export function updateLapTarget(session) {
  const { lap, tyres, modes } = session.balance;
  const moisture = session.weatherState?.moisture || 0;
  const ratings = identityRatings(session.balance, session.driver, session.team);
  const wetDriverPenalty = ratings ? Math.max(0, 200 - ratings.driver.Adaptability - ratings.driver.Consistency
    - ratings.driver.Mental + ratings.driver.Aggression) * session.balance.weather.wetDriverPenaltyMs * moisture / 100 : 0;
  const card = session.balance.opportunity;
  const cardPace = (opportunityActive(session, "aggressive-mapping") ? card.aggressivePaceMs : 0)
    + (opportunityActive(session, "undercut-window") ? card.undercutPaceMs : 0)
    + (opportunityActive(session, "perfect-traction") ? card.tractionPaceMs : 0)
    + (opportunityActive(session, "energy-harvest") ? card.energyHarvestPaceMs : 0)
    + (opportunityActive(session, "pit-wall-masterclass") ? card.masterclassPaceMs : 0)
    + (opportunityActive(session, "wind-tunnel-correlation") ? card.windTunnelPaceMs : 0);
  const freshPerformance = session.upgrades.some((item) => item.id === "perfect-stint" && item.compound === session.tyre);
  session.lapTargetBeforeMode = session.baseLapTarget + tyres[session.tyre].pace - cardPace
    + (freshPerformance ? 0 : session.tyreWear) * lap.tyreWearMsPerPercent - (100 - session.fuel) * lap.fuelSavingMsPerPercent
    + session.programPaceMs + (session.trafficPenalty || 0) + wetDriverPenalty
    + (session.weatherState ? tyreWeatherPenalty(session.balance, session.tyre, moisture) : 0)
    + (allocatedEngine(session.engine) ? enginePerformance(session.engine, session.balance).paceMs : 0)
    + (session.trackEvolution === undefined ? 0 : trackEvolutionPaceMs(session.trackEvolution, session.balance));
  session.lapTarget = Math.max(lap.minimumLapMs, Math.round(session.lapTargetBeforeMode + modes[session.mode].pace));
}

function startLap(session) {
  session.lapEvent = null;
  session.baseLapTarget = baseLapTarget(session);
  updateLapTarget(session);
}

export function fuelPerLap(balance, mode, upgrades, circuitLength, engine = null) {
  if (!Number.isFinite(circuitLength) || circuitLength <= 0) throw new Error("Circuit length must be positive");
  const efficiency = upgrades.filter((upgrade) => upgrade.id === "fuel-mapping")
    .reduce((total, upgrade) => total + balance.discoveries.fuelEfficiencyPerLevel * (upgrade.level || 1), 0);
  if (upgrades.some((upgrade) => upgrade.id === "fuel-anomaly")) return 0;
  const opportunityMultiplier = upgrades.some((upgrade) => upgrade.id === "fuel-management")
    ? balance.opportunity.fuelManagementUse : 1;
  return opportunityMultiplier * balance.lap.fuelPerLap * (circuitLength / balance.lap.referenceLengthKm)
    * balance.modes[mode].fuel / (1 + efficiency)
    * (allocatedEngine(engine) ? enginePerformance(engine, balance).fuelMultiplier : 1);
}

// Integrate the linear wear penalty over distance, including the zero-condition cap.
function fuelForLaps(session, laps) {
  const base = fuelPerLap(session.balance, session.mode, session.upgrades, session.circuitLength);
  if (!allocatedEngine(session.engine)) return base * laps;
  const config = session.balance.engineAllocation;
  const moisture = session.weatherState?.moisture ?? 0;
  const wearPerLap = session.circuitLength / config.lifeKm * config.modeWear[session.mode]
    * (1 + config.wetWearIncrease * moisture / 100) * engineWearMultiplier(session);
  const worn = (100 - session.engine.condition) / 100;
  const beforeCap = wearPerLap > 0 ? Math.min(laps, (1 - worn) / wearPerLap) : laps;
  return base * ((1 + config.maxFuelPenalty * worn) * beforeCap
    + config.maxFuelPenalty * wearPerLap * beforeCap * beforeCap / 2
    + (1 + config.maxFuelPenalty) * (laps - beforeCap));
}

export function timeToFuelEvent(session) {
  const rate = fuelPerLap(session.balance, session.mode, session.upgrades, session.circuitLength, session.engine);
  if (rate <= 0) return Infinity;
  if (!allocatedEngine(session.engine)) return session.fuel / rate * session.lapTarget;
  let low = 0;
  let high = session.fuel / rate;
  for (let index = 0; index < 50; index += 1) {
    const middle = (low + high) / 2;
    if (fuelForLaps(session, middle) < session.fuel) low = middle;
    else high = middle;
  }
  return high * session.lapTarget;
}

export function createPracticeSession(driver, team, upgrades, circuitLength, random = Math.random,
  setup = { tyre: "Medium", fuel: 100 }, balance = DEFAULT_BALANCE, programPaceMs = 0, qualifying = false,
  options = {}) {
  if (!Object.hasOwn(balance.tyres, setup.tyre)) throw new Error(`Unknown tyre compound: ${setup.tyre}`);
  if (!Number.isFinite(setup.fuel) || setup.fuel < (qualifying ? .1 : 10) || setup.fuel > 100) {
    throw new Error(`Invalid starting fuel: ${setup.fuel}`);
  }
  if (allocatedEngine(options.engine)) {
    enginePerformance(options.engine, balance);
    for (const key of ["warningCondition", "performanceLossCondition"]) {
      const threshold = balance.engineAllocation[key];
      if (!Number.isFinite(threshold) || threshold < 0 || threshold > 100) {
        throw new Error(`Invalid engine ${key}`);
      }
    }
  }
  const session = {
    driver, team, upgrades, circuitLength, random, balance, programPaceMs, qualifying,
    duration: qualifying ? SPRINT_QUALIFYING_DURATION : PRACTICE_DURATION,
    elapsed: 0,
    lapElapsed: 0,
    lapProgress: 0,
    lapTimes: [],
    lapTyres: [],
    completedLaps: 0,
    outLap: qualifying,
    lapValid: true,
    invalidLaps: 0,
    speed: 1,
    tyre: setup.tyre,
    tyreWear: 0,
    tyreInventory: options.inventory || null,
    sessionName: options.sessionName,
    tyreSet: null,
    tyreSetId: null,
    punctureAt: null,
    tyrePunctured: false,
    terminated: false,
    fuel: setup.fuel,
    mode: "Balanced",
    pitState: "none",
    pitRemaining: 0,
    engine: options.engine || { distance: 0 },
    race: Boolean(options.race),
    endOnEngineFailure: Boolean(options.endOnEngineFailure),
    weatherState: options.weatherState || null, onEvent: options.onEvent || null,
    events: [],
    lapEvent: null,
    failure: null,
    engineWarningIssued: false,
    enginePerformanceLossIssued: false,
  };
  if (options.trackEvolution != null) session.trackEvolution = options.trackEvolution;
  if (session.tyreInventory) {
    const set = selectTyreSet(session.tyreInventory, setup.tyre, setup.tyreSetId);
    if (!set) throw new Error(`No usable ${setup.tyre} tyre set available`);
    mountTyreSet(session, set, session.sessionName);
  }
  startLap(session);
  return session;
}

export function setDriverMode(session, mode) {
  if (!Object.hasOwn(session.balance.modes, mode)) throw new Error(`Unknown driver mode: ${mode}`);
  const pace = session.balance.modes[mode].pace;
  session.lapTarget = Math.max(session.balance.lap.minimumLapMs, Math.round(session.lapTargetBeforeMode + pace));
  session.mode = mode;
}

export function callToPit(session) {
  if (session.pitState !== "none") return false;
  session.pitState = "called";
  return true;
}

export function cancelPitCall(session) {
  if (session.pitState !== "called") return false;
  session.pitState = "none";
  return true;
}

export function parkPracticeSession(session) {
  session.pitState = "stopped";
}

export function sendPracticeOut(session, setup) {
  if (!Object.hasOwn(session.balance.tyres, setup.tyre)) throw new Error(`Unknown tyre compound: ${setup.tyre}`);
  if (!Number.isFinite(setup.fuel) || setup.fuel < (session.qualifying ? .1 : 10) || setup.fuel > 100) {
    throw new Error(`Invalid starting fuel: ${setup.fuel}`);
  }
  if (session.pitState !== "stopped" || session.terminated) return false;
  if (session.tyreInventory) {
    const set = selectTyreSet(session.tyreInventory, setup.tyre, setup.tyreSetId);
    if (!set) {
      sessionEvent(session, `No usable ${setup.tyre} tyre set available`, session.elapsed);
      return false;
    }
    mountTyreSet(session, set, session.sessionName);
  } else {
    session.tyre = setup.tyre;
    session.tyreWear = 0;
  }
  session.fuel = setup.fuel;
  session.punctureAt = null;
  session.tyrePunctured = false;
  session.lapElapsed = 0;
  session.lapProgress = 0;
  session.outLap = session.qualifying;
  session.lapValid = true;
  session.pitState = "none";
  session.failure = null;
  startLap(session);
  return true;
}

export function serviceRacePit(session, tyre, tyreSetId) {
  if (!Object.hasOwn(session.balance.tyres, tyre)) throw new Error(`Unknown tyre compound: ${tyre}`);
  if (session.pitState !== "stopped") return false;
  if (session.tyreInventory) {
    const set = selectTyreSet(session.tyreInventory, tyre, tyreSetId);
    if (!set) return false;
    mountTyreSet(session, set, session.sessionName);
  } else {
    session.tyre = tyre;
    session.tyreWear = 0;
  }
  session.punctureAt = null;
  session.tyrePunctured = false;
  session.pitState = "none";
  startLap(session);
  return true;
}

function tyreWearPerLap(session) {
  const { tyres, modes, discoveries } = session.balance;
  const tyreLife = session.upgrades.filter((upgrade) => upgrade.id === "tyre-insight")
    .reduce((total, upgrade) => total + discoveries.tyreLifePerLevel * (upgrade.level || 1), 0);
  if (opportunityActive(session, "perfect-compound")) return 0;
  const opportunityMultiplier = opportunityActive(session, "tyre-nursing") ? session.balance.opportunity.tyreNursingWear : 1;
  return opportunityMultiplier * tyres[session.tyre].wear * modes[session.mode].wear / (1 + tyreLife);
}

export function timeToTyreEvent(session) {
  if (session.terminated || ["stopped", "entering"].includes(session.pitState)) return Infinity;
  if (session.tyreWear >= 100) return 0;
  const wearRate = tyreWearPerLap(session);
  if (wearRate <= 0) return Infinity;
  const { punctureRiskConditionPercent, punctureHazard } = session.balance.lap;
  const riskWindow = Math.max(0, Math.min(100, punctureRiskConditionPercent));
  const riskStart = 100 - riskWindow;
  if (session.punctureAt === null && session.tyreWear >= riskStart) {
    session.punctureAt = riskWindow && punctureHazard > 0
      ? riskStart + Math.max(1e-8, riskWindow * Math.sqrt(-Math.log(1 - session.random()) / punctureHazard))
      : Infinity;
  }
  const target = session.punctureAt === null ? riskStart : Math.min(100, session.punctureAt);
  return Math.max(0, (target - session.tyreWear) / wearRate * session.lapTarget);
}

export function advancePracticeSession(session, simulatedMilliseconds) {
  if (session.terminated) return;
  let remaining = Math.min(Math.max(0, simulatedMilliseconds), session.duration - session.elapsed);
  session.elapsed += remaining;
  while (remaining > 0 || ((session.tyreWear >= 100 || session.lapProgress >= 1)
    && !["stopped", "entering"].includes(session.pitState))) {
    if (session.pitState === "stopped") break;
    if (session.pitState === "entering") {
      const pitTime = Math.min(remaining, session.pitRemaining);
      session.pitRemaining -= pitTime;
      remaining -= pitTime;
      if (session.pitRemaining <= 0) session.pitState = "stopped";
      continue;
    }
    const untilLap = (1 - session.lapProgress) * session.lapTarget;
    const untilTyre = timeToTyreEvent(session);
    const time = Math.min(remaining, untilLap, untilTyre);
    const distance = time / session.lapTarget;
    const fuelUsed = fuelForLaps(session, distance);
    if (allocatedEngine(session.engine)) {
      advanceEngine(session.engine, Math.max(0, distance) * session.circuitLength,
        session.mode, session.weatherState?.moisture ?? 0, session.balance, engineWearMultiplier(session));
    } else session.engine.distance += Math.max(0, distance) * session.circuitLength;
    session.lapProgress = time >= untilLap ? 1 : session.lapProgress + distance;
    session.lapElapsed += time;
    const { lap, vehicleStats } = session.balance;
    session.tyreWear = Math.min(100, session.tyreWear + distance * tyreWearPerLap(session));
    if (session.tyreSet) {
      session.tyreSet.distanceKm += Math.max(0, distance) * session.circuitLength;
      session.tyreSet.condition = Math.max(0, 100 - session.tyreWear);
    }
    if (session.qualifying && fuelUsed > session.fuel + 1e-9) session.lapValid = false;
    session.fuel = Math.max(0, session.fuel - fuelUsed);
    remaining -= time;
    if (time >= untilTyre) {
      const riskStart = 100 - Math.max(0, Math.min(100, lap.punctureRiskConditionPercent));
      session.tyreWear = session.tyreWear >= 100 ? 100
        : session.punctureAt === null ? riskStart : Math.min(100, session.punctureAt);
      if (session.tyreSet) session.tyreSet.condition = Math.max(0, 100 - session.tyreWear);
      if (session.tyreWear >= 100) {
        session.failure = "Tyre Blowout";
        session.terminated = true;
        session.pitState = "stopped";
        sessionEvent(session, `Tyre Blowout — tyre condition reached 0%; ${session.race ? "car retired" : "session ended"}.`, session.elapsed - remaining);
        session.elapsed -= remaining;
        break;
      }
      if (session.punctureAt !== null) {
        session.tyrePunctured = true;
        if (session.tyreSet) session.tyreSet.condition = 0;
        session.pitState = "entering";
        const efficiency = session.upgrades.filter((upgrade) => upgrade.stat === "Pit Efficiency")
          .reduce((total, upgrade) => total + upgrade.amount, vehicleStats["Pit Efficiency"].base);
        session.pitRemaining = Math.max(lap.pitMinimumMs, lap.pitBaseMs - efficiency * vehicleStats["Pit Efficiency"].pitGainMs);
        sessionEvent(session, "Puncture — tyre damaged; returning to the pits.", session.elapsed - remaining);
        if (session.lapProgress < 1) continue;
      }
    }
    if (session.lapProgress < 1) {
      if (time >= untilTyre) continue;
      break;
    }
    session.completedLaps += 1;
    if (session.lapEvent) sessionEvent(session, session.lapEvent, session.elapsed - remaining);
    session.lapEvent = null;
    if (session.outLap) session.outLap = false;
    else if (session.lapValid) {
      session.lapTimes.push(Math.round(session.lapElapsed));
      session.lapTyres.push(session.tyre);
    } else session.invalidLaps += 1;
    session.lapValid = true;
    session.lapElapsed = 0;
    session.lapProgress = 0;
    const ratings = identityRatings(session.balance, session.driver, session.team);
    if (ratings) {
      const condition = engineCondition(session.engine, session.balance);
      const risk = engineFailureRisk(session.balance, session.driver, session.team, session.upgrades, session.engine);
      if (session.random() < risk) {
        const failures = ["Engine failure", "Gearbox failure", "Brake issue", "Hydraulic issue", "Mechanical issue"];
        session.failure = failures[Math.floor(session.random() * failures.length)];
        sessionEvent(session, session.failure, session.elapsed - remaining);
        if (!session.race) {
          if (session.endOnEngineFailure && session.failure === "Engine failure") {
            session.terminated = true;
            session.pitState = "stopped";
            session.elapsed -= remaining;
            break;
          }
          session.pitState = "entering";
          session.pitRemaining = session.balance.identity.interruptionMs;
        }
      } else if (!allocatedEngine(session.engine) && condition < 30 && session.completedLaps % 10 === 0) {
        sessionEvent(session, "Engine Concern", session.elapsed - remaining);
      }
    }
    if (allocatedEngine(session.engine)) {
      const condition = engineCondition(session.engine, session.balance);
      const config = session.balance.engineAllocation;
      if (!session.enginePerformanceLossIssued && condition <= config.performanceLossCondition) {
        session.enginePerformanceLossIssued = true;
        sessionEvent(session, "Engine performance loss", session.elapsed - remaining);
      }
      if (!session.engineWarningIssued && condition <= config.warningCondition) {
        session.engineWarningIssued = true;
        sessionEvent(session, "Engine Concern", session.elapsed - remaining);
      }
    }
    startLap(session);
    if (session.pitState === "called") {
      const efficiency = session.upgrades.filter((upgrade) => upgrade.stat === "Pit Efficiency")
        .reduce((total, upgrade) => total + upgrade.amount, vehicleStats["Pit Efficiency"].base);
      session.pitRemaining = Math.max(lap.pitMinimumMs, lap.pitBaseMs - efficiency * vehicleStats["Pit Efficiency"].pitGainMs);
      session.pitState = "entering";
    }
  }
}

export function formatSessionTime(milliseconds) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  return `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
}

export function formatLapTime(milliseconds) {
  if (milliseconds == null) return "—";
  const time = Math.round(milliseconds);
  return `${Math.floor(time / 60000)}:${String(Math.floor(time % 60000 / 1000)).padStart(2, "0")}.${String(time % 1000).padStart(3, "0")}`;
}
