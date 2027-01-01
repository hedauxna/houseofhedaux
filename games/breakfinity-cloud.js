const INSTALLATION_CONFIG = Object.freeze({
  url: "https://axtfuxedkejcvcvpvxml.supabase.co",
  key: "sb_publishable_LHEaPe7ORwJpL4zyavm0Zw_VowZ1Nd9"
});
const PLAYER_KEY = "breakfinity.leaderboard.player.v1";

export const BREAKFINITY_COUNTRIES = Object.freeze([
  ["AU", "Australia"], ["AT", "Austria"], ["BE", "Belgium"], ["BR", "Brazil"],
  ["CA", "Canada"], ["CN", "China"], ["DK", "Denmark"], ["FI", "Finland"],
  ["FR", "France"], ["DE", "Germany"], ["GR", "Greece"], ["HK", "Hong Kong"],
  ["HU", "Hungary"], ["IN", "India"], ["ID", "Indonesia"], ["IE", "Ireland"],
  ["IL", "Israel"], ["IT", "Italy"], ["JP", "Japan"], ["MY", "Malaysia"],
  ["MX", "Mexico"], ["NL", "Netherlands"], ["NZ", "New Zealand"], ["NO", "Norway"],
  ["PH", "Philippines"], ["PL", "Poland"], ["PT", "Portugal"], ["RO", "Romania"],
  ["RU", "Russia"], ["SG", "Singapore"], ["ZA", "South Africa"], ["KR", "South Korea"],
  ["ES", "Spain"], ["SE", "Sweden"], ["CH", "Switzerland"], ["TW", "Taiwan"],
  ["TH", "Thailand"], ["TR", "Türkiye"], ["UA", "Ukraine"], ["AE", "United Arab Emirates"],
  ["GB", "United Kingdom"], ["US", "United States"], ["VN", "Vietnam"], ["OTHER", "Other"]
]);

export function createSubmissionId() {
  return crypto.randomUUID();
}

export function playerId(storage) {
  const saved = storage.getItem(PLAYER_KEY);
  if (/^[0-9a-f-]{36}$/i.test(saved || "")) return saved;
  const created = crypto.randomUUID();
  storage.setItem(PLAYER_KEY, created);
  return created;
}

export function validLeaderboardPayload(payload) {
  const nonNegative = (value) =>
    Number.isFinite(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER;
  return Boolean(payload &&
    payload.schema_version === 1 &&
    /^[0-9a-f-]{36}$/i.test(payload.submission_id) &&
    /^[0-9a-f-]{36}$/i.test(payload.player_id) &&
    typeof payload.player_name === "string" &&
    payload.player_name.trim() === payload.player_name &&
    payload.player_name.length >= 2 &&
    payload.player_name.length <= 24 &&
    !/[<>\u0000-\u001f\u007f]/.test(payload.player_name) &&
    BREAKFINITY_COUNTRIES.some(([code]) => code === payload.country_code) &&
    nonNegative(payload.campaign_score) &&
    Number.isInteger(payload.cycle_number) && payload.cycle_number > 0 &&
    Number.isInteger(payload.highest_stage) &&
    payload.highest_stage >= 1 && payload.highest_stage <= 5 &&
    Number.isInteger(payload.runs_completed) && payload.runs_completed > 0 &&
    ["highest_run_score", "total_damage", "bricks_destroyed", "best_combo",
      "currency_earned", "playtime_seconds", "power_ups_collected"]
      .every(field => nonNegative(payload[field])));
}

async function request(path, options = {}) {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(`${INSTALLATION_CONFIG.url}/rest/v1/${path}`, {
      ...options,
      signal: controller.signal,
      redirect: "error",
      cache: "no-store",
      headers: {
        apikey: INSTALLATION_CONFIG.key,
        "Content-Type": "application/json",
        ...options.headers
      }
    });
    if (!response.ok) {
      const body = (await response.text()).slice(0, 500);
      let databaseError = null;
      try { databaseError = JSON.parse(body); } catch {}
      const error = new Error(
        databaseError?.message ||
        `Leaderboard request failed (HTTP ${response.status}).`
      );
      error.httpStatus = response.status;
      error.databaseCode = databaseError?.code || null;
      error.databaseHint = databaseError?.hint || null;
      error.databaseResponse = body;
      throw error;
    }
    return response;
  } finally {
    window.clearTimeout(timeout);
  }
}

export async function submitLeaderboardScore(payload) {
  if (!validLeaderboardPayload(payload)) {
    throw new Error("The completed campaign result is invalid.");
  }
  const response = await request("rpc/breakfinity_submit_score", {
    method: "POST",
    body: JSON.stringify({ p_result: payload })
  });
  const result = await response.json();
  if (!result || !Number.isInteger(result.rank)) {
    throw new Error("The leaderboard did not return a rank.");
  }
  return result;
}

export async function fetchLeaderboard(limit = 100) {
  const response = await request("rpc/breakfinity_leaderboard", {
    method: "POST",
    body: JSON.stringify({ p_limit: Math.max(1, Math.min(100, limit)) })
  });
  const rows = await response.json();
  if (!Array.isArray(rows)) throw new Error("The leaderboard response was invalid.");
  return rows;
}

export function countryFlag(code) {
  if (!/^[A-Z]{2}$/.test(code)) return "";
  return String.fromCodePoint(...[...code].map(letter =>
    127397 + letter.charCodeAt()
  ));
}
