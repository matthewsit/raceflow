import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const VALIDATOR = path.resolve("scripts/validate-feed.mjs");

function runValidator(filePath) {
  try {
    const out = execFileSync(process.execPath, [VALIDATOR, filePath], { encoding: "utf8", stdio: "pipe" });
    return { status: 0, stdout: out, stderr: "" };
  } catch (err) {
    return { status: err.status ?? 1, stdout: err.stdout || "", stderr: err.stderr || "" };
  }
}

test("validator passes on valid minimal feed", () => {
  const tmp = path.join(os.tmpdir(), "raceflow-valid-feed.js");
  fs.writeFileSync(
    tmp,
    `window.RACEFLOW_DATA = {
      generated_at: "2026-12-30 12:00:00",
      timezone: "Asia/Hong_Kong",
      races: [{
        race_key: "20261230_ST_R1",
        race_date: "2026-12-30",
        venue: "ST",
        race_no: 1,
        name: "測試讓賽",
        runners: [
          { no: 1, name: "馬一", win_odds: 3.5 },
          { no: 2, name: "馬二", win_odds: 8.0 }
        ]
      }]
    };`,
    "utf8"
  );
  const res = runValidator(tmp);
  fs.unlinkSync(tmp);
  assert.equal(res.status, 0);
  assert.match(res.stdout, /\[OK\] Feed valid/);
});

test("validator rejects duplicate race_key and invalid win_odds", () => {
  const tmp = path.join(os.tmpdir(), "raceflow-bad-feed.js");
  fs.writeFileSync(
    tmp,
    `window.RACEFLOW_DATA = {
      generated_at: "2026-12-30 12:00:00",
      races: [
        { race_key: "DUP", race_date: "2026-12-30", venue: "HV", race_no: 1, name: "A", runners: [{ no: 1, name: "M", win_odds: 0.5 }] },
        { race_key: "DUP", race_date: "2026-12-30", venue: "HV", race_no: 2, name: "B", runners: [{ no: 1, name: "N" }] }
      ]
    };`,
    "utf8"
  );
  const res = runValidator(tmp);
  fs.unlinkSync(tmp);
  assert.notEqual(res.status, 0);
  assert.match(res.stderr, /Duplicate race_key/);
  assert.match(res.stderr, /win_odds out of reasonable range/);
});

test("validator rejects empty races array", () => {
  const tmp = path.join(os.tmpdir(), "raceflow-empty-feed.js");
  fs.writeFileSync(tmp, `window.RACEFLOW_DATA = { generated_at: "2026-12-30 12:00:00", races: [] };`, "utf8");
  const res = runValidator(tmp);
  fs.unlinkSync(tmp);
  assert.notEqual(res.status, 0);
  assert.match(res.stderr, /non-empty array/);
});
