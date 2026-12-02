const CONFIG_KEY = "pit-wall-supabase-config-v1";
const QUEUE_PREFIX = "pit-wall-pending-result-v1:";
const RESULT_TABLE = "pit_wall_results";
const INSTALLATION_CONFIG = {
  url: "https://axtfuxedkejcvcvpvxml.supabase.co",
  key: "sb_publishable_LHEaPe7ORwJpL4zyavm0Zw_VowZ1Nd9",
};
export const RESULT_SCHEMA_VERSION = 1;
export const RESULT_SESSIONS = ["Sprint Qualifying", "Sprint Race", "Qualifying", "Grand Prix"];

function validateConfig(config) {
  if (!config || typeof config.url !== "string" || typeof config.key !== "string" || !config.key.trim()) {
    throw new Error("Enter a Supabase project URL and publishable or anon key.");
  }
  const url = new URL(config.url.trim());
  if (url.username || url.password || url.search || url.hash || !["", "/"].includes(url.pathname)
    || (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)))) {
    throw new Error("Use an HTTPS Supabase project URL without a path, query or credentials.");
  }
  const key = config.key.trim();
  if (/^sb_secret_/i.test(key)) throw new Error("Secret keys must never be used in the browser.");
  const parts = key.split(".");
  if (!key.startsWith("sb_publishable_")) {
    if (parts.length !== 3) throw new Error("Use a publishable key or legacy anon JWT.");
    let claims;
    try {
      claims = JSON.parse(atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")));
    } catch (error) {
      throw new Error("The project key is not a valid JWT.");
    }
    if (claims.role === "service_role") throw new Error("Service role keys must never be used in the browser.");
    if (claims.role !== "anon") throw new Error("Use a publishable key or legacy anon JWT.");
  }
  return { url: url.origin, key };
}

export function readCloudConfig(storage, developer = false) {
  if (!developer) return validateConfig(INSTALLATION_CONFIG);
  const raw = storage.getItem(CONFIG_KEY);
  return raw === null ? validateConfig(INSTALLATION_CONFIG) : validateConfig(JSON.parse(raw));
}

export function queueResult(storage, config, result) {
  if (!validCloudResult(result)) throw new Error("Cannot queue an invalid result.");
  const url = validateConfig(config).url;
  storage.setItem(`${QUEUE_PREFIX}${result.result_id}`, JSON.stringify({ url, result }));
}

export function pendingResults(storage, config) {
  const url = validateConfig(config).url;
  if (!Number.isInteger(storage.length) || typeof storage.key !== "function") throw new Error("Result queue storage is unavailable.");
  const results = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (!key?.startsWith(QUEUE_PREFIX)) continue;
    const item = JSON.parse(storage.getItem(key));
    if (!item || typeof item.url !== "string" || !validCloudResult(item.result)
      || key !== `${QUEUE_PREFIX}${item.result.result_id}`) throw new Error("A queued result is invalid; it has not been removed.");
    if (item.url === url) results.push(item.result);
  }
  return results;
}

export function removeQueuedResult(storage, result) {
  storage.removeItem(`${QUEUE_PREFIX}${result.result_id}`);
}

export function saveCloudConfig(storage, url, key) {
  if (!url.trim() && !key.trim()) {
    storage.removeItem(CONFIG_KEY);
    return null;
  }
  const config = validateConfig({ url, key });
  storage.setItem(CONFIG_KEY, JSON.stringify(config));
  return config;
}

export function validCloudResult(result) {
  const positive = (value) => Number.isInteger(value) && value > 0;
  const nullablePositive = (value) => value === null || (Number.isFinite(value) && value > 0);
  return Boolean(result && result.schema_version === RESULT_SCHEMA_VERSION
    && /^[0-9a-f-]{36}$/i.test(result.result_id) && /^[0-9a-f-]{36}$/i.test(result.player_id)
    && typeof result.player_name === "string" && result.player_name.length > 0 && result.player_name.length <= 40
    && /^[A-Z]{2}$/.test(result.nationality) && typeof result.track === "string" && result.track.length > 0 && result.track.length <= 100
    && RESULT_SESSIONS.includes(result.session_type)
    && Number.isInteger(result.weather_seed) && result.weather_seed >= 0 && result.weather_seed <= 0xffffffff
    && [result.generator_version, result.balance_version, result.track_pack_version].every(positive)
    && typeof result.standard_balance === "boolean"
    && typeof result.driver === "string" && result.driver.length > 0 && result.driver.length <= 100
    && typeof result.team === "string" && result.team.length > 0 && result.team.length <= 100
    && ((result.starting_tyre === null && result.starting_fuel === null)
      || (typeof result.starting_tyre === "string" && result.starting_tyre.length > 0 && result.starting_tyre.length <= 40
        && Number.isFinite(result.starting_fuel) && result.starting_fuel >= .1 && result.starting_fuel <= 100))
    && (result.pit_stops === null || (Number.isInteger(result.pit_stops) && result.pit_stops >= 0))
    && nullablePositive(result.fastest_lap_ms) && nullablePositive(result.race_time_ms)
    && (result.weekend_best_lap_ms == null || positive(result.weekend_best_lap_ms))
    && (result.finishing_position === null || positive(result.finishing_position))
    && (result.championship_position === null || positive(result.championship_position))
    && typeof result.retired === "boolean" && typeof result.completed_at === "string"
    && Number.isFinite(Date.parse(result.completed_at)));
}

