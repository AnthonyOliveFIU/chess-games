(async function () {
  const $ = (id) => document.getElementById(id);
  const id = new URLSearchParams(location.search).get("id");
  let g;
  try {
    if (!id || !/^[\w-]+$/.test(id)) throw new Error("bad id");
    const res = await fetch(`data/games/${id}.json`);
    if (!res.ok) throw new Error(res.status);
    g = await res.json();
  } catch (e) {
    $("review").innerHTML = `<div class="card empty">This game couldn't be loaded. <a href="./">Back to all games</a>.</div>`;
    return;
  }

  const T = g.timeline;
  const N = T.length - 1;
  let i = N; // start on the final position, like a finished-game review
  let flipped = g.me === "black";
  const SIDE = { white: g.white, black: g.black };
  const PIECE = { p: "P", n: "N", b: "B", r: "R", q: "Q", k: "K" };
  const ARROW = { best: "#22a355" };

  document.title = `${g.white.name} vs ${g.black.name} · Game Review`;
  $("title").textContent = `${g.white.name} vs ${g.black.name}, game review`;
  $("ext").href = g.url;
  $("meta").textContent = `${cap(g.speed)} · ${fmtDate(g.date)}`;

  // ---------- Static parts ----------
  $("accs").innerHTML = `
    <div><div class="big w num">${g.white.accuracy.toFixed(1)}</div><div class="lbl">${esc(g.white.name)}</div></div>
    <div class="lbl">Accuracy</div>
    <div><div class="big b num">${g.black.accuracy.toFixed(1)}</div><div class="lbl">${esc(g.black.name)}</div></div>`;

  const counts = { white: {}, black: {} };
  for (const n of T) if (n.classification) counts[n.color][n.classification] = (counts[n.color][n.classification] || 0) + 1;
  $("counts").insertAdjacentHTML("beforeend", CLASS_ORDER.map((k) => `<tr>
      <td class="num t-${k}">${counts.white[k] || 0}</td>
      <td><span class="k">${badge(k)}${CLASS[k].label}</span></td>
      <td class="num t-${k}">${counts.black[k] || 0}</td></tr>`).join(""));

  // Move list
  let rows = "";
  for (let k = 0; k < N; k += 2) {
    const w = T[k], b = T[k + 1];
    const cell = (n) => n && n.move_san
      ? `<button class="mv" data-i="${n.ply}" aria-label="${n.color} ${esc(n.move_san)}${n.classification ? ", " + CLASS[n.classification].label : ""}">${esc(n.move_san)}${badge(n.classification)}</button>` : "";
    rows += `<tr><td class="n num">${w.move_number}.</td><td>${cell(w)}</td><td>${cell(b && b.ply ? b : null)}</td></tr>`;
  }
  $("moves").innerHTML = `<table>${rows}</table>`;
  $("moves").addEventListener("click", (e) => { const b = e.target.closest(".mv"); if (b) go(+b.dataset.i); });

  // Key moments: my inaccuracies, mistakes and blunders
  const bad = T.filter((n) => n.color === g.me && ["inaccuracy", "mistake", "blunder"].includes(n.classification));
  if (bad.length) {
    $("moments").innerHTML = bad.map((n) => `<li><button data-i="${n.ply}">${badge(n.classification)}
      <span><b>${n.move_number}${n.color === "white" ? "." : "…"} ${esc(n.move_san)}</b>
      <span class="muted"> · ${CLASS[n.classification].label} · best was ${esc(n.best_san || "?")}</span></span></button></li>`).join("");
    $("moments").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) go(+b.dataset.i); });
  } else {
    $("moments").innerHTML = `<li class="muted">No inaccuracies, mistakes or blunders. Clean game.</li>`;
  }

  // Advantage graph
  const graph = $("graph");
  const W = Math.max(N, 1);
  graph.setAttribute("viewBox", `0 0 ${W} 100`);
  const pts = T.map((n, k) => `${k},${(100 - n.win_white).toFixed(1)}`).join(" ");
  const dots = T.filter((n) => n.color === g.me && ["mistake", "blunder"].includes(n.classification))
    .map((n) => `<line x1="${n.ply}" x2="${n.ply}" y1="0" y2="100" stroke="var(--c-${n.classification})" stroke-width="2" vector-effect="non-scaling-stroke" opacity=".8"/>`).join("");
  graph.innerHTML = `<polygon points="0,100 ${pts} ${N},100" fill="#f1f5f9"/>
    <line x1="0" x2="${W}" y1="50" y2="50" stroke="#94a3b8" stroke-width="1" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/>
    ${dots}<line id="cursor" y1="0" y2="100" stroke="#facc15" stroke-width="2" vector-effect="non-scaling-stroke"/>`;
  graph.addEventListener("click", (e) => {
    const r = graph.getBoundingClientRect();
    go(Math.round(((e.clientX - r.left) / r.width) * W));
  });

  // ---------- Board ----------
  function parseFen(fen) {
    const grid = [];
    for (const row of fen.split(" ")[0].split("/")) {
      const r = [];
      for (const ch of row) {
        if (/\d/.test(ch)) for (let k = 0; k < +ch; k++) r.push(null);
        else r.push((ch === ch.toUpperCase() ? "w" : "b") + PIECE[ch.toLowerCase()]);
      }
      grid.push(r); // grid[0] is rank 8
    }
    return grid;
  }
  const sqXY = (sq) => {
    const f = sq.charCodeAt(0) - 97, r = +sq[1] - 1;
    return flipped ? [7 - f + 0.5, r + 0.5] : [f + 0.5, 7 - r + 0.5];
  };

  function arrow(uci, color) {
    const [x1, y1] = sqXY(uci.slice(0, 2)), [x2, y2] = sqXY(uci.slice(2, 4));
    const len = Math.hypot(x2 - x1, y2 - y1), k = (len - 0.32) / len;
    const mid = `m${color.slice(1)}`;
    return `<marker id="${mid}" viewBox="0 0 10 10" refX="2" refY="5" markerWidth="2.4" markerHeight="2.4" orient="auto"><path d="M0 0L10 5L0 10z" fill="${color}"/></marker>
      <line x1="${x1}" y1="${y1}" x2="${x1 + (x2 - x1) * k}" y2="${y1 + (y2 - y1) * k}" stroke="${color}" stroke-width=".17" stroke-linecap="round" opacity=".85" marker-end="url(#${mid})"/>`;
  }

  function renderBoard() {
    const grid = parseFen(T[i].fen);
    const last = i > 0 ? T[i - 1] : null;
    const from = last && last.move_uci.slice(0, 2), to = last && last.move_uci.slice(2, 4);
    let html = "";
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const r = flipped ? row : 7 - row;      // rank index 0..7 (0 = rank 1)
        const f = flipped ? 7 - col : col;      // file index 0..7
        const sq = String.fromCharCode(97 + f) + (r + 1);
        const p = grid[7 - r][f];
        const light = (r + f) % 2 === 1;
        let inner = p ? `<img src="assets/pieces/${p}.svg" alt="">` : "";
        if (col === 0) inner += `<span class="coord rank">${r + 1}</span>`;
        if (row === 7) inner += `<span class="coord file">${String.fromCharCode(97 + f)}</span>`;
        if (sq === to && last.classification) inner += badge(last.classification);
        html += `<div class="sq ${light ? "l" : "d"}${sq === from || sq === to ? " hl" : ""}" data-sq="${sq}" ${p ? `aria-label="${sq} ${p[0] === "w" ? "white" : "black"} ${p[1]}"` : ""}>${inner}</div>`;
      }
    }
    $("squares").innerHTML = html;

    let arrows = "";
    if (last && last.best_uci && last.best_uci !== last.move_uci && !["best", "good"].includes(last.classification)) {
      arrows = arrow(last.best_uci, ARROW.best);
    }
    $("arrows").innerHTML = arrows;
  }

  function renderEval() {
    const n = T[i];
    const whiteWin = n.win_white;
    const fill = $("evalfill");
    fill.style.height = whiteWin + "%";
    $("evalbar").classList.toggle("flipped", flipped);
    const over = i === N && g.result !== "*";
    const label = over ? g.result.replace("1/2-1/2", "½")
      : n.mate_white != null ? "M" + Math.abs(n.mate_white) : Math.abs(pawnsFromWin(whiteWin)).toFixed(1);
    const lbl = $("evallbl");
    lbl.textContent = label;
    const whiteAhead = whiteWin >= 50;
    lbl.className = "lbl " + (whiteAhead !== flipped ? "low" : "high");
    lbl.style.color = whiteAhead ? "#0f172a" : "#f1f5f9";
    const pawns = pawnsFromWin(whiteWin);
    $("evalbar").setAttribute("aria-label", n.mate_white != null
      ? `Mate in ${Math.abs(n.mate_white)} for ${n.mate_white > 0 ? "White" : "Black"}`
      : `Evaluation ${pawns >= 0 ? "+" : ""}${pawns.toFixed(1)}, White win chance ${whiteWin.toFixed(0)}%`);
  }

  function playerBar(side) {
    const p = SIDE[side];
    return `<span class="pa ${side[0]}" aria-hidden="true">${esc(p.name[0].toUpperCase())}</span>
      <span class="name">${esc(p.name)}</span>${p.elo ? `<span class="elo num">(${p.elo})</span>` : ""}
      ${side === g.me ? `<span class="you">You</span>` : ""}`;
  }

  function renderCard() {
    const card = $("move-card");
    if (i === 0) {
      card.innerHTML = `<div class="headline">Starting position</div>
        <p>Step through the game with the arrow buttons or the <kbd>→</kbd> key. Your key moments are listed below.</p>`;
      return;
    }
    const m = T[i - 1];
    const c = CLASS[m.classification];
    const who = SIDE[m.color].name + (m.color === g.me ? " (you)" : "");
    const num = `${m.move_number}${m.color === "white" ? "." : "…"}`;
    let body = `<div class="headline">${badge(m.classification)}<span>${num} ${esc(m.move_san)} ${c ? "is " + c.noun : ""}</span></div>
      <p class="muted">Played by ${esc(who)}</p>`;
    if (m.classification && !["best", "good"].includes(m.classification) && m.best_san) {
      body += `<p>Best was <b class="t-best">${esc(m.best_san)}</b> (green arrow).</p>`;
      if (m.best_line && m.best_line.length) body += `<p class="line">${esc(m.best_line.join(" "))}</p>`;
      if (m.comment) body += `<p>${esc(m.comment.split(". Better was")[0])}.</p>`;
    } else if (i === N) {
      body += `<p>Final position · result ${esc(g.result)}</p>`;
    }
    card.innerHTML = body;
  }

  function render() {
    $("top-player").innerHTML = playerBar(flipped ? "white" : "black");
    $("bottom-player").innerHTML = playerBar(flipped ? "black" : "white");
    renderBoard();
    renderEval();
    renderCard();
    $("first").disabled = $("prev").disabled = i === 0;
    $("next").disabled = $("last").disabled = i === N;
    document.querySelectorAll(".mv").forEach((b) => b.setAttribute("aria-current", +b.dataset.i === i ? "true" : "false"));
    const cur = document.querySelector('.mv[aria-current="true"]');
    const box = $("moves");
    if (cur) {
      const top = cur.offsetTop - box.offsetTop;
      if (top < box.scrollTop || top > box.scrollTop + box.clientHeight - 40) box.scrollTop = top - box.clientHeight / 2;
    }
    const cursor = document.getElementById("cursor");
    cursor.setAttribute("x1", i); cursor.setAttribute("x2", i);
  }

  function go(k) { i = Math.max(0, Math.min(N, k)); render(); }

  $("first").onclick = () => go(0);
  $("prev").onclick = () => go(i - 1);
  $("next").onclick = () => go(i + 1);
  $("last").onclick = () => go(N);
  $("flip").onclick = () => { flipped = !flipped; render(); };
  document.addEventListener("keydown", (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const k = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: N }[e.key];
    if (k !== undefined) { e.preventDefault(); go(k); }
    else if (e.key === "f") { flipped = !flipped; render(); }
  });

  render();
})();
