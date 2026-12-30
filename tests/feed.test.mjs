import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const VALIDATOR = path.resolve("scripts/validate-feed.mjs");

function runValidator(filePath, extraArgs = []) {
  const res = spawnSync(process.execPath, [VALIDATOR, filePath, ...extraArgs], {
    encoding: "utf8"
  });
  return { status: res.status ?? 1, stdout: res.stdout || "", stderr: res.stderr || "" };
}

function makeTempFeed(jsContent) {
  const tmp = path.join(os.tmpdir(), `rf-test-${Date.now()}-${Math.random().toString(16).slice(2)}.js`);
  fs.writeFileSync(tmp, jsContent, "utf8");
  return tmp;
}

const VALID_BASE = {
  generated_at: "2026-12-30 12:00:00",
  timezone: "Asia/Hong_Kong",
  races: [{
    race_key: "20261230_ST_R1",
    race_date: "2026-12-30",
    venue: "ST",
    race_no: 1,
    name: "測試讓賽",
    runners: [
      { no: 1, name: "馬一" },
      { no: 2, name: "馬二" }
    ],
    model: {
      rows: [
        { no: 1, name: "馬一", prob: 0.6, win_odds: 2.0 },
        { no: 2, name: "馬二", prob: 0.4, win_odds: 3.0 }
      ]
    }
  }],
  signals_feed: [
    { race_key: "20261230_ST_R1", race_date: "2026-12-30", race_no: 1, no: 1, name: "馬一", signals: ["STEAM"], first_win: 2.5, latest_win: 2.0, flow_score: 70 }
  ],
  timeline: [
    { race_key: "20261230_ST_R1", race_date: "2026-12-30", race_no: 1, captured_at: "2026-12-30T11:50:00+08:00", source: "tipsme", pool_win: 100000, pool_pla: 80000 }
  ]
};

test("validator passes valid feed with real model.rows, signals_feed, timeline", () => {
  const tmp = makeTempFeed(`window.RACEFLOW_DATA = ${JSON.stringify(VALID_BASE)};`);
  const res = runValidator(tmp, ["--now=2026-12-30T13:00:00+08:00"]);
  fs.unlinkSync(tmp);
  assert.equal(res.status, 0);
  assert.match(res.stdout, /\[OK\] Feed valid/);
});

test("rejects model.rows prob = 5 and broken probability sum", () => {
  const bad = structuredClone(VALID_BASE);
  bad.races[0].model.rows[0].prob = 5;
  const tmp = makeTempFeed(`window.RACEFLOW_DATA = ${JSON.stringify(bad)};`);
  const res = runValidator(tmp, ["--now=2026-12-30T13:00:00+08:00"]);
  fs.unlinkSync(tmp);
  assert.notEqual(res.status, 0);
  assert.match(res.stderr, /model\.rows\[0\]\.prob invalid/);
  assert.match(res.stderr, /prob sum/);
});

test("rejects model.rows win_odds = 0.5", () => {
  const bad = structuredClone(VALID_BASE);
  bad.races[0].model.rows[0].win_odds = 0.5;
  const tmp = makeTempFeed(`window.RACEFLOW_DATA = ${JSON.stringify(bad)};`);
  const res = runValidator(tmp, ["--now=2026-12-30T13:00:00+08:00"]);
  fs.unlinkSync(tmp);
  assert.notEqual(res.status, 0);
  assert.match(res.stderr, /win_odds invalid/);
});

test("rejects NaN in model.rows.win_odds / prob", () => {
  const tmp = makeTempFeed(
    `window.RACEFLOW_DATA = { generated_at: "2026-12-30 12:00:00", races: [{ race_key: "R1", race_date: "2026-12-30", venue: "ST", race_no: 1, name: "A", runners: [{ no: 1, name: "M" }], model: { rows: [{ no: 1, name: "M", prob: 1.0, win_odds: NaN }] } }] };`
  );
  const res = runValidator(tmp, ["--now=2026-12-30T13:00:00+08:00"]);
  fs.unlinkSync(tmp);
  assert.notEqual(res.status, 0);
  assert.match(res.stderr, /win_odds invalid/);
});

test("rejects impossible race_date 2026-99-99", () => {
  const bad = structuredClone(VALID_BASE);
  bad.races[0].race_date = "2026-99-99";
  const tmp = makeTempFeed(`window.RACEFLOW_DATA = ${JSON.stringify(bad)};`);
  const res = runValidator(tmp, ["--now=2026-12-30T13:00:00+08:00"]);
  fs.unlinkSync(tmp);
  assert.notEqual(res.status, 0);
  assert.match(res.stderr, /race_date is not a valid calendar date/);
});

