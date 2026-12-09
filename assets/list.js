(async function () {
  const list = document.getElementById("games");
  const refreshBtn = document.getElementById("refresh-games");
  const state = { speed: "all", result: "all", sort: "latest", opening: "", query: "" };
  const speedBox = document.getElementById("speed-filters");
  const resultBox = document.getElementById("result-filters");
  const sortSelect = document.getElementById("sort-select");
  const searchInput = document.getElementById("search");
  const openingsListEl = document.getElementById("openings-list");
  const openingPillEl = document.getElementById("opening-filter-pill");
  const trendSvg = document.getElementById("trend-svg");
  const trendFoot = document.getElementById("trend-foot");
  let games = [];
  let listenersBound = false;

  async function fetchIndex(bustCache = false) {
    const url = bustCache ? `data/index.json?t=${Date.now()}` : "data/index.json";
    const res = await fetch(url, { cache: bustCache ? "no-store" : "no-cache" });
    if (!res.ok) throw new Error(res.status);
    return res.json();
  }

  function formatSyncLabel(latest, updatedAt) {
    const parts = [];
    if (latest) parts.push("Latest " + fmtDate(latest.date));
    if (updatedAt) {
      const dt = new Date(updatedAt);
      if (!Number.isNaN(dt.getTime())) {
        parts.push("Synced " + dt.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }));
      }
    }
    return parts.join(" · ");
  }

  function baseOpening(name) {
    if (!name) return "Unknown";
    const colon = name.indexOf(":");
    const comma = name.indexOf(",");
    let cut = name.length;
    if (colon > 0) cut = Math.min(cut, colon);
    if (comma > 0) cut = Math.min(cut, comma);
    return name.slice(0, cut).trim();
  }

  function renderTrend() {
    const recent = games.slice(0, 20).reverse();
    if (recent.length < 2) {
      trendSvg.innerHTML = `<text x="50%" y="50%" text-anchor="middle" fill="var(--text-muted)" font-size="11">Need 2+ games for trend</text>`;
      trendFoot.textContent = recent.length ? "1 game reviewed" : "No games yet";
      return;
    }

    const W = 260, H = 82, padX = 6, padY = 8;
    const accs = recent.map((g) => g[g.me].accuracy);
    const rats = recent.map((g) => gameRating(g, g.me));
    const minAcc = Math.max(0, Math.min(...accs) - 6);
    const maxAcc = Math.min(100, Math.max(...accs) + 6);
    const minRat = Math.min(...rats) - 80;
    const maxRat = Math.max(...rats) + 80;

    const xFor = (idx) => padX + (idx / (recent.length - 1)) * (W - padX * 2);
    const yAcc = (v) => padY + (1 - (v - minAcc) / Math.max(1, maxAcc - minAcc)) * (H - padY * 2);
    const yRat = (v) => padY + (1 - (v - minRat) / Math.max(1, maxRat - minRat)) * (H - padY * 2);

    const accPts = recent.map((g, i) => `${xFor(i).toFixed(1)},${yAcc(accs[i]).toFixed(1)}`).join(" ");
    const ratPts = recent.map((g, i) => `${xFor(i).toFixed(1)},${yRat(rats[i]).toFixed(1)}`).join(" ");
    const grid = [0.25, 0.5, 0.75].map((f) => {
      const y = (padY + f * (H - padY * 2)).toFixed(1);
      return `<line x1="${padX}" x2="${W - padX}" y1="${y}" y2="${y}" stroke="var(--border)" stroke-width="1"/>`;
    }).join("");

    const dots = recent.map((g, i) => {
      const x = xFor(i).toFixed(1);
      const ya = yAcc(accs[i]).toFixed(1);
      const yr = yRat(rats[i]).toFixed(1);
      return `<g class="trend-pt" data-idx="${i}">
        <circle cx="${x}" cy="${yr}" r="2.1" fill="var(--text-muted)" opacity="0.7"/>
        <circle cx="${x}" cy="${ya}" r="2.6" fill="var(--accent)"/>
        <rect x="${(xFor(i) - (W / recent.length) / 2).toFixed(1)}" y="0" width="${(W / recent.length).toFixed(1)}" height="${H}" fill="transparent"/>
      </g>`;
    }).join("");

    trendSvg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    trendSvg.innerHTML = `${grid}
      <polyline fill="none" stroke="var(--text-muted)" stroke-width="1.5" stroke-dasharray="3 2" opacity="0.7" points="${ratPts}"/>
      <polyline fill="none" stroke="var(--accent)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" points="${accPts}"/>
      ${dots}`;

    const defaultText = `Last ${recent.length} games · ${Math.round(accs[accs.length - 1])}% / ${rats[rats.length - 1]} latest`;
    trendFoot.textContent = defaultText;

    trendSvg.onmousemove = (e) => {
      const pt = e.target.closest(".trend-pt");
      if (!pt) return;
      const g = recent[+pt.dataset.idx];
      const opp = g.me === "white" ? g.black : g.white;
      trendFoot.textContent = `vs ${opp.name} · ${g[g.me].accuracy.toFixed(1)}% · ${gameRating(g, g.me)} (${fmtShortDate(g.date)})`;
    };
    trendSvg.onmouseleave = () => { trendFoot.textContent = defaultText; };
  }

  function renderTopOpenings() {
    const map = new Map();
    for (const g of games) {
      const name = baseOpening(g.opening);
      const entry = map.get(name) || { name, count: 0, wins: 0 };
      entry.count++;
      if (outcome(g.result, g.me).key === "win") entry.wins++;
      map.set(name, entry);
    }
    const top = [...map.values()].sort((a, b) => b.count - a.count || b.wins - a.wins).slice(0, 3);
    if (!top.length) {
      openingsListEl.innerHTML = `<span class="muted" style="font-size:12px">No openings recorded</span>`;
      return;
    }
    openingsListEl.innerHTML = top.map((o) => {
      const pct = Math.round((o.wins / o.count) * 100);
      const active = state.opening === o.name;
      return `<button type="button" class="opening-item${active ? " active" : ""}" data-opening="${esc(o.name)}">
        <span class="opening-name">${esc(o.name)}</span>
        <span class="opening-meta num">${o.count} game${o.count === 1 ? "" : "s"} · ${pct}% wins</span>
      </button>`;
    }).join("");
  }

  function renderFilters() {
    const speeds = ["all", ...new Set(games.map((g) => (g.speed || "rapid").toLowerCase()))];
    if (!speeds.includes(state.speed)) state.speed = "all";
    speedBox.innerHTML = speeds.map((s) =>
      `<button class="chip${state.speed === s ? " active" : ""}" type="button" data-speed="${esc(s)}">${s === "all" ? "All speeds" : cap(s)}</button>`
    ).join("");
    const resOpts = [["all", "All"], ["win", "Wins"], ["loss", "Losses"], ["draw", "Draws"]];
    resultBox.innerHTML = resOpts.map(([k, lbl]) =>
      `<button class="chip${state.result === k ? " active" : ""}" type="button" data-res="${k}">${lbl}</button>`
    ).join("");
  }

  function errorScore(g) {
    const c = g.counts || {};
    return (c.blunder || 0) * 4 + (c.miss || 0) * 3 + (c.mistake || 0) * 2 + (c.inaccuracy || 0);
  }

  function renderGames() {
    const q = state.query.trim().toLowerCase();
    let filtered = games.filter((g) => {
      if (state.speed !== "all" && (g.speed || "rapid").toLowerCase() !== state.speed) return false;
      if (state.result !== "all" && outcome(g.result, g.me).key !== state.result) return false;
      if (state.opening && baseOpening(g.opening) !== state.opening) return false;
      if (q) {
        const opp = g.me === "white" ? g.black : g.white;
        const hay = `${opp.name} ${g.opening || ""} ${g.speed || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (state.sort === "rating") {
      filtered = [...filtered].sort((a, b) => gameRating(b, b.me) - gameRating(a, a.me));
    } else if (state.sort === "accuracy") {
      filtered = [...filtered].sort((a, b) => b[b.me].accuracy - a[a.me].accuracy);
    } else if (state.sort === "errors") {
      filtered = [...filtered].sort((a, b) => errorScore(b) - errorScore(a));
    }

    document.getElementById("list-heading").textContent =
      filtered.length === games.length ? `Recent games (${games.length})` : `Showing ${filtered.length} of ${games.length} games`;

    if (state.opening) {
      openingPillEl.hidden = false;
      openingPillEl.innerHTML = `Opening: ${esc(state.opening)} <button type="button" id="clear-opening" aria-label="Clear opening filter">×</button>`;
      document.getElementById("clear-opening").onclick = () => {
        state.opening = "";
        renderTopOpenings();
        renderGames();
      };
    } else {
      openingPillEl.hidden = true;
    }

    if (!filtered.length) {
      list.innerHTML = `<li class="empty muted">No games match your filter. <button class="link-btn" type="button" id="reset-filters">Reset filters</button></li>`;
      const rst = document.getElementById("reset-filters");
      if (rst) rst.onclick = () => {
        state.speed = "all"; state.result = "all"; state.opening = ""; state.query = "";
        searchInput.value = "";
        renderTopOpenings(); renderFilters(); renderGames();
      };
      return;
    }

    list.innerHTML = filtered.map((g) => {
      const o = outcome(g.result, g.me);
      const opp = g.me === "white" ? g.black : g.white;
      const my = g[g.me];
      const perf = gameRating(g, g.me);
      const c = g.counts || {};
      const keys = [...["brilliant", "great"].filter((k) => (c[k] || 0) > 0), ...BAD.filter((k) => (c[k] || 0) > 0)];
      const errs = keys.length
        ? keys.slice(0, 4).map((k) => `<span class="err-pill">${badge(k)}<span class="num">${c[k]}</span></span>`).join("")
        : `<span class="muted" style="font-size:12px">Clean game</span>`;
      const movesCount = g.plies ? Math.ceil(g.plies / 2) : null;
      return `<li><a class="game-row" href="game.html?id=${encodeURIComponent(g.id)}">
        <span class="result ${o.key}" role="img" aria-label="${o.label}">${o.short}</span>
        <span class="opp-col">
          <span class="opp-line">
            <span class="color-dot ${g.me}" title="Played as ${cap(g.me)}" aria-label="Played as ${cap(g.me)}"></span>
            <span class="opp">${esc(opp.name)}</span>
            ${opp.elo ? `<span class="opp-elo num">(${opp.elo})</span>` : ""}
          </span>
          <span class="speed-line">${speedBadge(g.speed)} · ${fmtShortDate(g.date)}</span>
        </span>
        <span class="opening-col">
          <span class="opening-title">${esc(g.opening || "Unknown opening")}</span>
          <span class="opening-sub num">${movesCount ? `${movesCount} moves` : "Reviewed"}</span>
        </span>
        <span class="errs" aria-label="Move highlights and errors">${errs}</span>
        <span class="perf-col"><span class="perf-pill num" title="Estimated Game Rating">${perf}</span></span>
        <span class="acc-col num">${my.accuracy.toFixed(1)}%</span>
        <svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6"/></svg>
      </a></li>`;
    }).join("");
  }

  async function load(bustCache = false) {
    let data;
    try {
      data = await fetchIndex(bustCache);
    } catch (e) {
      document.getElementById("who").textContent = "Couldn't load games";
      list.innerHTML = `<li class="empty muted">The game data failed to load. <a href="">Try again</a>.</li>`;
      return;
    }

    games = data.games || [];
    const user = data.user || "Player";
    document.getElementById("who").textContent = user;
    document.title = `${user} · Game Review`;
    document.getElementById("avatar").textContent = user[0].toUpperCase();
    document.getElementById("profile-link").href = `https://www.chess.com/member/${encodeURIComponent(user)}`;

    const latest = games[0];
    const myElo = latest ? latest[latest.me].elo : null;
    const chip = document.getElementById("current-elo");
    if (myElo) {
      chip.textContent = `${myElo} ${cap(latest.speed)}`;
      chip.hidden = false;
    } else {
      chip.hidden = true;
    }
    document.getElementById("sub").textContent = `${games.length} game${games.length === 1 ? "" : "s"} reviewed`;
    document.getElementById("updated").textContent = formatSyncLabel(latest, data.updated_at);

    const tally = { win: 0, loss: 0, draw: 0 };
    let accSum = 0;
    let perfSum = 0;
    for (const g of games) {
      tally[outcome(g.result, g.me).key]++;
      accSum += g[g.me].accuracy;
      perfSum += gameRating(g, g.me);
    }
    const total = games.length || 1;
    const wPct = ((tally.win / total) * 100).toFixed(1);
    const dPct = ((tally.draw / total) * 100).toFixed(1);
    const lPct = ((tally.loss / total) * 100).toFixed(1);
    const winRate = games.length ? Math.round((tally.win / games.length) * 1000) / 10 : 0;

    document.getElementById("avg-rating").textContent = games.length ? Math.round(perfSum / games.length) : "–";
    document.getElementById("avg-acc").textContent = games.length ? (accSum / games.length).toFixed(1) + "%" : "–";
    document.getElementById("wdl-bar").innerHTML = `
      <span class="wdl-w" style="width:${wPct}%"></span>
      <span class="wdl-d" style="width:${dPct}%"></span>
      <span class="wdl-l" style="width:${lPct}%"></span>`;
    document.getElementById("wdl-nums").textContent = `${tally.win}W / ${tally.draw}D / ${tally.loss}L`;
    document.getElementById("wdl-rate").textContent = `Win Rate (${winRate.toFixed(1)}%)`;

    renderTrend();
    renderTopOpenings();

    if (!games.length) {
      document.querySelector(".list-toolbar").hidden = true;
      list.innerHTML = `<li class="empty muted">No games yet. Play a game on Chess.com and it will appear here after the next sync.</li>`;
      return;
    }

    document.querySelector(".list-toolbar").hidden = false;
    if (!listenersBound) {
      listenersBound = true;
      speedBox.addEventListener("click", (e) => {
        const b = e.target.closest("[data-speed]");
        if (!b) return;
        state.speed = b.dataset.speed;
        renderFilters();
        renderGames();
      });
      resultBox.addEventListener("click", (e) => {
        const b = e.target.closest("[data-res]");
        if (!b) return;
        state.result = b.dataset.res;
        renderFilters();
        renderGames();
      });
      openingsListEl.addEventListener("click", (e) => {
        const b = e.target.closest("[data-opening]");
        if (!b) return;
        state.opening = state.opening === b.dataset.opening ? "" : b.dataset.opening;
        renderTopOpenings();
        renderGames();
      });
      sortSelect.addEventListener("change", () => {
        state.sort = sortSelect.value;
        renderGames();
      });
      searchInput.addEventListener("input", () => {
        state.query = searchInput.value;
        renderGames();
      });
    }

    renderFilters();
    renderGames();
  }

  if (refreshBtn) {
    refreshBtn.addEventListener("click", async () => {
      if (refreshBtn.disabled) return;
      refreshBtn.disabled = true;
      refreshBtn.classList.add("is-spinning");
      try {
        await load(true);
      } finally {
        refreshBtn.disabled = false;
        refreshBtn.classList.remove("is-spinning");
      }
    });
  }

  await load(false);
})();
