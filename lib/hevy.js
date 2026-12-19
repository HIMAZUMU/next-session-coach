// Hevy API client (OAuth). Docs: https://developers.hevy.com/authentication
const API_BASE = "https://api.hevyapp.com/v1";
const TOKEN_URL = "https://hevy.com/api/token";

export function authorizeUrl({ clientId, redirectUri, state }) {
  const u = new URL("https://hevy.com/oauth/authorize");
  u.searchParams.set("client_id", clientId);
  u.searchParams.set("redirect_uri", redirectUri);
  u.searchParams.set("state", state);
  return u.toString();
}

async function tokenRequest(params) {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(params),
  });
  if (!res.ok) throw new Error(`token request failed: ${res.status} ${await res.text()}`);
  return res.json();
}

export function exchangeCode({ code, clientId, clientSecret }) {
  return tokenRequest({
    grant_type: "authorization_code",
    code,
    client_id: clientId,
    client_secret: clientSecret,
  });
}

export function refreshTokens({ refreshToken, clientId, clientSecret }) {
  return tokenRequest({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    client_id: clientId,
    client_secret: clientSecret,
  });
}

async function apiGet(accessToken, path) {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) throw new Error(`GET ${path} failed: ${res.status} ${await res.text()}`);
  return res.json();
}

async function apiPost(accessToken, path, body) {
  const res = await fetch(`${API_BASE}${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`POST ${path} failed: ${res.status} ${await res.text()}`);
  return res.json();
}

export const getWorkouts = (token, page = 1, pageSize = 10) =>
  apiGet(token, `/workouts?page=${page}&pageSize=${pageSize}`);

export const getRoutines = (token, page = 1, pageSize = 10) =>
  apiGet(token, `/routines?page=${page}&pageSize=${pageSize}`);

export const createRoutine = (token, routine) => apiPost(token, "/routines", { routine });
