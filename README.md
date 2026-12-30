# RaceFlow 馬流 — 賽馬量化分析與資金流向 PWA

RaceFlow 是一個原生 HTML/CSS/JS 的賽馬量化分析 Progressive Web App（PWA），用於檢視賽事總覽、場次評分、資金流向訊號與賽馬日曆。

> **聲明**：所有賽馬評分、勝率與期望值均屬概率估計，僅供參考，不構成任何投資或投注保證。

## 目錄結構

- `index.html` — 主介面與 PWA 入口
- `styles.css` — 響應式樣式與主題
- `sw.js` — Service Worker（殼層快取＋`data/feed.js` Network-First 離線快取）
- `data/feed.js` — 賽事快照資料（`window.RACEFLOW_DATA`）
- `js/app.js` — 前端渲染邏輯（含 `esc()` HTML 跳脫）
- `scripts/validate-feed.mjs` — `data/feed.js` schema 與重複 ID 驗證工具
- `tests/feed.test.mjs` — validator 單元測試（含壞資料負面測試）

## 本機運行

可使用任何靜態伺服器啟動（例如 `npx serve .` 或 `python3 -m http.server 8000`）。

## 驗證與測試（Node.js 22+）

```bash
node scripts/validate-feed.mjs data/feed.js
node --test tests/feed.test.mjs
```

## 後續建議

- 評估移除 `data/feed.js` 中重複儲存的 `raw_json` 欄位，可大幅縮減資料檔體積。
- 建議補充賽後結算、樣本數與概率校準（Brier score / Log-loss）紀錄。