async function request(config, fetcher, path, options = {}) {
  const checked = validateConfig(config);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetcher(`${checked.url}/rest/v1/${RESULT_TABLE}${path}`, {
      ...options, signal: controller.signal, redirect: "error", cache: "no-store",
      headers: { apikey: checked.key,
        ...(!checked.key.startsWith("sb_publishable_") ? { Authorization: `Bearer ${checked.key}` } : {}), ...options.headers },
    });
    if (!response.ok) {
      throw new Error(`Supabase request failed (HTTP ${response.status}). Check the project and table permissions.`);
    }
    return response;
  } finally {
    clearTimeout(timeout);
  }
}

export async function submitResult(config, result, fetcher = fetch) {
  if (!validCloudResult(result)) throw new Error("The session result is incomplete or invalid.");
  await request(config, fetcher, "?on_conflict=result_id", {
    method: "POST",
    headers: { "Content-Type": "application/json", Prefer: "resolution=ignore-duplicates,return=minimal" },
    body: JSON.stringify(result),
  });
}

function leaderboardParams(filters) {
  if (!filters.track || !RESULT_SESSIONS.includes(filters.session)) throw new Error("Select a track and session.");
  const params = new URLSearchParams({ select: "*", schema_version: `eq.${RESULT_SCHEMA_VERSION}`,
    standard_balance: "eq.true", track: `eq.${filters.track}`, session_type: `eq.${filters.session}` });
  for (const [field, label, min, max] of [
    ["generator_version", "Generator Version", 1, 2147483647], ["balance_version", "Balance Version", 1, 2147483647],
    ["track_pack_version", "Track Pack Version", 1, 2147483647], ["weather_seed", "Weather Seed", 0, 0xffffffff],
  ]) {
    const value = filters[field];
    if (value === "" || value == null || !/^\d+$/.test(String(value))
      || Number(value) < min || Number(value) > max) throw new Error(`Select a valid ${label}.`);
    params.set(field, `eq.${value}`);
  }
  const race = ["Sprint Race", "Grand Prix"].includes(filters.session);
  const metric = race ? "race_time_ms" : "fastest_lap_ms";
  params.set(metric, "not.is.null");
  if (race) params.set("retired", "eq.false");
  params.set("order", `${metric}.asc,completed_at.asc,result_id.asc`);
  return params;
}

async function resultPage(config, params, offset, fetcher) {
  params.set("limit", "1000");
  params.set("offset", String(offset));
  const response = await request(config, fetcher, `?${params}`);
  const rows = await response.json();
  if (!Array.isArray(rows) || !rows.every(validCloudResult)) throw new Error("Supabase returned invalid result data.");
  return rows;
}

export async function fetchLeaderboard(config, filters, fetcher = fetch) {
  if (filters.nationality && !/^[A-Z]{2}$/.test(filters.nationality)) throw new Error("Invalid nationality filter.");
  const params = leaderboardParams(filters);
  const matches = [];
  let offset = 0;
  while (matches.length < 100) {
    const rows = await resultPage(config, params, offset, fetcher);
    if (!rows.length) break;
    for (const [index, result] of rows.entries()) {
      if (!filters.nationality || result.nationality === filters.nationality) {
        matches.push({ ...result, leaderboard_position: offset + index + 1 });
        if (matches.length === 100) break;
      }
    }
    offset += rows.length;
  }
  return matches;
}

export async function fetchTrackChallenge(config, filters, fetcher = fetch) {
  const base = leaderboardParams({ ...filters, session: "Grand Prix" });
  base.delete("session_type");
  base.delete("race_time_ms");
  base.delete("retired");
  async function best(metric, race = false) {
    const params = new URLSearchParams(base);
    params.set(metric, "not.is.null");
    if (race) {
      params.set("session_type", "eq.Grand Prix");
      params.set("retired", "eq.false");
    }
    params.set("order", `${metric}.asc,completed_at.asc,result_id.asc`);
    params.set("limit", "1");
    const response = await request(config, fetcher, `?${params}`);
    const rows = await response.json();
    if (!Array.isArray(rows) || rows.length > 1 || !rows.every(validCloudResult)) {
      throw new Error("Supabase returned invalid challenge data.");
    }
    return rows[0] || null;
  }
  const [weekend, legacy, race] = await Promise.all([
    best("weekend_best_lap_ms"), best("fastest_lap_ms"), best("race_time_ms", true),
  ]);
  const lap = !weekend || (legacy && legacy.fastest_lap_ms < weekend.weekend_best_lap_ms)
    ? legacy && { result: legacy, time: legacy.fastest_lap_ms }
    : { result: weekend, time: weekend.weekend_best_lap_ms };
  return { lap, race };
}