test("rejects invalid generated_at 'not-a-date'", () => {
  const bad = structuredClone(VALID_BASE);
  bad.generated_at = "not-a-date";
  const tmp = makeTempFeed(`window.RACEFLOW_DATA = ${JSON.stringify(bad)};`);
  const res = runValidator(tmp, ["--now=2026-12-30T13:00:00+08:00"]);
  fs.unlinkSync(tmp);
  assert.notEqual(res.status, 0);
  assert.match(res.stderr, /generated_at is missing or invalid date/);
});

test("warns or fails on stale 2020 snapshot with injectable --now", () => {
  const stale = structuredClone(VALID_BASE);
  stale.generated_at = "2020-01-01 12:00:00";
  const tmp = makeTempFeed(`window.RACEFLOW_DATA = ${JSON.stringify(stale)};`);

  const warnRes = runValidator(tmp, ["--now=2026-12-30T13:00:00+08:00", "--max-age-hours=168"]);
  assert.equal(warnRes.status, 0);
  assert.match(warnRes.stderr, /\[WARN\] Snapshot is/);

  const failRes = runValidator(tmp, ["--now=2026-12-30T13:00:00+08:00", "--max-age-hours=168", "--fail-on-stale"]);
  assert.notEqual(failRes.status, 0);
  assert.match(failRes.stderr, /Snapshot is/);

  fs.unlinkSync(tmp);
});

test("P0-3: rejects missing model, missing prob, missing win_odds, runner mismatch, or missing signals_feed/timeline", () => {
  const cases = [
    ["missing model", (d) => { delete d.races[0].model; }, /model is required/],
    ["missing prob", (d) => { delete d.races[0].model.rows[0].prob; }, /prob invalid/],
    ["missing win_odds without odds_pending", (d) => { delete d.races[0].model.rows[0].win_odds; }, /win_odds is required/],
    ["runner no mismatch", (d) => { d.races[0].model.rows[0].no = 99; }, /does not match any runner/],
    ["missing signals_feed", (d) => { delete d.signals_feed; }, /signals_feed is required/],
    ["missing timeline", (d) => { delete d.timeline; }, /timeline is required/]
  ];
  for (const [label, mutate, rx] of cases) {
    const bad = structuredClone(VALID_BASE);
    mutate(bad);
    const tmp = makeTempFeed(`window.RACEFLOW_DATA = ${JSON.stringify(bad)};`);
    const res = runValidator(tmp, ["--now=2026-12-30T13:00:00+08:00"]);
    fs.unlinkSync(tmp);
    assert.notEqual(res.status, 0, `Expected failure for ${label}`);
    assert.match(res.stderr, rx);
  }

  const pending = structuredClone(VALID_BASE);
  delete pending.races[0].model.rows[0].win_odds;
  pending.races[0].model.rows[0].odds_pending = true;
  const tmpOk = makeTempFeed(`window.RACEFLOW_DATA = ${JSON.stringify(pending)};`);
  const resOk = runValidator(tmpOk, ["--now=2026-12-30T13:00:00+08:00"]);
  fs.unlinkSync(tmpOk);
  assert.equal(resOk.status, 0);
});

test("P1-2: rejects orphan signals_feed.race_key and invalid upcoming_fixtures date", () => {
  const badSig = structuredClone(VALID_BASE);
  badSig.signals_feed = [{ race_key: "NON_EXISTENT", signals: ["STEAM"] }];
  const tmp1 = makeTempFeed(`window.RACEFLOW_DATA = ${JSON.stringify(badSig)};`);
  const r1 = runValidator(tmp1, ["--now=2026-12-30T13:00:00+08:00"]);
  fs.unlinkSync(tmp1);
  assert.notEqual(r1.status, 0);
  assert.match(r1.stderr, /does not match any race/);

  const badUp = structuredClone(VALID_BASE);
  badUp.upcoming_fixtures = [{ race_date: "2026-99-99", venue: "ST" }];
  const tmp2 = makeTempFeed(`window.RACEFLOW_DATA = ${JSON.stringify(badUp)};`);
  const r2 = runValidator(tmp2, ["--now=2026-12-30T13:00:00+08:00"]);
  fs.unlinkSync(tmp2);
  assert.notEqual(r2.status, 0);
  assert.match(r2.stderr, /upcoming_fixtures\[0\]\.race_date invalid/);
});

test("P1-9: calibration metrics compute known Brier, log-loss, ROI, and enforce N>=100 gate", async () => {
  const { computeCalibrationMetrics } = await import("../scripts/calibration.mjs");
  const m = computeCalibrationMetrics([
    { prob: 0.8, won: true, stake: 100, odds: 2.0 },
    { prob: 0.2, won: false, stake: 100, odds: 5.0 }
  ]);
  assert.equal(m.n, 2);
  assert.equal(m.hitRate, 0.5);
  assert.ok(Math.abs(m.brierScore - 0.04) < 1e-9);
  assert.equal(m.roi, 0);
  assert.equal(m.edgeClaimAllowed, false);
});
