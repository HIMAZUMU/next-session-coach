import express from "express";
import { randomUUID, createHmac, timingSafeEqual } from "node:crypto";
import { authorizeUrl, exchangeCode, refreshTokens, getWorkouts, createRoutine } from "./lib/hevy.js";
import { proposeNextSession } from "./lib/coach.js";

const {
  HEVY_CLIENT_ID,
  HEVY_CLIENT_SECRET,
  BASE_URL = "http://localhost:3000",
  PORT = 3000,
} = process.env;

const app = express();
app.use(express.json({
  verify: (req, _res, buf) => { req.rawBody = buf; },
}));
app.use(express.static("public"));

// In-memory session store for the competition build.
// Tokens never reach the browser; the cookie holds only a session id.
const sessions = new Map();

function parseCookies(req) {
  return Object.fromEntries(
    (req.headers.cookie ?? "").split(";").filter(Boolean).map((c) => {
      const [k, ...v] = c.trim().split("=");
      return [k, decodeURIComponent(v.join("="))];
    })
  );
}

function getSession(req) {
  const sid = parseCookies(req).sid;
  return sid ? sessions.get(sid) : null;
}

async function validAccessToken(session) {
  if (Date.now() < session.expiresAt - 60000) return session.accessToken;
  const t = await refreshTokens({
    refreshToken: session.refreshToken,
    clientId: HEVY_CLIENT_ID,
    clientSecret: HEVY_CLIENT_SECRET,
  });
  session.accessToken = t.access_token;
  session.refreshToken = t.refresh_token;
  session.expiresAt = Date.now() + t.expires_in * 1000;
  return session.accessToken;
}

app.get("/auth/login", (req, res) => {
  const state = randomUUID();
  res.cookie("oauth_state", state, { httpOnly: true, sameSite: "lax", maxAge: 600000 });
  res.redirect(authorizeUrl({
    clientId: HEVY_CLIENT_ID,
    redirectUri: `${BASE_URL}/oauth/callback`,
    state,
  }));
});

app.get("/oauth/callback", async (req, res) => {
  const { code, state, error } = req.query;
  if (error) return res.redirect("/?error=denied");
  if (!code || state !== parseCookies(req).oauth_state) {
    return res.status(400).send("Invalid OAuth state.");
  }
  const t = await exchangeCode({
    code,
    clientId: HEVY_CLIENT_ID,
    clientSecret: HEVY_CLIENT_SECRET,
  });
  const sid = randomUUID();
  sessions.set(sid, {
    accessToken: t.access_token,
    refreshToken: t.refresh_token,
    expiresAt: Date.now() + t.expires_in * 1000,
    userId: t.user_id,
    username: t.username,
    profilePic: t.profile_pic,
  });
  res.cookie("sid", sid, { httpOnly: true, sameSite: "lax" });
  res.redirect("/");
});

app.get("/api/me", (req, res) => {
  const s = getSession(req);
  res.json(s ? { connected: true, username: s.username, profilePic: s.profilePic } : { connected: false });
});

app.get("/api/proposal", async (req, res) => {
  const s = getSession(req);
  if (!s) return res.status(401).json({ error: "not connected" });
  const token = await validAccessToken(s);
  const [p1, p2] = await Promise.all([getWorkouts(token, 1, 10), getWorkouts(token, 2, 10)]);
  const workouts = [...(p1.workouts ?? []), ...(p2.workouts ?? [])];
  res.json(proposeNextSession(workouts));
});

// Write-back happens only here, only on explicit user approval.
app.post("/api/proposal/approve", async (req, res) => {
  const s = getSession(req);
  if (!s) return res.status(401).json({ error: "not connected" });
  const { headline, menu } = req.body ?? {};
  if (!headline || !Array.isArray(menu)) return res.status(400).json({ error: "bad proposal" });
  const token = await validAccessToken(s);
  const routine = {
    title: `${headline} (Next Session Coach)`,
    exercises: menu.map((ex) => ({
      exercise_template_id: ex.exerciseTemplateId,
      sets: ex.sets.map((set) => ({
        type: "normal",
        weight_kg: set.weightKg,
        reps: set.reps,
        distance_meters: set.distanceMeters,
        duration_seconds: set.durationSeconds,
      })),
    })),
  };
  const created = await createRoutine(token, routine);
  res.json({ ok: true, routine: created });
});

app.post("/hevy-webhook", (req, res) => {
  const signature = req.headers["hevy-signature"] ?? "";
  const expected =
    "sha256=" + createHmac("sha256", HEVY_CLIENT_SECRET).update(req.rawBody).digest("hex");
  const ok =
    signature.length === expected.length &&
    timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
  if (!ok) return res.status(401).send("bad signature");
  // A new workout was saved: the next proposal will reflect it.
  res.status(200).send("ok");
});

app.listen(PORT, () => console.log(`Next Session Coach on ${BASE_URL} (port ${PORT})`));
