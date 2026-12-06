const CONFIG_KEY = "pit-wall-supabase-config-v1";
const QUEUE_PREFIX = "pit-wall-pending-result-v1:";
const RESULT_TABLE = "pit_wall_records";
const INSTALLATION_CONFIG = {
  url: "https://axtfuxedkejcvcvpvxml.supabase.co",
  key: "sb_publishable_LHEaPe7ORwJpL4zyavm0Zw_VowZ1Nd9",
};
export const RESULT_SCHEMA_VERSION = 1;
export const RESULT_SESSIONS = ["Practice 1", "Practice 2", "Practice 3", "Sprint Qualifying", "Sprint Race", "Qualifying", "Grand Prix"];
export const RECORD_BOARDS = ["Practice", "Sprint Qualifying", "Sprint Race", "Qualifying", "Grand Prix", "Weekend Lap", "Weekend Time"];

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
    && (result.weekend_time_ms == null || (positive(result.weekend_time_ms)
      && result.session_type === "Grand Prix" && !result.retired && result.race_time_ms !== null
      && result.weekend_time_ms >= result.race_time_ms))
    && (result.finishing_position === null || positive(result.finishing_position))
    && (result.championship_position === null || positive(result.championship_position))
    && typeof result.retired === "boolean" && typeof result.completed_at === "string"
    && Number.isFinite(Date.parse(result.completed_at)));
}

async function request(config, fetcher, path, options = {}, resource = RESULT_TABLE) {
  const checked = validateConfig(config);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetcher(`${checked.url}/rest/v1/${resource}${path}`, {
      ...options, signal: controller.signal, redirect: "error", cache: "no-store",
      headers: { apikey: checked.key,
        ...(!checked.key.startsWith("sb_publishable_") ? { Authorization: `Bearer ${checked.key}` } : {}), ...options.headers },
    });
    if (!response.ok) {
      const body = (await response.text()).slice(0, 1000);
      const error = new Error(`Supabase request failed (HTTP ${response.status}). Check the project and table permissions.`);
      error.databaseResponse = body;
      throw error;
    }
    return response;
  } finally {
    clearTimeout(timeout);
  }
}

export async function submitResult(config, result, fetcher = fetch) {
  if (!validCloudResult(result)) throw new Error("The session result is incomplete or invalid.");
  const response = await request(config, fetcher, "", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ p_result: result }),
  }, "rpc/pit_wall_submit_record");
  return { status: response.status, statusText: response.statusText, body: await response.text() };
}

function leaderboardParams(filters) {
  if (!filters.track || !RECORD_BOARDS.includes(filters.session)) throw new Error("Select a track and session.");
  const params = new URLSearchParams({ select: "*", track: `eq.${filters.track}`, board: `eq.${filters.session}` });
  for (const [field, label, min, max] of [
    ["generator_version", "Generator Version", 1, 2147483647], ["balance_version", "Balance Version", 1, 2147483647],
    ["track_pack_version", "Track Pack Version", 1, 2147483647], ["weather_seed", "Weather Seed", 0, 0xffffffff],
  ]) {
    const value = filters[field];
    if (value === "" || value == null || !/^\d+$/.test(String(value))
      || Number(value) < min || Number(value) > max) throw new Error(`Select a valid ${label}.`);
    params.set(field, `eq.${value}`);
  }
  params.set("order", "score_ms.asc,completed_at.asc,result_id.asc");
  return params;
}

function validRecord(row) {
  return Boolean(row && RECORD_BOARDS.includes(row.board) && Number.isInteger(row.score_ms) && row.score_ms > 0
    && validCloudResult(row.result) && row.result.standard_balance
    && row.player_id === row.result.player_id && row.result_id === row.result.result_id
    && row.track === row.result.track
    && ["generator_version", "balance_version", "track_pack_version", "weather_seed"]
      .every((field) => row[field] === row.result[field])
    && typeof row.completed_at === "string" && Number.isFinite(Date.parse(row.completed_at)));
}

async function resultPage(config, params, offset, fetcher) {
  params.set("limit", "1000");
  params.set("offset", String(offset));
  const response = await request(config, fetcher, `?${params}`);
  const rows = await response.json();
  if (!Array.isArray(rows) || !rows.every(validRecord)) throw new Error("Supabase returned invalid record data.");
  return rows;
}

