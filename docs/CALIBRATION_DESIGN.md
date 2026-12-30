# 賽後結算與概率校準設計（Stage B2）

> **原則**：所有賽馬評分與勝率只屬概率估計，不可聲稱保證盈利；樣本數不足時（例如 `N < 100` 場）不可宣稱具備穩定 +EV 或 edge。

## 建議結算資料格式（`data/settlements.json`）
```json
{
  "schema_version": 1,
  "records": [
    {
      "race_key": "20261229_HV_R1",
      "no": 1,
      "model_prob": 0.1886,
      "market_prob": 0.1633,
      "win_odds_sp": 5.0,
      "finished_pos": 1,
      "won": 1,
      "settled_at": "2026-12-29T23:55:00+08:00"
    }
  ]
}
```

## 核心指標（必須同時顯示樣本數 `N`）
- **命中率（Hit Rate）**：`sum(won) / N`（需對照平均隱含概率，不可單獨看）。
- **Brier Score**：`mean((model_prob - won)^2)`，數值越低校準越好，並與市場基準 `mean((market_prob - won)^2)` 對比。
- **Log-Loss**：`-mean(won * log(p) + (1 - won) * log(1 - p))`（`p` 裁切至 `[1e-6, 1-1e-6]`）。
- **ROI**：僅供歷史紀錄檢視，必須附註 95% 信賴區間或波動警告，樣本數不足標示「統計意義不足」。
