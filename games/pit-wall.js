import { loadRoute, mountRouteDebug, validateRoute } from "./route-debug.js";
import { mountRouteMarkers } from "./route-marker.js";
import { DEFAULT_BALANCE, DISCOVERY_PACE_FIELDS, createBalance } from "./pit-wall-balance.js";
import { mountBalancePanel } from "./pit-wall-balance-panel.js";
import { createPracticeClassification, advancePracticeClassification, practiceClassification } from "./practice-classification.js";
import { createSprintRace, advanceSprintRace, retireRaceEntry, sprintClassification, SPRINT_POINTS, GRAND_PRIX_POINTS } from "./sprint-race.js";
import { advanceWeather, createSessionWeather, timeToWeatherStep, trackCondition, validSessionWeather, weatherEvent, weatherForecast, WEATHER_GENERATOR_VERSION } from "./pit-wall-weather.js";
import { RESULT_SCHEMA_VERSION, readCloudConfig, saveCloudConfig, submitResult, fetchTrackChallenge, fetchSessionChallenges, validCloudResult,
  queueResult, pendingResults, removeQueuedResult, fetchProfileStats, fetchCloudDiagnostics } from "./pit-wall-cloud.js";
import { DRY_TYRES, WET_TYRES, newTyreInventory, tyreAvailable, selectTyreSet, mountTyreSet, validTyreInventory } from "./pit-wall-tyres.js";
import { createEngineAllocation, validEngineAllocation, selectEngine, engineReliability, chooseAIEngine } from "./pit-wall-engines.js";
import { createTrackEvolution, validTrackEvolution, advanceTrackEvolution } from "./pit-wall-track-evolution.js";
import { OPPORTUNITY_CARDS, opportunityOffer, reputationForResult } from "./pit-wall-opportunity.js";
import {
  PRACTICE_DURATION, SPRINT_QUALIFYING_DURATION, MINIMUM_LAPS, createPracticeSession, advancePracticeSession, fuelPerLap,
  formatSessionTime, formatLapTime, setDriverMode, callToPit, cancelPitCall, parkPracticeSession, sendPracticeOut, engineCondition, engineFailureRisk, updateLapTarget,
} from "./practice-session.js";

/**
 * Pit Wall - A roguelike race engineering simulator
 * Phase 5: Season Progression
 */

const DRIVERS = [
  { name: "Aria Vale", colour: "#f4a8ba", strengths: ["Qualifying pace", "Technical feedback"], weakness: "Tyre management" },
  { name: "Marcus Bell", colour: "#f2ae72", strengths: ["Racecraft", "Wet conditions"], weakness: "Qualifying pace" },
  { name: "Sofia Moretti", colour: "#c5a6f2", strengths: ["Consistency", "Tyre management"], weakness: "Aggressive overtakes" },
  { name: "Kai Nakamura", colour: "#6bd4ec", strengths: ["Quick starts", "Adaptability"], weakness: "Technical feedback" },
  { name: "Amara Okafor", colour: "#f1d177", strengths: ["Braking", "Racecraft"], weakness: "Wet conditions" },
  { name: "Leo Andersson", colour: "#a9c8f5", strengths: ["Technical feedback", "Consistency"], weakness: "Quick starts" },
  { name: "Maya Rios", colour: "#78dfb9", strengths: ["Wet conditions", "Adaptability"], weakness: "Tyre management" },
  { name: "Theo Laurent", colour: "#ef8b89", strengths: ["Qualifying pace", "Braking"], weakness: "Consistency" },
  { name: "Nina Petrov", colour: "#e8a4ed", strengths: ["Tyre management", "Quick starts"], weakness: "Qualifying pace" },
  { name: "Elias Mercer", colour: "#b8dc87", strengths: ["Aggressive overtakes", "Technical feedback"], weakness: "Braking" },
];

const TEAMS = [
  { name: "Apex Dynamics", bonus: "Qualifying pace", weakness: "Tyre wear", description: "Built for one-lap speed.", colour: "#b33535" },
  { name: "Nova Racing", bonus: "Race strategy", weakness: "Slow starts", description: "A team with a tactical edge.", colour: "#285ca7" },
  { name: "Orion Motorsport", bonus: "Consistency", weakness: "Qualifying pace", description: "Reliable through every stint.", colour: "#287361" },
  { name: "Blackline GP", bonus: "Wet conditions", weakness: "Tyre wear", description: "At home in changing weather.", colour: "#484c58" },
  { name: "Titan Velocity", bonus: "Straight-line speed", weakness: "Cornering", description: "Power is their calling card.", colour: "#9b571d" },
];

const SPRINT_SESSIONS = ["Practice 1", "Sprint Qualifying", "Sprint Race", "Qualifying", "Grand Prix"];
const STANDARD_SESSIONS = ["Practice 1", "Practice 2", "Practice 3", "Qualifying", "Grand Prix"];
const SESSION_SHORT_LABELS = { "Practice 1": "P1", "Practice 2": "P2", "Practice 3": "P3",
  "Sprint Qualifying": "Sprnt Qlfy", "Sprint Race": "Sprnt Race", "Qualifying": "Qlfy", "Grand Prix": "GP Race" };
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEATHER_ICONS = { Sunny: "☀", Cloudy: "☁", Drizzle: "🌦", Rain: "🌧", "Heavy Rain": "⛈" };

function weekendWeatherEvent(weekend) {
  const months = weekend.dates.match(new RegExp(MONTHS.join("|"), "g"));
  const year = weekend.dates.match(/\b\d{4}\b/);
  if (!months?.length || !year) throw new Error(`Missing race date for ${weekend.id}`);
  return weatherEvent(weekend.id, Number(year[0]), MONTHS.indexOf(months[months.length - 1]) + 1);
}

const WEEKENDS = [
  {
    id: "bahrain", name: "Bahrain", country: "Bahrain", track: "Bahrain International Circuit", dates: "12-14 March 2027", sprint: true,
    weather: "Sunny", weatherIcon: "&#9728;", forecast: "Stable",
    circuitLength: "5.412 km", laps: 57, image: new URL("../assets/Bahrain_Circuit_Trimmed.png", import.meta.url).href, mappedRoute: true,
  },
  {
    id: "saudi-arabia", name: "Saudi Arabia", title: "Saudi Arabian Grand Prix", country: "Saudi Arabia",
    track: "Jeddah Corniche Circuit", dates: "19-21 March 2027",
    weather: "Hot Conditions", weatherIcon: "&#9728;", forecast: "Stable",
    circuitLength: "6.174 km", laps: 50, image: new URL("../assets/Saudi_Arabia_Circuit_Trimmed.png", import.meta.url).href, routeId: "saudi", mappedRoute: true,
  },
  {
    id: "australia", name: "Australia", title: "Australian Grand Prix", country: "Australia",
    track: "Albert Park Grand Prix Circuit", dates: "2-4 April 2027", sprint: true,
    weather: "Sunny", weatherIcon: "&#9728;", forecast: "Stable", trackCondition: "Green",
    circuitLength: "5.278 km", laps: 58, image: new URL("../assets/Australia_Circuit_Trimmed.png", import.meta.url).href, mappedRoute: true,
  },
  {
    id: "japan", name: "Japan", title: "Japanese Grand Prix", country: "Japan",
    track: "Suzuka Circuit", dates: "9-11 April 2027", sprint: true,
    weather: "Sunny", weatherIcon: "&#9728;", forecast: "Stable", trackCondition: "Green",
    circuitLength: "5.807 km", laps: 53, image: new URL("../assets/Japan_Circuit_Trimmed.png", import.meta.url).href, mappedRoute: true,
  },
  {
    id: "china", name: "China", title: "Chinese Grand Prix", country: "China",
    track: "Shanghai International Circuit", dates: "16-18 April 2027",
    weather: "Sunny", weatherIcon: "&#9728;", forecast: "Stable", trackCondition: "Green",
    circuitLength: "5.451 km", laps: 56, image: new URL("../assets/China_Circuit_Trimmed.png", import.meta.url).href, mappedRoute: true,
  },
  {
    id: "miami", name: "Miami", title: "Miami Grand Prix", country: "United States",
    track: "Miami International Autodrome", dates: "30 April-2 May 2027",
    weather: "Sunny", weatherIcon: "&#9728;", forecast: "Stable", trackCondition: "Green",
    circuitLength: "5.412 km", laps: 57, image: new URL("../assets/Miami_Circuit_Trimmed.png", import.meta.url).href, mappedRoute: true,
  },
  {
    id: "canada", name: "Canada", title: "Canadian Grand Prix", country: "Canada",
    track: "Circuit Gilles Villeneuve", dates: "21-23 May 2027", sprint: true,
    weather: "Sunny", weatherIcon: "&#9728;", forecast: "Stable", trackCondition: "Green",
    circuitLength: "4.361 km", laps: 70, image: new URL("../assets/Canada_Circuit_Trimmed.png", import.meta.url).href, mappedRoute: true,
  },
  {
    id: "monaco", name: "Monaco", country: "Monaco",
    track: "Circuit de Monaco", dates: "4-6 June 2027", sprint: true,
    weather: "Sunny", weatherIcon: "&#9728;", forecast: "Stable", trackCondition: "Green",
    circuitLength: "3.337 km", laps: 78, image: new URL("../assets/Monaco_Circuit_Trimmed.png", import.meta.url).href, mappedRoute: true,
  },
  {
    id: "portugal", name: "Portugal", title: "Portuguese Grand Prix", country: "Portugal",
    track: "Algarve International Circuit", dates: "18-20 June 2027",
    weather: "Sunny", weatherIcon: "&#9728;", forecast: "Stable", trackCondition: "Green",
    circuitLength: "4.653 km", laps: 66, image: new URL("../assets/Portuguese_Circuit_Trimmed.png", import.meta.url).href, mappedRoute: true,
  },
  {
    id: "great-britain", name: "Great Britain", title: "British Grand Prix", country: "United Kingdom",
    track: "Silverstone Circuit", dates: "2-4 July 2027", sprint: true,
    weather: "Sunny", weatherIcon: "&#9728;", forecast: "Stable", trackCondition: "Green",
    circuitLength: "5.891 km", laps: 52, image: new URL("../assets/Great_Britain_Circuit_Trimmed.png", import.meta.url).href,
    routeId: "greatbritain", mappedRoute: true,
  },
  {
    id: "austria", name: "Austria", title: "Austrian Grand Prix", country: "Austria",
    track: "Red Bull Ring", dates: "9-11 July 2027",
    weather: "Sunny", weatherIcon: "&#9728;", forecast: "Stable", trackCondition: "Green",
    circuitLength: "4.326 km", laps: 71, image: new URL("../assets/Austria_Circuit_Trimmed.png", import.meta.url).href, mappedRoute: true,
  },
  {
    id: "belgium", name: "Belgium", title: "Belgian Grand Prix", country: "Belgium",
    track: "Circuit de Spa-Francorchamps", dates: "23-25 July 2027",
    weather: "Sunny", weatherIcon: "&#9728;", forecast: "Stable", trackCondition: "Green",
    circuitLength: "7.004 km", laps: 44, image: new URL("../assets/Belgian_Circuit_Trimmed.png", import.meta.url).href, mappedRoute: true,
  },
  {
    id: "hungary", name: "Hungary", title: "Hungarian Grand Prix", country: "Hungary",
    track: "Hungaroring", dates: "30 July-1 August 2027",
    weather: "Sunny", weatherIcon: "&#9728;", forecast: "Stable", trackCondition: "Green",
    circuitLength: "4.381 km", laps: 70, image: new URL("../assets/Hungary_Circuit_Trimmed.png", import.meta.url).href, mappedRoute: true,
  },
  {
    id: "italy", name: "Italy", title: "Italian Grand Prix", country: "Italy",
    track: "Monza Circuit", dates: "3-5 September 2027", sprint: true,
    weather: "Sunny", weatherIcon: "&#9728;", forecast: "Stable", trackCondition: "Green",
    circuitLength: "5.793 km", laps: 53, image: new URL("../assets/Italy_Circuit_Trimmed.png", import.meta.url).href, mappedRoute: true,
  },
  {
    id: "spain", name: "Spain", title: "Madrid Grand Prix", country: "Spain",
    track: "Madring", dates: "10-12 September 2027",
    weather: "Sunny", weatherIcon: "&#9728;", forecast: "Stable", trackCondition: "Green",
    circuitLength: "5.414 km", laps: 57, image: new URL("../assets/Madrid_Circuit_Trimmed.png", import.meta.url).href,
    routeId: "madrid", mappedRoute: true,
  },
  {
    id: "azerbaijan", name: "Azerbaijan", country: "Azerbaijan",
    track: "Baku City Circuit", dates: "24-26 September 2027",
    weather: "Sunny", weatherIcon: "&#9728;", forecast: "Stable", trackCondition: "Green",
    circuitLength: "6.003 km", laps: 51, image: new URL("../assets/Azerbaijan_Circuit_Trimmed.png", import.meta.url).href, mappedRoute: true,
  },
  {
    id: "turkiye", name: "Türkiye", title: "Turkish Grand Prix", country: "Türkiye",
    track: "Istanbul Park", dates: "1-3 October 2027",
    weather: "Sunny", weatherIcon: "&#9728;", forecast: "Stable", trackCondition: "Green",
    circuitLength: "5.338 km", laps: 58, image: new URL("../assets/Turkey_Circuit_Trimmed.png", import.meta.url).href,
    routeId: "turkey", mappedRoute: true,
  },
  {
    id: "singapore", name: "Singapore", country: "Singapore",
    track: "Marina Bay Street Circuit", dates: "8-10 October 2027",
    weather: "Sunny", weatherIcon: "&#9728;", forecast: "Stable", trackCondition: "Green",
    circuitLength: "4.927 km", laps: 62, image: new URL("../assets/Singapore_Circuit_Trimmed.png", import.meta.url).href, mappedRoute: true,
  },
  {
    id: "united-states", name: "United States", country: "United States",
    track: "Circuit of the Americas", dates: "22-24 October 2027",
    weather: "Sunny", weatherIcon: "&#9728;", forecast: "Stable", trackCondition: "Green",
    circuitLength: "5.513 km", laps: 56, image: new URL("../assets/USA_Circuit_Trimmed.png", import.meta.url).href,
    routeId: "usa", mappedRoute: true,
  },
  {
    id: "mexico", name: "Mexico", title: "Mexico Grand Prix", country: "Mexico",
    track: "Autódromo Hermanos Rodríguez", dates: "29-31 October 2027",
    weather: "Sunny", weatherIcon: "&#9728;", forecast: "Stable", trackCondition: "Green",
    circuitLength: "4.304 km", laps: 71, image: new URL("../assets/Mexico_Circuit_Trimmed.png", import.meta.url).href, mappedRoute: true,
  },
  {
    id: "brazil", name: "Brazil", title: "São Paulo Grand Prix", country: "Brazil",
    track: "Interlagos", dates: "5-7 November 2027", sprint: true,
    weather: "Sunny", weatherIcon: "&#9728;", forecast: "Stable", trackCondition: "Green",
    circuitLength: "4.309 km", laps: 71, image: new URL("../assets/Brazil_Circuit_Trimmed.png", import.meta.url).href, mappedRoute: true,
  },
  {
    id: "las-vegas", name: "Las Vegas", title: "Las Vegas Grand Prix", country: "United States",
    track: "Las Vegas Strip Circuit", dates: "18-20 November 2027", sprint: true,
    weather: "Sunny", weatherIcon: "&#9728;", forecast: "Stable", trackCondition: "Green",
    circuitLength: "6.201 km", laps: 50, image: new URL("../assets/Las_Vegas_Circuit_Trimmed.png", import.meta.url).href,
    routeId: "lasvegas", mappedRoute: true,
  },
  {
    id: "qatar", name: "Qatar", title: "Qatar Grand Prix", country: "Qatar",
    track: "Lusail International Circuit", dates: "3-5 December 2027", sprint: true,
    weather: "Sunny", weatherIcon: "&#9728;", forecast: "Stable", trackCondition: "Green",
    circuitLength: "5.419 km", laps: 57, image: new URL("../assets/Qatar_Circuit_Trimmed.png", import.meta.url).href, mappedRoute: true,
  },
  {
    id: "abu-dhabi", name: "Abu Dhabi", title: "Abu Dhabi Grand Prix", country: "United Arab Emirates",
    track: "Yas Marina Circuit", dates: "10-12 December 2027", sprint: true,
    weather: "Sunny", weatherIcon: "&#9728;", forecast: "Stable", trackCondition: "Green",
    circuitLength: "5.281 km", laps: 58, image: new URL("../assets/Abu_Dhabi_Circuit_Trimmed.png", import.meta.url).href,
    routeId: "abudhabi", mappedRoute: true,
  },
].map((weekend, index) => ({
  ...weekend,
  round: index + 1,
  title: weekend.title || `${weekend.name} Grand Prix`,
  format: weekend.sprint ? "Sprint Weekend" : "Standard Weekend",
  sessions: weekend.sprint ? SPRINT_SESSIONS : STANDARD_SESSIONS,
  weatherEvent: weekendWeatherEvent(weekend),
}));

const TRACK_CODES = ["BAH", "SAU", "AUS", "JAP", "CHN", "MIA", "CAN", "MON", "POR", "GBR", "AUT", "BEL",
  "HUN", "ITA", "ESP", "AZE", "TUR", "SGP", "USA", "MEX", "BRA", "LVS", "QAT", "ABU"];

function weekendInYear(weekend, year) {
  if (year === 2027) return weekend;
  const updated = { ...weekend, dates: weekend.dates.replace(/\b2027$/, String(year)) };
  updated.weatherEvent = weekendWeatherEvent(updated);
  return updated;
}

const DISCOVERIES = [
  { id: "wind-tunnel", name: "Wind Tunnel Upgrade", description: "Refine the car's aerodynamics.", stat: "Aero", rarity: "blue", category: "permanent", stackable: true },
  { id: "brake-cooling", name: "Brake Cooling", description: "Keep critical components cooler.", stat: "Reliability", rarity: "blue", category: "permanent", stackable: true },
  { id: "battery-optimisation", name: "Battery Optimisation", description: "Recover more energy each lap.", stat: "Energy Recovery", rarity: "blue", category: "permanent", stackable: true },
  { id: "suspension-development", name: "Suspension Development", description: "Improve the car's balance.", stat: "Handling", rarity: "blue", category: "permanent", stackable: true },
  { id: "pit-crew-training", name: "Pit Crew Training", description: "Sharpen the team's pit stops.", stat: "Pit Efficiency", rarity: "blue", category: "permanent", stackable: true },
  { id: "tyre-insight", name: "Tyre Insight", description: "Make the tyres last longer.", effect: "+10% Tyre Life", rarity: "green", category: "weekend", stackable: true },
  { id: "track-evolution", name: "Track Evolution Notes", description: "Adapt to the changing circuit.", rarity: "green", category: "weekend", stackable: true },
  { id: "braking-reference", name: "Braking Reference Data", description: "Find better braking points.", rarity: "green", category: "weekend", stackable: true },
  { id: "fuel-mapping", name: "Fuel Mapping Discovery", description: "Use fuel more efficiently.", effect: "+15% Fuel Efficiency", rarity: "green", category: "weekend", stackable: true },
  { id: "overtaking-analysis", name: "Overtaking Analysis", description: "Turn passing analysis into a pace gain.", rarity: "green", category: "weekend", stackable: true },
  { id: "aero-breakthrough", name: "Aero Breakthrough", description: "Unlock a major aerodynamic advance.", stat: "Aero", rarity: "purple", category: "permanent" },
  { id: "durability-breakthrough", name: "Durability Breakthrough", description: "Make a major reliability advance.", stat: "Reliability", rarity: "purple", category: "permanent" },
  { id: "handling-breakthrough", name: "Handling Breakthrough", description: "Transform the car's handling.", stat: "Handling", rarity: "purple", category: "permanent" },
  { id: "research-charter", name: "Research Charter", description: "Expand future discovery choices.", effect: "+1 full reroll per future session", rarity: "gold", category: "permanent" },
  { id: "design-review", name: "Design Review", description: "Refine future discovery offers.", effect: "+1 single-card reroll per future session", rarity: "gold", category: "permanent" },
  { id: "legacy-lab", name: "Legacy Lab", description: "Amplify all common upgrades.", effect: "Blue upgrades gain +1x effect", rarity: "gold", category: "permanent" },
];
for (const item of DISCOVERIES.filter((discovery) => Object.hasOwn(DISCOVERY_PACE_FIELDS, discovery.id))) {
  if (!Number.isFinite(DEFAULT_BALANCE.discoveries[DISCOVERY_PACE_FIELDS[item.id]])) {
    throw new Error(`Unregistered discovery pace: ${item.id}`);
  }
  Object.defineProperty(item, "effect", {
    enumerable: true,
    get: () => `-${DEFAULT_BALANCE.discoveries[DISCOVERY_PACE_FIELDS[item.id]]} ms / lap`,
  });
}
for (const item of DISCOVERIES.filter((discovery) => discovery.stat)) {
  if (!Object.hasOwn(DEFAULT_BALANCE.discoveries.statPoints, item.id)) {
    throw new Error(`Unregistered balance upgrade: ${item.id}`);
  }
  Object.defineProperties(item, {
    amount: { enumerable: true, get: () => DEFAULT_BALANCE.discoveries.statPoints[item.id] },
    effect: { enumerable: true, get: () => `+${DEFAULT_BALANCE.discoveries.statPoints[item.id]} ${item.stat}` },
  });
}

const SESSION_DURATION = 5000;
function eligibleDiscoveries(postGrandPrix, exclude, owned, uniqueRewards, category = null) {
  return DISCOVERIES.filter((item) => {
    if ((category && item.category !== category) || (postGrandPrix && item.category === "weekend")
      || exclude.some((other) => other.id === item.id)) return false;
    const existing = owned.find((other) => other.id === item.id);
    if (!item.stackable && (existing || uniqueRewards.has(item.id))) return false;
    return item.maxLevel == null || (existing ? existing.level : 0) < item.maxLevel;
  });
}

function drawDiscovery(postGrandPrix, exclude = [], owned = [], uniqueRewards = new Set(), balance = DEFAULT_BALANCE, category = null) {
  const eligible = eligibleDiscoveries(postGrandPrix, exclude, owned, uniqueRewards, category);
  const weights = Object.entries(postGrandPrix ? balance.rewardWeights.afterGrandPrix : balance.rewardWeights.beforeGrandPrix);
  const available = weights.filter(([rarity, weight]) => weight > 0 && eligible.some((item) => item.rarity === rarity));
  const total = available.reduce((sum, [, weight]) => sum + weight, 0);
  if (!total) throw new Error("No eligible discoveries available");
  let roll = Math.random() * total;
  const [rarity] = available.find(([, weight]) => {
    roll -= weight;
    return roll < 0;
  });
  const candidates = eligible.filter((item) => item.rarity === rarity);
  return candidates[Math.floor(Math.random() * candidates.length)];
}

function discoveryOffer(postGrandPrix, owned, uniqueRewards, balance = DEFAULT_BALANCE, category = null) {
  const options = [];
  const weights = postGrandPrix ? balance.rewardWeights.afterGrandPrix : balance.rewardWeights.beforeGrandPrix;
  while (options.length < 3 && eligibleDiscoveries(postGrandPrix, options, owned, uniqueRewards, category)
    .some((item) => weights[item.rarity] > 0)) {
    options.push(drawDiscovery(postGrandPrix, options, owned, uniqueRewards, balance, category));
  }
  return options;
}

function rarityLabel(rarity) {
  return {
    green: "Green · Weekend Only",
    blue: "Blue · Permanent",
    purple: "Purple · Rare · Permanent",
    gold: "Gold · Legendary · Permanent",
  }[rarity];
}

function discoveryType(rarity) {
  return {
    green: "Weekend Discovery",
    blue: "Permanent Upgrade",
    purple: "Rare Breakthrough",
    gold: "Legendary Discovery",
  }[rarity];
}

const TIMING_PLACEHOLDER = `
  <div class="pit-wall-placeholder-block">
    <p class="pit-wall-placeholder-label">Timing Panel</p>
    <p class="pit-wall-placeholder-info">Live race data and statistics will appear here</p>
  </div>
`;

function shortlist(pool) {
  const shuffled = [...pool];
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled.slice(0, 3);
}

function portrait(driver) {
  return `<span class="pit-wall-driver-portrait" style="--identity-colour:${driver.colour}" aria-hidden="true">${driverInitials(driver)}</span>`;
}

function driverInitials(driver) {
  return driver.name.split(" ").map((part) => part[0]).join("");
}

function driverCode(driver) {
  return driver.name.split(" ").at(-1).slice(0, 3).toUpperCase();
}

function identitySwatch(colour) {
  return `<span class="pit-wall-identity-swatch" style="background-color:${colour}" aria-hidden="true"></span>`;
}

function markerStyle(entry) {
  return `background-color:${entry.team.colour};--identity-colour:${entry.driver.colour}`;
}

function draftAttributes(ratings) {
  return `<span class="pit-wall-draft-attributes" aria-label="Attributes">${Object.entries(ratings).map(([name, value]) =>
    `<span class="pit-wall-draft-attribute"><span>${name}</span> <b>${value}</b></span>`).join("")}</span>`;
}

function classificationRows(entries) {
  const gap = (entry, reference) => entry.bestLap === null || !reference || entry === reference
    ? "—" : `+${((entry.bestLap - reference.bestLap) / 1000).toFixed(3)}s`;
  return entries.map((entry, index) => `
    <li class="pit-wall-classification-row${entry.player ? " is-player" : ""}" role="row" tabindex="0" data-inspect-driver="${entry.driver.name}" aria-label="Inspect ${entry.driver.name}">
      <span class="pit-wall-classification-position" role="cell">${entry.bestLap === null ? "–" : `P${index + 1}`}</span>
      <span class="pit-wall-classification-marker${entry.inPit ? " is-in-pit" : ""}" role="cell" style="${markerStyle(entry)}" aria-label="${entry.driver.name}, ${entry.team.name}${entry.inPit ? ", in pit" : ""}"${entry.inPit ? ' title="In pit"' : ""}></span>
      <strong class="pit-wall-classification-driver" role="cell" title="${entry.driver.name}">${driverCode(entry.driver)}</strong>
      <span class="pit-wall-classification-team" role="cell">${entry.team.name}</span>
      <span class="pit-wall-classification-tyre" role="cell">${tyreLabel(entry.currentTyre)}</span>
      <span class="pit-wall-classification-best${index === 0 && entry.bestLap !== null ? " is-fastest" : ""}" role="cell"${index === 0 && entry.bestLap !== null ? ` aria-label="Fastest lap of the session, ${formatLapTime(entry.bestLap)}"` : ""}>${formatLapTime(entry.bestLap)}</span>
      <span class="pit-wall-classification-gap" role="cell">${gap(entry, entries[index - 1])}</span>
      <span class="pit-wall-classification-gap" role="cell">${gap(entry, entries[0])}</span>
    </li>`).join("");
}

function tyreLabel(tyre) {
  return tyre ? `<span class="pit-wall-tyre-label" data-tyre="${tyre}">${tyre}</span>` : '<span class="pit-wall-tyre-unknown" aria-label="Tyre not yet known">—</span>';
}

function raceGap(entry, leader) {
  if (entry.retired) return "DNF";
  if (entry === leader) return "—";
  const distance = leader.session.completedLaps + leader.session.lapProgress
    - entry.session.completedLaps - entry.session.lapProgress;
  const lapped = Math.floor(Math.max(0, distance));
  if (lapped) return `+${lapped}L`;
  const gap = leader.finishedAt !== null && entry.finishedAt !== null
    ? (entry.finishedAt - leader.finishedAt) / 1000 : distance * entry.session.lapTarget / 1000;
  return `+${Math.max(0, gap).toFixed(3)}s`;
}

function fastestRaceEntry(entries) {
  return entries.reduce((best, entry) =>
    !entry.disqualified && entry.bestLap !== null && (!best || entry.bestLap < best.bestLap) ? entry : best, null);
}

function raceRows(entries) {
  const fastest = fastestRaceEntry(entries);
  return entries.map((entry, index) => `
    <li class="pit-wall-classification-row${entry.player ? " is-player" : ""}" data-race-driver="${entry.driver.name}" data-inspect-driver="${entry.driver.name}" tabindex="0" aria-label="Inspect ${entry.driver.name}" role="row">
      <span class="pit-wall-classification-position" role="cell">P${index + 1}</span>
      <span class="pit-wall-classification-marker" role="cell" style="${markerStyle(entry)}" aria-label="${entry.driver.name}, ${entry.team.name}"></span>
      <strong class="pit-wall-classification-driver" role="cell" title="${entry.driver.name}">${driverCode(entry.driver)}</strong>
      <span class="pit-wall-classification-team" role="cell">${entry.team.name}</span>
      <span class="pit-wall-classification-tyre" data-race-tyre role="cell">${tyreLabel(entry.session.tyre)}</span>
      <span class="pit-wall-classification-best${entry === fastest ? " is-fastest" : ""}" data-race-best role="cell"${entry === fastest ? ` aria-label="Fastest lap of the session, ${formatLapTime(entry.bestLap)}"` : ""}>${formatLapTime(entry.bestLap)}</span>
      <span class="pit-wall-classification-gap" data-race-ahead role="cell">${raceGap(entry, entries[Math.max(0, index - 1)])}</span>
      <span class="pit-wall-classification-gap" data-race-gap role="cell">${raceGap(entry, entries[0])}</span>
    </li>`).join("");
}

function formatRaceTime(milliseconds) {
  if (milliseconds == null) return "—";
  const time = Math.round(milliseconds);
  const hours = Math.floor(time / 3600000);
  return `${hours}:${String(Math.floor(time % 3600000 / 60000)).padStart(2, "0")}:${String(Math.floor(time % 60000 / 1000)).padStart(2, "0")}.${String(time % 1000).padStart(3, "0")}`;
}

