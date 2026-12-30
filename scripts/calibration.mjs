export function computeCalibrationMetrics(records) {
  if (!Array.isArray(records) || records.length === 0) {
    return { n: 0, hitRate: null, brierScore: null, logLoss: null, roi: null, edgeClaimAllowed: false };
  }
  const eps = 1e-12;
  let hits = 0;
  let brierSum = 0;
  let logLossSum = 0;
  let totalStake = 0;
  let totalReturn = 0;

  for (const r of records) {
    const p = Math.min(1 - eps, Math.max(eps, Number(r.prob)));
    const y = r.won ? 1 : 0;
    hits += y;
    brierSum += (p - y) ** 2;
    logLossSum += -(y * Math.log(p) + (1 - y) * Math.log(1 - p));
    const stake = Number(r.stake) || 1;
    const odds = Number(r.odds) || 0;
    totalStake += stake;
    totalReturn += y ? stake * odds : 0;
  }

  const n = records.length;
  return {
    n,
    hitRate: hits / n,
    brierScore: brierSum / n,
    logLoss: logLossSum / n,
    roi: totalStake > 0 ? (totalReturn - totalStake) / totalStake : null,
    edgeClaimAllowed: n >= 100
  };
}
