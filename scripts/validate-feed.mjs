import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

function parseArgs(argv) {
  let filePath = path.join(process.cwd(), "data", "feed.js");
  let maxAgeHours = 168; // 7 days default warning threshold
  let failOnStale = false;
  let nowMs = Date.now();

  for (const arg of argv) {
    if (arg.startsWith("--max-age-hours=")) {
      maxAgeHours = Number(arg.split("=")[1]);
    } else if (arg === "--fail-on-stale") {
      failOnStale = true;
    } else if (arg.startsWith("--now=")) {
      const parsed = Date.parse(arg.slice(6));
      if (Number.isNaN(parsed)) {
        console.error(`[FAIL] Invalid --now timestamp: ${arg}`);
        process.exit(1);
      }
      nowMs = parsed;
    } else if (!arg.startsWith("--")) {
      filePath = arg;
    }
  }
  return { filePath, maxAgeHours, failOnStale, nowMs };
}

function isValidYMD(str) {
  if (typeof str !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const [y, m, d] = str.split("-").map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function parseHktTimestamp(str) {
  if (typeof str !== "string" || !str.trim()) return NaN;
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/.exec(str.trim());
  if (m) {
    if (!isValidYMD(m[1])) return NaN;
    const hh = Number(m[2]), mm = Number(m[3]), ss = Number(m[4]);
    if (hh > 23 || mm > 59 || ss > 59) return NaN;
    return Date.parse(`${m[1]}T${m[2]}:${m[3]}:${m[4]}+08:00`);
  }
  // ISO timestamp with timezone
  const isoDate = str.slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(isoDate) && !isValidYMD(isoDate)) return NaN;
  return Date.parse(str);
}

function isFiniteNum(v) {
  return typeof v === "number" && Number.isFinite(v);
}

const { filePath, maxAgeHours, failOnStale, nowMs } = parseArgs(process.argv.slice(2));

if (!fs.existsSync(filePath)) {
  console.error(`[FAIL] Feed file not found: ${filePath}`);
  process.exit(1);
}

const source = fs.readFileSync(filePath, "utf8");
const sandbox = { window: {} };
try {
  vm.runInNewContext(source, sandbox, { filename: filePath });
} catch (err) {
  console.error(`[FAIL] Syntax/runtime error loading feed: ${err.message}`);
  process.exit(1);
}

const data = sandbox.window.RACEFLOW_DATA;
const errors = [];
const warnings = [];
const PROB_SUM_TOL = 0.005;

if (!data || typeof data !== "object" || Array.isArray(data)) {
  errors.push("window.RACEFLOW_DATA is missing or not an object");
} else {
  // Top-level generated_at & freshness check
  const genMs = parseHktTimestamp(data.generated_at);
  if (!Number.isFinite(genMs)) {
    errors.push(`generated_at is missing or invalid date: ${String(data.generated_at)}`);
  } else if (Number.isFinite(maxAgeHours) && maxAgeHours >= 0) {
    const ageHrs = (nowMs - genMs) / 3600000;
    if (ageHrs > maxAgeHours) {
      const msg = `Snapshot is ${ageHrs.toFixed(1)}h old (threshold: ${maxAgeHours}h, generated_at=${data.generated_at})`;
      if (failOnStale) errors.push(msg);
      else warnings.push(msg);
    }
  }

  if (data.timezone && data.timezone !== "Asia/Hong_Kong") {
    warnings.push(`Unexpected timezone: ${data.timezone}`);
  }

  // Races & runners & model.rows[]
  if (!Array.isArray(data.races) || data.races.length === 0) {
    errors.push("races must be a non-empty array");
  } else {
    const raceKeys = new Set();
    let totalRunners = 0;
    let totalModelRows = 0;

    data.races.forEach((race, ri) => {
      const rp = `races[${ri}]`;
      for (const field of ["race_key", "race_date", "venue", "name"]) {
        if (typeof race[field] !== "string" || !race[field].trim()) {
          errors.push(`${rp}.${field} must be a non-empty string`);
        }
      }
      if (!isFiniteNum(race.race_no) || !Number.isInteger(race.race_no) || race.race_no < 1) {
        errors.push(`${rp}.race_no must be a positive integer`);
      }
      if (race.race_key) {
        if (raceKeys.has(race.race_key)) errors.push(`Duplicate race_key: ${race.race_key}`);
        raceKeys.add(race.race_key);
      }
      if (race.race_date && !isValidYMD(race.race_date)) {
        errors.push(`${rp}.race_date is not a valid calendar date: ${race.race_date}`);
      }

      let runnerNos = null;
      if (!Array.isArray(race.runners) || race.runners.length === 0) {
        errors.push(`${rp}.runners must be a non-empty array`);
      } else {
        runnerNos = new Set();
        race.runners.forEach((r, rri) => {
          const rrp = `${rp}.runners[${rri}]`;
          if (!isFiniteNum(r.no) || !Number.isInteger(r.no) || r.no < 1) {
            errors.push(`${rrp}.no must be a positive integer`);
          } else if (runnerNos.has(r.no)) {
            errors.push(`Duplicate runner no ${r.no} in ${race.race_key}`);
          } else {
            runnerNos.add(r.no);
          }
          if (typeof r.name !== "string" || !r.name.trim()) {
            errors.push(`${rrp}.name must be a non-empty string`);
          }
          if (r.win_odds !== undefined && r.win_odds !== null) {
            if (!isFiniteNum(r.win_odds) || r.win_odds <= 1.0 || r.win_odds > 1000) {
              errors.push(`${rrp}.win_odds out of reasonable range: ${r.win_odds}`);
            }
          }
          totalRunners += 1;
        });
      }

      // Validate real model odds & probability fields in race.model.rows[] (REQUIRED)
      const mp = `${rp}.model`;
      if (!race.model || typeof race.model !== "object" || Array.isArray(race.model)) {
        errors.push(`${mp} is required and must be an object`);
      } else if (!Array.isArray(race.model.rows) || race.model.rows.length === 0) {
        errors.push(`${mp}.rows must be a non-empty array`);
      } else {
        let probSum = 0;
        const rowNos = new Set();

        race.model.rows.forEach((row, mri) => {
          const mrp = `${mp}.rows[${mri}]`;
          if (!isFiniteNum(row.no) || !Number.isInteger(row.no) || row.no < 1) {
            errors.push(`${mrp}.no must be a positive integer`);
          } else if (rowNos.has(row.no)) {
            errors.push(`Duplicate model row no ${row.no} in ${race.race_key}`);
          } else {
            rowNos.add(row.no);
            if (runnerNos && !runnerNos.has(row.no)) {
              errors.push(`${mrp}.no (${row.no}) does not match any runner in ${race.race_key}`);
            }
          }
          if (typeof row.name !== "string" || !row.name.trim()) {
            errors.push(`${mrp}.name must be a non-empty string`);
          }

          // win_odds required unless odds_pending === true
          if ((row.win_odds === undefined || row.win_odds === null) && row.odds_pending !== true) {
            errors.push(`${mrp}.win_odds is required (or set odds_pending: true)`);
          }
          for (const ofield of ["win_odds", "first_win", "min_win_seen"]) {
            if (row[ofield] !== undefined && row[ofield] !== null) {
              if (!isFiniteNum(row[ofield]) || row[ofield] <= 1.0 || row[ofield] > 1000) {
                errors.push(`${mrp}.${ofield} invalid (must be finite number in (1, 1000]): ${row[ofield]}`);
              }
            }
          }

          // prob is required and in [0, 1]
          if (!isFiniteNum(row.prob) || row.prob < 0 || row.prob > 1) {
            errors.push(`${mrp}.prob invalid (required finite number in [0, 1]): ${row.prob}`);
          } else {
            probSum += row.prob;
          }
          for (const pfield of ["base_prob", "implied_prob", "market_prob"]) {
            if (row[pfield] !== undefined && row[pfield] !== null) {
              if (!isFiniteNum(row[pfield]) || row[pfield] < 0 || row[pfield] > 1) {
                errors.push(`${mrp}.${pfield} invalid (must be finite number in [0, 1]): ${row[pfield]}`);
              }
            }
          }
          for (const ffield of ["ev", "strength_score", "kelly_fraction", "kelly_stake"]) {
            if (row[ffield] !== undefined && row[ffield] !== null && !isFiniteNum(row[ffield])) {
              errors.push(`${mrp}.${ffield} must be finite number: ${row[ffield]}`);
            }
          }

          totalModelRows += 1;
        });

        if (runnerNos && rowNos.size !== runnerNos.size) {
          errors.push(`${mp}.rows count (${rowNos.size}) does not match runners count (${runnerNos.size}) in ${race.race_key}`);
        }
        if (Math.abs(probSum - 1.0) > PROB_SUM_TOL) {
          errors.push(`${mp}.rows prob sum (${probSum.toFixed(6)}) deviates from 1.0 by more than ±${PROB_SUM_TOL}`);
        }
      }
    });

    // Validate signals_feed[] (REQUIRED array)
    if (!Array.isArray(data.signals_feed)) {
      errors.push("signals_feed is required and must be an array");
    } else {
        data.signals_feed.forEach((s, si) => {
          const sp = `signals_feed[${si}]`;
          if (typeof s.race_key !== "string" || !s.race_key.trim()) {
            errors.push(`${sp}.race_key required`);
          } else if (!raceKeys.has(s.race_key)) {
            errors.push(`${sp}.race_key (${s.race_key}) does not match any race in races[]`);
          }
          if (s.race_date !== undefined && !isValidYMD(s.race_date)) {
            errors.push(`${sp}.race_date invalid: ${s.race_date}`);
          }
          if (!Array.isArray(s.signals) || !s.signals.every((x) => typeof x === "string")) {
            errors.push(`${sp}.signals must be string array`);
          }
          for (const ofield of ["first_win", "latest_win"]) {
            if (s[ofield] !== undefined && s[ofield] !== null && (!isFiniteNum(s[ofield]) || s[ofield] <= 1.0)) {
              errors.push(`${sp}.${ofield} invalid: ${s[ofield]}`);
            }
          }
          if (s.flow_score !== undefined && s.flow_score !== null && !isFiniteNum(s.flow_score)) {
            errors.push(`${sp}.flow_score must be finite number`);
          }
        });
    }

    if (data.upcoming_fixtures !== undefined) {
      if (!Array.isArray(data.upcoming_fixtures)) {
        errors.push("upcoming_fixtures must be an array when present");
      } else {
        data.upcoming_fixtures.forEach((uf, ufi) => {
          const ufp = `upcoming_fixtures[${ufi}]`;
          if (uf && typeof uf === "object") {
            if (uf.race_date !== undefined && !isValidYMD(uf.race_date)) {
              errors.push(`${ufp}.race_date invalid: ${uf.race_date}`);
            }
            if (uf.venue !== undefined && (typeof uf.venue !== "string" || !uf.venue.trim())) {
              errors.push(`${ufp}.venue must be non-empty string`);
            }
          } else {
            errors.push(`${ufp} must be an object`);
          }
        });
      }
    }

    // Validate timeline[] (REQUIRED array)
    if (!Array.isArray(data.timeline)) {
      errors.push("timeline is required and must be an array");
    } else {
        data.timeline.forEach((t, ti) => {
          const tp = `timeline[${ti}]`;
          if (typeof t.race_key !== "string" || !t.race_key.trim()) errors.push(`${tp}.race_key required`);
          if (t.race_date !== undefined && !isValidYMD(t.race_date)) {
            errors.push(`${tp}.race_date invalid: ${t.race_date}`);
          }
          if (!Number.isFinite(parseHktTimestamp(t.captured_at))) {
            errors.push(`${tp}.captured_at invalid timestamp: ${t.captured_at}`);
          }
          if (t.pool_win !== undefined && t.pool_win !== null && (!isFiniteNum(t.pool_win) || t.pool_win < 0)) {
            errors.push(`${tp}.pool_win invalid: ${t.pool_win}`);
          }
          if (t.pool_pla !== undefined && t.pool_pla !== null && (!isFiniteNum(t.pool_pla) || t.pool_pla < 0)) {
            errors.push(`${tp}.pool_pla invalid: ${t.pool_pla}`);
          }
        });
    }

    if (errors.length === 0) {
      const sigCount = Array.isArray(data.signals_feed) ? data.signals_feed.length : 0;
      const tlCount = Array.isArray(data.timeline) ? data.timeline.length : 0;
      console.log(
        `[OK] Feed valid: ${raceKeys.size} races, ${totalRunners} runners, ${totalModelRows} model rows, ${sigCount} signals, ${tlCount} timeline entries (generated_at=${data.generated_at}).`
      );
    }
  }
}

warnings.forEach((w) => console.warn(`[WARN] ${w}`));

if (errors.length > 0) {
  console.error(`[FAIL] Found ${errors.length} feed validation error(s):`);
  errors.slice(0, 50).forEach((e) => console.error(`  - ${e}`));
  process.exit(1);
}