function finalRaceTable(race) {
  const entries = sprintClassification(race);
  const fastest = fastestRaceEntry(entries);
  const player = entries.find((entry) => entry.player);
  return `<section class="pit-wall-final-classification" aria-label="Final Classification">
    <h4>Final Classification</h4>
    ${player ? `<p class="pit-wall-result-points">Your points: ${player.points}</p>` : ""}
    <table><thead><tr><th scope="col">Pos</th><th scope="col">Driver / Team / Tyre</th><th scope="col">Best</th><th scope="col">Pts</th></tr></thead>
      <tbody>${entries.map((entry, index) => `<tr data-inspect-driver="${entry.driver.name}" tabindex="0" aria-label="Inspect ${entry.driver.name}"${entry.player ? ' class="is-player"' : ""}>
        <td>P${index + 1}${entry.disqualified ? " DSQ" : entry.retired ? " DNF" : ""}</td><td><span class="pit-wall-classification-marker" style="${markerStyle(entry)}" aria-hidden="true"></span> <span class="pit-wall-result-person"><strong>${entry.driver.name}</strong><span>${entry.team.name} ${tyreLabel(entry.session.tyre)}</span></span></td>
        <td${entry === fastest ? ' class="is-fastest" aria-label="Fastest lap of the race"' : ""}>${formatLapTime(entry.bestLap)}</td><td>${entry.points}</td>
      </tr>`).join("")}</tbody></table>
  </section>`;
}

function championshipTable(championship) {
  const entries = [...championship].sort((a, b) => b.points - a.points || a.order - b.order);
  const constructors = constructorStandings(championship);
  return `<section class="pit-wall-standings" aria-label="Championship Standings" tabindex="0">
    <h4>Championship Standings</h4>
    ${entries.length ? `<div class="pit-wall-standings-tables"><table aria-label="Drivers Championship"><thead><tr><th scope="col">Pos</th><th scope="col">Driver / Team</th><th scope="col">Pts</th></tr></thead>
      <tbody>${entries.map((entry, index) => `<tr${entry.player ? ' class="is-player"' : ""}>
        <td>P${index + 1}</td><td><span class="pit-wall-classification-marker" style="${markerStyle(entry)}" aria-hidden="true"></span> <span class="pit-wall-result-person"><strong>${entry.driver.name}</strong><span>${entry.team.name}</span></span></td><td>${entry.points}</td>
      </tr>`).join("")}</tbody></table><table aria-label="Constructors Championship"><thead><tr><th scope="col">Pos</th><th scope="col">Team</th><th scope="col">Pts</th></tr></thead>
      <tbody>${constructors.map((entry, index) => `<tr${entry.player ? ' class="is-player"' : ""}>
        <td>P${index + 1}</td><td>${identitySwatch(entry.team.colour)}${entry.team.name}</td><td>${entry.points}</td>
      </tr>`).join("")}</tbody></table></div>` : '<p>No championship results yet.</p>'}
  </section>`;
}

function constructorStandings(championship) {
  const teams = new Map();
  for (const entry of championship) {
    const standing = teams.get(entry.team.name) || { team: entry.team, points: 0, order: entry.order, player: false };
    standing.points += entry.points;
    standing.order = Math.min(standing.order, entry.order);
    standing.player ||= entry.player;
    teams.set(entry.team.name, standing);
  }
  return [...teams.values()].sort((a, b) => b.points - a.points || a.order - b.order);
}

function driverDetails(driver) {
  return `
    <span class="pit-wall-driver-traits-label">Strengths</span>
    <span class="pit-wall-driver-traits">${driver.strengths.join(" &bull; ")}</span>
    <span class="pit-wall-driver-traits-label">Weakness</span>
    <span class="pit-wall-driver-traits">${driver.weakness}</span>
  `;
}

function teamDetails(team, includeDescription = false) {
  return `
    <span class="pit-wall-driver-traits-label">Team Bonus</span>
    <span class="pit-wall-driver-traits">+ ${team.bonus}</span>
    <span class="pit-wall-driver-traits-label">Team Weakness</span>
    <span class="pit-wall-driver-traits">${team.weakness}</span>
    ${includeDescription ? `
      <span class="pit-wall-driver-traits-label">Description</span>
      <span class="pit-wall-driver-traits">${team.description}</span>
    ` : ""}
  `;
}

const CAREER_SAVE_KEY = "pit-wall-career-v1";
const PLAYER_PROFILE_KEY = "pit-wall-player-profile-v1";
const SAVE_VERSION = 1;
const PRODUCT_VERSION = "0.18.0";
const BALANCE_VERSION = 5;
const TRACK_PACK_VERSION = 1;
const DEFAULT_NATIONALITY = "GB";
const COUNTRY_CODES = `AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ
  CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY
  HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ
  NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ
  TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW`.trim().split(/\s+/);
const countryNames = new Intl.DisplayNames(["en"], { type: "region" });
const NATIONALITIES = COUNTRY_CODES.map((code) => ({
  code, name: countryNames.of(code),
  flag: String.fromCodePoint(...[...code].map((letter) => letter.charCodeAt(0) + 127397)),
})).sort((a, b) => a.name.localeCompare(b.name));

function nationalityOptions() {
  return NATIONALITIES.map(({ code, name, flag }) => `<option value="${code}">${flag} ${name}</option>`).join("");
}

const CAREER_STAT_LABELS = {
  seasonsCompleted: "Seasons Completed", raceStarts: "Race Starts", sprintStarts: "Sprint Starts",
  raceWins: "Race Wins", sprintWins: "Sprint Wins", polePositions: "Pole Positions", podiums: "Podiums",
  fastestLaps: "Fastest Laps", pointsScored: "Points Scored", championshipsWon: "Championships Won",
  constructorsChampionshipsWon: "Constructors Championships Won", bestFinish: "Career Best Finish",
  bestChampionshipPosition: "Career Best Championship Position",
};

function careerStatistics(profile) {
  const baseline = profile.careerStatisticsBaseline || profile.careerStatistics;
  const stats = { ...baseline };
  for (const key of Object.keys(CAREER_STAT_LABELS)) {
    if (!Number.isFinite(stats[key])) stats[key] = key.startsWith("best") ? null : 0;
  }
  for (const season of profile.careerSeasons || []) {
    for (const event of Object.values(season.events)) {
      if (event.type === "qualifying") {
        if (event.pole) stats.polePositions += 1;
        continue;
      }
      if (event.type === "race") stats.raceStarts += 1;
      else stats.sprintStarts += 1;
      if (!event.retired && event.position === 1) stats[event.type === "race" ? "raceWins" : "sprintWins"] += 1;
      if (event.type === "race" && !event.retired && event.position != null && event.position <= 3) stats.podiums += 1;
      if (event.fastest) stats.fastestLaps += 1;
      stats.pointsScored += event.points || 0;
      if (!event.retired && event.position != null) {
        stats.bestFinish = stats.bestFinish === null ? event.position : Math.min(stats.bestFinish, event.position);
      }
    }
    if (season.summary) {
      stats.seasonsCompleted += 1;
      if (season.summary.driverPosition === 1) stats.championshipsWon += 1;
      if (season.summary.constructorPosition === 1) stats.constructorsChampionshipsWon += 1;
      if (season.summary.driverPosition != null) {
        stats.bestChampionshipPosition = stats.bestChampionshipPosition === null ? season.summary.driverPosition
          : Math.min(stats.bestChampionshipPosition, season.summary.driverPosition);
      }
    }
  }
  return stats;
}

function challengeRecords(profile) {
  const tracks = Object.fromEntries(WEEKENDS.map((weekend) => [weekend.id, { lap: null, raceTime: null, points: null }]));
  const seasons = profile?.careerSeasons || [];
  const completed = seasons.filter((season) => season.summary);
  let bestSeasonTime = null;
  for (const season of seasons) {
    let seasonTime = 0;
    let seasonRaces = 0;
    for (const weekend of WEEKENDS) {
      const record = season.trackPerformance?.[weekend.id];
      const track = tracks[weekend.id];
      for (const lap of Object.values(record?.laps || {})) {
        track.lap = track.lap === null ? lap.time : Math.min(track.lap, lap.time);
      }
      if (record?.grandPrixTime != null) {
        track.raceTime = track.raceTime === null ? record.grandPrixTime : Math.min(track.raceTime, record.grandPrixTime);
        seasonTime += record.grandPrixTime;
        seasonRaces += 1;
      }
      const races = ["Sprint Race", "Grand Prix"].map((session) => season.events[`${weekend.id}:${session}`])
        .filter((event) => event?.position != null);
      if (races.length) {
        const points = races.reduce((sum, event) => sum + (event.points || 0), 0);
        track.points = track.points === null ? points : Math.max(track.points, points);
      }
    }
    if (season.summary && seasonRaces === WEEKENDS.length) {
      bestSeasonTime = bestSeasonTime === null ? seasonTime : Math.min(bestSeasonTime, seasonTime);
    }
  }
  const times = Object.values(tracks).map((track) => track.raceTime).filter((time) => time !== null);
  const maximum = (key) => completed.length ? Math.max(...completed.map((season) => season.summary[key])) : null;
  return {
    tracks, completedTracks: times.length,
    totalSeasonTime: times.length === WEEKENDS.length ? times.reduce((sum, time) => sum + time, 0) : null,
    bestSeasonTime, bestRaceTime: times.length ? Math.min(...times) : null,
    highestPoints: maximum("points"), mostWins: maximum("wins"), mostPodiums: maximum("podiums"),
  };
}

function validSeasonRecord(season) {
  const position = (value) => value === null || (Number.isInteger(value) && value > 0);
  const summary = season?.summary;
  return Boolean(season && typeof season.id === "string" && season.id.length > 0
    && Number.isInteger(season.year) && season.year >= 2027 && season.year <= 9999
    && typeof season.team === "string" && typeof season.driver === "string"
    && season.events && typeof season.events === "object" && !Array.isArray(season.events)
    && Object.values(season.events).every((event) => event && ["race", "sprint", "qualifying"].includes(event.type)
      && (event.position == null || (Number.isInteger(event.position) && event.position > 0))
      && (event.points === undefined || (Number.isFinite(event.points) && event.points >= 0))
      && ["retired", "fastest", "pole"].every((key) => event[key] === undefined || typeof event[key] === "boolean"))
    && (season.trackPerformance === undefined || (season.trackPerformance && typeof season.trackPerformance === "object"
      && !Array.isArray(season.trackPerformance) && Object.entries(season.trackPerformance).every(([id, record]) => {
        const weekend = WEEKENDS.find((item) => item.id === id);
        return weekend && record && typeof record === "object" && !Array.isArray(record)
          && (record.grandPrixTime === null || (Number.isInteger(record.grandPrixTime) && record.grandPrixTime > 0))
          && record.laps && typeof record.laps === "object" && !Array.isArray(record.laps)
          && Object.entries(record.laps).every(([session, lap]) => weekend.sessions.includes(session)
            && lap && Number.isInteger(lap.time) && lap.time > 0
            && (lap.standardTime === null || (Number.isInteger(lap.standardTime) && lap.standardTime > 0)));
      })))
    && (summary == null || (typeof summary === "object" && !Array.isArray(summary)
      && position(summary.driverPosition) && position(summary.constructorPosition)
      && ["wins", "podiums", "fastestLaps", "points"].every((key) => Number.isFinite(summary[key]) && summary[key] >= 0)
      && Array.isArray(summary.majorUpgrades) && summary.majorUpgrades.every((item) => typeof item === "string"))));
}

function validPlayerProfile(profile) {
  return Boolean(profile && typeof profile === "object" && !Array.isArray(profile)
    && typeof profile.id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(profile.id)
    && typeof profile.name === "string" && profile.name.length <= 40
    && COUNTRY_CODES.includes(profile.nationality)
    && typeof profile.createdAt === "string" && Number.isFinite(Date.parse(profile.createdAt))
    && profile.careerStatistics && typeof profile.careerStatistics === "object" && !Array.isArray(profile.careerStatistics)
    && (profile.careerStatisticsBaseline === undefined || (profile.careerStatisticsBaseline
      && typeof profile.careerStatisticsBaseline === "object" && !Array.isArray(profile.careerStatisticsBaseline)))
    && (profile.opportunityProgress === undefined || validOpportunityProgress(profile.opportunityProgress))
    && (profile.careerSeasons === undefined || (Array.isArray(profile.careerSeasons)
      && profile.careerSeasons.every(validSeasonRecord)
      && new Set(profile.careerSeasons.map((season) => season.id)).size === profile.careerSeasons.length)));
}

function validOpportunityProgress(progress) {
  const owner = (key) => key === "player" || TEAMS.some((team) => team.name === key);
  return Boolean(progress && typeof progress === "object" && !Array.isArray(progress)
    && progress.reputation && typeof progress.reputation === "object" && !Array.isArray(progress.reputation)
    && Object.entries(progress.reputation).every(([key, value]) => owner(key) && Number.isFinite(value) && value >= 0)
    && progress.legendary && typeof progress.legendary === "object" && !Array.isArray(progress.legendary)
    && Object.entries(progress.legendary).every(([key, items]) => owner(key) && Array.isArray(items)
      && new Set(items.map((item) => item.id)).size === items.length
      && items.every((item) => OPPORTUNITY_CARDS.some((card) => card.id === item.id && card.rarity === "legendary")
        && Number.isInteger(item.weekends) && item.weekends >= 1 && item.weekends <= 2)));
}

function newOpportunityProgress() {
  return { reputation: {}, legendary: {} };
}

