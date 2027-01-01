(function () {
  const DISCLAIMER = "⚠️ 賽馬充滿變數，數據與分析僅供專業參考，請務必理性博弈、嚴格控管資金風險。";

  const state = {
    view: "races",
    selectedMeetingKey: null,
    selectedRaceKey: null,
    selectedMonth: "upcoming",
    theme: localStorage.getItem("raceflow_theme") || "dark",
    data: window.RACEFLOW_DATA || {
      generated_at: "",
      meetings: [],
      races: [],
      signals_feed: [],
      timeline: [],
      upcoming_fixtures: [],
    },
  };

  function getMeetings() {
    if (state.data.meetings && state.data.meetings.length) {
      return state.data.meetings;
    }
    const map = {};
    (state.data.races || []).forEach((r) => {
      const k = `${r.race_date}_${r.venue}`;
      if (!map[k]) {
        map[k] = { key: k, date: r.race_date, venue: r.venue, venue_zh: r.venue_zh, race_count: 0, completed_count: 0 };
      }
      map[k].race_count += 1;
      if (r.status === "completed" || r.results) map[k].completed_count += 1;
    });
    return Object.values(map).sort((a, b) => (b.date + b.venue).localeCompare(a.date + a.venue));
  }

  function ensureMeetingSelected() {
    const meetings = getMeetings();
    if (!meetings.length) {
      state.selectedMeetingKey = null;
      return null;
    }
    const found = meetings.find((m) => m.key === state.selectedMeetingKey);
    if (found) return found;
    state.selectedMeetingKey = meetings[0].key;
    return meetings[0];
  }

  function getMeetingRaces() {
    const m = ensureMeetingSelected();
    const all = state.data.races || [];
    if (!m) return all;
    return all.filter((r) => `${r.race_date}_${r.venue}` === m.key);
  }

  function renderMeetingSwitcher() {
    const meetings = getMeetings();
    if (!meetings.length) return "";
    const cur = ensureMeetingSelected();
    const pills = meetings
      .map((m) => {
        const done = m.completed_count === m.race_count && m.race_count > 0;
        const statusTxt = done ? "・已完成" : m.completed_count > 0 ? `・${m.completed_count}/${m.race_count}完成` : "";
        return `<button class="chip ${cur && cur.key === m.key ? "active" : ""}" data-select-meeting="${esc(m.key)}">${esc(m.date)} ${esc(m.venue_zh)}（${m.race_count}場${statusTxt}）</button>`;
      })
      .join("");
    return `<div class="chip-row" style="margin-bottom:12px;">${pills}</div>`;
  }

  function renderCardResultSummary(r) {
    const res = r.results;
    if (!res || !res.top4 || !res.top4.length) return "";
    const order = res.top4.join(" → ");
    const winDiv = (res.dividends || []).find((d) => d.pool === "獨贏");
    const qDiv = (res.dividends || []).find((d) => d.pool === "連贏");
    const parts = [];
    if (winDiv) parts.push(`獨贏 $${winDiv.payout}`);
    if (qDiv) parts.push(`連贏 $${qDiv.payout}`);
    return `<div class="race-pick-box" style="margin-top:8px;border-left:3px solid #10b981;">
      <div class="race-pick-title" style="color:#10b981;">官方賽果（已完成）</div>
      <div><strong>${esc(order)}</strong>${parts.length ? ` · ${esc(parts.join(" · "))}` : ""}</div>
    </div>`;
  }

  function renderReviewPanel(r) {
    const rev = r.review;
    if (!rev) return "";
    const topPickLabel = rev.top_pick_no
      ? rev.top_pick_pos
        ? `第 ${rev.top_pick_pos} 名`
        : "未入前四"
      : "無";
    const rowsHtml = (rev.comparison || [])
      .map((c) => {
        const tagHtml = (c.tags || [])
          .map((t) => {
            if (t === "首選重心" || t === "資金訊號") return `<span class="tag tag-steam">${esc(t)}</span>`;
            if (t === "+EV價值") return `<span class="tag tag-value">${esc(t)}</span>`;
            if (t === "Overbet禁獨膽" || t === "雜訊警告") return `<span class="tag tag-danger">${esc(t)}</span>`;
            return `<span class="tag">${esc(t)}</span>`;
          })
          .join("");
        return `
          <tr>
            <td class="num"><strong>第 ${c.pos} 名</strong></td>
            <td><strong>${c.no}號 ${esc(c.name || "")}</strong></td>
            <td class="num">${c.strength_score !== null && c.strength_score !== undefined ? c.strength_score.toFixed(1) : "-"}</td>
            <td class="num">${c.prob !== null && c.prob !== undefined ? fmtPct(c.prob) : "-"}</td>
            <td class="num">${c.pre_win_odds ? Number(c.pre_win_odds).toFixed(1) : "-"}</td>
            <td class="num ${c.ev > 0 ? "ev-pos" : c.ev < 0 ? "ev-neg" : ""}">${fmtEv(c.ev)}</td>
            <td>${tagHtml || `<span class="tag">-</span>`}</td>
          </tr>
        `;
      })
      .join("");

    const obHtml = (rev.overbet_checks || [])
      .map(
        (ob) => `<div class="alert-box ${ob.avoided ? "" : "alert-danger"}" style="margin-top:8px;">
          <strong>Overbet 檢核：</strong>${ob.no}號 ${esc(ob.name)}（賽前 ${ob.odds ? Number(ob.odds).toFixed(1) : "-"} 倍）→ <strong>${esc(ob.verdict)}</strong>
        </div>`
      )
      .join("");

    return `
      <div class="panel" style="border-left:3px solid #38bdf8;">
        <div class="panel-title">賽前分析 vs 賽果總結覆盤</div>
        <div class="alert-box note-pre" style="margin-bottom:12px;">${esc(rev.summary || "")}</div>
        <div class="kpi-grid" style="margin-bottom:12px;">
          <div class="kpi-card">
            <div class="kpi-label">首選重心表現</div>
            <div class="kpi-value" style="font-size:18px;">${esc(topPickLabel)}</div>
            <div class="kpi-sub">${rev.top_pick_no ? `${rev.top_pick_no}號 ${esc(rev.top_pick_name || "")}` : "未執行賽前評分"}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">資金訊號命中（前四）</div>
            <div class="kpi-value">${rev.flow_hits_top4} / 4</div>
            <div class="kpi-sub">STEAM / PLA_DIVERGE / 超額落飛</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">+EV 命中（前四）</div>
            <div class="kpi-value">${rev.has_model ? `${rev.ev_hits_top4} / 4` : "-"}</div>
            <div class="kpi-sub">賽前正期望值馬匹</div>
          </div>
        </div>
        ${obHtml}
        <div class="table-wrap" style="margin-top:10px;">
          <table>
            <thead>
              <tr>
                <th class="num">名次</th>
                <th>馬號馬名</th>
                <th class="num">賽前實力</th>
                <th class="num">修正勝率</th>
                <th class="num">賽前賠率</th>
                <th class="num">EV</th>
                <th>賽前標籤</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderResultPanel(r) {
    const res = r.results;
    if (!res || !res.finishers || !res.finishers.length) return "";
    const fRows = res.finishers
      .map(
        (f) => `
        <tr>
          <td class="num"><strong>第 ${f.pos} 名</strong></td>
          <td><strong>${f.no}號 ${esc(f.name)}</strong></td>
          <td>${esc(f.jockey || "-")} / ${esc(f.trainer || "-")}</td>
          <td class="num">${esc(f.finish_time || "-")}</td>
          <td class="num">${esc(f.win_odds || "-")}</td>
        </tr>
      `
      )
      .join("");
    const wantPools = new Set(["獨贏", "位置", "連贏", "位置Q", "二重彩", "單T", "三重彩", "四連環", "四重彩"]);
    const divRows = (res.dividends || [])
      .filter((d) => wantPools.has(d.pool))
      .map(
        (d) => `<div style="display:flex;justify-content:space-between;gap:12px;padding:4px 0;border-bottom:1px solid rgba(148,163,184,.12);">
          <span><strong>${esc(d.pool)}</strong> <span class="tag">${esc(d.combo)}</span></span>
          <span class="num"><strong>$${esc(d.payout)}</strong></span>
        </div>`
      )
      .join("");
    return `
      <div class="panel" style="border-left:3px solid #10b981;">
        <div class="panel-title">官方賽果與派彩（已完成）</div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th class="num">名次</th>
                <th>馬號馬名</th>
                <th>騎練</th>
                <th class="num">完成時間</th>
                <th class="num">獨贏賠率</th>
              </tr>
            </thead>
            <tbody>${fRows}</tbody>
          </table>
        </div>
        ${divRows ? `<div style="margin-top:12px;font-size:13px;">${divRows}</div>` : ""}
      </div>
    `;
  }

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmtPct(v, digits = 1) {
    if (v === null || v === undefined || Number.isNaN(v)) return "-";
    return (v * 100).toFixed(digits) + "%";
  }

  function fmtEv(v) {
    if (v === null || v === undefined || Number.isNaN(v)) return "-";
    return (v >= 0 ? "+" : "") + v.toFixed(2);
  }

  function fmtMoney(v) {
    if (v === null || v === undefined) return "-";
    return "$" + Math.round(v).toLocaleString("en-US");
  }

  function applyTheme(t) {
    state.theme = t;
    document.documentElement.setAttribute("data-theme", t);
    localStorage.setItem("raceflow_theme", t);
    const btn = document.getElementById("themeToggleBtn");
    if (btn) btn.textContent = t === "dark" ? "☀️" : "🌙";
  }

  function updateChrome() {
    const d = state.data;
    const races = getMeetingRaces();
    const m = ensureMeetingSelected();
    const sigs = (d.signals_feed || []).filter((s) => !m || s.race_date === m.date);
    const analyzedCount = races.filter((r) => r.model).length;

    const updatedEl = document.getElementById("lastUpdatedText");
    if (updatedEl) {
      updatedEl.textContent = d.generated_at ? d.generated_at.slice(5, 16) : "無資料";
    }
    const rBadge = document.getElementById("raceCountBadge");
    if (rBadge) rBadge.textContent = String(races.length);
    const sBadge = document.getElementById("signalCountBadge");
    if (sBadge) sBadge.textContent = String(sigs.length);

    const sideStats = document.getElementById("sidebarStats");
    if (sideStats) {
      sideStats.textContent = `${m ? `${m.date} ${m.venue_zh} ` : ""}${races.length} 場 · 分析 ${analyzedCount} 場 · 已完賽 ${m ? m.completed_count : 0} 場`;
    }

    document.querySelectorAll(".nav-item, .mobile-nav-item").forEach((el) => {
      el.classList.toggle("active", el.getAttribute("data-view") === state.view);
    });
  }

  function renderSignalTags(signals, isValue, overbet) {
    const items = [];
    (signals || []).forEach((s) => {
      if (s === "STEAM" || s === "LATE_STEAM" || s === "超額落飛" || s === "PLA_DIVERGE") {
        items.push(`<span class="tag tag-steam">${esc(s)}</span>`);
      } else if (s === "DRIFT") {
        items.push(`<span class="tag tag-drift">${esc(s)}</span>`);
      } else if (s !== "無走勢") {
        items.push(`<span class="tag">${esc(s)}</span>`);
      }
    });
    if (overbet) items.push(`<span class="tag tag-danger">禁獨膽</span>`);
    if (isValue) items.push(`<span class="tag tag-value">VALUE</span>`);
    return items.length ? items.join("") : `<span class="tag">-</span>`;
  }

  function renderRacesView() {
    const meeting = ensureMeetingSelected();
    const races = getMeetingRaces();
    const analyzed = races.filter((r) => r.model).length;
    const completed = races.filter((r) => r.status === "completed" || r.results).length;
    const withOdds = races.filter((r) => r.odds_snapshot_count > 0).length;
    const meetingKeys = new Set(races.map((r) => r.race_key));
    const meetingSnaps = (state.data.timeline || []).filter((t) => meetingKeys.has(t.race_key)).length;
    const meetingSigs = (state.data.signals_feed || []).filter((s) => meetingKeys.has(s.race_key)).length;
    const latestDate = meeting ? meeting.date : "";
    const latestVenue = meeting ? meeting.venue_zh : "";

    const cards = races
      .map((r) => {
        const isDone = r.status === "completed" || Boolean(r.results);
        const tp = r.top_pick;
        const pickHtml = tp
          ? `<div class="race-pick-box">
               <div class="race-pick-title">賽前首選重心（${r.has_report ? "已出報告" : "初評"}）</div>
               <div><strong>${tp.no}號 ${esc(tp.name)}</strong>
                 ${tp.win_odds ? ` · 賠率 ${tp.win_odds.toFixed(1)}` : ""}
                 ${tp.ev !== null && tp.ev !== undefined ? ` · <span class="${tp.ev > 0 ? "ev-pos" : "ev-neg"}">EV ${fmtEv(tp.ev)}</span>` : ""}
               </div>
             </div>`
          : isDone
            ? ""
            : `<div class="race-pick-box"><div class="race-pick-title">狀態</div><div>待快照與量化評分（${r.runners.length} 匹馬）</div></div>`;

        const statusBadge = isDone
          ? `<span class="tag tag-steam" style="margin-left:6px;">已完成</span>`
          : "";

        return `
          <div class="race-card ${r.model || isDone ? "analyzed" : ""}" data-race-key="${esc(r.race_key)}">
            <div class="race-card-top">
              <div><span class="race-no-pill">第 ${r.race_no} 場</span>${statusBadge}</div>
              <span class="race-time">開跑 ${esc(r.post_time || "-")}</span>
            </div>
            <div class="race-name">${esc(r.name || "未命名賽事")}</div>
            <div class="race-meta">${esc(r.venue_zh)} · ${esc(r.surface || "")} ${r.course ? `"${esc(r.course)}"` : ""} · ${r.distance_m || "-"}米 · ${esc(r.going || "")} · ${esc(r.class || "")}</div>
            ${renderCardResultSummary(r)}
            ${pickHtml}
            <div class="race-card-foot">
              <span>快照：${r.snapshot_count} 張（賠率 ${r.odds_snapshot_count}）</span>
              <span>${r.latest_pool_win ? `獨贏池 ${fmtMoney(r.latest_pool_win)}` : "查看詳情 →"}</span>
            </div>
          </div>
        `;
      })
      .join("");

    return `
      <div class="section-header">
        <div>
          <div class="section-title">${esc(latestDate)} ${esc(latestVenue)} 賽事總覽</div>
          <div class="section-sub">切換上方日期可分開檢視各賽馬日賽果、五維評分與資金流向</div>
        </div>
      </div>

      ${renderMeetingSwitcher()}

      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">當日場次</div>
          <div class="kpi-value">${races.length} 場</div>
          <div class="kpi-sub">${esc(latestVenue)} ${esc(latestDate)}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">已完賽 / 已分析</div>
          <div class="kpi-value">${completed} / ${analyzed}</div>
          <div class="kpi-sub">含賠率快照 ${withOdds} 場</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">當日快照數</div>
          <div class="kpi-value">${meetingSnaps}</div>
          <div class="kpi-sub">Tipsme + DATA4MULA</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">資金異動訊號</div>
          <div class="kpi-value">${meetingSigs}</div>
          <div class="kpi-sub">STEAM / DRIFT / 超額落飛</div>
        </div>
      </div>

      ${races.length ? `<div class="race-grid">${cards}</div>` : `<div class="panel empty-state">目前尚無賽事資料，請先執行 <code>python -m hra racecard</code> 與 <code>python -m hra export-app</code>。</div>`}
      <div class="disclaimer">${DISCLAIMER}</div>
    `;
  }

  function renderDetailView() {
    const races = getMeetingRaces();
    if (!races.length) {
      return `<div class="panel empty-state">尚無場次資料</div>`;
    }
    const current =
      races.find((r) => r.race_key === state.selectedRaceKey) ||
      races.find((r) => r.model) ||
      races[0];
    state.selectedRaceKey = current.race_key;
    const isDone = current.status === "completed" || Boolean(current.results);

    const chips = races
      .map(
        (r) =>
          `<button class="chip ${r.race_key === current.race_key ? "active" : ""}" data-select-race="${esc(r.race_key)}">R${r.race_no}${r.results ? " ✓" : ""} ${esc(r.post_time || "")}</button>`
      )
      .join("");

    const m = current.model;
    const poolLine =
      current.latest_pool_win || current.latest_pool_pla
        ? `獨贏彩池：<strong>${fmtMoney(current.latest_pool_win)}</strong>　｜　位置彩池：<strong>${fmtMoney(current.latest_pool_pla)}</strong>`
        : "尚未取得彩池總額";

    let bodyHtml = "";
    if (m && m.rows) {
      const sorted = [...m.rows].sort((a, b) => (b.ev ?? -999) - (a.ev ?? -999));
      const rowsHtml = sorted
        .map((r) => {
          const jk = r.jockey_allowance ? `${r.jockey}(${r.jockey_allowance})` : r.jockey || "-";
          const trend =
            r.first_win && r.win_odds && r.odds_chg_vs_first !== null
              ? `${r.first_win.toFixed(1)}→${r.win_odds.toFixed(1)} (${(r.odds_chg_vs_first * 100 >= 0 ? "+" : "") + (r.odds_chg_vs_first * 100).toFixed(0)}%)`
              : r.win_odds
              ? `${r.win_odds.toFixed(1)} (無走勢)`
              : "-";
          return `
            <tr>
              <td><strong>${r.no} ${esc(r.name)}</strong></td>
              <td class="num">${r.draw || "-"}/${r.weight_lb || "-"}</td>
              <td>${esc(jk)} / ${esc(r.trainer || "-")}</td>
              <td class="num">${r.strength_score.toFixed(1)}</td>
              <td class="num">${fmtPct(r.prob)}</td>
              <td class="num">${fmtPct(r.implied_prob)}</td>
              <td class="num"><strong>${r.win_odds ? r.win_odds.toFixed(1) : "-"}</strong></td>
              <td>${esc(trend)}</td>
              <td>${renderSignalTags(r.flow_signals, r.is_value, r.overbet)}</td>
              <td class="num ${r.ev > 0 ? "ev-pos" : "ev-neg"}">${fmtEv(r.ev)}</td>
              <td class="num">${fmtPct(r.kelly_5pct, 2)} / ${fmtPct(r.kelly_3pct, 2)}</td>
            </tr>
          `;
        })
        .join("");

      const overbets = m.rows.filter((r) => r.overbet);
      const overbetHtml = overbets.length
        ? overbets
            .map(
              (r) =>
                `<div class="alert-box alert-danger"><strong>熱門溢價懲罰（禁獨膽）：</strong>${r.no}號 ${esc(r.name)}（賠率 ${r.win_odds.toFixed(1)}，${esc(r.overbet_reasons.join("、"))}）→ 預估勝率已下修 20% 並重分配。</div>`
            )
            .join("")
        : "";

      const mfNotes = [];
      m.rows.forEach((r) => {
        (r.moneyflow_notes || []).forEach((n) => {
          mfNotes.push(`<div><strong>${r.no}號 ${esc(r.name)}</strong> <span class="tag">${esc(n.source)}</span> ${esc(n.text || "")}</div>`);
        });
      });

      const tp = current.top_pick;
      bodyHtml = `
        <div class="panel">
          <div class="panel-title">1. 賽事劇本與步速預判</div>
          <div class="alert-box note-pre">${esc(m.race_note || "暫無額外步速備註。")}</div>
          ${overbetHtml ? `<div style="margin-top:10px;display:flex;flex-direction:column;gap:8px;">${overbetHtml}</div>` : ""}
        </div>

        ${
          tp
            ? `<div class="panel">
                <div class="panel-title">核心結論速覽</div>
                <div class="kpi-grid">
                  <div class="kpi-card">
                    <div class="kpi-label">首選重心馬</div>
                    <div class="kpi-value" style="font-size:18px;">${tp.no}號 ${esc(tp.name)}</div>
                    <div class="kpi-sub">實力分 ${tp.strength_score.toFixed(1)} · 勝率 ${fmtPct(tp.prob)}</div>
                  </div>
                  <div class="kpi-card">
                    <div class="kpi-label">參考賠率 / EV</div>
                    <div class="kpi-value ${tp.ev > 0 ? "ev-pos" : ""}">${tp.win_odds ? tp.win_odds.toFixed(1) : "-"} / ${fmtEv(tp.ev)}</div>
                    <div class="kpi-sub">1/4 凱利建議 ${fmtPct(tp.kelly_5pct, 2)}</div>
                  </div>
                  <div class="kpi-card">
                    <div class="kpi-label">單場總注碼（5% / 3%）</div>
                    <div class="kpi-value" style="font-size:18px;">${fmtPct(m.kelly_5pct_sum, 2)} / ${fmtPct(m.kelly_3pct_sum, 2)}</div>
                    <div class="kpi-sub">嚴守 3%–5% 上限</div>
                  </div>
                </div>
              </div>`
            : ""
        }

        <div class="panel">
          <div class="panel-title">2. 全場量化評分與價值對比表</div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>馬號馬名</th>
                  <th class="num">檔/磅</th>
                  <th>騎練</th>
                  <th class="num">實力分</th>
                  <th class="num">修正勝率</th>
                  <th class="num">隱含勝率</th>
                  <th class="num">賠率</th>
                  <th>賠率走勢</th>
                  <th>資金訊號</th>
                  <th class="num">EV</th>
                  <th class="num">1/4凱利(5%/3%)</th>
                </tr>
              </thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>
        </div>

        ${
          mfNotes.length
            ? `<div class="panel">
                <div class="panel-title">3. 外部資金流向紀錄（DATA4MULA）</div>
                <div style="font-size:13px;display:flex;flex-direction:column;gap:6px;">${mfNotes.join("")}</div>
              </div>`
            : ""
        }
      `;
    } else {
      const rRows = (current.runners || [])
        .map((r) => {
          const jk = r.jockey_allowance ? `${r.jockey}(${r.jockey_allowance})` : r.jockey || "-";
          return `
            <tr>
              <td><strong>${r.no} ${esc(r.name)}</strong></td>
              <td class="num">${r.draw || "-"}</td>
              <td class="num">${r.weight_lb || "-"}</td>
              <td>${esc(jk)} / ${esc(r.trainer || "-")}</td>
              <td class="num">${r.rating ?? "-"}</td>
              <td class="num">${r.declared_wt ?? "-"}${r.declared_wt_delta !== null && r.declared_wt_delta !== undefined ? ` (${r.declared_wt_delta >= 0 ? "+" : ""}${r.declared_wt_delta})` : ""}</td>
              <td>${esc(r.last6 || "-")}</td>
              <td>${esc(r.gear || "-")}</td>
            </tr>
          `;
        })
        .join("");
      bodyHtml = `
        <div class="panel">
          <div class="panel-title">排位表（尚未執行量化評分）</div>
          <div class="section-sub" style="margin-bottom:10px;">
            預計快照節點：${(current.checkpoints || []).map((c) => `${c.label} (${c.time})`).join(" · ")}
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>馬號馬名</th>
                  <th class="num">檔位</th>
                  <th class="num">負磅</th>
                  <th>騎練</th>
                  <th class="num">評分</th>
                  <th class="num">排位體重</th>
                  <th>6次近績</th>
                  <th>配備</th>
                </tr>
              </thead>
              <tbody>${rRows}</tbody>
            </table>
          </div>
        </div>
      `;
    }

    return `
      <div class="section-header">
        <div>
          <div class="section-title">第 ${current.race_no} 場 — ${esc(current.name)} ${isDone ? `<span class="tag tag-steam" style="vertical-align:middle;">已完成</span>` : ""}</div>
          <div class="section-sub">${esc(current.race_date)} · ${esc(current.venue_zh)} · 開跑 ${esc(current.post_time || "-")} · ${current.distance_m || "-"}米 ${esc(current.surface || "")} ${esc(current.going || "")} · ${poolLine}</div>
        </div>
      </div>
      ${renderMeetingSwitcher()}
      <div class="chip-row">${chips}</div>
      ${renderResultPanel(current)}
      ${renderReviewPanel(current)}
      ${bodyHtml}
      <div class="disclaimer">${DISCLAIMER}</div>
    `;
  }

  function renderFlowView() {
    const meeting = ensureMeetingSelected();
    const sigs = (state.data.signals_feed || []).filter((s) => !meeting || s.race_date === meeting.date);
    const items = sigs.length
      ? sigs
          .map(
            (s) => `
          <div class="feed-item" data-race-key="${esc(s.race_key)}" style="cursor:pointer;">
            <div>
              <div><strong>R${s.race_no} ${esc(s.race_name)} · ${s.no}號 ${esc(s.name)}</strong></div>
              <div class="section-sub">
                賠率 ${s.first_win ? s.first_win.toFixed(1) : "-"} → ${s.latest_win ? s.latest_win.toFixed(1) : "-"}
                ${s.odds_chg_vs_first !== null && s.odds_chg_vs_first !== undefined ? ` (${(s.odds_chg_vs_first * 100 >= 0 ? "+" : "") + (s.odds_chg_vs_first * 100).toFixed(1)}%)` : ""}
                ${s.flow_score !== null && s.flow_score !== undefined ? ` · 資金評分 ${s.flow_score.toFixed(1)}` : ""}
              </div>
            </div>
            <div>${renderSignalTags(s.signals, false, false)}</div>
          </div>
        `
          )
          .join("")
      : `<div class="panel empty-state">此賽日尚無足夠賠率快照產生資金異動訊號。</div>`;

    return `
      <div class="section-header">
        <div>
          <div class="section-title">跨場資金流向動態</div>
          <div class="section-sub">${meeting ? `${esc(meeting.date)} ${esc(meeting.venue_zh)}` : ""} · 自動彙整 STEAM、LATE_STEAM、PEAK_STEAM、DRIFT、PLA_DIVERGE 與超額落飛訊號</div>
        </div>
      </div>
      ${renderMeetingSwitcher()}
      <div class="feed-list">${items}</div>
    `;
  }

  function renderTimelineView() {
    const tl = state.data.timeline || [];
    const fixtures = state.data.upcoming_fixtures || [];
    const todayIso = (state.data.generated_at || "").slice(0, 10) || new Date().toISOString().slice(0, 10);

    const months = Array.from(new Set(fixtures.map((f) => (f.date || "").slice(0, 7)).filter(Boolean)));
    const nextFx = fixtures.find((f) => f.date > todayIso) || null;
    const filteredFx =
      state.selectedMonth === "upcoming"
        ? fixtures.filter((f) => f.date >= todayIso)
        : state.selectedMonth === "all"
          ? fixtures
          : fixtures.filter((f) => (f.date || "").startsWith(state.selectedMonth));

    const monthPills = [
      { key: "upcoming", label: "即將賽日" },
      ...months.map((m) => ({ key: m, label: m })),
      { key: "all", label: `全部 (${fixtures.length})` },
    ]
      .map(
        (p) =>
          `<button class="tag ${state.selectedMonth === p.key ? "tag-value" : ""}" data-select-month="${esc(p.key)}" style="cursor:pointer;border:1px solid rgba(148,163,184,.25);padding:4px 10px;">${esc(p.label)}</button>`
      )
      .join(" ");

    const tlHtml = tl.length
      ? tl
          .slice(0, 20)
          .map(
            (t) => `
          <div class="feed-item">
            <div>
              <strong>R${t.race_no} ${esc(t.race_name)}</strong>
              <span class="tag">${esc(t.source)}</span>
              <div class="section-sub">
                ${esc(t.captured_at)} ${t.minutes_to_post !== null && t.minutes_to_post !== undefined ? `· 距開跑 ${t.minutes_to_post} 分鐘` : ""}
              </div>
            </div>
            <div class="section-sub" style="text-align:right;">
              賠率 ${t.odds_count} 匹 · 資金註記 ${t.moneyflow_count} 筆
              ${t.pool_win ? `<br/>獨贏池 ${fmtMoney(t.pool_win)}` : ""}
            </div>
          </div>
        `
          )
          .join("")
      : `<div class="empty-state">尚無快照紀錄</div>`;

    const fxRows = filteredFx
      .map((f) => {
        const isToday = f.date === todayIso;
        const isNext = nextFx && f.date === nextFx.date;
        const badges = [];
        if (isToday) badges.push(`<span class="tag tag-steam">今日</span>`);
        else if (isNext) badges.push(`<span class="tag tag-value">下一賽日</span>`);
        if (f.meeting_type === "夜賽") badges.push(`<span class="tag tag-drift">夜賽</span>`);
        else if (f.meeting_type === "日賽") badges.push(`<span class="tag">日賽</span>`);
        (f.group_races || []).forEach((g) => badges.push(`<span class="tag tag-steam">${esc(g)}</span>`));
        return `
        <tr>
          <td><strong>${esc(f.date)} (${esc(f.weekday)})</strong> ${badges.join(" ")}</td>
          <td>${esc(f.venue_zh)} (${esc(f.venue)})</td>
          <td>${f.surface ? esc(f.surface) : "-"}${f.race_count ? ` · ${f.race_count} 場` : ""}</td>
        </tr>
      `;
      })
      .join("");

    return `
      <div class="section-header">
        <div>
          <div class="section-title">官方賽馬日曆表與追蹤紀錄</div>
          <div class="section-sub">賽曆更新：${esc(state.data.calendar_updated_at || "-")}（HKJC 官方 Fixture.aspx，共 ${fixtures.length} 個賽馬日）</div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-title">HKJC 官方賽馬日曆（2026/27 餘下賽季）</div>
        ${nextFx ? `<div class="section-sub" style="margin-bottom:10px;">下一賽馬日：<strong>${esc(nextFx.date)} (${esc(nextFx.weekday)}) ${esc(nextFx.venue_zh)} ${esc(nextFx.meeting_type || "")}</strong>${nextFx.race_count ? ` · 暫定 ${nextFx.race_count} 場` : ""}</div>` : ""}
        <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:12px;">${monthPills}</div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr><th>日期 / 標籤</th><th>馬場</th><th>跑道 / 場數</th></tr>
            </thead>
            <tbody>${fxRows || `<tr><td colspan="3" class="empty-state">此篩選條件下無賽馬日</td></tr>`}</tbody>
          </table>
        </div>
      </div>

      <div class="panel">
        <div class="panel-title">最近已擷取快照紀錄（顯示最新 20 筆 / 共 ${tl.length} 筆）</div>
        <div class="feed-list">${tlHtml}</div>
      </div>
    `;
  }

  function render() {
    updateChrome();
    const root = document.getElementById("contentArea");
    if (!root) return;
    if (state.view === "races") root.innerHTML = renderRacesView();
    else if (state.view === "detail") root.innerHTML = renderDetailView();
    else if (state.view === "flow") root.innerHTML = renderFlowView();
    else root.innerHTML = renderTimelineView();

    root.querySelectorAll("[data-select-meeting]").forEach((el) => {
      el.addEventListener("click", () => {
        state.selectedMeetingKey = el.getAttribute("data-select-meeting");
        state.selectedRaceKey = null;
        render();
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    });

    root.querySelectorAll("[data-race-key]").forEach((el) => {
      el.addEventListener("click", () => {
        state.selectedRaceKey = el.getAttribute("data-race-key");
        const target = (state.data.races || []).find((r) => r.race_key === state.selectedRaceKey);
        if (target) state.selectedMeetingKey = `${target.race_date}_${target.venue}`;
        state.view = "detail";
        render();
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    });

    root.querySelectorAll("[data-select-race]").forEach((el) => {
      el.addEventListener("click", () => {
        state.selectedRaceKey = el.getAttribute("data-select-race");
        render();
      });
    });

    root.querySelectorAll("[data-select-month]").forEach((el) => {
      el.addEventListener("click", () => {
        state.selectedMonth = el.getAttribute("data-select-month");
        render();
      });
    });
  }

  function reloadData() {
    const old = document.getElementById("raceflowFeedScript");
    if (old) old.remove();
    const s = document.createElement("script");
    s.id = "raceflowFeedScript";
    s.src = "data/feed.js?t=" + Date.now();
    s.onload = () => {
      if (window.RACEFLOW_DATA) {
        state.data = window.RACEFLOW_DATA;
      }
      render();
    };
    s.onerror = () => render();
    document.body.appendChild(s);
  }

  document.querySelectorAll(".nav-item, .mobile-nav-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.view = btn.getAttribute("data-view");
      render();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  });

  document.getElementById("themeToggleBtn")?.addEventListener("click", () => {
    applyTheme(state.theme === "dark" ? "light" : "dark");
  });

  document.getElementById("refreshBtn")?.addEventListener("click", reloadData);

  applyTheme(state.theme);
  render();
})();
