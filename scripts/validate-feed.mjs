import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

const targetPath = process.argv[2] || path.join(process.cwd(), "data", "feed.js");
const maxAgeHoursArg = process.argv[3];
const maxAgeHours = maxAgeHoursArg ? Number(maxAgeHoursArg) : null;

if (!fs.existsSync(targetPath)) {
  console.error(`[FAIL] Feed file not found: ${targetPath}`);
  process.exit(1);
}

const source = fs.readFileSync(targetPath, "utf8");
const sandbox = { window: {} };
try {
  vm.runInNewContext(source, sandbox, { filename: targetPath });
} catch (err) {
  console.error(`[FAIL] Syntax/runtime error loading feed: ${err.message}`);
  process.exit(1);
}

const data = sandbox.window.RACEFLOW_DATA;
const errors = [];
const warnings = [];

if (!data || typeof data !== "object") {
  errors.push("window.RACEFLOW_DATA is missing or not an object");
} else {
  if (typeof data.generated_at !== "string" || !data.generated_at.trim()) {
    errors.push("generated_at must be a non-empty string");
  } else if (maxAgeHours !== null && Number.isFinite(maxAgeHours)) {
    const parsed = Date.parse(data.generated_at.replace(" ", "T") + "+08:00");
    if (Number.isNaN(parsed)) {
      warnings.push(`generated_at could not be parsed as HKT timestamp: ${data.generated_at}`);
    } else {
      const ageHrs = (Date.now() - parsed) / 3600000;
      if (ageHrs > maxAgeHours) {
        warnings.push(`Snapshot is ${ageHrs.toFixed(1)}h old (threshold: ${maxAgeHours}h)`);
      }
    }
  }

  if (data.timezone && data.timezone !== "Asia/Hong_Kong") {
    warnings.push(`Unexpected timezone: ${data.timezone}`);
  }

  if (!Array.isArray(data.races) || data.races.length === 0) {
    errors.push("races must be a non-empty array");
  } else {
    const raceKeys = new Set();
    let totalRunners = 0;

    data.races.forEach((race, ri) => {
      const rp = `races[${ri}]`;
      for (const field of ["race_key", "race_date", "venue", "name"]) {
        if (typeof race[field] !== "string" || !race[field].trim()) {
          errors.push(`${rp}.${field} must be a non-empty string`);
        }
      }
      if (typeof race.race_no !== "number" || race.race_no < 1) {
        errors.push(`${rp}.race_no must be a positive number`);
      }
      if (race.race_key) {
        if (raceKeys.has(race.race_key)) {
          errors.push(`Duplicate race_key: ${race.race_key}`);
        }
        raceKeys.add(race.race_key);
      }
      if (race.race_date && !/^\d{4}-\d{2}-\d{2}$/.test(race.race_date)) {
        errors.push(`${rp}.race_date invalid format: ${race.race_date}`);
      }
      if (!Array.isArray(race.runners) || race.runners.length === 0) {
        errors.push(`${rp}.runners must be a non-empty array`);
      } else {
        const runnerNos = new Set();
        race.runners.forEach((r, rri) => {
          const rrp = `${rp}.runners[${rri}]`;
          if (typeof r.no !== "number" || r.no < 1) {
            errors.push(`${rrp}.no must be a positive number`);
          } else if (runnerNos.has(r.no)) {
            errors.push(`Duplicate runner no ${r.no} in ${race.race_key}`);
          } else {
            runnerNos.add(r.no);
          }
          if (typeof r.name !== "string" || !r.name.trim()) {
            errors.push(`${rrp}.name must be a non-empty string`);
          }
          if (r.win_odds !== undefined && r.win_odds !== null) {
            if (typeof r.win_odds !== "number" || r.win_odds <= 1.0 || r.win_odds > 1000) {
              errors.push(`${rrp}.win_odds out of reasonable range: ${r.win_odds}`);
            }
          }
          totalRunners += 1;
        });
      }
    });

    if (errors.length === 0) {
      console.log(`[OK] Feed valid: ${raceKeys.size} races, ${totalRunners} runners (generated_at=${data.generated_at}).`);
    }
  }
}

warnings.forEach((w) => console.warn(`[WARN] ${w}`));

if (errors.length > 0) {
  console.error(`[FAIL] Found ${errors.length} feed validation error(s):`);
  errors.slice(0, 50).forEach((e) => console.error(`  - ${e}`));
  process.exit(1);
}