function createPlayerId(view) {
  const crypto = view.crypto;
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function createPlayerProfile(name, nationality, view) {
  return { id: createPlayerId(view),
    name, nationality, createdAt: new Date().toISOString(), careerStatistics: {} };
}

function balanceMatches(value, template) {
  if (typeof template === "number") return typeof value === "number" && Number.isFinite(value);
  if (template === null || typeof template !== "object") return typeof value === typeof template;
  if (!value || typeof value !== "object" || Array.isArray(value) !== Array.isArray(template)) return false;
  return Object.keys(template).every((key) => balanceMatches(value[key], template[key]));
}

function sameBalance(value, baseline) {
  if (!baseline || typeof baseline !== "object") return value === baseline;
  return value && typeof value === "object" && Array.isArray(value) === Array.isArray(baseline)
    && Object.keys(value).length === Object.keys(baseline).length
    && Object.keys(baseline).every((key) => Object.hasOwn(value, key) && sameBalance(value[key], baseline[key]));
}

class PitWallConsole {
  constructor(rootElement, storage, cloudFetch) {
    this.rootElement = rootElement;
    this.storage = storage;
    this.routeDebugEnabled = new URLSearchParams(rootElement.ownerDocument.defaultView.location.search).get("pitWallDebug") === "1";
    this.routes = new Map();
    this.balance = createBalance();
    this.opportunityProgress = newOpportunityProgress();
    this.cloudFetch = cloudFetch || rootElement.ownerDocument.defaultView.fetch.bind(rootElement.ownerDocument.defaultView);
    this.cloudStatus = "Not submitted";
    this.cloudConnection = "Not checked";
  }

  mount() {
    this.clearSessionTimer();
    this.clearRouteMarker();
    this.rootElement.innerHTML = `
      <div class="pit-wall-console">
        <!-- Header -->
        <header class="pit-wall-header">
          <div class="pit-wall-header-content">
            <div class="pit-wall-title-block">
              <h2>Pit Wall</h2>
              <p class="pit-wall-subtitle">by House Of Hedaux</p>
            </div>
            <button type="button" class="pit-wall-player-header" data-action="player-profile" hidden></button>
            <div class="pit-wall-championship" hidden></div>
            <div class="pit-wall-header-info">
              <span class="pit-wall-info-label">Session Status</span>
              <span class="pit-wall-info-value">Ready</span>
            </div>
            ${this.routeDebugEnabled ? '<button type="button" class="pit-wall-discovery-action" data-action="balance-toggle" aria-expanded="false" aria-controls="pit-wall-balance-panel">Balance</button>' : ""}
            <button type="button" class="pit-wall-discovery-action" data-action="settings">Settings</button>
          </div>
          <span class="pit-wall-save-feedback" role="status" aria-live="polite"></span>
        </header>

        <section class="pit-wall-panel pit-wall-panel-bottom" aria-label="Command Centre">
          <div class="pit-wall-panel-header">
            <h3>Command Centre</h3>
            <div class="pit-wall-tyre-inventory" aria-label="Weekend tyre allocation" hidden></div>
            <div class="pit-wall-command-status"></div>
          </div>
          <div class="pit-wall-command-body" id="pit-wall-command-content">
            <div class="pit-wall-panel-content">
              <div class="pit-wall-command-controls"><div class="pit-wall-command-actions">
                <button type="button" class="pit-wall-discovery-action" data-action="continue-game">Continue</button>
                <button type="button" class="pit-wall-discovery-action" data-action="new-game">New Game</button>
                <button type="button" class="pit-wall-discovery-action" data-action="community">Community</button>
              </div>
              </div>
            </div>
          </div>
          <div class="pit-wall-route-tools" hidden></div>
        </section>

        <!-- Main Layout -->
        <div class="pit-wall-layout">
          <!-- Left Panel: Driver/Team Information -->
          <aside class="pit-wall-panel pit-wall-panel-left">
            <div class="pit-wall-panel-header">
              <h3>Driver</h3>
            </div>
            <div class="pit-wall-panel-content" aria-live="polite">
              <div class="pit-wall-placeholder-block">
                <p class="pit-wall-placeholder-label">Driver Panel</p>
                <p class="pit-wall-placeholder-info">Team information and driver profile will appear here</p>
              </div>
            </div>
          </aside>

          <!-- Centre Panel: Track Display -->
          <main class="pit-wall-panel pit-wall-panel-centre">
            <div class="pit-wall-panel-header">
              <h3>Main</h3>
            </div>
            <div class="pit-wall-panel-content pit-wall-track-display">
              <div class="pit-wall-placeholder-block pit-wall-track-placeholder">
                <p class="pit-wall-placeholder-label">Pit Wall</p>
                <p class="pit-wall-placeholder-info">Select an option to begin</p>
              </div>
            </div>
          </main>

          <!-- Right Panel: Timing and Race Data -->
          <aside class="pit-wall-panel pit-wall-panel-right">
            <div class="pit-wall-panel-header">
              <h3>Timing</h3>
            </div>
            <div class="pit-wall-panel-content">
              ${TIMING_PLACEHOLDER}
            </div>
            <section class="pit-wall-event-feed" aria-label="Event Feed" hidden>
              <button type="button" class="pit-wall-event-feed-title">Event Feed</button>
              <ol aria-live="polite"></ol>
            </section>
          </aside>
        </div>

        ${this.routeDebugEnabled ? '<section id="pit-wall-balance-panel" class="pit-wall-balance-panel" aria-label="Developer balance panel" hidden></section>' : ""}
        <dialog class="pit-wall-inspection" aria-labelledby="pit-wall-inspection-title"></dialog>
        <dialog class="pit-wall-inspection pit-wall-player-dialog" aria-labelledby="pit-wall-player-dialog-title"></dialog>
        <dialog class="pit-wall-inspection pit-wall-settings" aria-labelledby="pit-wall-settings-title">
          <form class="pit-wall-profile-settings">
            <header><h4 id="pit-wall-settings-title">Settings</h4>
              <button type="button" class="pit-wall-discovery-action" data-action="close-settings">Close</button></header>
            <label for="pit-wall-player-name">Player Name</label>
            <input id="pit-wall-player-name" name="playerName" maxlength="40" autocomplete="nickname">
            <label for="pit-wall-player-nationality">Nationality</label>
            <select id="pit-wall-player-nationality" name="nationality">${nationalityOptions()}</select>
            <p>Player Since: <span data-player-since>Not created</span></p>
            <details><summary>Advanced</summary><p>Player ID: <span data-player-id>Not created</span></p></details>
            <button type="submit" class="pit-wall-discovery-action">Save Profile</button>
            <p class="pit-wall-settings-feedback" role="status" aria-live="polite"></p>
            <h4>Application Metadata</h4>
            <dl>
              <div><dt>Pit Wall Version</dt><dd>${PRODUCT_VERSION}</dd></div>
              <div><dt>Generator Version</dt><dd>${WEATHER_GENERATOR_VERSION}</dd></div>
              <div><dt>Balance Version</dt><dd>${BALANCE_VERSION}</dd></div>
              <div><dt>Track Pack Version</dt><dd>${TRACK_PACK_VERSION}</dd></div>
              <div><dt>Save Version</dt><dd>${SAVE_VERSION}</dd></div>
            </dl>
          </form>
          <section class="pit-wall-cloud-settings">
            <h4>Community Results</h4>
            <p>Eligible results and player identity are automatically submitted publicly. Results are unverified.</p>
            ${this.routeDebugEnabled ? `
            <form>
              <label for="pit-wall-cloud-url">Developer Project URL Override</label>
              <input id="pit-wall-cloud-url" name="url" type="url" autocomplete="off">
              <label for="pit-wall-cloud-key">Developer Publishable or anon key</label>
              <input id="pit-wall-cloud-key" name="key" type="text" autocomplete="off" spellcheck="false">
              <p>Clear both fields to restore installation defaults. Never use a secret or service-role key.</p>
              <button type="submit" class="pit-wall-discovery-action">Save Developer Override</button>
            </form>
            <button type="button" class="pit-wall-discovery-action" data-action="cloud-diagnostics">Refresh Cloud Diagnostics</button>
            <p class="pit-wall-cloud-feedback" role="status" aria-live="polite"></p>
            <dl class="pit-wall-cloud-diagnostics"><div><dt>Connection Status</dt><dd data-cloud-connection>Not checked</dd></div>
              <div><dt>Submission Status</dt><dd data-cloud-submission>Not submitted</dd></div>
              <div><dt>Total Database Records</dt><dd data-cloud-total>Not checked</dd></div>
            <div><dt>Latest Submitted Result</dt><dd data-cloud-latest>Not checked</dd></div></dl>
            <details class="pit-wall-cloud-transaction-log">
            <summary>Developer Transaction Log</summary>
            <pre data-cloud-transaction-log>No community requests recorded.</pre>
            </details>` : ""}
            <button type="button" class="pit-wall-discovery-action" data-action="leaderboard">Open Community</button>
          </section>
        </dialog>
        <dialog class="pit-wall-inspection pit-wall-leaderboard" aria-labelledby="pit-wall-leaderboard-title">
          <header><h4 id="pit-wall-leaderboard-title">Community Challenges</h4>
            <button type="button" class="pit-wall-discovery-action" data-action="close-leaderboard">Close</button></header>
          <p>Beat the circuit's best times. Community records use the current championship's matching conditions and standard balance; results are public and unverified.</p>
          <form class="pit-wall-leaderboard-filters">
            <label>Track<select name="track">${WEEKENDS.map((weekend) => `<option value="${weekend.track}">${weekend.track}</option>`).join("")}</select></label>
            <label>Challenge<select name="board">
              <option value="Practice">Practice Fastest Lap</option>
              <option value="Sprint Qualifying">Sprint Qualifying Fastest Lap</option>
              <option value="Sprint Race">Sprint Race Time</option>
              <option value="Qualifying">Qualifying Fastest Lap</option>
              <option value="Grand Prix">Grand Prix Race Time</option>
              <option value="Weekend Lap">Weekend Fastest Lap</option>
              <option value="Weekend Time">Weekend Best Time</option>
            </select></label>
            <button type="submit" class="pit-wall-discovery-action">Refresh Challenge</button>
          </form>
          <button type="button" class="pit-wall-discovery-action" data-action="show-matrix" aria-expanded="false">Season Performance Matrix</button>
          <p class="pit-wall-leaderboard-feedback" role="status" aria-live="polite"></p>
          <section class="pit-wall-challenge-card" aria-label="Track challenge">
            <h4 data-challenge-track></h4>
            <dl><div><dt>Best Weekend Lap</dt><dd data-challenge-lap>—</dd></div>
              <div><dt>Best Grand Prix Race Time</dt><dd data-challenge-race>—</dd></div>
              <div><dt>Best Player</dt><dd data-challenge-player>—</dd></div>
              <div><dt>Lap Record</dt><dd data-challenge-lap-player>—</dd></div></dl>
            <p data-challenge-personal></p>
          </section>
          <section class="pit-wall-session-cloud pit-wall-community-board" aria-label="Community leaderboard">
            <h4 data-community-board-title></h4>
            <div class="pit-wall-session-cloud-scroll" tabindex="0"><table><thead><tr>
              <th scope="col">Pos</th><th scope="col">Player</th><th scope="col">Time</th>
            </tr></thead><tbody></tbody></table></div>
          </section>
          <section class="pit-wall-matrix" aria-label="Season Performance Matrix" hidden>
            <h4>Season Performance Matrix</h4><p>Personal bests across your careers on this device. Points are your best weekend total.</p>
            <p data-matrix-total></p>
            <div class="pit-wall-matrix-scroll" tabindex="0"><table><thead></thead><tbody></tbody></table></div>
          </section>
        </dialog>
        <dialog class="pit-wall-inspection pit-wall-weekend-records" aria-labelledby="pit-wall-weekend-records-title">
          <header><h4 id="pit-wall-weekend-records-title">Weekend Complete</h4>
            <button type="button" class="pit-wall-discovery-action" data-close-weekend-records>Close</button></header>
          <p>Best results per player under matching conditions.</p>
          <div class="pit-wall-weekend-boards">
            ${["Weekend Lap", "Weekend Time"].map((board) => `<section class="pit-wall-session-cloud" data-weekend-board="${board}">
              <h4>${board === "Weekend Lap" ? "Global Weekend Fastest Laps" : "Global Weekend Times"}</h4>
              <p role="status">Loading community records...</p>
              <div class="pit-wall-session-cloud-scroll" tabindex="0"><table><thead><tr>
                <th scope="col">Pos</th><th scope="col">Player</th><th scope="col">Time</th>
              </tr></thead><tbody></tbody></table></div>
            </section>`).join("")}
          </div>
        </dialog>
      </div>
    `;

    if (this.routeDebugEnabled) {
      mountBalancePanel(this.rootElement, this.balance, DISCOVERIES, () => {
        this.refreshBalanceUpgrades();
        Object.values(this.aiDevelopment || {}).forEach((development) => this.refreshBalanceUpgrades(development.permanent));
        for (const [kind, ratings] of [["driver", this.balance.driverAttributes], ["team", this.balance.teamAttributes]]) {
          this.rootElement.querySelectorAll(`[data-${kind}-index]`).forEach((card) => {
            const name = card.querySelector(".pit-wall-driver-name").textContent;
            card.querySelector(".pit-wall-draft-attributes").outerHTML = draftAttributes(ratings[name]);
          });
        }
        if (this.driver) this.renderProfile(this.rootElement.querySelector(".pit-wall-profile-status")?.textContent);
        if (this.weekendState) this.renderSession();
      }, () => {
        if (this.sessionTimer != null && this.weekendState?.practice && this.syncPracticeClock()) this.completeSession();
      }, () => this.balanceContext());
    }
    this.rootElement.querySelector(".pit-wall-event-feed-title").addEventListener("click", () => {
      this.showListDialog("Event Feed", (this.engineeringEvents || []).map((event) => event.text));
    });
    const continueButton = this.rootElement.querySelector('[data-action="continue-game"]');
    let saved = null;
    let hasSave = false;
    this.playerProfile = null;
    this.lastCloudResult = null;
    try {
      const storage = this.careerStorage();
      const raw = storage.getItem(CAREER_SAVE_KEY);
      hasSave = raw !== null;
      const profileRaw = storage.getItem(PLAYER_PROFILE_KEY);
      if (profileRaw !== null) {
        const profile = JSON.parse(profileRaw);
        if (!validPlayerProfile(profile)) throw new Error("Invalid player profile");
        this.playerProfile = profile;
      }
      if (hasSave) {
        saved = this.parseCareer(raw);
        if (saved.playerProfile && this.playerProfile && saved.playerProfile.id !== this.playerProfile.id) {
          throw new Error("Career belongs to a different player profile");
        }
        if (!this.playerProfile) {
          this.playerProfile = saved.playerProfile
            || createPlayerProfile(saved.playerName, DEFAULT_NATIONALITY, this.rootElement.ownerDocument.defaultView);
          storage.setItem(PLAYER_PROFILE_KEY, JSON.stringify(this.playerProfile));
        }
        if (!saved.seasonRecord) {
          saved.seasonRecord = this.createSeasonRecord(saved.driver, saved.team);
        }
        if (JSON.stringify(saved.playerProfile) !== JSON.stringify(this.playerProfile)
          || saved.playerName !== this.playerProfile.name || !JSON.parse(raw).seasonRecord) {
          const stored = JSON.parse(raw);
          stored.playerProfile = this.playerProfile;
          stored.playerName = this.playerProfile.name;
          stored.seasonRecord = saved.seasonRecord;
          storage.setItem(CAREER_SAVE_KEY, JSON.stringify(stored));
          saved.playerProfile = this.playerProfile;
          saved.playerName = this.playerProfile.name;
        }
      }
    } catch (error) {
      saved = null;
      this.showSaveError("Could not read career save", error);
    }
    this.renderPlayerHeader();
    this.rootElement.querySelector('[data-action="player-profile"]').addEventListener("click", () => this.showPlayerProfile());
    const settings = this.rootElement.querySelector(".pit-wall-settings");
    const nameInput = settings.querySelector('[name="playerName"]');
    const nationalityInput = settings.querySelector('[name="nationality"]');
    const settingsFeedback = settings.querySelector(".pit-wall-settings-feedback");
    const cloudForm = settings.querySelector(".pit-wall-cloud-settings form");
    const cloudFeedback = settings.querySelector(".pit-wall-cloud-feedback");
    const leaderboard = this.rootElement.querySelector(".pit-wall-leaderboard");
    this.rootElement.querySelector('[data-action="settings"]').addEventListener("click", () => {
      nameInput.value = this.playerProfile?.name || "";
      nationalityInput.value = this.playerProfile?.nationality || DEFAULT_NATIONALITY;
      settings.querySelector("[data-player-since]").textContent = this.playerProfile
        ? new Date(this.playerProfile.createdAt).toLocaleDateString() : "Not created";
      settings.querySelector("[data-player-id]").textContent = this.playerProfile?.id || "Not created";
      settingsFeedback.textContent = "";
      if (cloudForm) {
        cloudFeedback.textContent = "";
        try {
          const config = this.cloudConfig();
          cloudForm.elements.url.value = config.url;
          cloudForm.elements.key.value = config.key;
        } catch (error) {
          cloudFeedback.textContent = `Could not read cloud settings: ${error.message}`;
        }
        settings.querySelector("[data-cloud-connection]").textContent = this.cloudConnection;
        settings.querySelector("[data-cloud-submission]").textContent = this.cloudStatus;
      }
      settings.showModal();
    });
    settings.querySelector('[data-action="close-settings"]').addEventListener("click", () => settings.close());
    settings.querySelector(".pit-wall-profile-settings").addEventListener("submit", (event) => {
      event.preventDefault();
      const name = nameInput.value.trim();
      try {
        saved = this.savePlayerProfile(name, nationalityInput.value) || saved;
        this.renderPlayerHeader();
        settings.querySelector("[data-player-since]").textContent = new Date(this.playerProfile.createdAt).toLocaleDateString();
        settings.querySelector("[data-player-id]").textContent = this.playerProfile.id;
        settingsFeedback.textContent = "Profile saved.";
      } catch (error) {
        settingsFeedback.textContent = `Could not save profile: ${error.message}`;
        this.showSaveError("Could not save profile", error);
      }
    });
    cloudForm?.addEventListener("submit", (event) => {
      event.preventDefault();
      try {
        const config = saveCloudConfig(this.careerStorage(), cloudForm.elements.url.value, cloudForm.elements.key.value);
        cloudFeedback.textContent = config ? "Developer override saved on this device." : "Installation defaults restored.";
        this.flushCloudQueue();
      } catch (error) {
        cloudFeedback.textContent = `Could not save cloud settings: ${error.message}`;
      }
    });
    settings.querySelector('[data-action="cloud-diagnostics"]')?.addEventListener("click", () => this.loadCloudDiagnostics());
    settings.querySelector('[data-action="leaderboard"]').addEventListener("click", () => {
      settings.close();
      this.openCommunity();
    });
    this.rootElement.querySelector('[data-action="community"]').addEventListener("click", () => this.openCommunity());
    leaderboard.querySelector('[data-action="close-leaderboard"]').addEventListener("click", () => leaderboard.close());
    leaderboard.querySelector("form").addEventListener("submit", (event) => {
      event.preventDefault();
      this.loadTrackChallenge(event.currentTarget);
    });
    leaderboard.querySelector('[name="track"]').addEventListener("change", (event) => {
      this.loadTrackChallenge(event.currentTarget.form);
    });
    leaderboard.querySelector('[name="board"]').addEventListener("change", (event) => {
      this.loadTrackChallenge(event.currentTarget.form);
    });
    this.rootElement.querySelector("[data-close-weekend-records]").addEventListener("click", () =>
      this.rootElement.querySelector(".pit-wall-weekend-records").close());
    leaderboard.querySelector('[data-action="show-matrix"]').addEventListener("click", (event) => {
      const matrix = leaderboard.querySelector(".pit-wall-matrix");
      matrix.hidden = !matrix.hidden;
      event.currentTarget.setAttribute("aria-expanded", String(!matrix.hidden));
      if (!matrix.hidden) this.renderChallengeMatrix(matrix);
    });
    continueButton.disabled = !saved;
    continueButton.addEventListener("click", () => {
      if (!saved || this.weekendState?.phase === "running") return;
      try {
        this.restoreCareer(saved);
      } catch (error) {
        this.showSaveError("Could not load career save", error);
      }
    });
    this.rootElement.querySelector('[data-action="new-game"]').addEventListener("click", () => {
      if (hasSave && !this.rootElement.ownerDocument.defaultView.confirm(
        "Starting a new career will overwrite the current save. Continue?")) return;
      this.renderPlayerSetup();
    });
    const view = this.rootElement.ownerDocument.defaultView;
    if (this.cloudOnlineListener) view.removeEventListener("online", this.cloudOnlineListener);
    this.cloudOnlineListener = () => this.flushCloudQueue();
    view.addEventListener("online", this.cloudOnlineListener);
    this.flushCloudQueue();
  }

  careerStorage() {
    return this.storage || this.rootElement.ownerDocument.defaultView.localStorage;
  }

  cloudConfig() {
    return readCloudConfig(this.careerStorage(), this.routeDebugEnabled);
  }

  logCloudTransaction(operation, success, sessionType, payload, databaseResponse) {
    if (!this.routeDebugEnabled) return;
    const entry = {
      timestamp: new Date().toISOString(),
      "Upload Success": operation === "Upload" ? success : null,
      "Upload Failure": operation === "Upload" ? !success : null,
      "Retrieval Success": operation === "Retrieval" ? success : null,
      "Retrieval Failure": operation === "Retrieval" ? !success : null,
      "Session Type": sessionType,
      "Submitted Value": operation === "Upload"
        ? (["Sprint Race", "Grand Prix"].includes(sessionType) ? payload.race_time_ms : payload.fastest_lap_ms) : null,
      "Retrieved Value": operation === "Retrieval" ? databaseResponse?.records?.map((record) => record.time) ?? null : null,
      "Leaderboard Query Result": operation === "Retrieval" ? databaseResponse : null,
      "Result Payload": payload,
      "Database Response": databaseResponse,
    };
    this.cloudTransactions ||= [];
    this.cloudTransactions.unshift(entry);
    this.cloudTransactions.length = Math.min(this.cloudTransactions.length, 10);
    const output = this.rootElement.querySelector("[data-cloud-transaction-log]");
    if (output) output.textContent = this.cloudTransactions.map((transaction) =>
      JSON.stringify(transaction, null, 2)).join("\n\n");
  }

  async flushCloudQueue() {
    if (this.cloudBusy) {
      const submitted = await this.cloudBusy;
      return (await this.flushCloudQueue()) || submitted;
    }
    let submitted = false;
    let uploading = null;
    const operation = (async () => {
      try {
        const storage = this.careerStorage();
        const config = this.cloudConfig();
        let pending = pendingResults(storage, config);
        while (pending.length) {
          uploading = pending[0];
          this.cloudStatus = `Submitting (${pending.length} queued)`;
          const response = await submitResult(config, uploading, this.cloudFetch);
          this.logCloudTransaction("Upload", true, uploading.session_type, uploading, response);
          const submittedResult = uploading;
          uploading = null;
          removeQueuedResult(storage, submittedResult);
          submitted = true;
          this.cloudConnection = "Connected";
          this.cloudStatus = "Submitted";
          pending = pendingResults(storage, config);
        }
      } catch (error) {
        if (uploading) this.logCloudTransaction("Upload", false, uploading.session_type, uploading, {
          error: error.message, databaseResponse: error.databaseResponse || null,
        });
        this.cloudConnection = "Unavailable";
        this.cloudStatus = `Pending or unavailable: ${error.message}`;
        this.showSaveError("Community submission pending", error);
      } finally {
        const settings = this.rootElement.querySelector(".pit-wall-settings");
        if (settings?.querySelector("[data-cloud-submission]")) {
          settings.querySelector("[data-cloud-submission]").textContent = this.cloudStatus;
          settings.querySelector("[data-cloud-connection]").textContent = this.cloudConnection;
        }
      }
      const refreshes = [];
      const panel = this.rootElement.querySelector(".pit-wall-session-panel");
      if (submitted && this.weekendState?.phase === "review" && panel?.querySelector("[data-session-cloud-status]")) {
        refreshes.push(this.loadSessionChallenges(panel, this.isRace()));
      }
      const leaderboard = this.rootElement.querySelector(".pit-wall-leaderboard");
      if (submitted && leaderboard?.open) refreshes.push(this.loadTrackChallenge(leaderboard.querySelector("form")));
      const weekendRecords = this.rootElement.querySelector(".pit-wall-weekend-records");
      if (submitted && weekendRecords?.open && this.weekendState?.phase === "complete") {
        refreshes.push(this.loadWeekendRecords(weekendRecords));
      }
      await Promise.all(refreshes);
      return submitted;
    })();
    this.cloudBusy = operation;
    try {
      return await operation;
    } finally {
      this.cloudBusy = null;
    }
  }

  async openCommunity() {
    const dialog = this.rootElement.querySelector(".pit-wall-leaderboard");
    const form = dialog.querySelector("form");
    form.elements.track.value = this.weekendState?.weekend.track || this.lastCloudResult?.track || WEEKENDS[0].track;
    dialog.querySelector(".pit-wall-matrix").hidden = true;
    dialog.querySelector('[data-action="show-matrix"]').setAttribute("aria-expanded", "false");
    dialog.showModal();
    dialog.querySelector(".pit-wall-leaderboard-feedback").textContent = "Syncing pending results...";
    const challengeRequest = this.challengeRequest || 0;
    const submitted = await this.flushCloudQueue();
    if (dialog.open && (!submitted || challengeRequest === this.challengeRequest)) this.loadTrackChallenge(form);
  }

  async loadCloudDiagnostics() {
    const settings = this.rootElement.querySelector(".pit-wall-settings");
    const feedback = settings.querySelector(".pit-wall-cloud-feedback");
    feedback.textContent = "Loading diagnostics...";
    try {
      const data = await fetchCloudDiagnostics(this.cloudConfig(), this.cloudFetch);
      this.logCloudTransaction("Retrieval", true, "Diagnostics", null, data);
      this.cloudConnection = "Connected";
      settings.querySelector("[data-cloud-connection]").textContent = this.cloudConnection;
      settings.querySelector("[data-cloud-submission]").textContent = this.cloudStatus;
      settings.querySelector("[data-cloud-total]").textContent = String(data.total);
      settings.querySelector("[data-cloud-latest]").textContent = data.latest
        ? `${data.latest.player_name} · ${data.latest.track} · ${data.latest.session_type} · ${data.latest.submitted_at ? new Date(data.latest.submitted_at).toLocaleString() : "Date unavailable"}` : "None";
      feedback.textContent = "Diagnostics updated.";
    } catch (error) {
      this.logCloudTransaction("Retrieval", false, "Diagnostics", null, {
        error: error.message, databaseResponse: error.databaseResponse || null,
      });
      this.cloudConnection = "Unavailable";
      settings.querySelector("[data-cloud-connection]").textContent = this.cloudConnection;
      feedback.textContent = `Could not load diagnostics: ${error.message}`;
    }
  }

  async loadTrackChallenge(form) {
    const dialog = form.closest(".pit-wall-leaderboard");
    const feedback = dialog.querySelector(".pit-wall-leaderboard-feedback");
    const button = form.querySelector('button[type="submit"]');
    const requestId = this.challengeRequest = (this.challengeRequest || 0) + 1;
    const weekend = WEEKENDS.find((item) => item.track === form.elements.track.value);
    const year = this.seasonYear || this.playerProfile?.careerSeasons?.at(-1)?.year || 2027;
    const personal = challengeRecords(this.playerProfile).tracks[weekend.id];
    dialog.querySelector("[data-challenge-track]").textContent = weekend.track;
    dialog.querySelector("[data-challenge-personal]").textContent =
      `Your best: ${formatLapTime(personal.lap)} lap · ${formatRaceTime(personal.raceTime)} Grand Prix.`;
    const board = form.elements.board.value;
    const boardSection = dialog.querySelector(".pit-wall-community-board");
    boardSection.querySelector("[data-community-board-title]").textContent = form.elements.board.selectedOptions[0].textContent;
    boardSection.querySelector("tbody").replaceChildren();
    for (const selector of ["lap", "race", "player", "lap-player"]) {
      const field = dialog.querySelector(`[data-challenge-${selector}]`);
      field.textContent = "—";
      field.classList.remove("is-player");
    }
    button.disabled = true;
    feedback.textContent = "Loading challenge...";
    const filters = {
      track: weekend.track, generator_version: WEATHER_GENERATOR_VERSION, balance_version: BALANCE_VERSION,
      track_pack_version: TRACK_PACK_VERSION, weather_seed: null,
    };
    try {
      filters.weather_seed = weekendInYear(weekend, year).weatherEvent.seed;
      const [result, entries] = await Promise.all([
        fetchTrackChallenge(this.cloudConfig(), filters, this.cloudFetch),
        fetchSessionChallenges(this.cloudConfig(), filters, board, this.cloudFetch),
      ]);
      this.logCloudTransaction("Retrieval", true, board, { board, ...filters }, {
        challenge: result, recordsRetrieved: entries.length, records: entries.slice(0, 10),
      });
      if (requestId !== this.challengeRequest) return;
      const playerName = (entry) => entry
        ? `${String.fromCodePoint(...[...entry.nationality].map((letter) => letter.charCodeAt(0) + 127397))} ${entry.player_name}` : "—";
      dialog.querySelector("[data-challenge-lap]").textContent = formatLapTime(result.lap?.time);
      dialog.querySelector("[data-challenge-race]").textContent = formatRaceTime(result.race?.race_time_ms);
      const player = dialog.querySelector("[data-challenge-player]");
      const lapPlayer = dialog.querySelector("[data-challenge-lap-player]");
      player.textContent = playerName(result.race);
      lapPlayer.textContent = playerName(result.lap?.result);
      player.classList.toggle("is-player", Boolean(this.playerProfile && result.race?.player_id === this.playerProfile.id));
      lapPlayer.classList.toggle("is-player", Boolean(this.playerProfile && result.lap?.result.player_id === this.playerProfile.id));
      this.renderCloudRows(boardSection.querySelector("tbody"), entries, ["Sprint Race", "Grand Prix", "Weekend Time"].includes(board));
      feedback.textContent = result.lap || result.race
        ? "Challenge records loaded. Older submissions may not include practice laps."
        : "No matching records yet. Be the first to set a time.";
    } catch (error) {
      this.logCloudTransaction("Retrieval", false, board, { board, ...filters }, {
        error: error.message, databaseResponse: error.databaseResponse || null,
      });
      if (requestId === this.challengeRequest) feedback.textContent = `Could not load challenge: ${error.message}`;
    } finally {
      if (requestId === this.challengeRequest) button.disabled = false;
    }
  }

  renderCloudRows(body, entries, race) {
    body.replaceChildren();
    for (const [index, entry] of entries.entries()) {
      const row = body.insertRow();
      row.classList.toggle("is-player", entry.result.player_id === this.playerProfile?.id);
      const flag = String.fromCodePoint(...[...entry.result.nationality].map((letter) => letter.charCodeAt(0) + 127397));
      for (const value of [`P${index + 1}`, `${flag} ${entry.result.player_name}`,
        race ? formatRaceTime(entry.time) : formatLapTime(entry.time)]) row.insertCell().textContent = value;
    }
  }

  async loadWeekendRecords(dialog) {
    const state = this.weekendState;
    const requestId = this.weekendRecordsRequest = (this.weekendRecordsRequest || 0) + 1;
    const filters = { track: state.weekend.track, generator_version: WEATHER_GENERATOR_VERSION,
      balance_version: BALANCE_VERSION, track_pack_version: TRACK_PACK_VERSION, weather_seed: state.weekend.weatherEvent.seed };
    await Promise.all(["Weekend Lap", "Weekend Time"].map(async (board) => {
      const section = dialog.querySelector(`[data-weekend-board="${board}"]`);
      const status = section.querySelector("[role=status]");
      status.textContent = "Loading community records...";
      section.querySelector("tbody").replaceChildren();
      try {
        const entries = await fetchSessionChallenges(this.cloudConfig(), filters, board, this.cloudFetch);
        this.logCloudTransaction("Retrieval", true, board, { board, ...filters }, {
          recordsRetrieved: entries.length, records: entries.slice(0, 10),
        });
        if (!dialog.open || this.weekendState !== state || requestId !== this.weekendRecordsRequest) return;
        this.renderCloudRows(section.querySelector("tbody"), entries, board === "Weekend Time");
        status.textContent = entries.length ? "" : "No matching records yet.";
      } catch (error) {
        this.logCloudTransaction("Retrieval", false, board, { board, ...filters }, {
          error: error.message, databaseResponse: error.databaseResponse || null,
        });
        if (dialog.open && this.weekendState === state && requestId === this.weekendRecordsRequest) {
          status.textContent = `Community records unavailable: ${error.message}`;
        }
      }
    }));
  }

  showWeekendRecords() {
    const dialog = this.rootElement.querySelector(".pit-wall-weekend-records");
    if (!dialog.open) dialog.showModal();
    this.loadWeekendRecords(dialog);
  }

  renderChallengeMatrix(matrix) {
    const records = challengeRecords(this.playerProfile);
    matrix.querySelector("[data-matrix-total]").textContent = `Total Season Time: ${formatRaceTime(records.totalSeasonTime)} · ${records.completedTracks} / ${WEEKENDS.length} circuits completed`;
    const doc = matrix.ownerDocument;
    const head = doc.createElement("tr");
    const heading = doc.createElement("th");
    heading.textContent = "Personal Best";
    head.append(heading);
    WEEKENDS.forEach((weekend, index) => {
      const cell = doc.createElement("th");
      cell.scope = "col";
      cell.title = weekend.track;
      cell.textContent = TRACK_CODES[index];
      head.append(cell);
    });
    matrix.querySelector("thead").replaceChildren(head);
    const body = matrix.querySelector("tbody");
    body.replaceChildren();
    for (const [label, field, format] of [
      ["Best Lap", "lap", formatLapTime], ["Grand Prix Race Time", "raceTime", formatRaceTime],
      ["Points Earned", "points", (value) => value === null ? "—" : String(value)],
    ]) {
      const row = body.insertRow();
      const name = doc.createElement("th");
      name.scope = "row";
      name.textContent = label;
      row.append(name);
      WEEKENDS.forEach((weekend) => { row.insertCell().textContent = format(records.tracks[weekend.id][field]); });
    }
  }

  captureCloudResult() {
    const state = this.weekendState;
    const race = this.isRace();
    const entries = race ? sprintClassification(state.race) : null;
    const player = entries?.find((entry) => entry.player);
    const grid = this.isSprintQualifying() ? state.sprintGrid : state.grandPrixGrid;
    const standings = [...this.championship].sort((a, b) => b.points - a.points || a.order - b.order);
    const standing = standings.findIndex((entry) => entry.player);
    const result = {
      result_id: createPlayerId(this.rootElement.ownerDocument.defaultView),
      schema_version: RESULT_SCHEMA_VERSION,
      player_id: this.playerProfile.id, player_name: this.playerProfile.name || "Unnamed Player",
      nationality: this.playerProfile.nationality, track: state.weekend.track,
      session_type: state.weekend.sessions[state.sessionIndex], weather_seed: this.weatherEventContext().seed,
      generator_version: WEATHER_GENERATOR_VERSION, balance_version: BALANCE_VERSION, track_pack_version: TRACK_PACK_VERSION,
      standard_balance: state.standardBalance && sameBalance(this.balance, createBalance()),
      driver: this.driver.name, team: this.team.name,
      starting_tyre: state.startingSetup?.tyre ?? null, starting_fuel: state.startingSetup?.fuel ?? null,
      pit_stops: race ? player.pitStops : null,
      fastest_lap_ms: race ? state.raceResult.bestLap : this.isPractice()
        ? (state.practice.lapTimes.length ? Math.min(...state.practice.lapTimes) : null) : grid.playerBest,
      weekend_best_lap_ms: (() => {
        const laps = Object.values(this.seasonRecord?.trackPerformance?.[state.weekend.id]?.laps || {})
          .map((lap) => lap.standardTime).filter((time) => time !== null);
        return laps.length ? Math.min(...laps) : null;
      })(),
      race_time_ms: race && player.finishedAt !== null ? Math.round(player.finishedAt) : null,
      weekend_time_ms: this.isGrandPrix() && player.finishedAt !== null && !player.retired
        && !player.disqualified && state.standardBalance && sameBalance(this.balance, createBalance())
        ? (state.weekend.sessions.includes("Sprint Race")
          ? (state.sprintRaceTime == null ? null : state.sprintRaceTime + Math.round(player.finishedAt))
          : Math.round(player.finishedAt)) : null,
      finishing_position: race ? entries.indexOf(player) + 1 : this.isPractice() ? null : grid.position,
      championship_position: standing < 0 ? null : standing + 1,
      retired: race && player.retired, completed_at: new Date().toISOString(),
    };
    if (!validCloudResult(result)) throw new Error("The completed session has invalid result data.");
    return result;
  }

  createSeasonRecord(driver, team, year = 2027) {
    return { id: createPlayerId(this.rootElement.ownerDocument.defaultView), year,
      driver, team, events: {}, summary: null };
  }

  recordSessionPerformance(cloudEligible) {
    if (!this.seasonRecord || !this.weekendState.practice) return;
    const state = this.weekendState;
    const times = state.practice.lapTimes;
    const player = this.isRace() ? state.race.entries.find((entry) => entry.player) : null;
    const raceTime = this.isGrandPrix() && cloudEligible && !player.retired && !player.disqualified && player.finishedAt !== null
      ? Math.round(player.finishedAt) : null;
    if (!times.length && raceTime === null) return;
    this.seasonRecord.trackPerformance ||= {};
    const record = this.seasonRecord.trackPerformance[state.weekend.id] ||= { laps: {}, grandPrixTime: null };
    if (times.length) {
      const session = state.weekend.sessions[state.sessionIndex];
      const time = Math.min(...times);
      const standard = state.standardBalance && sameBalance(this.balance, createBalance()) && cloudEligible;
      const previous = record.laps[session];
      const standardTime = standard ? time : null;
      record.laps[session] = {
        time: previous ? Math.min(previous.time, time) : time,
        standardTime: previous?.standardTime != null && standardTime !== null
          ? Math.min(previous.standardTime, standardTime) : previous?.standardTime ?? standardTime,
      };
    }
    if (raceTime !== null) record.grandPrixTime = record.grandPrixTime === null ? raceTime : Math.min(record.grandPrixTime, raceTime);
  }

  renderPlayerHeader() {
    const button = this.rootElement.querySelector('[data-action="player-profile"]');
    const profile = this.playerProfile;
    button.hidden = !profile;
    if (profile) {
      const nationality = NATIONALITIES.find((country) => country.code === profile.nationality);
      button.textContent = `${nationality.flag} ${profile.name || "Player Profile"}`;
      button.setAttribute("aria-label", `Player Profile: ${profile.name || "Player"}`);
    }
  }

  showPlayerProfile() {
    const profile = this.playerProfile;
    if (!profile) return;
    const dialog = this.rootElement.querySelector(".pit-wall-player-dialog");
    const nationality = NATIONALITIES.find((country) => country.code === profile.nationality);
    dialog.innerHTML = `<header><h4 id="pit-wall-player-dialog-title">Player Profile</h4>
      <button type="button" class="pit-wall-discovery-action" data-close-profile>Close</button></header>
      <section><h4>Player Information</h4><p data-profile-identity></p><p data-profile-since></p></section>
      <section><h4>Team Principal Reputation</h4><p data-profile-reputation></p></section>
      <section><h4>Career Statistics</h4><dl class="pit-wall-profile-stats"></dl></section>
      <section><h4>Season Challenge</h4><p data-profile-challenge></p></section>
      <section><h4>Career History</h4><div class="pit-wall-career-history"></div></section>
      <section><h4>Version Data</h4><p data-profile-versions></p></section>
      <section><h4>Community</h4><p>Public, unverified submissions. Rankings are within compatible track, session, version and weather cohorts.</p>
        <p data-profile-cloud role="status">Loading community statistics...</p>
        <button type="button" class="pit-wall-discovery-action" data-profile-community>Open Community</button></section>
      <section><h4>Future Async Identity</h4><p>Local profile ready for future async features.</p></section>`;
    dialog.querySelector("[data-profile-identity]").textContent = `${nationality.flag} ${profile.name || "Player"} · ${nationality.name}`;
    dialog.querySelector("[data-profile-since]").textContent = `Player Since: ${new Date(profile.createdAt).toLocaleDateString()}`;
    const reputation = this.opportunityProgress.reputation.player || profile.opportunityProgress?.reputation.player || 0;
    const thresholds = [this.balance.opportunity.rareThreshold, this.balance.opportunity.epicThreshold,
      this.balance.opportunity.legendaryThreshold, this.balance.opportunity.eliteThreshold];
    const next = thresholds.find((threshold) => threshold > reputation);
    dialog.querySelector("[data-profile-reputation]").textContent = `${reputation} reputation · ${next ? `Next unlock: ${next}` : "All cards unlocked"}`;
    dialog.querySelector("[data-profile-versions]").textContent = `Pit Wall ${PRODUCT_VERSION} · Generator ${WEATHER_GENERATOR_VERSION} · Balance ${BALANCE_VERSION} · Track Pack ${TRACK_PACK_VERSION} · Save ${SAVE_VERSION}`;
    const records = challengeRecords(profile);
    dialog.querySelector("[data-profile-challenge]").textContent =
      `Total Season Time: ${formatRaceTime(records.totalSeasonTime)} (${records.completedTracks}/${WEEKENDS.length} circuits) · Best Season Time: ${formatRaceTime(records.bestSeasonTime)} · Best Single Race Time: ${formatRaceTime(records.bestRaceTime)} · Highest Season Points: ${records.highestPoints ?? "—"} · Most Wins: ${records.mostWins ?? "—"} · Most Podiums: ${records.mostPodiums ?? "—"}`;
    const stats = careerStatistics(profile);
    const list = dialog.querySelector(".pit-wall-profile-stats");
    for (const [key, label] of Object.entries(CAREER_STAT_LABELS)) {
      const term = dialog.ownerDocument.createElement("dt");
      const value = dialog.ownerDocument.createElement("dd");
      term.textContent = label;
      value.textContent = stats[key] == null ? "—" : key.startsWith("best") ? `P${stats[key]}` : String(stats[key]);
      list.append(term, value);
    }
    const history = dialog.querySelector(".pit-wall-career-history");
    const completed = (profile.careerSeasons || []).filter((season) => season.summary).slice().reverse();
    if (!completed.length) history.textContent = "No completed seasons yet.";
    for (const season of completed) {
      const item = dialog.ownerDocument.createElement("p");
      const summary = season.summary;
      item.textContent = `${season.year} · ${season.team} · Driver: ${summary.driverPosition ? `P${summary.driverPosition}` : "—"} · Constructor: ${summary.constructorPosition ? `P${summary.constructorPosition}` : "—"} · Wins: ${summary.wins} · Podiums: ${summary.podiums} · Points: ${summary.points}`;
      history.append(item);
    }
    dialog.querySelector("[data-close-profile]").addEventListener("click", () => dialog.close());
    dialog.querySelector("[data-profile-community]").addEventListener("click", () => {
      dialog.close();
      this.openCommunity();
    });
    dialog.showModal();
    this.loadProfileCloudStats(dialog, profile.id);
  }

  async loadProfileCloudStats(dialog, playerId) {
    const status = dialog.querySelector("[data-profile-cloud]");
    try {
      const stats = await fetchProfileStats(this.cloudConfig(), playerId, this.cloudFetch);
      const best = stats.bestResult;
      const ranking = stats.bestRank;
      status.textContent = `Global Best Result: ${best ? `P${best.finishing_position} · ${best.track} · ${best.session_type}` : "—"} · Global Ranking: ${ranking ? `P${ranking.rank} · ${ranking.result.track} · ${ranking.result.session_type}` : "—"} · Records Held: ${stats.records} · Leaderboard Appearances (top 100): ${stats.appearances}`;
    } catch (error) {
      status.textContent = `Community statistics unavailable: ${error.message}`;
    }
  }

  persistSeasonRecord() {
    const storage = this.careerStorage();
    const profile = JSON.parse(storage.getItem(PLAYER_PROFILE_KEY));
    if (!validPlayerProfile(profile) || profile.id !== this.playerProfile?.id) {
      throw new Error("Player profile is missing, invalid or belongs to another player");
    }
    if (this.seasonRecord) {
      if (this.opportunityProgress) profile.opportunityProgress = structuredClone(this.opportunityProgress);
      profile.careerStatisticsBaseline ||= { ...profile.careerStatistics };
      profile.careerSeasons ||= [];
      const index = profile.careerSeasons.findIndex((season) => season.id === this.seasonRecord.id);
      const record = structuredClone(this.seasonRecord);
      if (index < 0) profile.careerSeasons.push(record);
      else profile.careerSeasons[index] = record;
      profile.careerStatistics = careerStatistics(profile);
      storage.setItem(PLAYER_PROFILE_KEY, JSON.stringify(profile));
    }
    this.playerProfile = profile;
    this.renderPlayerHeader();
    return profile;
  }

  savePlayerProfile(name, nationality) {
    const storage = this.careerStorage();
    const raw = storage.getItem(CAREER_SAVE_KEY);
    const checkpoint = raw === null ? null : this.parseCareer(raw);
    const savedProfileRaw = storage.getItem(PLAYER_PROFILE_KEY);
    const savedProfile = savedProfileRaw === null ? null : JSON.parse(savedProfileRaw);
    if (savedProfileRaw !== null && !validPlayerProfile(savedProfile)) throw new Error("Invalid player profile");
    if (savedProfile && this.playerProfile && savedProfile.id !== this.playerProfile.id) {
      throw new Error("Player profile changed in another window");
    }
    const current = savedProfile || this.playerProfile || checkpoint?.playerProfile;
    if (current && checkpoint?.playerProfile && current.id !== checkpoint.playerProfile.id) {
      throw new Error("Career belongs to a different player profile");
    }
    const profile = current
      ? { ...current, name, nationality }
      : createPlayerProfile(name, nationality, this.rootElement.ownerDocument.defaultView);
    if (!validPlayerProfile(profile)) throw new Error("Invalid player profile details");
    storage.setItem(PLAYER_PROFILE_KEY, JSON.stringify(profile));
    this.playerProfile = profile;
    this.renderPlayerHeader();
    if (checkpoint) {
      const stored = JSON.parse(raw);
      stored.playerProfile = profile;
      stored.playerName = name;
      storage.setItem(CAREER_SAVE_KEY, JSON.stringify(stored));
      checkpoint.playerProfile = profile;
      checkpoint.playerName = name;
    }
    return checkpoint;
  }

  renderPlayerSetup() {
    const main = this.rootElement.querySelector(".pit-wall-track-display");
    main.classList.remove("pit-wall-weekend-display");
    main.innerHTML = `<form class="pit-wall-player-setup" aria-label="Create Player Profile">
      <h4>Create Player Profile</h4>
      <p>Eligible results and your profile name are submitted publicly and unverified.</p>
      <label>Player Name <input name="playerName" maxlength="40" autocomplete="nickname" required></label>
      <label>Nationality <select name="nationality">${nationalityOptions()}</select></label>
      <p class="pit-wall-player-setup-feedback" role="status" aria-live="polite"></p>
    </form>`;
    const form = main.querySelector("form");
    form.elements.playerName.value = this.playerProfile?.name || "";
    form.elements.nationality.value = this.playerProfile?.nationality || DEFAULT_NATIONALITY;
    const command = this.rootElement.querySelector(".pit-wall-command-body > .pit-wall-panel-content");
    command.innerHTML = '<div class="pit-wall-command-controls"><div class="pit-wall-command-actions"><button type="button" class="pit-wall-discovery-action" data-action="confirm-player-profile">Confirm Profile</button></div></div>';
    command.querySelector('[data-action="confirm-player-profile"]').addEventListener("click", () => form.requestSubmit());
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const name = form.elements.playerName.value.trim();
      if (!name) {
        form.querySelector(".pit-wall-player-setup-feedback").textContent = "Enter a player name.";
        return;
      }
      try {
        this.savePlayerProfile(name, form.elements.nationality.value);
        this.startDraft();
      } catch (error) {
        form.querySelector(".pit-wall-player-setup-feedback").textContent = `Could not save profile: ${error.message}`;
        this.showSaveError("Could not save profile", error);
      }
    });
  }

  saveFeedback(message, error = false) {
    const feedback = this.rootElement.querySelector(".pit-wall-save-feedback");
    if (!feedback) return;
    clearTimeout(this.saveFeedbackTimer);
    feedback.textContent = message;
    feedback.setAttribute("role", error ? "alert" : "status");
    if (!error) this.saveFeedbackTimer = setTimeout(() => { feedback.textContent = ""; }, 3000);
  }

  showSaveError(message, error) {
    console.error(message, error);
    this.saveFeedback(`${message}: ${error.message}`, true);
  }

  parseCareer(raw) {
    const save = JSON.parse(raw);
    const fail = () => { throw new Error("Invalid or unsupported career save"); };
    if (save && save.version === SAVE_VERSION && save.balance && typeof save.balance === "object" && !Array.isArray(save.balance)) {
      for (const key of ["driverAttributes", "teamAttributes", "identity"]) {
        if (!Object.hasOwn(save.balance, key)) save.balance[key] = structuredClone(DEFAULT_BALANCE[key]);
      }
      if (!Object.hasOwn(save.balance, "weather")) save.balance.weather = structuredClone(DEFAULT_BALANCE.weather);
      if (!Object.hasOwn(save.balance, "engineAllocation")) save.balance.engineAllocation = structuredClone(DEFAULT_BALANCE.engineAllocation);
      if (!Object.hasOwn(save.balance, "trackEvolution")) save.balance.trackEvolution = structuredClone(DEFAULT_BALANCE.trackEvolution);
      if (!Object.hasOwn(save.balance, "opportunity")) save.balance.opportunity = structuredClone(DEFAULT_BALANCE.opportunity);
      if (!Object.hasOwn(save.balance, "tyreAllocation")) save.balance.tyreAllocation = structuredClone(DEFAULT_BALANCE.tyreAllocation);
      else if (save.balance.tyreAllocation && !Object.hasOwn(save.balance.tyreAllocation, "Intermediate")) {
        const allocation = save.balance.tyreAllocation;
        if (allocation.Soft === 3 && allocation.Medium === 2 && allocation.Hard === 2) {
          save.balance.tyreAllocation = structuredClone(DEFAULT_BALANCE.tyreAllocation);
        } else {
          allocation.Intermediate = DEFAULT_BALANCE.tyreAllocation.Intermediate;
          allocation.Wet = DEFAULT_BALANCE.tyreAllocation.Wet;
        }
      }
      if (!Object.hasOwn(save.balance, "weatherProfiles")) save.balance.weatherProfiles = structuredClone(DEFAULT_BALANCE.weatherProfiles);
      if (save.balance.sprintRace && typeof save.balance.sprintRace === "object") {
        for (const key of ["aiPitWear", "aiStartMinCondition", "aiStartConditionWindow"]) {
          if (!Object.hasOwn(save.balance.sprintRace, key)) save.balance.sprintRace[key] = DEFAULT_BALANCE.sprintRace[key];
        }
      }
      if (save.balance.weather && typeof save.balance.weather === "object") {
        for (const key of ["intensityMin", "intensityMax", "transitionMinutes", "sessionSlotPeriods",
          "initialWetMoisture", "drizzleShare", "heavyRainShare"]) {
          if (!Object.hasOwn(save.balance.weather, key)) save.balance.weather[key] = DEFAULT_BALANCE.weather[key];
        }
      }
      if (save.balance.identity && typeof save.balance.identity === "object") {
        delete save.balance.identity.aiRareChance;
        delete save.balance.identity.aiDevelopmentChance;
      }
      if (save.balance.lap && typeof save.balance.lap === "object" && !Array.isArray(save.balance.lap)) {
        for (const key of ["punctureRiskConditionPercent", "punctureHazard"]) {
          if (!Object.hasOwn(save.balance.lap, key)) save.balance.lap[key] = DEFAULT_BALANCE.lap[key];
        }
      }
    }
    if (!save || save.version !== SAVE_VERSION || !Array.isArray(save.weekends) || !save.weekends.length
      || new Set(save.weekends).size !== save.weekends.length
      || !save.weekends.every((id) => WEEKENDS.some((weekend) => weekend.id === id))
      || !Number.isInteger(save.round) || save.round < 0 || save.round >= save.weekends.length
      || !Number.isInteger(save.roundsCompleted) || save.roundsCompleted < 0 || save.roundsCompleted > save.weekends.length
      || !DRIVERS.some((driver) => driver.name === save.driver)
      || !TEAMS.some((team) => team.name === save.team)
      || !balanceMatches(save.balance, createBalance())) fail();
    const weekend = WEEKENDS.find((item) => item.id === save.weekends[save.round]);
    if (save.playerName === undefined) save.playerName = "";
    if (typeof save.playerName !== "string" || save.playerName.length > 40) fail();
    if (save.playerProfile !== undefined && !validPlayerProfile(save.playerProfile)) fail();
    if (save.seasonRecord !== undefined && !validSeasonRecord(save.seasonRecord)) fail();
    if (save.cloudResult !== undefined && !validCloudResult(save.cloudResult)) {
      console.error("Ignoring invalid saved cloud result; career progress is unaffected.");
      delete save.cloudResult;
    }
    const seasonYear = save.seasonRecord?.year || 2027;
    if (save.weatherEvents === undefined) {
      save.weatherEvents = save.weekends.map((id) => weekendInYear(WEEKENDS.find((item) => item.id === id), seasonYear).weatherEvent);
    }
    const validWeatherEvent = (event, id) => {
      const base = WEEKENDS.find((item) => item.id === id);
      const expected = base && weekendInYear(base, seasonYear).weatherEvent;
      return expected && event && Object.keys(expected).every((key) => event[key] === expected[key]);
    };
    if (!Array.isArray(save.weatherEvents) || save.weatherEvents.length !== save.weekends.length
      || !save.weatherEvents.every((event, index) => validWeatherEvent(event, save.weekends[index]))) fail();
    const state = save.state;
    if (state && state.trackEvolution === undefined) state.trackEvolution = createTrackEvolution();
    if (state && (state.tyreInventories === undefined
      || (state.tyreInventories && DRIVERS.every((driver) => state.tyreInventories[driver.name]
        && !Array.isArray(state.tyreInventories[driver.name]))))) {
      state.tyreInventories = Object.fromEntries(DRIVERS.map((driver) => [driver.name, newTyreInventory(save.balance)]));
    }
    if (!state || !["ready", "review", "discovery", "complete"].includes(state.phase)
      || !Number.isInteger(state.sessionIndex) || state.sessionIndex < 0
      || state.sessionIndex > weekend.sessions.length
      || (state.phase === "complete") !== (state.sessionIndex === weekend.sessions.length)
      || !Array.isArray(state.sessionResults) || state.sessionResults.length !== weekend.sessions.length
      || !state.sessionResults.every((result) => ["pending", "completed", "skipped"].includes(result))
      || (state.sprintRaceTime != null && (!Number.isInteger(state.sprintRaceTime) || state.sprintRaceTime <= 0))
      || !state.setup || !Object.hasOwn(save.balance.tyres, state.setup.tyre)
      || !Number.isFinite(state.setup.fuel) || state.setup.fuel < .1 || state.setup.fuel > 100
      || (state.setup.mode && !Object.hasOwn(save.balance.modes, state.setup.mode))
      || !Number.isInteger(state.rerollsRemaining) || state.rerollsRemaining < 0
      || !Number.isInteger(state.replacementsRemaining) || state.replacementsRemaining < 0
      || !state.tyreInventories || !DRIVERS.every((driver) => validTyreInventory(state.tyreInventories[driver.name]))
      || ![...DRY_TYRES, ...WET_TYRES].every((tyre) => Number.isInteger(save.balance.tyreAllocation[tyre])
        && save.balance.tyreAllocation[tyre] >= 0 && save.balance.tyreAllocation[tyre] <= 20)
      || !validTrackEvolution(state.trackEvolution)
      || (state.weather !== undefined && !validSessionWeather(state.weather))) fail();
    const validDiscovery = (item) => item && DISCOVERIES.some((base) => base.id === item.id)
      && (item.level === undefined || (Number.isInteger(item.level) && item.level > 0))
      && (item.amount === undefined || Number.isFinite(item.amount));
    if (![save.permanentUpgrades, save.weekendDiscoveries, state.options].every(
      (items) => Array.isArray(items) && items.every(validDiscovery))
      || !Array.isArray(save.uniqueRewards) || !save.uniqueRewards.every((id) => DISCOVERIES.some((item) => item.id === id))
      || (state.phase === "discovery" && !state.options.length)
      || !Array.isArray(save.championship)) fail();
    const canonicalEntry = (entry) => {
      if (!entry || !DRIVERS.some((driver) => driver.name === entry.driver?.name)
        || !TEAMS.some((team) => team.name === entry.team?.name) || typeof entry.player !== "boolean") fail();
      entry.driver = DRIVERS.find((driver) => driver.name === entry.driver.name);
      entry.team = TEAMS.find((team) => team.name === entry.team.name);
    };
    save.championship.forEach((entry) => {
      canonicalEntry(entry);
      if (!Number.isFinite(entry.points) || entry.points < 0 || !Number.isInteger(entry.order)) fail();
    });
    for (const grid of [state.sprintGrid, state.grandPrixGrid]) {
      if (grid !== null) {
        if (!grid || !Array.isArray(grid.entries) || !grid.entries.length) fail();
        grid.entries.forEach(canonicalEntry);
      }
    }
    const canonicalDiscovery = (item) => {
      const base = DISCOVERIES.find((discovery) => discovery.id === item.id);
      return { ...base, ...(item.level === undefined ? {} : { level: item.level }),
        ...(item.amount === undefined ? {} : { amount: item.amount }),
        ...(item.amount === undefined || !base.stat ? {} : { effect: `+${item.amount} ${base.stat}` }) };
    };
    save.permanentUpgrades = save.permanentUpgrades.map(canonicalDiscovery);
    save.weekendDiscoveries = save.weekendDiscoveries.map(canonicalDiscovery);
    state.options = state.options.map(canonicalDiscovery);
    if (save.engines === undefined) save.engines = {};
    if (save.engineAllocations === undefined) {
      save.engineAllocations = {};
      for (const driver of DRIVERS) {
        const allocation = createEngineAllocation(save.balance);
        const legacy = save.engines[driver.name];
        if (legacy) {
          if (!Number.isFinite(legacy.distance) || legacy.distance < 0) fail();
          const engine = allocation.engines[0];
          engine.distance = legacy.distance;
          engine.condition = engineCondition(legacy, save.balance);
          engine.reliability = engineReliability(engine, save.balance);
        }
        save.engineAllocations[driver.name] = allocation;
      }
    }
    if (save.aiDevelopment === undefined) save.aiDevelopment = {};
    if (save.raceIncidents === undefined) save.raceIncidents = [];
    if (!save.engines || typeof save.engines !== "object" || Array.isArray(save.engines)
      || !save.engineAllocations || typeof save.engineAllocations !== "object" || Array.isArray(save.engineAllocations)
      || !DRIVERS.every((driver) => validEngineAllocation(save.engineAllocations[driver.name], save.balance))
      || !save.aiDevelopment || typeof save.aiDevelopment !== "object" || Array.isArray(save.aiDevelopment)
      || !Array.isArray(save.raceIncidents)
      || !save.raceIncidents.every((race) => race && save.weekends.includes(race.weekend)
        && (race.weatherEvent === undefined || validWeatherEvent(race.weatherEvent, race.weekend))
        && ["Sprint Race", "Grand Prix"].includes(race.session) && Array.isArray(race.incidents)
        && race.incidents.every((incident) => incident && DRIVERS.some((driver) => driver.name === incident.driver)
          && Number.isInteger(incident.lap) && incident.lap > 0
          && typeof incident.message === "string" && incident.message.length <= 240))) fail();
    for (const driver of DRIVERS) {
      const engine = save.engines[driver.name];
      if (engine && (!Number.isFinite(engine.distance) || engine.distance < 0)) fail();
      const development = save.aiDevelopment[driver.name];
      if (development) {
        if (![development.permanent, development.weekend].every(
          (items) => Array.isArray(items) && items.every(validDiscovery))) fail();
        development.permanent = development.permanent.map(canonicalDiscovery);
        development.weekend = development.weekend.map(canonicalDiscovery);
      }
    }
    return save;
  }

  saveCareer() {
    const state = this.weekendState;
    if (!state || state.phase === "running") return;
    if (!validPlayerProfile(this.playerProfile)) {
      this.showSaveError("Could not save career", new Error("Player profile is missing or invalid"));
      return;
    }
    try {
      const profile = this.persistSeasonRecord();
      this.profiles();
      const snapshot = {
        version: SAVE_VERSION, playerName: profile.name, playerProfile: profile,
        driver: this.driver.name, team: this.team.name,
        weekends: this.seasonWeekends.map((weekend) => weekend.id), round: this.currentRoundIndex,
        roundsCompleted: this.roundsCompleted, championship: this.championship,
        ...(this.seasonRecord ? { seasonRecord: this.seasonRecord } : {}),
        permanentUpgrades: this.permanentUpgrades, weekendDiscoveries: this.weekendDiscoveries,
        uniqueRewards: [...this.uniqueRewards], balance: this.balance,
        engines: this.engines, engineAllocations: this.engineAllocations, aiDevelopment: this.aiDevelopment, raceIncidents: this.raceIncidents || [],
        weatherEvents: this.seasonWeekends.map((weekend) => weekend.weatherEvent),
        ...(this.lastCloudResult ? { cloudResult: this.lastCloudResult } : {}),
        state: {
          phase: state.phase, sessionIndex: state.sessionIndex, sessionResults: state.sessionResults,
          setup: state.setup, sprintGrid: state.sprintGrid, grandPrixGrid: state.grandPrixGrid,
          weather: state.weather,
          sprintRaceTime: state.sprintRaceTime ?? null,
          trackEvolution: state.trackEvolution,
          tyreInventories: state.tyreInventories,
          options: state.options, rerollsRemaining: state.rerollsRemaining,
          replacementsRemaining: state.replacementsRemaining,
        },
      };
      const raw = JSON.stringify(snapshot);
      this.parseCareer(raw);
      this.careerStorage().setItem(CAREER_SAVE_KEY, raw);
      this.saveFeedback("Career Saved");
      return true;
    } catch (error) {
      this.showSaveError("Could not save career", error);
      return false;
    }
  }

  restoreCareer(save) {
    this.clearSessionTimer();
    this.clearRouteMarker();
    this.routes.clear();
    this.playerProfile = save.playerProfile || this.playerProfile;
    this.opportunityProgress = structuredClone(save.playerProfile?.opportunityProgress || this.playerProfile?.opportunityProgress
      || newOpportunityProgress());
    this.lastCloudResult = save.cloudResult || null;
    this.seasonRecord = save.seasonRecord || this.createSeasonRecord(save.driver, save.team);
    this.renderPlayerHeader();
    this.driver = DRIVERS.find((driver) => driver.name === save.driver);
    this.team = TEAMS.find((team) => team.name === save.team);
    this.seasonYear = this.seasonRecord.year;
    this.seasonWeekends = save.weekends.map((id) => weekendInYear(WEEKENDS.find((weekend) => weekend.id === id), this.seasonYear));
    this.selectedWeekends = new Set(save.weekends);
    this.currentRoundIndex = save.round;
    this.roundsCompleted = save.roundsCompleted;
    this.championship = save.championship;
    this.permanentUpgrades = save.permanentUpgrades;
    this.uniqueRewards = new Set(save.uniqueRewards);
    this.engines = save.engines;
    this.engineAllocations = save.engineAllocations;
    this.aiDevelopment = save.aiDevelopment;
    this.raceIncidents = save.raceIncidents;
    Object.assign(this.balance, save.balance);
    this.renderWeekend(this.seasonWeekends[this.currentRoundIndex]);
    this.weekendDiscoveries = save.weekendDiscoveries;
    Object.assign(this.weekendState, save.state);
    const state = this.weekendState;
    if ((!save.state.weather || (state.phase === "ready" && save.state.weather.rainIntensity === undefined))
      && state.sessionIndex < state.weekend.sessions.length) this.resetSessionWeather();
    if (state.phase === "review") {
      if (state.options.length) {
        state.phase = "discovery";
        state.discoveryPrepared = true;
      } else {
        this.advanceSession("No discovery awarded.");
        return;
      }
    } else if (state.phase === "complete") {
      if (this.currentRoundIndex < this.seasonWeekends.length - 1) {
        this.currentRoundIndex += 1;
        this.renderWeekend(this.seasonWeekends[this.currentRoundIndex]);
        this.saveCareer();
      } else {
        if (!this.seasonRecord.summary) {
          this.completeSeasonRecord();
          this.saveCareer();
        }
        this.renderSeasonComplete("");
      }
      return;
    }
    this.renderProfile("Race Weekend Ready");
    this.renderSession();
  }

  startDraft() {
    this.clearSessionTimer();
    this.clearRouteMarker();
    this.routeOverlay?.remove();
    this.routeOverlay = null;
    this.routes.clear();
    this.driver = null;
    this.team = null;
    this.permanentUpgrades = [];
    this.weekendDiscoveries = [];
    this.uniqueRewards = new Set();
    this.engines = {};
    this.engineAllocations = {};
    this.aiDevelopment = {};
    this.opportunityProgress = structuredClone(this.playerProfile?.opportunityProgress || newOpportunityProgress());
    this.raceIncidents = [];
    this.lastCloudResult = null;
    this.seasonRecord = null;
    this.seasonYear = Math.max(2026, ...(this.playerProfile?.careerSeasons || [])
      .filter((season) => season.summary).map((season) => season.year)) + 1;
    this.engineeringEvents = [];
    this.renderEventFeed();
    this.weekendState = null;
    this.rootElement.querySelector(".pit-wall-route-tools").innerHTML = "";
    this.rootElement.querySelector(".pit-wall-route-tools").hidden = true;
    this.rootElement.querySelector(".pit-wall-championship").hidden = true;
    this.championship = [];
    this.renderCommand();
    this.seasonWeekends = [];
    this.currentRoundIndex = 0;
    this.roundsCompleted = 0;
    this.selectedWeekends = new Set(WEEKENDS.map((weekend) => weekend.id));
    const driverPanel = this.rootElement.querySelector(".pit-wall-panel-left .pit-wall-panel-content");
    const mainPanel = this.rootElement.querySelector(".pit-wall-track-display");
    mainPanel.classList.remove("pit-wall-weekend-display");
    this.rootElement.querySelector(".pit-wall-panel-right .pit-wall-panel-content").innerHTML = TIMING_PLACEHOLDER;
    this.rootElement.querySelector(".pit-wall-info-value").textContent = "Ready";
    driverPanel.innerHTML = `
      <div class="pit-wall-placeholder-block">
        <p class="pit-wall-placeholder-label">Driver Panel</p>
        <p class="pit-wall-placeholder-info">Choose a driver to join your team</p>
      </div>
    `;
    this.renderDraft("driver");
  }

  renderProfile(status) {
    const driverPanel = this.rootElement.querySelector(".pit-wall-panel-left .pit-wall-panel-content");
    const showClassification = Boolean(this.weekendState
      && (this.weekendState.classification || this.weekendState.race) && this.weekendState.practice);
    const active = [...this.weekendDiscoveries, ...this.permanentUpgrades];
    const rarityOrder = { green: 0, blue: 1, purple: 2, gold: 3 };
    const unique = active.sort((a, b) => rarityOrder[a.rarity] - rarityOrder[b.rarity]);
    const labels = { green: "Weekend discovery", blue: "Permanent upgrade", purple: "Rare breakthrough", gold: "Legendary discovery" };
    const profile = `
      <div class="pit-wall-driver-profile${this.weekendState ? " pit-wall-driver-profile-weekend" : ""}">
        <div class="pit-wall-profile-summary">
        ${portrait(this.driver)}
        <p class="pit-wall-driver-profile-label">Selected Driver</p>
        <p class="pit-wall-driver-name">${this.driver.name}</p>
        ${this.team ? `
          <p class="pit-wall-driver-profile-label">Selected Team</p>
          <p class="pit-wall-driver-name">${identitySwatch(this.team.colour)} ${this.team.name}</p>
          <span class="pit-wall-driver-profile-label">Driver Traits</span>
        ` : ""}
        ${driverDetails(this.driver)}
        ${this.team ? `
          <span class="pit-wall-driver-profile-label">Team Traits</span>
          ${teamDetails(this.team)}
        ` : ""}
        ${status ? `<p class="pit-wall-profile-status">${status}</p>` : ""}
        ${this.weekendState ? `
          <section class="pit-wall-season-progress" aria-label="Season Progress">
            <span class="pit-wall-driver-profile-label">Season Progress</span>
            <span>Rounds Completed: ${this.roundsCompleted}</span>
          </section>
          <section class="pit-wall-active-upgrades" aria-label="Active Upgrades">
            <span class="pit-wall-driver-profile-label">Active Upgrades</span>
            ${unique.length ? `
              <ul class="pit-wall-upgrade-list">${unique.map((upgrade) => {
                const hasStat = upgrade.stat && typeof upgrade.amount === "number";
                const value = hasStat ? ` ${upgrade.effect}` : upgrade.stackable ? ` +${upgrade.level}` : "";
                const level = hasStat && upgrade.stackable && upgrade.amount !== upgrade.level ? ` (Lv ${upgrade.level})` : "";
                return `<li class="${upgrade.rarity}" aria-label="${labels[upgrade.rarity]}: ${upgrade.name}${value}${upgrade.stackable ? `, level ${upgrade.level}` : ""}">${upgrade.name}${value}${level}</li>`;
              }).join("")}</ul>
            ` : '<span class="pit-wall-upgrade-empty">None yet</span>'}
          </section>
        ` : ""}
        </div>
        ${this.weekendState ? this.enginePanelMarkup() : ""}
      </div>
    `;
    if (showClassification) {
      driverPanel.innerHTML = `
        <section class="pit-wall-classification" aria-label="Practice Classification"><h4>Practice Classification</h4>
          <div role="table" aria-label="Classification">
            <div class="pit-wall-classification-columns" role="row">
              <span role="columnheader">Pos</span><span role="columnheader" aria-label="Team colour">Car</span>
              <span class="pit-wall-classification-driver" role="columnheader">Code</span><span class="pit-wall-classification-team" role="columnheader">Team</span><span role="columnheader">Tyre</span>
              <span role="columnheader">Best Lap</span><span role="columnheader">Gap<br>Ahead</span><span role="columnheader">Gap<br>Leader</span>
            </div>
            <ol role="rowgroup"></ol>
          </div>
        </section>
        <section class="pit-wall-driver-details${this.weekendState.phase === "running" ? " is-active" : ""}" aria-label="Driver Details" tabindex="0">
          <h4>Driver Details</h4>
          <button type="button" class="pit-wall-details-toggle" aria-expanded="${Boolean(this.weekendState.driverDetailsExpanded)}">Driver Details</button>
          <div class="pit-wall-driver-details-content">
          <p><strong>Driver</strong> ${identitySwatch(this.driver.colour)} ${this.driver.name}</p>
          <p><strong>Team</strong> ${identitySwatch(this.team.colour)} ${this.team.name}</p>
          <p><strong>Strengths</strong> ${this.driver.strengths.join(" · ")}</p>
          <p><strong>Weakness</strong> ${this.driver.weakness}</p>
          <p><strong>Team traits</strong> +${this.team.bonus} · −${this.team.weakness}</p>
          <p><strong>Active Upgrades</strong></p>
          ${unique.length ? `<ul class="pit-wall-upgrade-list">${unique.map((upgrade) =>
    `<li class="${upgrade.rarity}" aria-label="${labels[upgrade.rarity]}: ${upgrade.name} ${upgrade.stat ? upgrade.effect : this.effectiveDiscovery(upgrade).effect || ""}${upgrade.stackable ? `, level ${upgrade.level}` : ""}">${upgrade.name} ${upgrade.stat ? upgrade.effect : this.effectiveDiscovery(upgrade).effect || ""}${upgrade.stackable ? ` (Lv ${upgrade.level})` : ""}</li>`).join("")}</ul>`
    : '<span class="pit-wall-upgrade-empty">None yet</span>'}
          </div>
        </section>
        ${this.enginePanelMarkup()}`;
    } else {
      driverPanel.innerHTML = profile;
    }
    const engines = driverPanel.querySelector(".pit-wall-engine-allocation");
    if (engines) {
      engines.addEventListener("click", (event) => {
        const button = event.target.closest("[data-engine-id]");
        if (!button || !this.canChangeEngine()) return;
        const allocation = this.engineAllocations[this.driver.name];
        this.engines[this.driver.name] = selectEngine(allocation, button.dataset.engineId);
        this.saveCareer();
        this.updateTiming();
        this.updateCommand();
        engines.querySelector(`[data-engine-row="${button.dataset.engineId}"]`).focus();
      });
      this.updateEnginePanel();
    }
    if (showClassification) {
      driverPanel.querySelector(".pit-wall-details-toggle").addEventListener("click", (event) => {
        this.weekendState.driverDetailsExpanded = !this.weekendState.driverDetailsExpanded;
        event.currentTarget.setAttribute("aria-expanded", String(this.weekendState.driverDetailsExpanded));
      });
      const list = driverPanel.querySelector(".pit-wall-classification ol");
      list.addEventListener("click", (event) => {
        const row = event.target.closest("[data-inspect-driver]");
        if (row) this.inspectDriver(row.dataset.inspectDriver);
      });
      list.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        const row = event.target.closest("[data-inspect-driver]");
        if (row) {
          event.preventDefault();
          this.inspectDriver(row.dataset.inspectDriver);
        }
      });
      this.updateClassification();
    }
    if (status) this.rootElement.querySelector(".pit-wall-info-value").textContent = status;
  }

  updateClassification() {
    const state = this.weekendState;
    const list = this.rootElement.querySelector(".pit-wall-classification ol");
    if (!list || !state) return;
    if (this.isRace() && state.race) {
      const title = state.phase === "review" || state.phase === "discovery" ? "Final Classification"
        : this.isGrandPrix() ? "Grand Prix Classification" : "Sprint Race Classification";
      const section = list.closest(".pit-wall-classification");
      if (section.getAttribute("aria-label") !== title) {
        section.querySelector("h4").textContent = title;
        section.setAttribute("aria-label", title);
      }
      const entries = sprintClassification(state.race);
      const fastest = fastestRaceEntry(entries);
      const signature = JSON.stringify([title, ...entries.map((entry) =>
        [entry.driver.name, entry.session.tyre, raceGap(entry, entries[0]), raceGap(entry, entries[Math.max(0, entries.indexOf(entry) - 1)]), entry.bestLap])]);
      if (list.dataset.signature === signature) return;
      if (list.dataset.mode !== "race") {
        list.innerHTML = raceRows(entries);
      } else {
        const rows = new Map([...list.children].map((row) => [row.dataset.raceDriver, row]));
        entries.forEach((entry, index) => {
          const row = rows.get(entry.driver.name);
          if (list.children[index] !== row) list.insertBefore(row, list.children[index] || null);
          const position = row.querySelector(".pit-wall-classification-position");
          const gap = row.querySelector("[data-race-gap]");
          const ahead = row.querySelector("[data-race-ahead]");
          const best = row.querySelector("[data-race-best]");
          const tyre = row.querySelector("[data-race-tyre]");
          if (tyre.querySelector(".pit-wall-tyre-label")?.dataset.tyre !== entry.session.tyre) tyre.innerHTML = tyreLabel(entry.session.tyre);
          const gapText = raceGap(entry, entries[0]);
          const aheadText = raceGap(entry, entries[Math.max(0, index - 1)]);
          const bestText = formatLapTime(entry.bestLap);
          if (position.textContent !== `P${index + 1}`) position.textContent = `P${index + 1}`;
          if (gap.textContent !== gapText) gap.textContent = gapText;
          if (ahead.textContent !== aheadText) ahead.textContent = aheadText;
          if (best.textContent !== bestText) best.textContent = bestText;
          best.classList.toggle("is-fastest", entry === fastest);
          if (entry === fastest) best.setAttribute("aria-label", `Fastest lap of the session, ${bestText}`);
          else best.removeAttribute("aria-label");
        });
      }
      list.dataset.mode = "race";
      list.dataset.signature = signature;
      return;
    }
    if (!state.classification || !state.practice) return;
    const type = this.isSprintQualifying() ? "Sprint Qualifying" : this.isQualifying() ? "Qualifying" : "Practice";
    const title = `${state.phase === "review" ? "Final " : ""}${type} Classification`;
    const section = list.closest(".pit-wall-classification");
    if (section.getAttribute("aria-label") !== title) {
      section.querySelector("h4").textContent = title;
      section.setAttribute("aria-label", title);
    }
    const entries = practiceClassification(state.classification, state.practice);
    const signature = JSON.stringify([title, ...entries.map((entry) =>
      [entry.driver.name, entry.bestLap, entry.currentTyre, entry.inPit])]);
    if (list.dataset.signature === signature) return;
    list.innerHTML = classificationRows(entries);
    list.dataset.signature = signature;
  }

  renderDraft(kind) {
    const isDriver = kind === "driver";
    const candidates = shortlist(isDriver ? DRIVERS : TEAMS);
    const mainPanel = this.rootElement.querySelector(".pit-wall-track-display");
    mainPanel.classList.add("pit-wall-draft-display");
    mainPanel.innerHTML = `
      <section class="pit-wall-draft" aria-labelledby="pit-wall-draft-title">
        <p class="pit-wall-draft-eyebrow">Build your team</p>
        <h4 id="pit-wall-draft-title" tabindex="-1">${isDriver ? "Driver" : "Team"} Draft</h4>
        <p class="pit-wall-draft-intro">Choose one ${kind} from your shortlist.</p>
        <div class="pit-wall-draft-cards">
          ${candidates.map((candidate, index) => `
            <label class="pit-wall-driver-card" style="--identity-colour:${candidate.colour}" data-${kind}-index="${index}">
              <input class="pit-wall-selection-input" type="radio" name="pit-wall-${kind}-draft" value="${index}" aria-label="${candidate.name}">
              <span class="pit-wall-card-choice">
                <span class="pit-wall-draft-card-header">
                  ${isDriver ? portrait(candidate) : identitySwatch(candidate.colour)}
                  <span class="pit-wall-driver-name">${candidate.name}</span>
                </span>
                ${draftAttributes((isDriver ? this.balance.driverAttributes : this.balance.teamAttributes)[candidate.name])}
                ${isDriver ? driverDetails(candidate) : teamDetails(candidate, true)}
              </span>
              <span class="pit-wall-card-footer"><span class="pit-wall-driver-select">Select ${kind}</span></span>
            </label>
          `).join("")}
        </div>
      </section>
    `;

    const command = this.rootElement.querySelector(".pit-wall-command-body > .pit-wall-panel-content");
    command.innerHTML = `<div class="pit-wall-command-controls"><div class="pit-wall-command-actions">
      <button type="button" class="pit-wall-discovery-action pit-wall-confirm-button" disabled>Confirm ${kind}</button>
    </div></div>`;
    const confirm = command.querySelector(".pit-wall-confirm-button");
    let selectedIndex = null;
    const cards = mainPanel.querySelectorAll(`[data-${kind}-index]`);
    cards.forEach((card, index) => {
      card.querySelector("input").addEventListener("change", () => {
        selectedIndex = index;
        confirm.disabled = false;
        confirm.setAttribute("aria-label", `Confirm ${candidates[index].name}`);
        cards.forEach((other) => {
          const selected = other === card;
          other.classList.toggle("is-selected", selected);
          other.querySelector(".pit-wall-driver-select").textContent = selected ? "Selected" : `Select ${kind}`;
        });
        if (isDriver) {
          this.driver = candidates[index];
          this.renderProfile();
        }
      });
    });
    confirm.addEventListener("click", () => {
      if (selectedIndex === null) return;
      if (isDriver) {
        this.driver = candidates[selectedIndex];
        this.renderProfile("Driver Confirmed");
        this.renderDraft("team");
      } else {
        this.team = candidates[selectedIndex];
        this.renderProfile("Ready For Season");
        this.renderSeasonSetup();
      }
      mainPanel.querySelector("#pit-wall-draft-title").focus();
    });
  }

  renderSeasonSetup() {
    const mainPanel = this.rootElement.querySelector(".pit-wall-track-display");
    mainPanel.innerHTML = `
      <section class="pit-wall-draft pit-wall-season" aria-labelledby="pit-wall-draft-title">
        <h4 id="pit-wall-draft-title" tabindex="-1">${this.seasonYear} Season Setup</h4>
        <div class="pit-wall-season-races"></div>
        <div class="pit-wall-season-footer">
          <span class="pit-wall-season-summary" data-season-count aria-live="polite"></span>
          <span class="pit-wall-season-warning" data-season-warning></span>
        </div>
      </section>
    `;

    const command = this.rootElement.querySelector(".pit-wall-command-body > .pit-wall-panel-content");
    command.innerHTML = '<div class="pit-wall-command-controls"><div class="pit-wall-command-actions"><button type="button" class="pit-wall-discovery-action pit-wall-season-confirm" data-action="confirm-season">Confirm Season</button></div></div>';
    const confirm = command.querySelector('[data-action="confirm-season"]');
    const renderCalendar = () => {
      const racesElement = mainPanel.querySelector(".pit-wall-season-races");
      racesElement.innerHTML = WEEKENDS.map((base) => {
        const weekend = weekendInYear(base, this.seasonYear);
        return `
        <label class="pit-wall-season-race" data-weekend="${weekend.id}">
          <input class="pit-wall-selection-input" type="checkbox" ${this.selectedWeekends.has(weekend.id) ? "checked" : ""}
            aria-label="Round ${weekend.round}, ${weekend.name}, ${weekend.dates}${weekend.sprint ? ", Sprint weekend" : ""}">
          <span class="pit-wall-season-round">R${weekend.round}</span>
          <span class="pit-wall-season-name">${weekend.name}</span>
          ${weekend.sprint ? '<span class="pit-wall-season-sprint">Sprint</span>' : ""}
          <span class="pit-wall-season-date">${weekend.dates.replace(/ \d{4}$/, "").replace(/\b[A-Za-z]{4,}\b/g, (month) => month.slice(0, 3))}</span>
        </label>
      `; }).join("");
      racesElement.querySelectorAll("[data-weekend]").forEach((card) => {
        const input = card.querySelector("input");
        input.addEventListener("change", () => {
          if (input.checked) this.selectedWeekends.add(card.dataset.weekend);
          else this.selectedWeekends.delete(card.dataset.weekend);
          updateSelection();
        });
      });
    };
    const updateSelection = () => {
      const count = this.selectedWeekends.size;
      const races = count === 1 ? "Race" : "Races";
      mainPanel.querySelector("[data-season-count]").textContent = `${count} ${races} Selected`;
      mainPanel.querySelector("[data-season-warning]").textContent = count ? "" : "Select at least one race.";
      confirm.disabled = count === 0;
    };
    confirm.addEventListener("click", () => {
      this.seasonWeekends = WEEKENDS.filter((weekend) => this.selectedWeekends.has(weekend.id))
        .map((weekend) => weekendInYear(weekend, this.seasonYear));
      if (!this.seasonWeekends.length) {
        mainPanel.querySelector("[data-season-warning]").textContent = "Select at least one race.";
        return;
      }
      this.currentRoundIndex = 0;
      this.roundsCompleted = 0;
      this.seasonRecord = this.createSeasonRecord(this.driver.name, this.team.name, this.seasonYear);
      this.renderWeekend(this.seasonWeekends[0]);
      this.saveCareer();
    });
    renderCalendar();
    updateSelection();
  }

  renderWeekend(weekend) {
    this.clearSessionTimer();
    this.clearRouteMarker();
    this.weekendDiscoveries = [];
    this.weekendState = {
      weekend,
      sessionIndex: 0,
      sessionResults: weekend.sessions.map(() => "pending"),
      phase: "ready",
      options: [],
      message: "",
      rerollsRemaining: 0,
      replacementsRemaining: 0,
      replacementMode: false,
      debugPaused: false,
      showRoute: false,
      editRoute: false,
      routeLoading: false,
      routeError: "",
      selectedWaypoint: null,
      elapsed: 0,
      markerLoading: false,
      markerError: "",
      practice: null,
      classification: null,
      sprintGrid: null,
      grandPrixGrid: null,
      race: null,
      sprintRaceTime: null,
      trackEvolution: createTrackEvolution(),
      setup: { tyre: "Soft", fuel: 100 },
      tyreInventories: Object.fromEntries(DRIVERS.map((driver) => [driver.name, newTyreInventory(this.balance)])),
    };
    this.defaultSetupTyre();
    this.resetSessionWeather();
    const championship = this.rootElement.querySelector(".pit-wall-championship");
    championship.innerHTML = `<strong>${this.seasonYear || 2027} Championship</strong>
      <span>Round ${weekend.round} / ${WEEKENDS.length}</span>
      ${this.seasonWeekends.length !== WEEKENDS.length ? `<span>Selected: ${this.currentRoundIndex + 1} / ${this.seasonWeekends.length}</span>` : ""}
      <progress aria-label="Season progress" max="${this.seasonWeekends.length}" value="${this.roundsCompleted}"></progress>`;
    championship.hidden = false;
    const mainPanel = this.rootElement.querySelector(".pit-wall-track-display");
    this.renderProfile("Race Weekend Ready");
    mainPanel.classList.add("pit-wall-weekend-display");
    mainPanel.innerHTML = `
      <section class="pit-wall-weekend" aria-labelledby="pit-wall-weekend-title">
        <header class="pit-wall-weekend-banner">
          <div class="pit-wall-weekend-heading">
            <h4 id="pit-wall-weekend-title" tabindex="-1">${weekend.title}</h4>
            <span>${weekend.dates}</span>
            <span>${weekend.circuitLength || "TBC"}</span>
          </div>
          <div class="pit-wall-weekend-facts">
            <span class="pit-wall-weather-fact" data-weather-current></span>
            <span class="pit-wall-weather-fact" data-weather-forecast></span>
            <span class="pit-wall-weather-fact pit-wall-track-condition" data-weather-track></span>
            <span class="pit-wall-weather-fact" data-track-evolution></span>
          </div>
        </header>
        <ol class="pit-wall-session-tracker" aria-label="Weekend sessions"></ol>
        <div class="pit-wall-session-panel" aria-live="polite"></div>
        <div class="pit-wall-circuit">
          <div class="pit-wall-circuit-lap" data-circuit-lap hidden></div>
          ${weekend.image ? `<img src="${weekend.image}" alt="${weekend.name} circuit map">` : `
            <div class="pit-wall-circuit-placeholder">
              <strong>Track Layout Coming Soon</strong>
              <span>${weekend.track}</span>
              <span>${weekend.country} · Round ${weekend.round}</span>
              <span>${weekend.format}</span>
              <span>Circuit Length: ${weekend.circuitLength || "TBC"} · Lap Count: ${weekend.laps || "TBC"}</span>
            </div>
          `}
        </div>
      </section>
    `;
    const image = mainPanel.querySelector(".pit-wall-circuit img");
    image?.addEventListener("error", () => {
      const message = document.createElement("p");
      message.className = "pit-wall-circuit-error";
      message.textContent = `The ${weekend.name} circuit image could not be loaded.`;
      image.replaceWith(message);
      console.error(message.textContent);
    });
    this.renderSession();
    mainPanel.querySelector("#pit-wall-weekend-title").focus();
  }

  renderTiming() {
    const state = this.weekendState;
    const timingPanel = this.rootElement.querySelector(".pit-wall-panel-right .pit-wall-panel-content");
    if (this.isTimedSession()) {
      timingPanel.innerHTML = `
        <div class="pit-wall-timing-live">
          <section class="pit-wall-telemetry" aria-label="Telemetry Summary">
            <p class="pit-wall-placeholder-label">Telemetry Summary</p>
            <dl>
              <div class="pit-wall-gauge-row"><dt>Tyre Condition</dt>
                <dd class="pit-wall-gauge" role="meter" aria-label="Tyre condition" aria-valuemin="0" aria-valuemax="100"><span></span></dd></div>
              <div class="pit-wall-gauge-row"><dt>Fuel Load</dt>
                <dd class="pit-wall-gauge" role="meter" aria-label="Fuel load" aria-valuemin="0" aria-valuemax="100"><span></span></dd></div>
              <div class="pit-wall-fuel-readout"><dt data-timing="fuel-percent"></dt><dd data-timing="fuel-range"></dd></div>
              <div><dt>${this.isRace() ? "Race Lap" : "Session Time Remaining"}</dt><dd data-timing="remaining"></dd></div>
            </dl>
          </section>
          <section class="pit-wall-lap-history" aria-label="Lap History">
            <p class="pit-wall-placeholder-label">Lap History</p>
            <ol class="pit-wall-lap-list" tabindex="0" aria-label="Lap history"></ol>
          </section>
        </div>`;
      this.updateTiming();
      return;
    }
    const weekend = state.weekend;
    timingPanel.innerHTML = `
      <div class="pit-wall-weekend-overview">
        <p class="pit-wall-placeholder-label">Weekend Overview</p>
        <dl>
          <dt>Weather</dt><dd>${state.weather?.weather || "Not available"}</dd>
          <dt>Circuit Length</dt><dd>${weekend.circuitLength || "TBC"}</dd>
          <dt>Lap Count</dt><dd>${weekend.laps ? `${weekend.laps} Laps` : "TBC"}</dd>
          <dt>Weekend Format</dt><dd>${weekend.format}</dd>
        </dl>
      </div>
    `;
  }

  updateTiming() {
    this.updateTyreInventory();
    this.updateEnginePanel();
    const lapDisplay = this.rootElement.querySelector("[data-circuit-lap]");
    if (lapDisplay) {
      const state = this.weekendState;
      lapDisplay.hidden = state.phase !== "running" || !state.practice;
      if (!lapDisplay.hidden) {
        const total = this.isRace() ? state.race.laps : null;
        const lap = total ? Math.min(state.practice.completedLaps + 1, total) : state.practice.completedLaps + 1;
        lapDisplay.textContent = `Lap ${lap}${total ? ` / ${total}` : ""}`;
      }
    }
    const timing = this.rootElement.querySelector(".pit-wall-telemetry");
    if (!timing) return;
    const practice = this.weekendState.practice;
    const useSetupFuel = !practice || (!this.isRace() && !practice.terminated && ["stopped", "entering"].includes(practice.pitState));
    const fuel = useSetupFuel ? this.weekendState.setup.fuel : practice.fuel;
    const mode = practice ? practice.mode : this.weekendState.setup.mode || "Balanced";
    const rate = fuelPerLap(this.balance, mode, practice ? practice.upgrades : this.activeDiscoveries(),
      practice ? practice.circuitLength : parseFloat(this.weekendState.weekend.circuitLength),
      practice ? practice.engine : this.driverProfile(this.driver).engine);
    const laps = practice ? practice.lapTimes : [];
    const values = {
      remaining: this.isRace() ? `${practice ? Math.min(practice.completedLaps + 1, this.weekendState.race.laps) : 1} / ${this.weekendState.race?.laps || this.raceLaps()}`
        : formatSessionTime((this.isQualifying() ? SPRINT_QUALIFYING_DURATION : PRACTICE_DURATION)
          - (practice ? practice.elapsed : 0)),
      "fuel-percent": `${Math.round(fuel * 10) / 10}%`,
      "fuel-range": rate > 0 ? `~${(fuel / rate).toFixed(1)} laps remaining` : "No fuel use",
    };
    Object.entries(values).forEach(([key, value]) => {
      const field = timing.querySelector(`[data-timing="${key}"]`);
      if (field.textContent !== String(value)) field.textContent = value;
    });
    for (const [label, value] of [
      ["Tyre condition", practice ? 100 - practice.tyreWear : 100],
      ["Fuel load", fuel],
    ]) {
      const meter = timing.querySelector(`[aria-label="${label}"]`);
      const level = Math.max(0, Math.min(100, value));
      const colour = `hsl(${level * 1.2}, 80%, 45%)`;
      meter.setAttribute("aria-valuenow", String(Math.round(level)));
      meter.style.borderColor = colour;
      meter.firstElementChild.style.width = `${level}%`;
      meter.firstElementChild.style.backgroundColor = colour;
    }
    const list = this.rootElement.querySelector(".pit-wall-lap-list");
    const running = this.weekendState.phase === "running" && practice && !this.playerSessionEnded()
      && (practice.pitState === "none" || practice.pitState === "called");
    const qualifying = this.isQualifying();
    const version = `${laps.length}:${running}:${qualifying && practice?.outLap}:${qualifying && practice?.lapValid}`;
    if (list.dataset.version !== version) {
      let fastest = -1;
      laps.forEach((lap, index) => {
        if (fastest < 0 || lap <= laps[fastest]) fastest = index;
      });
      const rows = laps.map((lap, index) => `
        <li class="pit-wall-lap-entry${index === fastest ? " is-fastest" : ""}"${index === fastest ? ` aria-label="Lap ${index + 1}, ${formatLapTime(lap)}, fastest lap"` : ""}>
          <span>Lap ${index + 1}</span> <span>${formatLapTime(lap)}</span>
        </li>`).reverse();
      if (running) rows.unshift(`
        <li class="pit-wall-lap-entry is-current">
          <span>${qualifying && practice.outLap ? "Out Lap" : `Lap ${laps.length + 1}`}</span>
          <span>${qualifying ? practice.outLap ? "Warming" : !practice.lapValid ? "Low Fuel" : "Flying" : this.isRace() ? "Racing" : "In Progress"}</span>
        </li>`);
      if (!rows.length) rows.push('<li class="pit-wall-lap-empty">No laps yet</li>');
      list.innerHTML = rows.join("");
      list.dataset.version = version;
    }
    const goal = this.rootElement.querySelector("[data-practice-goal]");
    const goalText = laps.length >= MINIMUM_LAPS
      ? "Discovery goal achieved" : `Discovery data: ${laps.length} / ${MINIMUM_LAPS} laps`;
    if (goal && goal.textContent !== goalText) goal.textContent = goalText;
    const qualifyingStatus = this.rootElement.querySelector("[data-qualifying-status]");
    if (qualifyingStatus && practice) {
      qualifyingStatus.textContent = !running ? "In garage"
        : practice.outLap ? "Out Lap · Tyres Warming"
          : !practice.lapValid || practice.fuel <= 0 ? "Flying Lap · Insufficient Fuel"
            : "Flying Lap";
    }
    const raceStatus = this.rootElement.querySelector("[data-race-status]");
    if (raceStatus && this.weekendState.race) {
      const race = this.weekendState.race;
      raceStatus.textContent = race.started ? `Lap ${Math.min(practice.completedLaps + 1, race.laps)} / ${race.laps}` : "Starting lights";
    }
    this.updateCommand();
    this.updateClassification();
  }

  renderCommand() {
    const state = this.weekendState;
    const content = this.rootElement.querySelector(".pit-wall-command-body > .pit-wall-panel-content");
    let status = "";
    const practiceAvailable = state && this.isTimedSession() && (state.phase === "ready" || state.phase === "running");
    const running = practiceAvailable && state.phase === "running";
    if (state && practiceAvailable) {
      const race = this.isRace();
      const session = state.weekend.sessions[state.sessionIndex];
      status = `<strong class="pit-wall-session-name" tabindex="-1" aria-label="${session}${!running && race ? " · Race Setup" : ""}" data-short="${SESSION_SHORT_LABELS[session] || session}${!running && race ? " · Race Setup" : ""}">${session}${!running && race ? " · Race Setup" : ""}</strong>
        ${running ? `<span class="pit-wall-session-running">${state.debugPaused ? "Paused (Route Debug)" : state.practice.speed === 0 ? "Paused" : "Running..."}</span>
          ${race ? '<span data-race-status>Starting lights</span>' : this.isQualifying() ? '<span data-qualifying-status>In garage</span>' : '<span data-practice-goal></span>'}
          <span data-pit-status role="status"></span>` : this.isGrandPrix()
          ? "<span>Two dry compounds · wet exempt</span>" : "<span>Ready</span>"}`;
    } else if (state?.phase === "complete") {
      status = this.currentRoundIndex === this.seasonWeekends.length - 1 ? "Season Complete" : "Weekend Complete";
    } else if (state?.phase === "review" || state?.phase === "discovery") {
      status = `${state.weekend.sessions[state.sessionIndex]} · ${state.phase === "review" ? "Complete" : "Engineering Discovery"}`;
    }
    this.rootElement.querySelector(".pit-wall-command-status").innerHTML = status;
    this.updateTyreInventory();
    if (!practiceAvailable) {
      if (state?.phase === "complete" && this.currentRoundIndex === this.seasonWeekends.length - 1) {
        content.innerHTML = '<div class="pit-wall-command-controls"><div class="pit-wall-command-actions"><button type="button" class="pit-wall-discovery-action" data-action="start-next-season">Start New Season</button></div></div>';
        content.querySelector('[data-action="start-next-season"]').addEventListener("click", () => {
          if (this.saveCareer()) this.startDraft();
        });
        return;
      }
      if (state?.phase === "review" || state?.phase === "discovery"
        || (state?.phase === "complete" && this.currentRoundIndex < this.seasonWeekends.length - 1)) {
        const review = state.phase === "review";
        const complete = state.phase === "complete";
        const enoughData = review && (this.isRace() || this.isQualifying() || state.practice.lapTimes.length >= MINIMUM_LAPS);
        const action = complete ? '<button type="button" class="pit-wall-discovery-action" data-action="next-round">Proceed To Next Round</button>'
          : review ? `<button type="button" class="pit-wall-discovery-action" data-action="continue-review">${this.isRace() || this.isQualifying() ? "Continue" : enoughData ? "Choose Engineering Discovery" : "Continue to Next Session"}</button>`
            : `${state.rerollsRemaining ? `<button type="button" class="pit-wall-discovery-action" data-action="reroll-discoveries">Reroll all (${state.rerollsRemaining})</button>` : ""}
              ${state.replacementsRemaining ? `<button type="button" class="pit-wall-discovery-action" data-action="replace-discovery" aria-pressed="${state.replacementMode}">Reroll one (${state.replacementsRemaining})</button>` : ""}`;
        content.innerHTML = `<div class="pit-wall-command-controls"><div class="pit-wall-command-operations">
          <div class="pit-wall-command-actions">${action}</div></div></div>`;
        content.querySelector('[data-action="next-round"]')?.addEventListener("click", () => {
          if (this.weekendState !== state || state.phase !== "complete") return;
          this.currentRoundIndex += 1;
          this.renderWeekend(this.seasonWeekends[this.currentRoundIndex]);
          this.saveCareer();
        });
        content.querySelector('[data-action="continue-review"]')?.addEventListener("click", () => {
          if (state.phase !== "review") return;
          if (enoughData) this.offerDiscoveries();
          else this.advanceSession(this.isPractice() ? "No discovery awarded: insufficient data." : "Qualifying complete.");
        });
        content.querySelector('[data-action="reroll-discoveries"]')?.addEventListener("click", () => this.rerollDiscoveries());
        content.querySelector('[data-action="replace-discovery"]')?.addEventListener("click", () => {
          state.replacementMode = !state.replacementMode;
          this.renderSession();
          this.rootElement.querySelector('[data-action="replace-discovery"]').focus();
        });
        return;
      }
      content.innerHTML = `<div class="pit-wall-placeholder-block">
        <p class="pit-wall-placeholder-label">Radio & Strategy Controls</p>
        <p class="pit-wall-placeholder-info">Controls are available during practice, qualifying and races.</p>
      </div>`;
      return;
    }
    const race = this.isRace();
    if (!running && !race) {
      content.innerHTML = `<div class="pit-wall-command-controls"><div class="pit-wall-command-operations">
        <div class="pit-wall-command-actions"><button type="button" class="pit-wall-discovery-action" data-action="start-session">Start Session</button></div></div></div>`;
      content.querySelector('[data-action="start-session"]').addEventListener("click", () => this.startSession());
      return;
    }
    content.innerHTML = `
      <div class="pit-wall-command-controls">
        <div class="pit-wall-command-group" role="group" aria-label="Driver mode">
          <span class="pit-wall-command-group-label">Driver Mode</span>
          <div class="pit-wall-command-group-controls">
          ${Object.keys(this.balance.modes).map((mode) =>
    `<button type="button" class="pit-wall-discovery-action" data-driver-mode="${mode}">${mode}</button>`).join("")}
          </div>
        </div>
        <div class="pit-wall-command-group" role="group" aria-label="${running ? "Next stint tyre" : "Starting tyre"}">
          <span class="pit-wall-command-group-label">Next Tyre</span>
          <div class="pit-wall-command-group-controls pit-wall-setup-tyres">
            ${[...DRY_TYRES, ...WET_TYRES].map((tyre) =>
    `<button type="button" class="pit-wall-discovery-action" data-setup-tyre="${tyre}" data-tyre="${tyre}" aria-pressed="false" aria-expanded="false" aria-controls="pit-wall-tyre-sets">${tyre}</button>`).join("")}
          </div>
          <div class="pit-wall-tyre-selection" id="pit-wall-tyre-sets" hidden>
            <label>Available tyre sets
              <select data-setup-tyre-set aria-label="Available tyre sets" size="8"></select>
            </label>
          </div>
        </div>
        <div class="pit-wall-command-group" role="group" aria-label="${running ? "Next fuel" : "Starting fuel"}">
          <span class="pit-wall-command-group-label">${running ? "Next Fuel" : "Starting Fuel"}</span>
          <label class="pit-wall-setup-fuel">
            <input type="range" aria-label="${running ? "Next Fuel" : "Starting Fuel"}" min="${this.isQualifying() ? ".1" : "10"}" max="100" step=".1" value="${state.setup.fuel}" data-setup-fuel>
            <output data-setup-fuel-value>${state.setup.fuel}%</output>${!running ? '<span data-setup-range></span>' : ""}
          </label>
        </div>
        <div class="pit-wall-command-operations">
          <div class="pit-wall-operational-controls">
          ${running ? `<div class="pit-wall-command-group" role="group" aria-label="Session speed">
            <span class="pit-wall-command-group-label">Session Speed</span>
            <div class="pit-wall-speed-buttons">
            ${[0, 1, 10, 50].map((speed) => `<button type="button" class="pit-wall-discovery-action" data-speed="${speed}" aria-pressed="${state.practice.speed === speed}"${speed === 0 ? ' aria-label="Pause"' : ""}>${speed === 0 ? "⏸" : `${speed}x`}</button>`).join("")}
            </div>
          </div>` : ""}
          <div class="pit-wall-command-actions">
          ${running ? `
          <button type="button" class="pit-wall-discovery-action" data-action="call-pit" disabled>Call To Pit</button>
          <button type="button" class="pit-wall-discovery-action" data-action="send-out" disabled${race ? " hidden" : ""}>Send Out</button>
          <button type="button" class="pit-wall-discovery-action" data-action="complete-session"${this.hasSessionRoute() && !this.routeMarker ? " disabled" : ""}>Complete Session</button>` : '<button type="button" class="pit-wall-discovery-action" data-action="start-session">Start Race</button>'}
          </div>
          </div>
        </div>
      </div>`;
    content.querySelector('[data-action="start-session"]')?.addEventListener("click", () => this.startSession());
    content.querySelector('[data-action="complete-session"]')?.addEventListener("click", () => this.completeSession());
    content.querySelectorAll("[data-speed]").forEach((button) => {
      button.addEventListener("click", () => this.setPracticeSpeed(Number(button.dataset.speed)));
    });
    const sync = () => {
      if (!running) return state.phase === "ready";
      if (this.sessionTimer != null && this.syncPracticeClock()) {
        this.completeSession();
        return false;
      }
      return state.phase === "running" && !state.opportunityCards && !this.playerSessionEnded();
    };
    content.querySelectorAll("[data-driver-mode]").forEach((button) => {
      button.addEventListener("click", () => {
        if (!sync()) return;
        if (!running) {
          state.setup.mode = button.dataset.driverMode;
          this.updateTiming();
          this.saveCareer();
          return;
        }
        if (race && (state.race.entries.find((entry) => entry.player).retired
          || state.race.entries.find((entry) => entry.player).finishedAt !== null)) return;
        setDriverMode(state.practice, button.dataset.driverMode);
        this.updateTiming();
      });
    });
    content.querySelector('[data-action="call-pit"]')?.addEventListener("click", () => {
      if (!sync()) return;
      if (state.practice.pitState === "called") cancelPitCall(state.practice);
      else callToPit(state.practice);
      this.updateTiming();
    });
    content.querySelector('[data-action="send-out"]')?.addEventListener("click", () => {
      if (!sync()) return;
      const set = selectTyreSet(state.tyreInventories[this.driver.name], state.setup.tyre, state.setup.tyreSetId);
      if (!set) {
        this.saveFeedback("Choose a usable tyre set.", true);
        return;
      }
      if (sendPracticeOut(state.practice, state.setup)) {
        mountTyreSet(state.practice, set, state.weekend.sessions[state.sessionIndex]);
        updateLapTarget(state.practice);
        if (!state.startingSetup) state.startingSetup = { tyre: state.practice.tyre, fuel: state.practice.fuel };
        this.routeMarker?.update();
        this.updateTiming();
      }
    });
    const tyreMenu = content.querySelector(".pit-wall-tyre-selection");
    const closeTyreMenu = () => {
      tyreMenu.hidden = true;
      content.querySelectorAll("[data-setup-tyre]").forEach((button) => button.setAttribute("aria-expanded", "false"));
    };
    content.querySelectorAll("[data-setup-tyre]").forEach((button) => {
      button.addEventListener("click", () => {
        if (!sync()) return;
        const sameOpen = !tyreMenu.hidden && state.setup.tyre === button.dataset.setupTyre;
        const set = selectTyreSet(state.tyreInventories[this.driver.name], button.dataset.setupTyre);
        if (!set) {
          this.saveFeedback("Choose a usable tyre set.", true);
          return;
        }
        if (state.setup.tyre !== set.compound) {
          state.setup.tyre = set.compound;
          state.setup.tyreSetId = set.id;
        }
        this.updateTiming();
        if (!running) this.saveCareer();
        tyreMenu.hidden = sameOpen;
        content.querySelectorAll("[data-setup-tyre]").forEach((item) =>
          item.setAttribute("aria-expanded", String(!sameOpen && item === button)));
      });
    });
    content.addEventListener("click", (event) => {
      if (!event.target.closest("[data-setup-tyre], .pit-wall-tyre-selection")) closeTyreMenu();
    });
    content.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !tyreMenu.hidden) {
        closeTyreMenu();
        content.querySelector(`[data-setup-tyre="${state.setup.tyre}"]`)?.focus();
      }
    });
    content.querySelector("[data-setup-tyre-set]").addEventListener("change", (event) => {
      if (!sync()) return;
      const set = state.tyreInventories[this.driver.name].find((item) =>
        item.id === event.currentTarget.value && item.compound === state.setup.tyre && item.condition > 0);
      if (!set) {
        this.saveFeedback("Choose a usable tyre set.", true);
        this.updateTiming();
        return;
      }
      state.setup.tyre = set.compound;
      state.setup.tyreSetId = set.id;
      closeTyreMenu();
      this.updateTiming();
      if (!running) this.saveCareer();
    });
    content.querySelector("[data-setup-fuel]").addEventListener("input", (event) => {
      const fuel = Number(event.currentTarget.value);
      if (!sync()) return;
      if (race && running) {
        this.updateTiming();
        return;
      }
      state.setup.fuel = fuel;
      this.updateTiming();
    });
    content.querySelector("[data-setup-fuel]").addEventListener("change", () => {
      if (state.phase === "ready") this.saveCareer();
    });
    this.updateCommand();
  }

  updateCommand() {
    const state = this.weekendState;
    if (!state || !this.isTimedSession() || !["ready", "running"].includes(state.phase)) return;
    const practice = state.practice;
    const content = this.rootElement.querySelector(".pit-wall-command-body > .pit-wall-panel-content");
    if (!content.querySelector("[data-setup-fuel]")) return;
    const inventory = state.tyreInventories[this.driver.name];
    const availableSets = inventory.filter((set) => set.condition > 0);
    const sets = availableSets.filter((set) => set.compound === state.setup.tyre);
    if (!sets.some((set) => set.id === state.setup.tyreSetId && set.compound === state.setup.tyre)) {
      const set = selectTyreSet(inventory, state.setup.tyre) || this.defaultSetupTyre();
      state.setup.tyreSetId = set?.id;
      if (set) state.setup.tyre = set.compound;
    }
    const selector = content.querySelector("[data-setup-tyre-set]");
    const conditionBand = (condition) => Math.round(condition) >= 75 ? "green" : Math.round(condition) >= 50 ? "yellow" : Math.round(condition) >= 25 ? "orange" : "red";
    content.querySelectorAll("[data-setup-tyre]").forEach((button) => {
      button.disabled = this.playerSessionEnded() || !availableSets.some((set) => set.compound === button.dataset.setupTyre);
      button.setAttribute("aria-pressed", String(button.dataset.setupTyre === state.setup.tyre));
    });
    const selectedSets = availableSets.filter((set) => set.compound === state.setup.tyre);
    const signature = JSON.stringify([selectedSets.map((set) => [set.id, Math.round(set.condition), conditionBand(set.condition), set.history.length]), state.setup.tyreSetId]);
    if (selector.dataset.signature !== signature) {
      selector.dataset.signature = signature;
      selector.replaceChildren(...selectedSets.map((set) => {
        const option = document.createElement("option");
        option.value = set.id;
        option.dataset.condition = conditionBand(set.condition);
        option.textContent = `${set.compound} #${inventory.filter((item) => item.compound === set.compound).indexOf(set) + 1} · ${Math.round(set.condition)}%${set.history.length ? " used" : " fresh"}`;
        return option;
      }));
      if (!selectedSets.length) selector.add(new Option("No usable tyre sets available", ""));
      selector.size = Math.max(1, Math.min(8, selectedSets.length));
      selector.value = state.setup.tyreSetId || "";
    }
    const selected = selectedSets.find((set) => set.id === state.setup.tyreSetId);
    selector.dataset.condition = selected ? conditionBand(selected.condition) : "unavailable";
    selector.disabled = !selectedSets.length || this.playerSessionEnded();
    content.querySelector("[data-setup-fuel]").value = String(state.setup.fuel);
    const race = this.isRace();
    content.querySelector("[data-setup-fuel]").disabled = race && state.phase === "running";
    const rate = fuelPerLap(this.balance, practice ? practice.mode : state.setup.mode || "Balanced", this.activeDiscoveries(),
      practice ? practice.circuitLength : parseFloat(state.weekend.circuitLength),
      practice ? practice.engine : this.driverProfile(this.driver).engine);
    content.querySelector("[data-setup-fuel-value]").textContent = `${state.setup.fuel}%`;
    const setupRange = content.querySelector("[data-setup-range]");
    if (setupRange) setupRange.textContent = rate > 0 ? `≈ ${(state.setup.fuel / rate).toFixed(1)} laps` : "No fuel use";
    if (!practice) {
      if (race) content.querySelectorAll("[data-driver-mode]").forEach((button) => {
        button.setAttribute("aria-pressed", String(button.dataset.driverMode === (state.setup.mode || "Balanced")));
      });
      return;
    }
    content.querySelectorAll("[data-driver-mode]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.driverMode === practice.mode));
    });
    const call = content.querySelector('[data-action="call-pit"]');
    if (!call) return;
    const racer = race ? state.race.entries.find((entry) => entry.player) : null;
    const ended = this.playerSessionEnded();
    content.querySelectorAll("[data-driver-mode], [data-speed]").forEach((button) => {
      button.disabled = ended || Boolean(state.opportunityCards);
    });
    const complete = content.querySelector('[data-action="complete-session"]');
    if (complete) complete.disabled = Boolean(state.opportunityCards) || (this.hasSessionRoute() && !this.routeMarker);
    if (ended) content.querySelector("[data-setup-fuel]").disabled = true;
    const runningStatus = this.rootElement.querySelector(".pit-wall-session-running");
    if (ended && runningStatus) runningStatus.textContent = "Session Ended";
    const onTrack = !ended && ["none", "called"].includes(practice.pitState)
      && (!race || (state.race.started && !racer.retired && racer.finishedAt === null));
    call.disabled = Boolean(state.opportunityCards) || !onTrack || practice.speed === 0 || state.debugPaused
      || !["none", "called"].includes(practice.pitState) || (race && (!state.race.started
      || racer.retired || racer.finishedAt !== null
      || (practice.pitState !== "called" && !tyreAvailable(state.tyreInventories[this.driver.name], this.balance, state.setup.tyre))));
    call.textContent = practice.pitState === "called" ? "Cancel Pit Call" : "Call To Pit";
    const send = content.querySelector('[data-action="send-out"]');
    send.hidden = race || onTrack || ended;
    send.disabled = Boolean(state.opportunityCards) || ended || practice.pitState !== "stopped"
      || !tyreAvailable(state.tyreInventories[this.driver.name], this.balance, state.setup.tyre)
      || (this.hasSessionRoute() && !this.routeMarker);
    const status = this.rootElement.querySelector("[data-pit-status]");
    const fuelShort = race && rate > 0 && practice.fuel / rate + 1e-6
      < state.race.laps - practice.completedLaps - practice.lapProgress;
    const retirementReason = practice.failure || (race && practice.fuel <= 1e-9 ? "Out of fuel" : "");
    const statusText = ended ? [retirementReason, "Retired"].filter(Boolean).join(" · ")
      : race && racer.finishedAt !== null ? "Finished"
      : practice.pitState === "called" ? "Pit requested · awaiting lap end"
      : practice.pitState === "entering" ? `Pit entry · ${Math.ceil(practice.pitRemaining / 1000)}s`
        : practice.pitState === "stopped" ? "In garage · ready to send out"
        : race && !tyreAvailable(state.tyreInventories[this.driver.name], this.balance, state.setup.tyre)
          ? "Select an available tyre for your next stop"
          : fuelShort ? "Fuel short at this mode" : race && !state.race.started ? "On grid" : "On track";
    if (status && status.textContent !== statusText) status.textContent = statusText;
  }

  updateTyreInventory() {
    const display = this.rootElement.querySelector(".pit-wall-tyre-inventory");
    const state = this.weekendState;
    display.hidden = !state;
    if (!state) return;
    display.title = "Fresh and used tyre sets. A dry Grand Prix requires two compounds; intermediate or wet tyres waive the rule.";
    const inventory = state.tyreInventories[this.driver.name];
    const signature = JSON.stringify(inventory.map((set) => [set.id, Math.round(set.condition), set.history.length]));
    if (display.dataset.signature === signature) return;
    display.dataset.signature = signature;
    display.innerHTML = [...DRY_TYRES, ...WET_TYRES].map((tyre) => {
      const sets = inventory.filter((set) => set.compound === tyre);
      return `<span aria-label="${tyre}: ${sets.filter((set) => !set.history.length).length} fresh of ${sets.length} sets">${tyre[0]} ${sets.map((set) =>
        `<span class="pit-wall-tyre-set${set.history.length ? " is-used" : ""}" data-tyre="${tyre}" title="${tyre} ${Math.round(set.condition)}%"></span>`).join("")}</span>`;
    }).join("");
  }

  clearSessionTimer() {
    if (this.sessionTimer != null) {
      clearInterval(this.sessionTimer);
      this.sessionTimer = null;
    }
  }

  clearRouteMarker() {
    this.routeMarkers?.forEach((marker) => marker.remove());
    this.routeMarkers = [];
    this.routeMarker = null;
    this.rootElement.querySelectorAll("[data-sprint-overlay]").forEach((element) => element.remove());
    this.rootElement.querySelector(".pit-wall-circuit")?.classList.remove("has-schematic");
  }

  hasMappedRoute() {
    return Boolean(this.weekendState.weekend.mappedRoute) && this.isTimedSession();
  }

  hasSessionRoute() {
    return this.hasMappedRoute() || this.isRace();
  }

  routeFilename(weekend) {
    return `${weekend.routeId || weekend.id}-route.json`;
  }

  async readTrackRoute(state) {
    const cached = this.routes.get(state.weekend.id);
    if (cached) return cached;
    const image = this.rootElement.querySelector(".pit-wall-circuit img");
    if (!image) throw new Error("Circuit image is unavailable");
    await image.decode();
    return loadRoute(this.routeFilename(state.weekend), image.naturalWidth, image.naturalHeight);
  }

  mountTrackRouteDebug(state, route) {
    this.routeOverlay?.remove();
    this.routeOverlay = mountRouteDebug(this.rootElement.querySelector(".pit-wall-circuit"),
      route, driverInitials(this.driver), (index, point) => {
        state.selectedWaypoint = index;
        const selected = this.rootElement.querySelector("[data-route-selected]");
        if (selected) selected.textContent = `Waypoint ${index} · ${point[0]}, ${point[1]}`;
      }, state.weekend.name);
    this.routeOverlay.setEditing(state.editRoute);
  }

  isPractice() {
    const state = this.weekendState;
    return (state.weekend.sessions[state.sessionIndex] || "").startsWith("Practice ");
  }

  isSprintQualifying() {
    const state = this.weekendState;
    return state.weekend.sessions[state.sessionIndex] === "Sprint Qualifying";
  }

  isQualifying() {
    return this.isSprintQualifying() || this.weekendState.weekend.sessions[this.weekendState.sessionIndex] === "Qualifying";
  }

  isSprintRace() {
    const state = this.weekendState;
    return state.weekend.sessions[state.sessionIndex] === "Sprint Race";
  }

  isGrandPrix() {
    return this.weekendState.weekend.sessions[this.weekendState.sessionIndex] === "Grand Prix";
  }

  isRace() {
    return this.isSprintRace() || this.isGrandPrix();
  }

  raceLaps() {
    const weekend = this.weekendState.weekend;
    return this.isGrandPrix() ? weekend.laps || Math.ceil(305 / parseFloat(weekend.circuitLength))
      : Math.ceil(100 / parseFloat(weekend.circuitLength));
  }

  isTimedSession() {
    return this.isPractice() || this.isQualifying() || this.isRace();
  }

  weatherEventContext() {
    return { ...this.weekendState.weekend.weatherEvent };
  }

  resetSessionWeather() {
    const state = this.weekendState;
    state.weather = createSessionWeather(this.weatherEventContext(), state.sessionIndex, this.balance);
  }

  updateWeatherDisplay() {
    const weather = this.weekendState?.weather;
    if (!weather) return;
    const current = this.rootElement.querySelector("[data-weather-current]");
    const forecast = this.rootElement.querySelector("[data-weather-forecast]");
    const track = this.rootElement.querySelector("[data-weather-track]");
    if (!current || !forecast || !track) return;
    const forecastText = weatherForecast(weather);
    const forecastWeather = Object.keys(WEATHER_ICONS).find((condition) => forecastText.startsWith(condition));
    const renderWeather = (element, label, icon, text) => {
      const doc = element.ownerDocument;
      const parts = [doc.createTextNode(`${label}: `)];
      if (icon) {
        const symbol = doc.createElement("span");
        symbol.className = "pit-wall-weather-icon";
        symbol.textContent = icon;
        parts.push(symbol, doc.createTextNode(" "));
      }
      parts.push(doc.createTextNode(text));
      element.replaceChildren(...parts);
    };
    renderWeather(current, "Weather", WEATHER_ICONS[weather.weather], weather.weather);
    renderWeather(forecast, "Forecast", forecastWeather ? WEATHER_ICONS[forecastWeather] : "", forecastText);
    track.textContent = `Track: ${trackCondition(weather.moisture)}`;
    const evolution = this.rootElement.querySelector("[data-track-evolution]");
    if (evolution) evolution.textContent = `Track Evolution: ${Math.round(this.weekendState.trackEvolution.rubber)}%`;
    track.dataset.condition = trackCondition(weather.moisture).toLowerCase();
  }

  playerSessionEnded() {
    const state = this.weekendState;
    if (!state?.practice || state.phase !== "running") return false;
    return this.isRace() ? state.race.entries.find((entry) => entry.player).retired : state.practice.terminated;
  }

  async loadSessionChallenges(panel, race) {
    const state = this.weekendState;
    const requestId = this.sessionChallengeRequest = (this.sessionChallengeRequest || 0) + 1;
    const status = panel.querySelector("[data-session-cloud-status]");
    const sessionType = state.weekend.sessions[state.sessionIndex];
    const board = race ? (this.isSprintRace() ? "Sprint Race" : "Grand Prix")
      : this.isQualifying() ? (this.isSprintQualifying() ? "Sprint Qualifying" : "Qualifying") : "Practice";
    const filters = {
      track: state.weekend.track, generator_version: WEATHER_GENERATOR_VERSION, balance_version: BALANCE_VERSION,
      track_pack_version: TRACK_PACK_VERSION, weather_seed: null,
    };
    panel.querySelector("tbody").replaceChildren();
    try {
      filters.weather_seed = this.weatherEventContext().seed;
      const entries = await fetchSessionChallenges(this.cloudConfig(), filters, board, this.cloudFetch);
      this.logCloudTransaction("Retrieval", true, sessionType, { board, ...filters }, {
        recordsRetrieved: entries.length, records: entries.slice(0, 10),
      });
      if (!panel.isConnected || this.weekendState !== state || state.phase !== "review"
        || requestId !== this.sessionChallengeRequest) return;
      this.renderCloudRows(panel.querySelector("tbody"), entries, race);
      status.textContent = this.lastCloudResult && !this.lastCloudResult.standard_balance
        ? "Custom-balance results are not eligible for Community Records."
        : entries.length ? "" : "No matching community results yet.";
    } catch (error) {
      this.logCloudTransaction("Retrieval", false, sessionType, { board, ...filters }, {
        error: error.message, databaseResponse: error.databaseResponse || null,
      });
      if (panel.isConnected && this.weekendState === state && state.phase === "review"
        && requestId === this.sessionChallengeRequest) {
        status.textContent = `Community results unavailable: ${error.message}`;
      }
    }
  }

  renderSession() {
    const state = this.weekendState;
    this.updateWeatherDisplay();
    const tracker = this.rootElement.querySelector(".pit-wall-session-tracker");
    const panel = this.rootElement.querySelector(".pit-wall-session-panel");
    const circuit = this.rootElement.querySelector(".pit-wall-circuit");
    const tools = this.rootElement.querySelector(".pit-wall-route-tools");
    tools.innerHTML = "";
    tools.hidden = true;
    panel.hidden = false;
    circuit.hidden = Boolean(state.opportunityCards) || state.phase === "discovery" || state.phase === "review" || state.phase === "complete";
    if (!state.showRoute || !["ready", "running"].includes(state.phase)) {
      this.routeOverlay?.remove();
      this.routeOverlay = null;
    }
    panel.classList.toggle("is-discovery", state.phase === "discovery" || Boolean(state.opportunityCards));
    panel.classList.toggle("is-review", state.phase === "review");
    panel.classList.toggle("is-complete", state.phase === "complete");
    this.rootElement.querySelector(".pit-wall-driver-details")?.classList.toggle("is-active", state.phase === "running");
    this.renderTiming();
    this.renderCommand();
    this.updateEnginePanel();
    this.updateClassification();
    tracker.innerHTML = state.weekend.sessions.map((session, index) => {
      const completed = state.sessionResults[index] !== "pending";
      const current = index === state.sessionIndex && !completed && state.phase !== "complete";
      const label = completed ? "Completed" : current ? "Current" : "Pending";
      const icon = completed ? "&#10003;" : current ? "&#9679;" : "&#183;";
      const shortLabel = SESSION_SHORT_LABELS[session] || session;
      return `<li class="pit-wall-session-step ${label.toLowerCase()}" aria-label="${session}: ${label}" data-short="${icon} ${shortLabel}"${current ? ' aria-current="step" tabindex="-1"' : ""}>${icon} ${session}</li>`;
    }).join("");

    if (state.phase === "complete") {
      panel.innerHTML = `
        <div class="pit-wall-session-complete" tabindex="-1">
          <strong>Weekend Complete</strong>
          <button type="button" class="pit-wall-discovery-action" data-weekend-records>Community Records</button>
          ${state.message ? `<span class="pit-wall-session-notice">${state.message}</span>` : ""}
          ${championshipTable(this.championship)}
        </div>
      `;
      panel.querySelector("[data-weekend-records]").addEventListener("click", () => this.showWeekendRecords());
      return;
    }

    const session = state.weekend.sessions[state.sessionIndex];
    if (state.phase === "review") {
      if (this.isRace()) {
        const driverPanel = this.rootElement.querySelector(".pit-wall-panel-left .pit-wall-panel-content");
        driverPanel.innerHTML = finalRaceTable(state.race);
        const results = driverPanel.querySelector(".pit-wall-final-classification");
        results.addEventListener("click", (event) => {
          const row = event.target.closest("[data-inspect-driver]");
          if (row) this.inspectDriver(row.dataset.inspectDriver);
        });
        results.addEventListener("keydown", (event) => {
          const row = event.target.closest("[data-inspect-driver]");
          if (row && (event.key === "Enter" || event.key === " ")) {
            event.preventDefault();
            this.inspectDriver(row.dataset.inspectDriver);
          }
        });
        panel.innerHTML = `
          <section class="pit-wall-session-review is-race-review" aria-labelledby="pit-wall-review-title">
            <section class="pit-wall-session-cloud" aria-label="Global ${this.isSprintRace() ? "Sprint Race" : "Grand Prix"} Leaderboard">
              <h4 id="pit-wall-review-title" tabindex="-1">Global ${this.isSprintRace() ? "Sprint Race" : "Grand Prix"} Leaderboard</h4>
              <p data-session-cloud-status role="status">Loading community results...</p>
              <div class="pit-wall-session-cloud-scroll" tabindex="0"><table><thead><tr>
                <th scope="col">Pos</th><th scope="col">Player</th><th scope="col">Race Time</th>
              </tr></thead><tbody></tbody></table></div>
            </section>
            ${championshipTable(this.championship)}
            <button type="button" class="pit-wall-review-standings-toggle" aria-pressed="false">Show Standings</button>
            ${this.incidentSummary(state.race.incidents.length)}
          </section>`;
        panel.querySelector(".pit-wall-review-standings-toggle").addEventListener("click", (event) => {
          const review = event.currentTarget.closest(".pit-wall-session-review");
          const showing = review.classList.toggle("is-showing-standings");
          event.currentTarget.textContent = showing ? "Show Leaderboard" : "Show Standings";
          event.currentTarget.setAttribute("aria-pressed", String(showing));
        });
        panel.querySelector("[data-view-incidents]").addEventListener("click", () => {
          this.showListDialog("Race Incident Summary", state.race.incidents.map((incident) =>
            `Lap ${incident.lap} · ${incident.driver}: ${incident.message}`));
        });
        this.loadSessionChallenges(panel, true);
        return;
      }
      if (this.isQualifying()) {
        panel.innerHTML = `
          <section class="pit-wall-session-review is-cloud-review" aria-labelledby="pit-wall-review-title">
            <h4 id="pit-wall-review-title" tabindex="-1">${this.isSprintQualifying() ? "Sprint Qualifying Complete" : "Qualifying Complete"}</h4>
            <section class="pit-wall-session-cloud" aria-label="Global ${this.isSprintQualifying() ? "Sprint Qualifying" : "Qualifying"} Fastest Laps">
              <h4>Global ${this.isSprintQualifying() ? "Sprint Qualifying" : "Qualifying"} Fastest Laps</h4>
              <p data-session-cloud-status role="status">Loading community results...</p>
              <div class="pit-wall-session-cloud-scroll" tabindex="0"><table><thead><tr>
                <th scope="col">Pos</th><th scope="col">Player</th><th scope="col">Fastest Lap</th>
              </tr></thead><tbody></tbody></table></div>
            </section>
          </section>`;
        this.loadSessionChallenges(panel, false);
        return;
      }
      const practice = state.practice;
      const laps = practice.lapTimes;
      const enoughData = laps.length >= MINIMUM_LAPS;
      const average = laps.length ? laps.reduce((sum, lap) => sum + lap, 0) / laps.length : null;
      const feedback = !laps.length ? "Not enough running to assess the car."
        : laps.length === 1 ? "The first timed lap gives us a baseline for the car."
        : laps[laps.length - 1] - Math.min(...laps) >= 1500
          ? "The last lap was less consistent; we can work on the balance."
          : "The car feels stable through medium-speed corners.";
      panel.innerHTML = `
        <section class="pit-wall-session-review" aria-labelledby="pit-wall-review-title">
          <h4 id="pit-wall-review-title" tabindex="-1">Practice Session Complete</h4>
          <div class="pit-wall-review-stats">
            <dl>
              <dt>Laps Completed</dt><dd>${laps.length}</dd>
              <dt>Best Lap</dt><dd class="pit-wall-best-lap">${formatLapTime(laps.length ? Math.min(...laps) : null)}</dd>
              <dt>Average Lap</dt><dd>${formatLapTime(average)}</dd>
              <dt>Session Duration</dt><dd>${formatSessionTime(Math.floor(practice.elapsed / 1000) * 1000)}</dd>
              <dt>Engineering Data Collected</dt><dd>${laps.length} timed ${laps.length === 1 ? "lap" : "laps"}</dd>
            </dl>
          </div>
          <div class="pit-wall-review-feedback">
            <strong>Driver Feedback</strong>
            <p>${feedback}</p>
          </div>
          <div class="pit-wall-review-eligibility">
            ${enoughData ? "Engineering Discovery available." : `Insufficient Data Collected<br>Minimum ${MINIMUM_LAPS} laps required for Engineering Discovery.`}
          </div>
          <section class="pit-wall-session-cloud" aria-label="Global Practice Fastest Laps">
            <h4>Global Practice Fastest Laps</h4>
            <p data-session-cloud-status role="status">Loading community results...</p>
            <div class="pit-wall-session-cloud-scroll" tabindex="0"><table><thead><tr>
              <th scope="col">Pos</th><th scope="col">Player</th><th scope="col">Fastest Lap</th>
            </tr></thead><tbody></tbody></table></div>
          </section>
        </section>`;
      this.loadSessionChallenges(panel, false);
      return;
    }
    if (state.opportunityCards) {
      panel.innerHTML = `<div class="pit-wall-discovery-heading" tabindex="-1">
        <strong>Pit Stop Opportunity</strong><span>Choose one of three cards</span></div>
        <div class="pit-wall-discovery-cards">${state.opportunityCards.map((card, index) => `
          <button type="button" class="pit-wall-discovery-card orange" data-opportunity-index="${index}">
            <span class="pit-wall-discovery-type">Race Opportunity</span>
            <strong class="pit-wall-discovery-name">${card.name}</strong>
            <span class="pit-wall-discovery-description">${card.description}</span>
            <span class="pit-wall-discovery-rarity">${card.rarity} · ${card.rarity === "legendary" ? "This weekend + next weekend" : "This session"}</span>
          </button>`).join("")}</div>`;
      panel.querySelectorAll("[data-opportunity-index]").forEach((button, index) => {
        button.addEventListener("click", () => this.choosePitOpportunity(index));
      });
      panel.querySelector(".pit-wall-discovery-heading").focus();
      return;
    }

    if (state.phase === "discovery") {
      panel.innerHTML = `
        <div class="pit-wall-discovery-heading" tabindex="-1">
          <strong>Session Complete</strong>
          <span>Engineering Discovery Available</span>
          ${state.message ? `<span role="status">${state.message}</span>` : ""}
          ${state.replacementMode ? '<span role="status">Choose a card to reroll.</span>' : ""}
        </div>
        <div class="pit-wall-discovery-cards">
          ${state.options.map((discovery, index) => `
            <button type="button" class="pit-wall-discovery-card ${discovery.rarity}" data-discovery-index="${index}">
              <span class="pit-wall-discovery-type">${discoveryType(discovery.rarity)}</span>
              <strong class="pit-wall-discovery-name">${discovery.name}</strong>
              <span class="pit-wall-discovery-description">${discovery.description}</span>
              <span class="pit-wall-discovery-effect">${this.effectiveDiscovery(discovery).effect}</span>
              <span class="pit-wall-discovery-rarity">${rarityLabel(discovery.rarity)}</span>
            </button>
          `).join("")}
        </div>
      `;
      panel.querySelectorAll("[data-discovery-index]").forEach((button, index) => {
        button.addEventListener("click", () => {
          if (state.replacementMode) this.replaceDiscovery(index);
          else this.chooseDiscovery(index);
        });
      });
      return;
    }

    tools.innerHTML = `
      ${state.phase === "running" && state.markerLoading ? `<p class="pit-wall-session-notice" role="status">Loading ${state.weekend.name} route...</p>` : ""}
      ${state.phase === "running" && state.markerError ? `
        <div class="pit-wall-route-error" role="alert">${state.markerError}
          <button type="button" class="pit-wall-discovery-action" data-action="retry-marker">Retry Route</button>
        </div>
      ` : ""}
      ${["ready", "running"].includes(state.phase) && this.routeDebugEnabled && state.weekend.image ? `
        <div class="pit-wall-route-controls">
          <span>Developer Route Debug</span>
          <button type="button" class="pit-wall-discovery-action" data-action="toggle-route" aria-pressed="${state.showRoute}"${state.routeLoading || state.markerLoading ? " disabled" : ""}>${state.routeLoading ? "Loading Route..." : state.showRoute ? "Hide Route" : "Show Route"}</button>
          ${state.showRoute ? `
            <button type="button" class="pit-wall-discovery-action" data-action="edit-route" aria-pressed="${state.editRoute}">Edit Route</button>
            <button type="button" class="pit-wall-discovery-action" data-action="export-route">Export JSON</button>
            <button type="button" class="pit-wall-discovery-action" data-action="import-route">Import JSON</button>
            <input type="file" accept=".json,application/json" data-route-file hidden>
            <span class="pit-wall-route-selection" data-route-selected>${state.selectedWaypoint !== null ? `Waypoint ${state.selectedWaypoint} · ${this.routes.get(state.weekend.id).points[state.selectedWaypoint].join(", ")}` : ""}</span>
          ` : ""}
          ${state.phase === "running" ? `<button type="button" class="pit-wall-discovery-action" data-action="pause-route-session"${state.routeLoading ? " disabled" : ""}>${state.debugPaused ? "Resume Session" : "Pause Session"}</button>` : ""}
          ${state.routeError ? '<span class="pit-wall-route-error" role="alert" data-route-error></span>' : ""}
        </div>
      ` : ""}
    `;
    tools.hidden = !tools.children.length;
    panel.innerHTML = state.message ? `<p class="pit-wall-session-notice" role="status">${state.message}</p>` : "";
    panel.hidden = !panel.children.length;
    const routeError = tools.querySelector("[data-route-error]");
    if (routeError) routeError.textContent = state.routeError;
    this.updateTiming();
    tools.querySelector('[data-action="retry-marker"]')?.addEventListener("click", () => this.startRouteMarker());
    tools.querySelector('[data-action="toggle-route"]')?.addEventListener("click", () => this.toggleRoute());
    tools.querySelector('[data-action="edit-route"]')?.addEventListener("click", () => {
      state.editRoute = !state.editRoute;
      this.routeOverlay.setEditing(state.editRoute);
      this.renderSession();
      tools.querySelector('[data-action="edit-route"]').focus();
    });
    tools.querySelector('[data-action="export-route"]')?.addEventListener("click", () => {
      const url = URL.createObjectURL(new Blob([JSON.stringify(this.routes.get(state.weekend.id), null, 2) + "\n"], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = this.routeFilename(state.weekend);
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    tools.querySelector('[data-action="import-route"]')?.addEventListener("click", () => {
      tools.querySelector("[data-route-file]").click();
    });
    tools.querySelector("[data-route-file]")?.addEventListener("change", async (event) => {
      const file = event.currentTarget.files[0];
      if (!file) return;
      const route = this.routes.get(state.weekend.id);
      const sessionIndex = state.sessionIndex;
      const request = {};
      state.routeImportRequest = request;
      try {
        const imported = validateRoute(JSON.parse(await file.text()), route.imageWidth, route.imageHeight);
        if (this.weekendState !== state || state.sessionIndex !== sessionIndex || !state.showRoute
          || state.routeImportRequest !== request) return;
        route.points = imported.points;
        state.selectedWaypoint = null;
        state.routeError = "";
        this.mountTrackRouteDebug(state, route);
      } catch (error) {
        if (this.weekendState !== state || state.sessionIndex !== sessionIndex || !state.showRoute
          || state.routeImportRequest !== request) return;
        console.error("Could not import route.", error);
        state.routeError = `Could not import route: ${error.message}`;
      }
      this.renderSession();
    });
    tools.querySelector('[data-action="pause-route-session"]')?.addEventListener("click", () => {
      if (state.debugPaused) {
        state.showRoute = false;
        state.editRoute = false;
        state.routeLoading = false;
        state.routeImportRequest = null;
        state.debugPaused = false;
        this.renderSession();
        if (this.hasSessionRoute()) {
          if (this.routeMarker) {
            this.resumeSessionTimer();
            this.routeMarkers.forEach((marker) => marker.resume());
          }
        } else this.resumeSessionTimer();
      } else {
        this.pauseSessionTimer();
        this.renderSession();
      }
    });
  }

  startSession() {
    const state = this.weekendState;
    if (state.phase !== "ready") return;
    if (this.isRace() && !selectTyreSet(state.tyreInventories[this.driver.name], state.setup.tyre, state.setup.tyreSetId)) {
      this.saveFeedback("Choose an available starting tyre.", true);
      return;
    }
    state.phase = "running";
    state.driverDetailsExpanded = false;
    state.message = "";
    state.elapsed = 0;
    state.debugPaused = this.routeDebugEnabled && state.weekend.id === "bahrain" && !this.isTimedSession();
    state.showRoute = false;
    state.editRoute = false;
    state.routeLoading = false;
    state.routeError = "";
    state.routeImportRequest = null;
    state.selectedWaypoint = null;
    state.markerLoading = false;
    state.markerError = "";
    state.markerRequest = null;
    state.eventFastest = null;
    state.startingSetup = this.isRace() ? { tyre: state.setup.tyre, fuel: state.setup.fuel } : null;
    state.standardBalance = sameBalance(this.balance, createBalance());
    if (this.isRace()) {
      const length = parseFloat(state.weekend.circuitLength);
      if (!Number.isFinite(length) || length <= 0) throw new Error("Sprint circuit length is unavailable");
      const teamSlots = TEAMS.flatMap((team) => [team, team]);
      const playerTeam = teamSlots.findIndex((team) => team.name === this.team.name);
      if (playerTeam < 0) throw new Error(`Unknown sprint team: ${this.team.name}`);
      teamSlots.splice(playerTeam, 1);
      const fallbackGrid = DRIVERS.filter((driver) => driver.name !== this.driver.name)
        .map((driver, index) => ({ driver, team: teamSlots[index], player: false }));
      fallbackGrid.push({ driver: this.driver, team: this.team, player: true });
      const grid = this.isGrandPrix() ? state.grandPrixGrid : state.sprintGrid;
      state.race = createSprintRace(grid?.entries || fallbackGrid, length,
        state.weather.weather, trackCondition(state.weather.moisture), state.setup, this.activeDiscoveries(), this.balance,
        Math.random, { laps: this.raceLaps(), grandPrix: this.isGrandPrix(), profiles: this.profiles(), weatherState: state.weather,
          inventories: state.tyreInventories, sessionName: state.weekend.sessions[state.sessionIndex],
          trackEvolution: state.trackEvolution });
      state.race.entries.forEach((entry) => {
        entry.session.upgrades.push(...this.opportunityUpgrades(this.opportunityOwner(entry)));
        updateLapTarget(entry.session);
      });
      state.race.onPitEntry = (entry) => {
        if (entry.session.terminated || entry.session.completedLaps >= state.race.laps) return false;
        return this.offerPitOpportunity(entry.session, entry);
      };
      state.race.started = false;
      state.race.startElapsed = 0;
      state.race.startDuration = 3000 + 1000 + Math.random() * 1000;
      state.practice = state.race.entries.find((entry) => entry.player).session;
      setDriverMode(state.practice, state.setup.mode || "Balanced");
      for (const entry of state.race.entries) {
        if (!this.championship.some((item) => item.driver.name === entry.driver.name)) {
          this.championship.push({ driver: entry.driver, team: entry.team, player: entry.player, points: 0, order: this.championship.length });
        }
      }
      if (this.seasonRecord) {
        this.seasonRecord.events[`${state.weekend.id}:${state.weekend.sessions[state.sessionIndex]}`] = {
          type: this.isGrandPrix() ? "race" : "sprint", position: null, points: 0,
        };
        try {
          this.persistSeasonRecord();
        } catch (error) {
          this.showSaveError("Could not save career statistics", error);
        }
      }
      this.renderProfile();
    } else if (this.isTimedSession()) {
      const length = parseFloat(state.weekend.circuitLength);
      if (!Number.isFinite(length) || length <= 0) throw new Error("Practice circuit length is unavailable");
      state.practice = createPracticeSession(this.driver, this.team, this.activeDiscoveries(), length, Math.random,
        state.setup, this.balance, 0, this.isQualifying(),
        { engine: this.driverProfile(this.driver).engine, endOnEngineFailure: true, weatherState: state.weather,
          trackEvolution: state.trackEvolution });
      state.practice.upgrades.push(...this.opportunityUpgrades("player"));
      updateLapTarget(state.practice);
      state.practice.eventTimes = [];
      state.practice.onEvent = (_car, _message, time) => {
        state.practice.eventTimes.push(time);
        if (state.practice.eventTimes.length > 12) state.practice.eventTimes.shift();
      };
      parkPracticeSession(state.practice);
      const teamSlots = TEAMS.flatMap((team) => [team, team]);
      const playerTeam = teamSlots.findIndex((team) => team.name === this.team.name);
      if (playerTeam < 0) throw new Error(`Unknown practice team: ${this.team.name}`);
      teamSlots.splice(playerTeam, 1);
      const opponents = DRIVERS.filter((driver) => driver.name !== this.driver.name)
        .map((driver, index) => ({ driver, team: teamSlots[index] }));
      state.classification = createPracticeClassification(this.driver, this.team, opponents, length,
        state.weather.weather, trackCondition(state.weather.moisture), this.balance, Math.random,
        this.isQualifying(), this.profiles(), state.weather, state.tyreInventories,
        state.weekend.sessions.slice(state.sessionIndex + 1).includes("Sprint Race") ? 3 : 2,
        state.weekend.sessions[state.sessionIndex], state.trackEvolution);
      state.classification.opponents.forEach((entry) => {
        entry.profile.upgrades.push(...this.opportunityUpgrades(this.opportunityOwner(entry)));
      });
      state.classification.onPitEntry = (entry, session) => this.offerPitOpportunity(session, entry);
      state.classification.opponents.forEach((entry) => { entry.engine ||= { distance: 0 }; });
      state.timedEvolutionPending = { milliseconds: 0, distanceKm: 0 };
      this.renderProfile();
    } else state.practice = null;
    this.renderSession();
    if (this.isTimedSession()) this.notifySessionEvents();
    if (this.hasSessionRoute()) this.startRouteMarker();
    else if (!state.debugPaused) this.resumeSessionTimer();
  }

  pauseSessionTimer() {
    const state = this.weekendState;
    if (state.debugPaused) return;
    if (this.isTimedSession()) {
      if (this.sessionTimer != null && this.syncPracticeClock()) {
        this.completeSession();
        return;
      }
      if (state.opportunityCards) return;
      this.clearSessionTimer();
      this.routeMarkers?.forEach((marker) => marker.pause());
    } else {
      state.elapsed = Math.min(SESSION_DURATION, state.elapsed + performance.now() - state.timerStartedAt);
      this.clearSessionTimer();
    }
    state.debugPaused = true;
  }

  async startRouteMarker() {
    const state = this.weekendState;
    const request = {};
    state.markerRequest = request;
    state.markerLoading = true;
    state.markerError = "";
    this.renderSession();
    let route;
    try {
      route = this.hasMappedRoute() ? await this.readTrackRoute(state)
        : { imageWidth: 600, imageHeight: 300, points: [[300, 240], [150, 240], [60, 150], [150, 60], [450, 60], [540, 150], [450, 240]] };
      if (this.weekendState !== state || state.phase !== "running" || state.markerRequest !== request) return;
      if (this.hasMappedRoute()) this.routes.set(state.weekend.id, route);
      const circuit = this.rootElement.querySelector(".pit-wall-circuit");
      this.routeMarkers = [];
      if (this.isRace()) {
        if (!this.hasMappedRoute()) {
          circuit.classList.add("has-schematic");
          circuit.insertAdjacentHTML("beforeend", '<svg data-sprint-overlay class="pit-wall-route-overlay pit-wall-schematic" viewBox="0 0 600 300" preserveAspectRatio="xMidYMid meet" aria-label="Schematic circuit, not the actual layout"><path d="M 300 240 L 150 240 Q 60 240 60 150 Q 60 60 150 60 L 450 60 Q 540 60 540 150 Q 540 240 450 240 Z"></path></svg><span data-sprint-overlay class="pit-wall-schematic-label">Schematic track</span>');
        }
        circuit.insertAdjacentHTML("beforeend", `<div data-sprint-overlay class="pit-wall-start-lights" role="status" aria-label="Start lights">
          ${[1, 2, 3, 4, 5].map((light) => `<span data-start-light="${light}"></span>`).join("")}</div>
          <div data-sprint-overlay class="pit-wall-start-grid" aria-label="${this.isGrandPrix() ? "Grand Prix" : "Sprint"} starting grid">${state.race.entries.map((entry) =>
    `<span class="${entry.player ? "is-player" : ""}" title="P${entry.gridPosition} ${entry.driver.name}" data-tyre="${entry.session.tyre}" style="background-color:${entry.team.colour}">${driverInitials(entry.driver)}</span>`).join("")}</div>`);
        this.routeMarker = mountRouteMarkers(circuit, route, state.race.entries.map((entry) => ({
          initials: driverInitials(entry.driver), teamColour: entry.team.colour, player: entry.player,
          getProgress: () => this.raceProgress(entry),
          getTyre: () => entry.session.tyre,
          isVisible: () => state.race.started && !entry.retired && entry.finishedAt === null
            && ["none", "called"].includes(entry.session.pitState),
        })));
      } else {
        const drivers = [{ initials: driverInitials(this.driver), teamColour: this.team.colour, player: true,
          getProgress: () => this.practiceProgress(), getTyre: () => state.practice.tyre,
          isVisible: () => ["none", "called"].includes(state.practice.pitState) }];
        for (const entry of state.classification.opponents) drivers.push({
          initials: driverInitials(entry.driver), teamColour: entry.team.colour,
          getProgress: () => entry.session ? this.practiceProgress(entry.session) : 0,
          getTyre: () => entry.session?.tyre || null, isVisible: () => Boolean(entry.session),
        });
        this.routeMarker = mountRouteMarkers(circuit, route, drivers);
      }
      this.routeMarkers.push(this.routeMarker);
      if (!state.debugPaused) {
        this.resumeSessionTimer();
        this.routeMarkers.forEach((marker) => marker.resume());
      }
      else if (state.showRoute) this.routeMarkers.forEach((marker) => marker.pause(true));
    } catch (error) {
      console.error("Could not display session driver markers.", error);
      if (this.weekendState !== state || state.phase !== "running" || state.markerRequest !== request) return;
      this.clearSessionTimer();
      this.clearRouteMarker();
      state.markerError = this.hasMappedRoute()
        ? `Could not load the ${state.weekend.name} route. Check the browser console.`
        : "Could not load the session route. Check the browser console.";
    }
    state.markerLoading = false;
    this.renderSession();
  }

  async toggleRoute() {
    const state = this.weekendState;
    const sessionIndex = state.sessionIndex;
    const phase = state.phase;
    if (state.showRoute) {
      state.showRoute = false;
      state.editRoute = false;
      state.routeImportRequest = null;
      this.renderSession();
      return;
    }
    if (phase === "running") this.pauseSessionTimer();
    if (state.phase !== phase || !["ready", "running"].includes(phase)) return;
    state.routeError = "";
    state.routeLoading = true;
    this.renderSession();
    let route;
    try {
      route = await this.readTrackRoute(state);
    } catch (error) {
      console.error(`Could not load ${state.weekend.name} route.`, error);
      if (this.weekendState === state && state.phase === phase && state.sessionIndex === sessionIndex) {
        state.routeLoading = false;
        state.routeError = `Could not load ${state.weekend.name} route. Check the browser console.`;
        this.renderSession();
      }
      return;
    }
    if (this.weekendState !== state || state.phase !== phase || state.sessionIndex !== sessionIndex
      || (phase === "running" && !state.debugPaused)) return;
    this.routes.set(state.weekend.id, route);
    state.routeLoading = false;
    state.showRoute = true;
    this.routeMarkers?.forEach((marker) => marker.pause(true));
    this.mountTrackRouteDebug(state, route);
    this.renderSession();
    this.rootElement.querySelector('[data-action="toggle-route"]').focus();
  }

  resumeSessionTimer() {
    const state = this.weekendState;
    this.clearSessionTimer();
    if (this.isTimedSession() && this.playerSessionEnded()) return;
    if (this.isTimedSession()) {
      state.timerStartedAt = performance.now();
      this.sessionTimer = setInterval(() => {
        if (this.syncPracticeClock()) this.completeSession();
      }, 100);
      return;
    }
    const progress = this.rootElement.querySelector(".pit-wall-session-panel progress");
    state.timerStartedAt = performance.now();
    this.sessionTimer = setInterval(() => {
      const elapsed = Math.min(SESSION_DURATION, Math.max(0, state.elapsed + performance.now() - state.timerStartedAt));
      progress.value = elapsed;
      if (elapsed >= SESSION_DURATION) {
        this.completeSession();
      }
    }, 100);
  }

  syncPracticeClock() {
    const state = this.weekendState;
    const now = performance.now();
    const delta = Math.max(0, now - state.timerStartedAt);
    state.timerStartedAt = now;
    if (this.isRace()) {
      const race = state.race;
      let raceDelta = delta;
      if (!race.started) {
        const countdown = state.practice.speed === 0 ? 0 : Math.min(raceDelta, race.startDuration - race.startElapsed);
        race.startElapsed += countdown;
        raceDelta = state.practice.speed === 0 ? 0 : raceDelta - countdown;
        this.rootElement.querySelectorAll("[data-start-light]").forEach((light) => {
          light.classList.toggle("is-lit", race.startElapsed >= Number(light.dataset.startLight) * 600);
        });
        if (race.startElapsed >= race.startDuration) {
          race.started = true;
          this.rootElement.querySelector(".pit-wall-start-lights")?.remove();
          this.rootElement.querySelector(".pit-wall-start-grid")?.remove();
        }
      }
      if (race.started && raceDelta > 0) {
        race.finished = advanceSprintRace(race, raceDelta * state.practice.speed, state.setup.tyre, state.setup.tyreSetId);
      }
      if (state.opportunityCards && !this.rootElement.querySelector("[data-opportunity-index]")) this.renderSession();
      this.notifySessionEvents();
      this.updateWeatherDisplay();
      this.routeMarkers?.forEach((marker) => marker.update());
      if (this.playerSessionEnded()) {
        this.clearSessionTimer();
        this.routeMarkers?.forEach((marker) => marker.pause());
      }
      this.updateTiming();
      return Boolean(race.finished && !this.playerSessionEnded());
    }
    this.advanceTimedWeather(delta * state.practice.speed, true);
    if (state.opportunityCards && !this.rootElement.querySelector("[data-opportunity-index]")) this.renderSession();
    this.notifySessionEvents();
    this.updateWeatherDisplay();
    this.routeMarkers?.forEach((marker) => marker.update());
    if (this.playerSessionEnded()) {
      this.clearSessionTimer();
      this.routeMarkers?.forEach((marker) => marker.pause());
    }
    this.updateTiming();
    return !this.playerSessionEnded() && state.practice.elapsed >= state.practice.duration;
  }

  advanceTimedWeather(milliseconds, includePlayer) {
    const state = this.weekendState;
    const pending = state.timedEvolutionPending;
    let remaining = Math.max(0, milliseconds);
    while (remaining > 0) {
      const weatherRemaining = timeToWeatherStep(state.weather);
      const step = Math.min(remaining, weatherRemaining, 1000 - pending.milliseconds);
      const before = state.practice.elapsed;
      const playerDistance = state.practice.engine.distance;
      const pitState = state.practice.pitState;
      const hadOpportunity = Boolean(state.opportunityCards);
      const opponentDistances = state.classification.opponents.map((entry) => entry.engine.distance);
      if (includePlayer) advancePracticeSession(state.practice, step);
      if (includePlayer && pitState !== "entering" && state.practice.pitState === "entering"
        && !state.practice.terminated && !state.opportunityCards) {
        this.offerPitOpportunity(state.practice, { player: true, team: this.team });
      }
      const elapsed = includePlayer ? state.practice.elapsed - before : step;
      advancePracticeClassification(state.classification, elapsed);
      pending.milliseconds += elapsed;
      if (includePlayer) pending.distanceKm += state.practice.engine.distance - playerDistance;
      state.classification.opponents.forEach((entry, index) => {
        pending.distanceKm += entry.engine.distance - opponentDistances[index];
      });
      remaining -= elapsed;
      const ending = elapsed < step || (includePlayer
        && (state.practice.terminated || state.practice.elapsed >= state.practice.duration));
      const flush = pending.milliseconds >= 1000 - 1e-7 || elapsed >= weatherRemaining - 1e-7 || ending
        || (!includePlayer && remaining <= 1e-7);
      let evolutionChanged = false;
      if (flush && pending.milliseconds > 0) {
        const previous = state.trackEvolution.rubber;
        const events = advanceTrackEvolution(state.trackEvolution, {
          distanceKm: pending.distanceKm, moisture: state.weather.moisture,
          milliseconds: pending.milliseconds, qualifying: this.isQualifying(),
        }, this.balance);
        state.weather.eventTimes ||= state.weather.events.map(() => state.weather.elapsed);
        state.weather.events.push(...events);
        state.weather.eventTimes.push(...events.map(() => state.weather.elapsed + elapsed));
        evolutionChanged = state.trackEvolution.rubber !== previous;
        pending.milliseconds = 0;
        pending.distanceKm = 0;
      }
      const weatherChanged = advanceWeather(state.weather, elapsed, this.balance);
      if (evolutionChanged || weatherChanged) {
        if (includePlayer) updateLapTarget(state.practice);
        state.classification.opponents.forEach((entry) => {
          if (entry.session) updateLapTarget(entry.session);
        });
      }
      if (ending) break;
      if (!hadOpportunity && state.opportunityCards) break;
    }
  }

  practiceProgress(practice = this.weekendState.practice) {
    const state = this.weekendState;
    const pending = this.sessionTimer != null
      ? Math.max(0, performance.now() - state.timerStartedAt) * state.practice.speed : 0;
    return ["stopped", "entering"].includes(practice.pitState) ? 0
      : Math.min(1, practice.lapProgress + pending / practice.lapTarget);
  }

  raceProgress(entry) {
    const state = this.weekendState;
    const session = entry.session;
    const pending = state.race.started && this.sessionTimer != null && !state.debugPaused
      ? Math.max(0, performance.now() - state.timerStartedAt) * state.practice.speed : 0;
    const rate = fuelPerLap(this.balance, session.mode, session.upgrades, session.circuitLength, session.engine);
    const distance = Math.min(1 - session.lapProgress, pending / session.lapTarget,
      rate > 0 ? session.fuel / rate : Infinity);
    return ((session.lapProgress + distance) % 1 + 1) % 1;
  }

  setPracticeSpeed(speed) {
    const state = this.weekendState;
    if (state.phase !== "running" || state.opportunityCards || !this.isTimedSession() || this.playerSessionEnded() || ![0, 1, 10, 50].includes(speed)) return;
    if (this.sessionTimer != null && this.syncPracticeClock()) {
      this.completeSession();
      return;
    }
    if (state.opportunityCards) return;
    state.practice.speed = speed;
    this.rootElement.querySelectorAll("[data-speed]").forEach((button) => {
      button.setAttribute("aria-pressed", String(Number(button.dataset.speed) === speed));
    });
    const status = this.rootElement.querySelector(".pit-wall-session-running");
    status.textContent = state.debugPaused ? "Paused (Route Debug)" : speed === 0 ? "Paused" : "Running...";
    this.updateTiming();
  }

  completeSession() {
    const state = this.weekendState;
    if (state.phase !== "running" || state.opportunityCards || (this.hasSessionRoute() && !this.routeMarker)) return;
    if (this.isTimedSession() && this.sessionTimer != null) this.syncPracticeClock();
    if (state.opportunityCards) return;
    this.clearSessionTimer();
    const playerRaceEntry = this.isRace() ? state.race.entries.find((entry) => entry.player) : null;
    const cloudEligible = this.isRace()
      ? state.race.started && !playerRaceEntry.disqualified && (playerRaceEntry.retired || playerRaceEntry.finishedAt !== null)
      : !state.practice.terminated;
    let cloudError = null;
    if (this.isRace() && !state.race.finished) {
      const player = state.race.entries.find((entry) => entry.player);
      if (player.finishedAt === null) retireRaceEntry(state.race, player, "Session ended early");
      state.race.started = true;
      state.race.finished = advanceSprintRace(state.race, Infinity, state.setup.tyre, state.setup.tyreSetId);
      this.notifySessionEvents();
    } else if (this.isTimedSession() && !this.isRace()) {
      this.advanceTimedWeather(Math.max(0, state.practice.duration - state.practice.elapsed), false);
      this.notifySessionEvents();
    }
    this.clearRouteMarker();
    state.sessionResults[state.sessionIndex] = "completed";
    if (this.isTimedSession()) {
      if (!this.isRace()) this.developOpponents(state.classification.opponents
        .filter((entry) => !this.isPractice() || entry.timedLaps >= MINIMUM_LAPS), "weekend");
      if (this.isRace()) this.developOpponents(state.race.entries, "permanent");
      if (this.isRace()) {
        const results = sprintClassification(state.race);
        const fastest = fastestRaceEntry(results);
        const points = this.isGrandPrix() ? GRAND_PRIX_POINTS : SPRINT_POINTS;
        results.forEach((entry, index) => {
          entry.points = entry.retired || entry.disqualified ? 0 : (points[index] || 0);
          const standing = this.championship.find((item) => item.driver.name === entry.driver.name);
          standing.points += entry.points;
          const owner = this.opportunityOwner(entry);
          const rankedTeams = [...TEAMS].sort((a, b) => {
            const score = (team) => Object.values(this.balance.teamAttributes[team.name]).reduce((sum, value) => sum + value, 0);
            return score(b) - score(a);
          });
          const expectation = 2 * (rankedTeams.findIndex((team) => team.name === entry.team.name) + 1);
          this.opportunityProgress.reputation[owner] = reputationForResult(
            this.opportunityProgress.reputation[owner] || 0,
            { position: index + 1, expectation, fastest: entry === fastest,
              retired: entry.retired || entry.disqualified, sprint: this.isSprintRace() }, this.balance);
        });
        const player = results.find((entry) => entry.player);
        if (this.isSprintRace()) {
          state.sprintRaceTime = cloudEligible && !player.retired && !player.disqualified && player.finishedAt !== null
            && state.standardBalance && sameBalance(this.balance, createBalance()) ? Math.round(player.finishedAt) : null;
        }
        if (fastest) state.race.incidents.push({ driver: fastest.driver.name,
          lap: fastest.session.lapTimes.indexOf(fastest.bestLap) + 1,
          message: `Fastest Lap — ${formatLapTime(fastest.bestLap)}` });
        this.raceIncidents ||= [];
        this.raceIncidents.push({ weekend: state.weekend.id, weatherEvent: this.weatherEventContext(),
          session: state.weekend.sessions[state.sessionIndex], incidents: [...state.race.incidents] });
        const laps = player.session.lapTimes;
        state.raceResult = {
          position: results.indexOf(player) + 1, retired: player.retired || player.disqualified,
          weatherEvent: this.weatherEventContext(),
          bestLap: laps.length ? Math.min(...laps) : null,
          averageLap: laps.length ? laps.reduce((sum, lap) => sum + lap, 0) / laps.length : null,
          laps: player.session.completedLaps, points: player.points,
          pitStops: player.pitStops, tyres: [...player.tyreHistory],
        };
        if (this.seasonRecord) {
          this.seasonRecord.events[`${state.weekend.id}:${state.weekend.sessions[state.sessionIndex]}`] = {
            type: this.isGrandPrix() ? "race" : "sprint", position: results.indexOf(player) + 1,
            retired: player.retired || player.disqualified, points: player.points, fastest: fastest === player,
          };
        }
      }
      if (this.isQualifying()) {
        const entries = practiceClassification(state.classification, state.practice);
        const playerIndex = entries.findIndex((entry) => entry.player);
        const player = entries[playerIndex];
        const grid = {
          entries: entries.map((entry) => ({ ...entry })),
          position: player.bestLap === null ? null : playerIndex + 1,
          poleTime: entries[0].bestLap,
          playerBest: player.bestLap,
        };
        if (this.isSprintQualifying()) state.sprintGrid = grid;
        else {
          state.grandPrixGrid = grid;
          if (this.seasonRecord) {
            this.seasonRecord.events[`${state.weekend.id}:Qualifying`] = {
              type: "qualifying", pole: grid.position === 1,
            };
          }
        }
      }
      if (!this.isRace()) {
        const fastest = practiceClassification(state.classification, state.practice)
          .find((entry) => entry.bestLap !== null);
        if (fastest) {
          const owner = this.opportunityOwner(fastest);
          this.opportunityProgress.reputation[owner] = (this.opportunityProgress.reputation[owner] || 0)
            + this.balance.opportunity.fastestLapGain;
        }
      }
      this.recordSessionPerformance(cloudEligible);
      if (this.isRace() || this.isQualifying() || this.isPractice()) {
        this.lastCloudResult = null;
        if (cloudEligible) {
          try {
            const result = this.captureCloudResult();
            if (this.isRace() || (result.fastest_lap_ms !== null
              && (this.isPractice() || result.finishing_position !== null))) this.lastCloudResult = result;
          } catch (error) {
            cloudError = error;
          }
        }
      }
      state.phase = "review";
      if (this.isRace() || this.isQualifying() || state.practice.lapTimes.length >= MINIMUM_LAPS) {
        this.prepareDiscoveries();
      }
      this.renderSession();
      this.saveCareer();
      if (cloudError) this.showSaveError("Could not prepare cloud result", cloudError);
      if (this.lastCloudResult) {
        try {
          queueResult(this.careerStorage(), this.cloudConfig(), this.lastCloudResult);
          this.flushCloudQueue();
        } catch (error) {
          this.showSaveError("Could not queue community result", error);
        }
      }
      this.rootElement.querySelector("#pit-wall-review-title").focus();
      return;
    }
    this.offerDiscoveries();
  }

  prepareDiscoveries() {
    const state = this.weekendState;
    state.rerollsRemaining = this.permanentUpgrades.filter((item) => item.id === "research-charter").length * this.balance.discoveries.fullRerolls;
    state.replacementsRemaining = this.permanentUpgrades.filter((item) => item.id === "design-review").length * this.balance.discoveries.singleRerolls;
    state.replacementMode = false;
    state.options = discoveryOffer(this.isRace(), this.activeDiscoveries(), this.uniqueRewards, this.balance,
      this.isRace() ? "permanent" : "weekend");
    state.discoveryPrepared = true;
  }

  offerDiscoveries() {
    const state = this.weekendState;
    state.phase = "discovery";
    if (!state.discoveryPrepared) this.prepareDiscoveries();
    if (!state.options.length) {
      this.advanceSession("No discoveries available.");
      return;
    }
    this.renderSession();
    this.saveCareer();
    this.rootElement.querySelector(".pit-wall-discovery-heading").focus();
  }

  skipSession() {
    const state = this.weekendState;
    if (state.phase !== "ready") return;
    this.clearSessionTimer();
    this.clearRouteMarker();
    const session = state.weekend.sessions[state.sessionIndex];
    state.sessionResults[state.sessionIndex] = "skipped";
    this.advanceSession(`${session} skipped. No discovery awarded.`);
  }

  isPostGrandPrix() {
    const state = this.weekendState;
    const index = state.weekend.sessions.indexOf("Grand Prix");
    return index !== -1 && state.sessionResults[index] !== "pending";
  }

  activeDiscoveries() {
    return [...this.permanentUpgrades, ...this.weekendDiscoveries];
  }

  opportunityOwner(entry) {
    return entry.player || entry.team.name === this.team.name ? "player" : entry.team.name;
  }

  opportunityUpgrades(owner) {
    return (this.opportunityProgress?.legendary[owner] || []).map((item) => ({ id: item.id }));
  }

  applyOpportunity(card, session, owner, compound) {
    const upgrade = { id: card.id };
    if (card.id === "undercut-window") upgrade.untilLap = session.completedLaps + this.balance.opportunity.undercutLaps;
    if (card.id === "perfect-stint") upgrade.compound = compound;
    const index = session.upgrades.findIndex((item) => item.id === card.id);
    if (index >= 0) session.upgrades.splice(index, 1);
    session.upgrades.push(upgrade);
    if (card.rarity === "legendary") {
      const legendary = this.opportunityProgress.legendary[owner] ||= [];
      const existing = legendary.find((item) => item.id === card.id);
      if (existing) existing.weekends = 2;
      else legendary.push({ id: card.id, weekends: 2 });
    }
    updateLapTarget(session);
  }

  offerPitOpportunity(session, entry) {
    const owner = this.opportunityOwner(entry);
    const cards = opportunityOffer(this.opportunityProgress.reputation[owner] || 0, this.balance);
    if (!entry.player) {
      const card = cards[Math.floor(Math.random() * cards.length)];
      this.applyOpportunity(card, session, owner, entry.pitTyre || session.tyre);
      return false;
    }
    const state = this.weekendState;
    state.opportunityCards = cards;
    state.opportunitySpeed = session.speed;
    session.speed = 1;
    if (state.race) state.race.playerOpportunityPending = true;
    return true;
  }

  choosePitOpportunity(index) {
    const state = this.weekendState;
    const card = state.opportunityCards?.[index];
    if (!card || state.phase !== "running") return;
    if (this.sessionTimer != null) this.syncPracticeClock();
    this.applyOpportunity(card, state.practice, "player", state.setup.tyre);
    this.engineeringEvents.unshift({ text: `Opportunity selected: ${card.name}` });
    this.engineeringEvents.length = Math.min(this.engineeringEvents.length, 24);
    this.renderEventFeed();
    state.opportunityCards = null;
    if (state.race) state.race.playerOpportunityPending = false;
    state.practice.speed = state.opportunitySpeed;
    state.opportunitySpeed = null;
    this.renderSession();
  }

  driverProfile(driver) {
    this.engines ||= {};
    this.engineAllocations ||= {};
    this.aiDevelopment ||= {};
    const allocation = this.engineAllocations[driver.name] ||= createEngineAllocation(this.balance);
    this.engines[driver.name] = selectEngine(allocation, allocation.selectedId);
    const development = this.aiDevelopment[driver.name] ||= { permanent: [], weekend: [] };
    return {
      engine: this.engines[driver.name],
      allocation,
      upgrades: driver.name === this.driver.name ? this.activeDiscoveries() : [...development.permanent, ...development.weekend],
    };
  }

  profiles() {
    return Object.fromEntries(DRIVERS.map((driver) => [driver.name, this.driverProfile(driver)]));
  }

  canChangeEngine() {
    const state = this.weekendState;
    return Boolean(state && (state.phase === "complete"
      || (state.phase === "ready" && state.sessionIndex === 0)));
  }

  enginePanelMarkup() {
    const allocation = this.driverProfile(this.driver).allocation;
    return `<section class="pit-wall-engine-allocation" aria-label="Engine Allocation">
      <header><h4>Engine Allocation</h4></header>
      <table><thead><tr><th>Engine</th><th><abbr title="Condition">Cond.</abbr></th><th><abbr title="Reliability">Rel.</abbr></th><th>Distance</th><th>Status</th></tr></thead>
      <tbody>${allocation.engines.map((engine) => `<tr data-engine-row="${engine.id}" tabindex="-1">
        <th scope="row">Engine ${engine.number}</th><td data-engine-condition></td><td data-engine-reliability></td>
        <td data-engine-distance></td><td><span data-engine-status></span>
        <button type="button" class="pit-wall-discovery-action" data-engine-id="${engine.id}" aria-label="Fit Engine ${engine.number}">Fit</button></td>
      </tr>`).join("")}</tbody></table>
    </section>`;
  }

  updateEnginePanel() {
    const panel = this.rootElement.querySelector(".pit-wall-engine-allocation");
    if (!panel || !this.driver || !this.weekendState) return;
    const allocation = this.engineAllocations[this.driver.name];
    for (const engine of allocation.engines) {
      const row = panel.querySelector(`[data-engine-row="${engine.id}"]`);
      if (!row) continue;
      const active = engine.id === allocation.selectedId;
      row.classList.toggle("is-active", active);
      row.querySelector("[data-engine-condition]").style.color =
        `hsl(${Math.max(0, Math.min(100, engine.condition)) * 1.2}, 75%, 70%)`;
      for (const [selector, value] of [
        ["[data-engine-condition]", `${engine.condition.toFixed(1)}%`],
        ["[data-engine-reliability]", `${engineReliability(engine, this.balance).toFixed(1)}%`],
        ["[data-engine-distance]", `${engine.distance.toFixed(1)} km`],
        ["[data-engine-status]", active ? "Active" : "Available"],
      ]) {
        const field = row.querySelector(selector);
        if (field.textContent !== value) field.textContent = value;
      }
      const button = row.querySelector("[data-engine-id]");
      const canChange = this.canChangeEngine();
      button.hidden = active || !canChange;
      button.disabled = !canChange;
      button.title = button.disabled ? "Engines can be changed before a weekend or after it is complete." : "";
    }
  }

  developOpponents(entries, category) {
    for (const entry of entries.filter((item) => !item.player)) {
      this.driverProfile(entry.driver);
      const development = this.aiDevelopment[entry.driver.name];
      const upgrades = development[category];
      const active = [...development.permanent, ...development.weekend];
      const unique = new Set(development.permanent.filter((item) => !item.stackable).map((item) => item.id));
      const postRace = category === "permanent";
      let options = discoveryOffer(postRace, active, unique, this.balance, category);
      const premium = (item) => item.rarity === "purple" || item.rarity === "gold";
      const rerolls = development.permanent.some((item) => item.id === "research-charter")
        ? this.balance.discoveries.fullRerolls : 0;
      for (let i = 0; i < rerolls && options.length && !options.some(premium); i += 1) {
        options = discoveryOffer(postRace, active, unique, this.balance, category);
      }
      const replacements = development.permanent.some((item) => item.id === "design-review")
        ? this.balance.discoveries.singleRerolls : 0;
      for (let i = 0; i < replacements && options.length && !options.some(premium); i += 1) {
        const excluded = options.slice(1);
        if (eligibleDiscoveries(postRace, excluded, active, unique, category)
          .some((item) => (postRace ? this.balance.rewardWeights.afterGrandPrix : this.balance.rewardWeights.beforeGrandPrix)[item.rarity] > 0)) {
          options[0] = drawDiscovery(postRace, excluded, active, unique, this.balance, category);
        }
      }
      if (!options.length) continue;
      const score = (option) => {
        const effective = this.effectiveDiscovery(option, development.permanent);
        const current = upgrades.find((upgrade) => upgrade.id === option.id);
        const pace = this.balance.vehicleStats[option.stat]?.lapGainMs || 0;
        const gain = pace * Math.max(0, Math.min(effective.amount || 0,
          this.balance.lap.statPointCap - (current?.amount || 0)));
        const discoveryPace = this.balance.discoveries[DISCOVERY_PACE_FIELDS[option.id]] || 0;
        return (option.rarity === "gold" ? 100000 : option.rarity === "purple" ? 50000 : 0)
          + gain + discoveryPace;
      };
      const item = this.effectiveDiscovery(options.reduce((best, option) =>
        score(option) > score(best) ? option : best), development.permanent);
      const owned = upgrades.find((upgrade) => upgrade.id === item.id);
      if (owned) {
        owned.level += 1;
        if (item.stat) {
          owned.amount += item.amount;
          owned.effect = `+${owned.amount} ${owned.stat}`;
        }
      } else {
        upgrades.push({ ...item, ...(item.stackable ? { level: 1 } : {}) });
        if (item.id === "legacy-lab") this.refreshBalanceUpgrades(development.permanent);
      }
    }
  }

  inspectDriver(name) {
    const state = this.weekendState;
    const entry = state.race?.entries.find((item) => item.driver.name === name)
      || (name === this.driver.name ? { driver: this.driver, team: this.team }
        : state.classification?.opponents.find((item) => item.driver.name === name));
    if (!entry) return;
    const profile = this.driverProfile(entry.driver);
    const ratings = (values) => Object.entries(values).map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join("");
    const upgrades = (category) => profile.upgrades.filter((item) => item.category === category)
      .map((item) => `${item.name}${item.level ? ` (Lv ${item.level})` : ""}`).join(", ") || "None";
    const energyGain = profile.upgrades.filter((item) => item.stat === "Energy Recovery")
      .reduce((sum, item) => sum + Math.min(item.amount, this.balance.lap.statPointCap),
        Math.min(this.balance.vehicleStats["Energy Recovery"].base, this.balance.lap.statPointCap))
      * this.balance.vehicleStats["Energy Recovery"].lapGainMs;
    const risk = engineFailureRisk(this.balance, entry.driver, entry.team, profile.upgrades, profile.engine);
    const dialog = this.rootElement.querySelector(".pit-wall-inspection");
    dialog.innerHTML = `<header><h4 id="pit-wall-inspection-title">${identitySwatch(entry.driver.colour)} ${entry.driver.name} · ${identitySwatch(entry.team.colour)} ${entry.team.name}</h4>
      <button type="button" class="pit-wall-discovery-action" data-close-inspection>Close</button></header>
      <div class="pit-wall-inspection-grid">
        <section><strong>Driver Attributes</strong><dl>${ratings(this.balance.driverAttributes[entry.driver.name])}</dl></section>
        <section><strong>Team Attributes</strong><dl>${ratings(this.balance.teamAttributes[entry.team.name])}</dl></section>
        <section><strong>Active Upgrades</strong><p>${upgrades("permanent")}</p><strong>Current Discoveries</strong><p>${upgrades("weekend")}</p>
        <strong>Energy Recovery</strong><p>Up to ${energyGain} ms/lap before the overall upgrade pace cap</p>
        <strong>Engine</strong><p>${profile.engine.distance.toFixed(1)} km · ${engineCondition(profile.engine, this.balance).toFixed(1)}% condition · ${((1 - risk) * 100).toFixed(2)}% reliability/lap</p></section>
      </div>`;
    dialog.querySelector("[data-close-inspection]").addEventListener("click", () => dialog.close());
    dialog.showModal();
  }

  notifySessionEvents() {
    const state = this.weekendState;
    const sources = state.race ? [] : [{ driver: this.driver, events: state.practice.events, times: state.practice.eventTimes },
        ...state.classification.opponents.map((entry) => ({ driver: entry.driver, events: entry.events, times: entry.eventTimes }))];
    this.engineeringEvents ||= [];
    const now = state.race ? state.race.elapsed : state.classification.elapsed;
    const weatherTimes = state.weather.eventTimes?.splice(0) || [];
    const pending = state.weather.events.splice(0).map((text, index) => ({ text, time: weatherTimes[index] ?? now }));
    for (const source of sources) {
      const times = source.times.splice(0);
      source.events.splice(0).forEach((event, index) => {
        pending.push({ text: `${source.driver.name}: ${event}`, time: times[index] ?? now });
      });
    }
    if (state.race) {
      for (const event of state.race.events.splice(0)) {
        pending.push({ text: `${event.driver}: ${event.message}`, time: event.time });
      }
      state.race.entries.forEach((entry) => { entry.session.events.length = 0; });
    }
    pending.sort((a, b) => a.time - b.time);
    pending.forEach(({ text }) => this.engineeringEvents.unshift({ text }));
    const fastest = state.race ? fastestRaceEntry(state.race.entries)
      : practiceClassification(state.classification, state.practice).find((entry) => entry.bestLap !== null);
    if (fastest && (state.eventFastest == null || fastest.bestLap < state.eventFastest)) {
      state.eventFastest = fastest.bestLap;
      this.engineeringEvents.unshift({ text: `${fastest.driver.name}: Fastest Lap — ${formatLapTime(fastest.bestLap)}` });
    }
    if (this.engineeringEvents.length > 24) this.engineeringEvents.length = 24;
    this.renderEventFeed();
  }

  renderEventFeed() {
    const feed = this.rootElement.querySelector(".pit-wall-event-feed");
    const events = this.engineeringEvents || [];
    feed.hidden = !events.length;
    const list = feed.querySelector("ol");
    list.replaceChildren(...events.map((event) => {
      const row = list.ownerDocument.createElement("li");
      row.textContent = event.text;
      row.title = event.text;
      return row;
    }));
    feed.querySelector("button").textContent = `Event Feed (${events.length})`;
  }

  showListDialog(title, lines) {
    const dialog = this.rootElement.querySelector(".pit-wall-inspection");
    dialog.innerHTML = `<header><h4 id="pit-wall-inspection-title"></h4>
      <button type="button" class="pit-wall-discovery-action" data-close-inspection>Close</button></header>`;
    dialog.querySelector("h4").textContent = title;
    const list = dialog.ownerDocument.createElement("ol");
    list.className = "pit-wall-incident-list";
    for (const line of lines.length ? lines : ["No major events recorded."]) {
      const row = dialog.ownerDocument.createElement("li");
      row.textContent = line;
      list.append(row);
    }
    dialog.append(list);
    dialog.querySelector("[data-close-inspection]").addEventListener("click", () => dialog.close());
    dialog.showModal();
  }

  incidentSummary(count) {
    return `<section class="pit-wall-incidents" aria-label="Race Incident Summary">
      <strong>Race Incident Summary</strong>
      <span>${count ? `${count} major ${count === 1 ? "event" : "events"}` : "No major events recorded"}</span>
      <button type="button" class="pit-wall-discovery-action" data-view-incidents>View incidents</button>
    </section>`;
  }

  balanceContext() {
    const active = this.permanentUpgrades ? this.activeDiscoveries() : [];
    const stats = Object.entries(this.balance.vehicleStats).map(([name, stat]) => {
      const points = active.filter((upgrade) => upgrade.stat === name)
        .reduce((total, upgrade) => total + upgrade.amount, stat.base);
      return `${name} ${points}`;
    }).join(", ");
    const driver = this.driver
      ? `${this.driver.name}: ${this.driver.strengths.map((trait) => `${trait} -${this.balance.driverTraits[trait]} ms`).join(", ")}, ${this.driver.weakness} +${this.balance.driverTraits[this.driver.weakness]} ms`
      : "not selected";
    const team = this.team
      ? `${this.team.name}: ${this.team.bonus} -${this.balance.teamTraits[this.team.bonus]} ms, ${this.team.weakness} +${this.balance.teamTraits[this.team.weakness]} ms`
      : "not selected";
    const upgrades = active.map((upgrade) => {
      const effect = upgrade.stat ? `${upgrade.amount} ${upgrade.stat}` : this.effectiveDiscovery(upgrade).effect;
      return `${upgrade.name} (${effect}${upgrade.stackable ? `, level ${upgrade.level}` : ""})`;
    }).join("; ") || "none";
    const practice = this.weekendState?.practice;
    return `Current vehicle points: ${stats}. Driver: ${driver}. Team: ${team}. Active upgrades: ${upgrades}.`
      + (practice ? ` Current tyre: ${practice.tyre}. Driver mode: ${practice.mode}.` : "");
  }

  rerollDiscoveries() {
    const state = this.weekendState;
    if (state.phase !== "discovery" || !state.rerollsRemaining) return;
    const postRace = this.isRace() || this.isPostGrandPrix();
    const category = postRace ? "permanent" : "weekend";
    const options = discoveryOffer(postRace, this.activeDiscoveries(), this.uniqueRewards, this.balance, category);
    if (!options.length) {
      state.message = "No eligible discoveries available to reroll.";
      this.renderSession();
      return;
    }
    state.rerollsRemaining -= 1;
    state.replacementMode = false;
    state.message = "";
    state.options = options;
    this.renderSession();
    this.saveCareer();
    this.rootElement.querySelector(".pit-wall-discovery-heading").focus();
  }

  replaceDiscovery(index) {
    const state = this.weekendState;
    if (state.phase !== "discovery" || !state.replacementMode || !state.replacementsRemaining || !state.options[index]) return;
    const excluded = state.options.filter((_, optionIndex) => optionIndex !== index);
    const postRace = this.isRace() || this.isPostGrandPrix();
    const category = postRace ? "permanent" : "weekend";
    const weights = postRace ? this.balance.rewardWeights.afterGrandPrix : this.balance.rewardWeights.beforeGrandPrix;
    if (!eligibleDiscoveries(postRace, excluded, this.activeDiscoveries(), this.uniqueRewards, category)
      .some((item) => weights[item.rarity] > 0)) {
      state.replacementMode = false;
      state.message = "No eligible discoveries available to reroll.";
      this.renderSession();
      return;
    }
    state.options[index] = drawDiscovery(postRace,
      excluded, this.activeDiscoveries(), this.uniqueRewards, this.balance, category);
    state.replacementsRemaining -= 1;
    state.replacementMode = false;
    state.message = "";
    this.renderSession();
    this.saveCareer();
    this.rootElement.querySelector(`[data-discovery-index="${index}"]`).focus();
  }

  effectiveDiscovery(discovery, permanent = this.permanentUpgrades) {
    const values = this.balance.discoveries;
    if (discovery.stat && !Object.hasOwn(values.statPoints, discovery.id)) {
      throw new Error(`Unregistered balance upgrade: ${discovery.id}`);
    }
    if (Object.hasOwn(values.statPoints, discovery.id)) {
      const multiplier = discovery.rarity === "blue"
        ? 1 + permanent.filter((item) => item.id === "legacy-lab").length * values.blueBonusMultiplier : 1;
      const amount = values.statPoints[discovery.id] * multiplier;
      return { ...discovery, amount, effect: `+${amount} ${discovery.stat}` };
    }
    if (Object.hasOwn(DISCOVERY_PACE_FIELDS, discovery.id)) {
      return { ...discovery, effect: `-${values[DISCOVERY_PACE_FIELDS[discovery.id]]} ms / lap` };
    }
    const effect = {
      "tyre-insight": `+${values.tyreLifePerLevel * 100}% Tyre Life`,
      "fuel-mapping": `+${values.fuelEfficiencyPerLevel * 100}% Fuel Efficiency`,
      "research-charter": `+${values.fullRerolls} full reroll${values.fullRerolls === 1 ? "" : "s"} per future session`,
      "design-review": `+${values.singleRerolls} single-card reroll${values.singleRerolls === 1 ? "" : "s"} per future session`,
      "legacy-lab": `Blue upgrades gain +${values.blueBonusMultiplier}x effect`,
    }[discovery.id];
    return effect ? { ...discovery, effect } : discovery;
  }

  refreshBalanceUpgrades(permanent = this.permanentUpgrades) {
    for (const upgrade of permanent || []) {
      const base = DISCOVERIES.find((item) => item.id === upgrade.id);
      if (!base || !Object.hasOwn(this.balance.discoveries.statPoints, upgrade.id)) continue;
      const effective = this.effectiveDiscovery(base, permanent);
      upgrade.amount = effective.amount * (upgrade.level || 1);
      upgrade.effect = `+${upgrade.amount} ${upgrade.stat}`;
    }
  }

  chooseDiscovery(index) {
    const state = this.weekendState;
    if (state.phase !== "discovery" || !state.options[index]) return;
    const discovery = this.effectiveDiscovery(state.options[index]);
    const upgrades = discovery.category === "permanent" ? this.permanentUpgrades : this.weekendDiscoveries;
    const existing = upgrades.find((upgrade) => upgrade.id === discovery.id);
    if ((!discovery.stackable && (existing || this.uniqueRewards.has(discovery.id)))
      || (existing && discovery.maxLevel != null && existing.level >= discovery.maxLevel)) {
      throw new Error(`Discovery is no longer available: ${discovery.name}`);
    }
    if (existing) {
      existing.level += 1;
      if (discovery.stat) {
        existing.amount += discovery.amount;
        existing.effect = `+${existing.amount} ${existing.stat}`;
      }
    } else {
      upgrades.push(discovery.stackable ? { ...discovery, level: 1 } : discovery);
      if (!discovery.stackable) this.uniqueRewards.add(discovery.id);
      if (discovery.id === "legacy-lab") {
        this.refreshBalanceUpgrades();
      }
    }
    this.renderProfile("Race Weekend Ready");
    this.advanceSession(existing
      ? `${discovery.name} upgraded. Level ${existing.level}.`
      : `${discovery.name} acquired: ${discovery.effect}.`);
  }

  defaultSetupTyre() {
    const state = this.weekendState;
    const inventory = state.tyreInventories[this.driver.name];
    const set = inventory.find((item) => item.compound === "Soft" && item.condition === 100 && !item.history.length)
      || selectTyreSet(inventory, "Soft")
      || ["Medium", "Hard", "Intermediate", "Wet"].map((compound) => selectTyreSet(inventory, compound)).find(Boolean);
    state.setup.tyre = set?.compound || "Soft";
    state.setup.tyreSetId = set?.id;
    return set;
  }

  advanceSession(message) {
    const state = this.weekendState;
    state.message = message;
    state.options = [];
    state.discoveryPrepared = false;
    state.practice = null;
    state.classification = null;
    state.race = null;
    state.setup = { tyre: "Soft", fuel: 100 };
    this.defaultSetupTyre();
    state.sessionIndex += 1;
    state.phase = state.sessionIndex === state.weekend.sessions.length ? "complete" : "ready";
    if (state.phase === "ready") this.resetSessionWeather();
    this.renderProfile("Race Weekend Ready");
    if (state.phase === "complete") {
      this.roundsCompleted += 1;
      for (const [owner, items] of Object.entries(this.opportunityProgress.legendary)) {
        this.opportunityProgress.legendary[owner] = items.map((item) => ({ ...item, weekends: item.weekends - 1 }))
          .filter((item) => item.weekends > 0);
      }
      this.rootElement.querySelector(".pit-wall-championship progress").value = this.roundsCompleted;
      this.weekendDiscoveries = [];
      Object.values(this.aiDevelopment).forEach((development) => { development.weekend = []; });
      if (this.currentRoundIndex === this.seasonWeekends.length - 1) {
        this.completeSeasonRecord();
        this.renderSeasonComplete(message);
        this.saveCareer();
        this.showWeekendRecords();
        return;
      }
      this.renderProfile("Round Complete");
    }
    this.renderSession();
    this.saveCareer();
    if (state.phase === "complete") this.showWeekendRecords();
    const heading = this.rootElement.querySelector(".pit-wall-session-name, .pit-wall-session-complete, .pit-wall-session-step.current");
    heading?.focus();
  }

  completeSeasonRecord() {
    if (!this.seasonRecord) return;
    const standings = [...this.championship].sort((a, b) => b.points - a.points || a.order - b.order);
    const constructors = constructorStandings(this.championship);
    if (!this.seasonRecord.opportunityAwarded) {
      for (const [index, entry] of constructors.entries()) {
        const owner = entry.player ? "player" : entry.team.name;
        const gain = Math.max(0, this.balance.opportunity.championshipGain
          - index * this.balance.opportunity.championshipPerPosition);
        this.opportunityProgress.reputation[owner] = (this.opportunityProgress.reputation[owner] || 0) + gain;
      }
      this.seasonRecord.opportunityAwarded = true;
    }
    const driverIndex = standings.findIndex((entry) => entry.player);
    const constructorIndex = constructors.findIndex((entry) => entry.player);
    const events = Object.values(this.seasonRecord.events);
    const races = events.filter((event) => event.type === "race");
    this.seasonRecord.summary = {
      driverPosition: driverIndex < 0 ? null : driverIndex + 1,
      constructorPosition: constructorIndex < 0 ? null : constructorIndex + 1,
      champion: standings[0]?.driver.name || null,
      constructorsChampion: constructors[0]?.team.name || null,
      mostValuableDriver: standings[0]?.driver.name || null,
      wins: races.filter((event) => !event.retired && event.position === 1).length,
      podiums: races.filter((event) => !event.retired && event.position != null && event.position <= 3).length,
      fastestLaps: events.filter((event) => event.fastest).length,
      points: driverIndex < 0 ? 0 : standings[driverIndex].points,
      majorUpgrades: this.permanentUpgrades.filter((item) => ["purple", "gold"].includes(item.rarity)).map((item) => item.name),
    };
  }

  renderSeasonComplete(message) {
    this.renderCommand();
    this.renderProfile("Season Complete");
    const mainPanel = this.rootElement.querySelector(".pit-wall-track-display");
    const rareCount = this.permanentUpgrades.filter((upgrade) => upgrade.rarity === "purple").length;
    const legendaryCount = this.permanentUpgrades.filter((upgrade) => upgrade.rarity === "gold").length;
    const standings = [...this.championship].sort((a, b) => b.points - a.points || a.order - b.order);
    const position = standings.findIndex((entry) => entry.player);
    const incidents = this.raceIncidents || [];
    const incidentCount = incidents.reduce((total, race) => total + race.incidents.length, 0);
    const summary = this.seasonRecord?.summary;
    const constructorChampion = constructorStandings(this.championship)[0]?.team.name || "Not available";
    const champion = standings[0]?.driver.name || "Not available";
    mainPanel.innerHTML = `
      <section class="pit-wall-season-finish" aria-labelledby="pit-wall-season-finish-title">
        <h4 id="pit-wall-season-finish-title" tabindex="-1">Season Complete</h4>
        ${message ? `<p class="pit-wall-session-notice" role="status">${message}</p>` : ""}
        <p>Rounds Completed: ${this.roundsCompleted} / ${this.seasonWeekends.length}
          <button type="button" class="pit-wall-discovery-action" data-season-summary>Season Summary</button>
          <button type="button" class="pit-wall-discovery-action" data-weekend-records>Weekend Records</button></p>
        <dl>
          <dt>Total Permanent Upgrades</dt><dd>${this.permanentUpgrades.reduce((total, upgrade) => total + (upgrade.stackable ? upgrade.level : 1), 0)}</dd>
          <dt>Total Rare Breakthroughs</dt><dd>${rareCount}</dd>
          <dt>Total Legendary Discoveries</dt><dd>${legendaryCount}</dd>
          <dt>Weekend Wins</dt><dd>${summary?.wins ?? 0}</dd>
          <dt>Championship Position</dt><dd>${position < 0 ? "Not available yet" : `P${position + 1}`}</dd>
        </dl>
        <p class="pit-wall-season-overview">Champion: ${champion} · Constructors Champion: ${constructorChampion} · Player Finish: ${summary?.driverPosition ? `P${summary.driverPosition}` : "—"}</p>
        <p class="pit-wall-season-overview">Wins: ${summary?.wins ?? 0} · Podiums: ${summary?.podiums ?? 0} · Fastest Laps: ${summary?.fastestLaps ?? 0} · Most Valuable Driver: ${champion}</p>
        <p class="pit-wall-season-overview" data-major-upgrades></p>
        ${championshipTable(this.championship)}
        ${this.incidentSummary(incidentCount)}
        ${this.routeDebugEnabled ? '<button type="button" class="pit-wall-discovery-action" data-development-report>Development Report</button>' : ""}
      </section>
    `;
    mainPanel.querySelector("[data-major-upgrades]").textContent = `Major Upgrades Earned: ${summary?.majorUpgrades.length ? summary.majorUpgrades.join(", ") : "None"}.`;
    mainPanel.querySelector("[data-weekend-records]").addEventListener("click", () => this.showWeekendRecords());
    mainPanel.querySelector("[data-season-summary]").addEventListener("click", () => {
      this.showListDialog("Season Summary", [
        `Champion: ${champion}`, `Constructors Champion: ${constructorChampion}`,
        `Player Finish: ${summary?.driverPosition ? `P${summary.driverPosition}` : "Not classified"}`,
        `Wins: ${summary?.wins ?? 0}`, `Podiums: ${summary?.podiums ?? 0}`,
        `Fastest Laps: ${summary?.fastestLaps ?? 0}`,
        `Major Upgrades Earned: ${summary?.majorUpgrades.length ? summary.majorUpgrades.join(", ") : "None"}`,
        `Most Valuable Driver: ${champion}`,
        `${this.roundsCompleted} of ${this.seasonWeekends.length} rounds completed; ${summary?.points ?? 0} player points.`,
      ]);
    });
    mainPanel.querySelector("[data-view-incidents]").addEventListener("click", () => {
      this.showListDialog("Season Race Incident Summary", incidents.flatMap((race) => race.incidents.map((incident) =>
        `${WEEKENDS.find((weekend) => weekend.id === race.weekend).name} · ${race.session} · Lap ${incident.lap} · ${incident.driver}: ${incident.message}`)));
    });
    mainPanel.querySelector("[data-development-report]")?.addEventListener("click", () => {
      const total = (upgrades) => upgrades.reduce((sum, item) => sum + (item.level || 1), 0);
      const breakthroughs = (upgrades) => upgrades.filter((item) => item.rarity === "purple").length;
      const legendary = (upgrades) => upgrades.filter((item) => item.rarity === "gold").length;
      const opponents = this.championship.filter((entry) => !entry.player);
      const upgrades = opponents.map((entry) => this.aiDevelopment[entry.driver.name]?.permanent || []);
      const aiTotal = upgrades.reduce((sum, items) => sum + total(items), 0);
      this.showListDialog("Development Report", [
        `Player Upgrade Totals: ${total(this.permanentUpgrades)}`,
        `AI Upgrade Totals: ${aiTotal} (${opponents.length ? (aiTotal / opponents.length).toFixed(1) : "0.0"} per driver)`,
        `Player Breakthrough Totals: ${breakthroughs(this.permanentUpgrades)} rare, ${legendary(this.permanentUpgrades)} legendary`,
        `AI Breakthrough Totals: ${upgrades.reduce((sum, items) => sum + breakthroughs(items), 0)} rare, ${upgrades.reduce((sum, items) => sum + legendary(items), 0)} legendary`,
        ...opponents.map((entry, index) => `${entry.driver.name}: ${total(upgrades[index])} upgrades, ${breakthroughs(upgrades[index])} rare, ${legendary(upgrades[index])} legendary`),
      ]);
    });
    mainPanel.querySelector("#pit-wall-season-finish-title").focus();
  }
}

export { PitWallConsole, drawDiscovery };
