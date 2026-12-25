(function () {
  const VISIBLE = 80;
  const SPARK = 60;
  const bpsHist = [];
  const tpsHist = [];
  const blockNodes = new Map();
  const txNodes = new Map();
  const heldBlocks = [];
  const earlyTxs = [];
  let paused = false;
  let armed = false;

  const statsEl = document.getElementById("stats");
  const blocksEl = document.getElementById("blocks");
  const txsEl = document.getElementById("txs");
  const inspector = document.getElementById("inspector");
  const stateEl = document.getElementById("link-state");
  const pauseBtn = document.getElementById("pause");
  const pauseNote = document.getElementById("pause-note");
  const bpsNow = document.getElementById("bps-now");
  const tpsNow = document.getElementById("tps-now");

  // Local pages (localhost, 127.0.0.1, the tunnel host itself) call their own /api/tn14.
  // sixpack.wtf is static GitHub Pages, so it calls the Desk PC tunnel named in tn14-stream.html.
  const API_BASE = (function () {
    const host = String(location.hostname || "").toLowerCase();
    const local = host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]" || host.endsWith(".trycloudflare.com");
    if (local || location.protocol === "file:") return "";
    return window.TN14_API ? String(window.TN14_API).replace(/\/+$/, "") : "";
  })();

  function api(path) {
    return API_BASE + path;
  }

  function text(value) {
    if (value == null || value === "") return "—";
    return String(value);
  }

  function short(value) {
    const hex = String(value || "");
    if (hex.length < 20) return hex;
    return hex.slice(0, 8) + "…" + hex.slice(-8);
  }

  function age(ts) {
    const n = Number(ts);
    if (!n) return "";
    const sec = Math.max(0, Math.round((Date.now() - n) / 1000));
    if (sec < 60) return sec + "s";
    if (sec < 3600) return Math.floor(sec / 60) + "m";
    return Math.floor(sec / 3600) + "h";
  }

  function clear(node) {
    while (node.firstChild) node.removeChild(node.firstChild);
  }

  function el(tag, className, content) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (content != null) node.textContent = content;
    return node;
  }

  function card(label, value, sub) {
    const node = el("article", "stat");
    node.append(el("span", "k", label), el("span", "v", text(value)));
    if (sub) node.append(el("span", "s", sub));
    return node;
  }

  function paintStats(stats) {
    const supply = stats.circulatingSupply;
    const sync = stats.synced == null ? "" : stats.synced ? "synced" : "not synced";
    clear(statsEl);
    statsEl.append(
      card("DAA score", stats.daaScore),
      card("Blue score", stats.blueScore),
      card("Live BPS", stats.bps),
      card("Live TPS", stats.tps, "non-coinbase"),
      card("Mempool", stats.mempoolSize),
      card("Peers", stats.peerCount),
      card("Difficulty", stats.difficultyText || stats.difficulty, stats.hashrateText || ""),
      card("Circulating", supply && supply.tkas ? supply.tkas + " tKAS" : null, "no monetary value"),
      card("Node", stats.nodeVersion, sync)
    );
    bpsNow.textContent = text(stats.bps);
    tpsNow.textContent = text(stats.tps);
    const rpc = stats.rpc || {};
    const ring = stats.ring || {};
    let line = "Testnet-14";
    if (!rpc.connected) line += " · reconnecting to the local node";
    else if (rpc.mode === "polling") line += " · polling fallback";
    else line += " · live subscription";
    if (stats.synced === false) line += " · node not synced";
    line += " · " + (ring.blocks || 0) + " blocks and " + (ring.txs || 0) + " txs in memory";
    if (rpc.lastError) line += " · " + rpc.lastError;
    stateEl.textContent = line;
    pushSpark(bpsHist, Number(stats.bps) || 0);
    pushSpark(tpsHist, Number(stats.tps) || 0);
    drawSpark("bps-spark", bpsHist);
    drawSpark("tps-spark", tpsHist);
  }

  function pushSpark(list, value) {
    list.push(Number.isFinite(value) ? value : 0);
    if (list.length > SPARK) list.shift();
  }

  function drawSpark(id, values) {
    const svg = document.getElementById(id);
    clear(svg);
    const width = 240;
    const height = 48;
    const line = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
    const series = values.length ? values : [0, 0];
    const max = Math.max(0.001, ...series);
    const step = series.length === 1 ? 0 : width / (series.length - 1);
    const points = series.map((value, index) => {
      const x = index * step;
      const y = height - 2 - (value / max) * (height - 6);
      return x.toFixed(1) + "," + y.toFixed(1);
    }).join(" ");
    line.setAttribute("points", points);
    svg.append(line);
  }

  function hashButton(value, kind) {
    const button = el("button", "mono", short(value));
    button.type = "button";
    button.title = value;
    button.addEventListener("click", function () {
      inspect(kind === "tx" ? api("/api/tn14/tx/" + value) : api("/api/tn14/block/" + value), value);
    });
    return button;
  }

  function dropEmpty(list) {
    const empty = list.querySelector(".empty");
    if (empty) empty.remove();
  }

  function trim(list, map) {
    while (list.children.length > VISIBLE) {
      const last = list.lastElementChild;
      if (last && last.dataset.key) map.delete(last.dataset.key);
      if (last) last.remove();
    }
  }

  function addBlock(block, where) {
    if (!block || !block.hash || blockNodes.has(block.hash)) return;
    if (paused && where === "live") {
      heldBlocks.push(block);
      pauseNote.textContent = "Paused · " + heldBlocks.length + " new blocks";
      return;
    }
    dropEmpty(blocksEl);
    const li = el("li");
    li.dataset.key = block.hash;
    const top = el("div", "row-top");
    const badge = el("span", block.isChainBlock ? "badge" : "badge side", block.isChainBlock ? "chain" : "blue");
    top.append(badge, hashButton(block.hash, "block"));
    const meta = el("div", "row-meta");
    meta.append(
      el("span", "", "DAA " + text(block.daaScore)),
      el("span", "", "blue " + text(block.blueScore)),
      el("span", "", text(block.txCount) + " tx · " + text(block.nonCoinbaseCount) + " user"),
      el("span", "", "")
    );
    const clock = meta.lastChild;
    clock.dataset.age = String(block.timestamp || "");
    clock.textContent = age(block.timestamp);
    li.append(top, meta);
    if (where === "old") blocksEl.append(li);
    else blocksEl.prepend(li);
    blockNodes.set(block.hash, li);
    trim(blocksEl, blockNodes);
    const txs = block.userTxs || [];
    if (!armed) {
      for (const tx of txs) earlyTxs.push(tx);
    } else {
      for (const tx of txs) addTx(tx, where === "old" ? "old" : "live");
    }
  }

  function outputLine(tx) {
    const outs = tx.outputs || [];
    if (!outs.length) return text(tx.outputCount) + " outputs";
    const first = outs[0];
    const extra = (tx.outputCount || outs.length) - 1;
    return (first.amount || "0") + " sompi" + (first.address ? " → " + short(first.address) : "") + (extra > 0 ? " +" + extra : "");
  }

  function addTx(tx, where) {
    if (!tx || !tx.txid || tx.isCoinbase || txNodes.has(tx.txid)) return;
    if (paused && where === "live") return;
    dropEmpty(txsEl);
    const li = el("li");
    li.dataset.key = tx.txid;
    const top = el("div", "row-top");
    top.append(hashButton(tx.txid, "tx"));
    const meta = el("div", "row-meta");
    const clock = el("span", "");
    clock.dataset.age = String(tx.timestamp || "");
    clock.textContent = age(tx.timestamp);
    meta.append(el("span", "", outputLine(tx)), el("span", "", "DAA " + text(tx.daaScore)), clock);
    li.append(top, meta);
    if (where === "old") txsEl.append(li);
    else txsEl.prepend(li);
    txNodes.set(tx.txid, li);
    trim(txsEl, txNodes);
  }

  function showEmpty(list, message) {
    if (list.children.length) return;
    const li = el("li", "empty", message);
    list.append(li);
  }

  function row(table, label, value) {
    const tr = document.createElement("tr");
    tr.append(el("th", "", label), el("td", "mono", value));
    table.append(tr);
  }

  function showInspector(title, rows, extra) {
    inspector.hidden = false;
    clear(inspector);
    inspector.append(el("h3", "", title));
    const table = el("table", "kv");
    for (const item of rows) row(table, item[0], item[1]);
    inspector.append(table);
    if (extra) inspector.append(extra);
  }

  function showError(message) {
    inspector.hidden = false;
    clear(inspector);
    inspector.append(el("p", "bad", message));
  }

  function renderPayload(body) {
    if (!body || body.ok === false) {
      showError((body && body.error) || "Lookup failed.");
      return;
    }
    if (body.block) {
      const block = body.block;
      const list = el("ol", "feed");
      for (const tx of block.transactions || []) {
        const li = el("li");
        li.append(el("span", "mono", short(tx.txid) || "(no id)"), el("span", "", tx.isCoinbase ? " coinbase" : " user"));
        list.append(li);
      }
      showInspector("Block " + short(block.hash), [
        ["Hash", block.hash],
        ["DAA", text(block.daaScore)],
        ["Blue score", text(block.blueScore)],
        ["Kind", block.isChainBlock ? "chain" : "blue"],
        ["Transactions", text(block.txCount) + " · " + text(block.nonCoinbaseCount) + " user"],
        ["Source", body.source || ""],
      ], list);
      return;
    }
    if (body.tx) {
      const tx = body.tx;
      const list = el("div");
      for (const out of tx.outputs || []) {
        list.append(el("p", "", (out.amount || "0") + " sompi  " + (out.address || "")));
      }
      showInspector("Transaction " + short(tx.txid), [
        ["Txid", tx.txid],
        ["Block", tx.blockHash || ""],
        ["DAA", text(tx.daaScore)],
        ["Inputs", text(tx.inputCount)],
        ["Outputs", text(tx.outputCount)],
      ], list);
      return;
    }
    if (body.address || body.utxoCount != null) {
      const list = el("table", "kv");
      for (const utxo of (body.preview || []).slice(0, 20)) {
        row(list, short(utxo.transactionId), (utxo.tkas || utxo.amount || "") + (utxo.isCoinbase ? " coinbase" : ""));
      }
      showInspector(body.address || "Address", [
        ["tKAS", text(body.tkas)],
        ["Sompi", text(body.sompi)],
        ["UTXOs", text(body.utxoCount)],
        ["Preview", (body.preview || []).length + (body.truncated ? " · truncated" : "")],
      ], list);
      if (body.truncated) inspector.append(el("p", "hint", "Balance and UTXO count include every UTXO. The list is the first " + (body.previewCap || 100) + " only."));
    }
  }

  async function readJson(url) {
    const res = await fetch(url, { headers: { accept: "application/json" } });
    const body = await res.json().catch(function () { return { ok: false, error: "Bad response." }; });
    if (!res.ok && body && body.ok !== false) body.ok = false;
    if (!res.ok && body && !body.error) body.error = "Lookup failed.";
    return body;
  }

  async function inspect(url) {
    try {
      renderPayload(await readJson(url));
    } catch (err) {
      showError(err && err.message ? err.message : "Lookup failed.");
    }
  }

  async function onSearch(event) {
    event.preventDefault();
    const query = document.getElementById("q").value.trim();
    if (!query) return;
    if (/^kaspa:/i.test(query) && !/^kaspatest:/i.test(query)) {
      showError("Mainnet addresses are refused. This page is Testnet-14 only. tKAS has no monetary value.");
      return;
    }
    try {
      if (/^kaspatest:/i.test(query)) {
        renderPayload(await readJson(api("/api/tn14/address/" + encodeURIComponent(query))));
        return;
      }
      if (/^[0-9a-fA-F]{64}$/.test(query)) {
        const id = query.toLowerCase();
        const block = await readJson(api("/api/tn14/block/" + id));
        if (block && block.ok) {
          renderPayload(block);
          return;
        }
        const tx = await readJson(api("/api/tn14/tx/" + id));
        renderPayload(tx && tx.ok ? tx : block.ok === false && tx.ok === false ? tx : block);
        return;
      }
      showError("Enter a kaspatest: address, a 64-character block hash, or a recent txid.");
    } catch (err) {
      showError(err && err.message ? err.message : "Lookup failed.");
    }
  }

  function bootList(blocks, txs) {
    for (const block of (blocks || []).slice().reverse()) addBlock(block, "live");
    for (const tx of (txs || []).slice().reverse()) addTx(tx, "live");
    showEmpty(blocksEl, "No blocks yet. The ring fills as the local node streams them.");
    showEmpty(txsEl, "No user transactions yet. Coinbase-only blocks stay in the block list.");
  }

  pauseBtn.addEventListener("click", function () {
    paused = !paused;
    pauseBtn.setAttribute("aria-pressed", paused ? "true" : "false");
    pauseBtn.textContent = paused ? "Resume" : "Pause";
    if (!paused) {
      const blocks = heldBlocks.splice(0);
      for (const block of blocks) addBlock(block, "live");
      pauseNote.textContent = "";
    } else {
      pauseNote.textContent = "Paused";
    }
  });

  document.getElementById("search-form").addEventListener("submit", onSearch);
  setInterval(function () {
    for (const node of document.querySelectorAll("[data-age]")) node.textContent = age(node.dataset.age);
  }, 1000);

  fetch(api("/api/tn14/stats")).then(function (res) { return res.json(); }).then(paintStats).catch(function () {
    stateEl.textContent = "The local Testnet-14 stream is not answering yet.";
  });
  Promise.all([
    fetch(api("/api/tn14/blocks?limit=40")).then(function (res) { return res.json(); }),
    fetch(api("/api/tn14/txs?limit=40")).then(function (res) { return res.json(); }),
  ]).then(function (pair) {
    bootList((pair[0] && pair[0].blocks) || [], (pair[1] && pair[1].txs) || []);
    armed = true;
    for (const tx of earlyTxs.splice(0)) addTx(tx, "live");
  }).catch(function () {
    armed = true;
    showEmpty(blocksEl, "Blocks are not available yet.");
  });

  const stream = new EventSource(api("/api/tn14/stream"));
  stream.addEventListener("stats", function (event) {
    try { paintStats(JSON.parse(event.data)); } catch (err) { /* ignore a bad snapshot */ }
  });
  stream.addEventListener("block", function (event) {
    try {
      const block = JSON.parse(event.data);
      addBlock(block, "live");
    } catch (err) { /* ignore a bad event */ }
  });
  stream.onerror = function () {
    if (stateEl.textContent.indexOf("reconnecting") === -1) {
      stateEl.textContent = "Stream reconnecting to the local Testnet-14 node…";
    }
  };
})();
