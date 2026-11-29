const CONFIG_KEY = "pit-wall-supabase-config-v1";
const RESULT_TABLE = "pit_wall_results";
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

export function readCloudConfig(storage) {
  const raw = storage.getItem(CONFIG_KEY);
  return raw === null ? null : validateConfig(JSON.parse(raw));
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

export async function fetchLeaderboard(config, filters, fetcher = fetch) {
  const params = new URLSearchParams({ select: "*", schema_version: `eq.${RESULT_SCHEMA_VERSION}`, limit: "100" });
  if (filters.track) params.set("track", `eq.${filters.track}`);
  if (filters.session && !RESULT_SESSIONS.includes(filters.session)) throw new Error("Invalid session filter.");
  if (filters.session) params.set("session_type", `eq.${filters.session}`);
  for (const [field, label, min, max] of [
    ["generator_version", "Generator Version", 1, 2147483647], ["balance_version", "Balance Version", 1, 2147483647],
    ["track_pack_version", "Track Pack Version", 1, 2147483647], ["weather_seed", "Weather Seed", 0, 0xffffffff],
  ]) {
    const value = filters[field];
    if (value !== "" && value != null) {
      if (!/^\d+$/.test(String(value)) || Number(value) < min || Number(value) > max) throw new Error(`Invalid ${label} filter.`);
      params.set(field, `eq.${value}`);
    }
  }
  const race = ["Sprint Race", "Grand Prix"].includes(filters.session);
  params.set("order", `${race ? "race_time_ms" : "fastest_lap_ms"}.asc.nullslast,completed_at.asc,result_id.asc`);
  const response = await request(config, fetcher, `?${params}`);
  const rows = await response.json();
  if (!Array.isArray(rows) || !rows.every(validCloudResult)) throw new Error("Supabase returned invalid result data.");
  return rows;
}
