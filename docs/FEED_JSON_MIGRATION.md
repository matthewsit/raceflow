# `data/feed.js` → `data/feed.json` 遷移評估（Stage A2）

## 現況風險
- 現行 `scripts/validate-feed.mjs` 以 Node `vm.runInNewContext` 載入 `data/feed.js`。
- **Node 的 `vm` 模組不是安全沙箱**；若 `feed.js` 被污染，驗證階段仍可能執行惡意程式碼。
- 前端透過 `<script src="data/feed.js">` 直接讀取 `window.RACEFLOW_DATA`。

## 建議分階段遷移方案（待用戶批准）
1. **Stage 1（雙格式並存，零破壞）**：資料管線同時輸出 `data/feed.json` 與 `data/feed.js`；validator 支援直接 `JSON.parse(data/feed.json)`。
2. **Stage 2（前端切換）**：`js/app.js` 改用 `fetch("data/feed.json")`（`sw.js` 同步更新快取路徑）；保留 `feed.js` 作回滾。
3. **Stage 3（移除 `vm` 與舊檔）**：確認線上穩定後，validator 移除 `node:vm` 並改用純 `JSON.parse`。

## 風險與權衡
- `file://` 直接雙擊開 `index.html` 時，`fetch("data/feed.json")` 會被瀏覽器 CORS 阻擋（但透過 GitHub Pages 或本機 HTTP server 開啟則完全正常）。
- 建議同時移除每匹馬重複內嵌的 `raw_json` 字串欄位，可大幅縮減快照體積。