export async function fetchLeaderboard(config, filters, fetcher = fetch) {
  if (filters.nationality && !/^[A-Z]{2}$/.test(filters.nationality)) throw new Error("Invalid nationality filter.");
  const params = leaderboardParams(filters);
  const matches = [];
  let offset = 0;
  let rank = 0;
  while (matches.length < 100) {
    const rows = await resultPage(config, params, offset, fetcher);
    if (!rows.length) break;
    for (const row of rows) {
      rank += 1;
      if (!filters.nationality || row.result.nationality === filters.nationality) {
        matches.push({ ...row.result, score_ms: row.score_ms, leaderboard_position: rank });
        if (matches.length === 100) break;
      }
    }
    offset += rows.length;
  }
  return matches;
}

export async function fetchTrackChallenge(config, filters, fetcher = fetch) {
  async function best(session) {
    const params = leaderboardParams({ ...filters, session });
    params.set("limit", "1");
    const response = await request(config, fetcher, `?${params}`);
    const rows = await response.json();
    if (!Array.isArray(rows) || rows.length > 1 || !rows.every(validRecord)) {
      throw new Error("Supabase returned invalid challenge data.");
    }
    return rows[0] || null;
  }
  const [lap, race] = await Promise.all([best("Weekend Lap"), best("Grand Prix")]);
  return { lap: lap ? { result: lap.result, time: lap.score_ms } : null, race: race?.result || null };
}

export async function fetchSessionChallenges(config, filters, board, fetcher = fetch) {
  const session = typeof board === "boolean" ? (board ? "Grand Prix" : "Weekend Lap") : board;
  const params = leaderboardParams({ ...filters, session });
  const entries = [];
  for (let offset = 0; ; ) {
    const page = await resultPage(config, params, offset, fetcher);
    if (!page.length) break;
    entries.push(...page.map((row) => ({ result: row.result, time: row.score_ms })));
    offset += page.length;
  }
  return entries;
}

export async function fetchProfileStats(config, playerId, fetcher = fetch) {
  if (!/^[0-9a-f-]{36}$/i.test(playerId)) throw new Error("Invalid player ID.");
  const params = new URLSearchParams({ select: "*", player_id: `eq.${playerId}`, order: "board.asc,result_id.asc" });
  const results = [];
  for (let offset = 0; ; ) {
    const page = await resultPage(config, params, offset, fetcher);
    results.push(...page);
    if (!page.length) break;
    offset += page.length;
  }
  let bestRank = null;
  let appearances = 0;
  let next = 0;
  async function worker() {
    while (next < results.length) {
      const row = results[next++];
      const filters = { track: row.track, session: row.board, generator_version: row.generator_version,
        balance_version: row.balance_version, track_pack_version: row.track_pack_version, weather_seed: row.weather_seed };
      const query = leaderboardParams(filters);
      query.set("or", `(score_ms.lt.${row.score_ms},and(score_ms.eq.${row.score_ms},completed_at.lt.${row.completed_at}),and(score_ms.eq.${row.score_ms},completed_at.eq.${row.completed_at},result_id.lt.${row.result_id}))`);
      query.set("select", "result_id");
      query.set("limit", "1");
      const response = await request(config, fetcher, `?${query}`, { method: "HEAD", headers: { Prefer: "count=exact" } });
      const count = response.headers.get("content-range")?.match(/\/(\d+)$/);
      if (!count) throw new Error("Supabase did not return a leaderboard count.");
      const rank = Number(count[1]) + 1;
      if (rank <= 100) appearances += 1;
      if (!bestRank || rank < bestRank.rank) bestRank = { rank, result: row.result };
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, results.length) }, () => worker()));
  const finishes = results.map((row) => row.result).filter((result) => !result.retired && result.finishing_position !== null)
    .sort((a, b) => a.finishing_position - b.finishing_position || b.completed_at.localeCompare(a.completed_at));
  return { records: results.length, appearances, bestRank, bestResult: finishes[0] || null };
}

export async function fetchCloudDiagnostics(config, fetcher = fetch) {
  const count = await request(config, fetcher, "?select=result_id&limit=1", { method: "HEAD", headers: { Prefer: "count=exact" } });
  const match = count.headers.get("content-range")?.match(/\/(\d+)$/);
  if (!match) throw new Error("Supabase did not return a database count.");
  const response = await request(config, fetcher, "?select=result,updated_at&order=updated_at.desc&limit=1");
  const rows = await response.json();
  if (!Array.isArray(rows) || rows.some((row) => !validCloudResult(row.result))) throw new Error("Supabase returned invalid diagnostic data.");
  return { total: Number(match[1]), latest: rows[0] ? { ...rows[0].result, submitted_at: rows[0].updated_at } : null };
}
