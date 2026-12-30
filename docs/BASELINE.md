# RaceFlow Baseline 記錄（Stage B2）

- **Repo**：`matthewsit/raceflow`（公開）
- **技術棧**：原生 HTML / CSS / JS PWA（無框架、無 build、無 `package.json`），託管於 GitHub Pages
- **部署網址**：`https://matthewsit.github.io/raceflow/`
- **資料來源說明**：快照結構涵蓋 `races[]`、`model.rows[]`、`signals_feed[]`、`timeline[]` 與 `upcoming_fixtures[]`；所有數據取得必須遵守來源條款（本 repo 不內含爬蟲）。
- **驗證指令**：
  - `node scripts/validate-feed.mjs data/feed.js --now=<ISO> --max-age-hours=168`
  - `node --test tests/feed.test.mjs`
- **安全性狀態**：
  - GitHub Secret Scanning / Push Protection：`enabled`
  - `js/app.js` 使用 `esc()` 跳脫動態文字；`data/feed.js` 轉 `data/feed.json`（移除 `node:vm`）評估見 `docs/FEED_JSON_MIGRATION.md`。
- **待用戶決定項目**：
  1. **LICENSE**：目前無授權檔（可選 `MIT` 或維持無 LICENSE）。
  2. **過期快照錯誤門檻**：目前 `--max-age-hours=168` 僅警告；如需在賽期設為 error，請確認門檻。
  3. **Branch protection**：建議要求 `validate-and-test` 通過才可合併 `main`。