export async function fetchSessionChallenges(config, filters, race, fetcher = fetch) {
  const base = leaderboardParams({ ...filters, session: "Grand Prix" });
  if (!race) {
    base.delete("session_type");
    base.delete("race_time_ms");
    base.delete("retired");
  }
  async function all(metric) {
    const params = new URLSearchParams(base);
    params.set(metric, "not.is.null");
    params.set("order", `${metric}.asc,completed_at.asc,result_id.asc`);
    const rows = [];
    for (let offset = 0; ; ) {
      const page = await resultPage(config, params, offset, fetcher);
      if (!page.length) return rows;
      rows.push(...page);
      offset += page.length;
    }
  }
  if (race) return (await all("race_time_ms")).map((result) => ({ result, time: result.race_time_ms }));
  const [weekend, legacy] = await Promise.all([all("weekend_best_lap_ms"), all("fastest_lap_ms")]);
  const results = new Map();
  for (const result of [...weekend, ...legacy]) {
    const times = [result.weekend_best_lap_ms, result.fastest_lap_ms].filter((time) => time != null);
    const time = Math.min(...times);
    const previous = results.get(result.result_id);
    if (!previous || time < previous.time) results.set(result.result_id, { result, time });
  }
  return [...results.values()].sort((a, b) => a.time - b.time
    || a.result.completed_at.localeCompare(b.result.completed_at)
    || a.result.result_id.localeCompare(b.result.result_id));
}

export async function fetchProfileStats(config, playerId, fetcher = fetch) {
  if (!/^[0-9a-f-]{36}$/i.test(playerId)) throw new Error("Invalid player ID.");
  const params = new URLSearchParams({ select: "*", player_id: `eq.${playerId}`, order: "result_id.asc" });
  const results = [];
  for (let offset = 0; ; ) {
    const page = await resultPage(config, params, offset, fetcher);
    results.push(...page);
    if (!page.length) break;
    offset += page.length;
  }
  const eligible = results.filter((result) => result.standard_balance && (["Sprint Race", "Grand Prix"].includes(result.session_type)
    ? !result.retired && result.race_time_ms !== null : result.fastest_lap_ms !== null));
  let bestRank = null;
  let appearances = 0;
  let next = 0;
  async function worker() {
    while (next < eligible.length) {
      const result = eligible[next++];
      const filters = { track: result.track, session: result.session_type, generator_version: result.generator_version,
        balance_version: result.balance_version, track_pack_version: result.track_pack_version, weather_seed: result.weather_seed };
      const query = leaderboardParams(filters);
      const metric = ["Sprint Race", "Grand Prix"].includes(result.session_type) ? "race_time_ms" : "fastest_lap_ms";
      const value = result[metric];
      query.set("or", `(${metric}.lt.${value},and(${metric}.eq.${value},completed_at.lt.${result.completed_at}),and(${metric}.eq.${value},completed_at.eq.${result.completed_at},result_id.lt.${result.result_id}))`);
      query.set("select", "result_id");
      query.set("limit", "1");
      const response = await request(config, fetcher, `?${query}`, { method: "HEAD", headers: { Prefer: "count=exact" } });
      const count = response.headers.get("content-range")?.match(/\/(\d+)$/);
      if (!count) throw new Error("Supabase did not return a leaderboard count.");
      const rank = Number(count[1]) + 1;
      if (rank <= 100) appearances += 1;
      if (!bestRank || rank < bestRank.rank) bestRank = { rank, result };
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, eligible.length) }, () => worker()));
  const finishes = results.filter((result) => !result.retired && result.finishing_position !== null)
    .sort((a, b) => a.finishing_position - b.finishing_position || b.completed_at.localeCompare(a.completed_at));
  return { submitted: results.length, appearances, bestRank, bestResult: finishes[0] || null };
}

export async function fetchCloudDiagnostics(config, fetcher = fetch) {
  const count = await request(config, fetcher, "?select=result_id&limit=1", { method: "HEAD", headers: { Prefer: "count=exact" } });
  const match = count.headers.get("content-range")?.match(/\/(\d+)$/);
  if (!match) throw new Error("Supabase did not return a database count.");
  const response = await request(config, fetcher, "?select=player_name,track,session_type,submitted_at&order=submitted_at.desc.nullslast&limit=1");
  const rows = await response.json();
  if (!Array.isArray(rows)) throw new Error("Supabase returned invalid diagnostic data.");
  return { total: Number(match[1]), latest: rows[0] || null };
}
