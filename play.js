(function () {
  const HILLS = [
    {
      id: "node",
      title: "kaspad / rusty-kaspa",
      status: "Live",
      who: "Kaspa core",
      keys: ["node", "kaspad", "rusty", "miner", "wallet", "sync", "rpc", "testnet", "mainnet", "infra"],
      blurb: "The node is the base. Run it, sync it, talk to it. Everything else sits on this.",
      git: [
        ["kaspanet/rusty-kaspa", "https://github.com/kaspanet/rusty-kaspa"],
        ["docs.kaspa.org", "https://docs.kaspa.org/"],
      ],
    },
    {
      id: "ghostdag",
      title: "GHOSTDAG / kaspanet",
      status: "Live",
      who: "Kaspa core",
      keys: ["ghostdag", "phantom", "blockdag", "kaspanet", "pow", "proof of work", "bps"],
      blurb: "Programmable high-frequency proof of work. This is the live consensus, not DAGKnight.",
      git: [
        ["kaspa.org", "https://kaspa.org"],
        ["kaspaexplained.com", "https://kaspaexplained.com/"],
        ["kaspanet", "https://github.com/kaspanet"],
      ],
    },
    {
      id: "dagknight",
      title: "DAGKnight",
      status: "Proposed",
      who: "Kaspa core — Michael Sutton, Yonatan Sompolinsky",
      keys: ["dagknight", "kip-2", "kip2", "confirmation", "latency", "sutton", "governance", "responsive"],
      blurb: "KIP-2. Not live. Drops the fixed delay guess. Urgent core work. A testnet is a target, not a date on this page.",
      git: [
        ["KIP-2", "https://github.com/kaspanet/kips/blob/master/kip-0002.md"],
        ["rusty-kaspa dagknight branch", "https://github.com/kaspanet/rusty-kaspa/tree/dagknight"],
      ],
    },
    {
      id: "covenants",
      title: "Covenants",
      status: "Live building block",
      who: "Kaspa core",
      keys: ["covenant", "kip-20", "kip20", "token", "kcc", "lock", "script", "lineage"],
      blurb: "L1 lineage tools. A coin can prove where it came from without dragging the whole ancestor list. Tokens and locks sit on this.",
      git: [
        ["kaspanet/kips", "https://github.com/kaspanet/kips"],
        ["kaspanet/kccs", "https://github.com/kaspanet/kccs"],
      ],
    },
    {
      id: "vprogs",
      title: "vProgs · tic-tac-toe bench",
      status: "Prototype bench",
      who: "Contributors (hmoog, Maxim). Not a product.",
      keys: ["vprog", "vprogs", "tic", "tac", "toe", "tictactoe", "game", "guest", "based", "rollup", "app", "kgas"],
      blurb: "The copyable application bench. A game on a based rollup. Secure starting set means: this path exists, it is public, and it can be attacked. You can build other apps.",
      git: [
        ["kaspanet/vprogs", "https://github.com/kaspanet/vprogs"],
        ["vprog-tictactoe", "https://github.com/biryukovmaxim/vprog-tictactoe"],
        ["vprogs workshop", "https://biryukovmaxim.github.io/vprogs-workshop/"],
      ],
    },
    {
      id: "rails",
      title: "Classroom rails (1984)",
      status: "Classroom",
      who: "This desk. Not Kaspa core.",
      keys: ["rail", "1984", "till", "shop", "invoice", "classroom", "square", "pocencept", "kusdt", "olaf"],
      blurb: "Four ways to pay on a Testnet-10 square. tKAS the coin, two KCC-20 tags, one private note. A test, not a product.",
      git: [
        ["Rails", "https://sixpack.wtf/rails-why.html"],
        ["1984 square", "https://sixpack.wtf/1984.html"],
        ["tn-master", "https://github.com/STP-KAS/tn-master"],
      ],
    },
    {
      id: "dex",
      title: "Classroom DEX",
      status: "Classroom",
      who: "This desk. Analog only.",
      keys: ["dex", "swap", "amm", "exchange", "shorless", "pool"],
      blurb: "A Testnet-10 swap analog on the square. It is a classroom path, not an exchange product.",
      git: [
        ["1984 square", "https://sixpack.wtf/1984.html"],
        ["1984 raw idea", "https://sixpack.wtf/rails.html"],
      ],
    },
    {
      id: "vault",
      title: "Vault lab",
      status: "Study",
      who: "This desk. Not a stablecoin.",
      keys: ["vault", "peg", "oracle", "study", "kvot"],
      blurb: "A public study of vault and vote shapes on Testnet 10. We are not claiming a stablecoin. There is no Kaspa Dollar mint on this network.",
      git: [["kas-vault-lab", "https://github.com/STP-KAS/kas-vault-lab"]],
    },
    {
      id: "ots",
      title: "Origin / OTS / PQ vault notes",
      status: "Research",
      who: "Core research plus this desk’s notes",
      keys: ["ots", "origin", "timestamp", "pq", "post-quantum", "winternitz", "vault recovery"],
      blurb: "Experimental native-KAS vault research using current covenants. Read the public repo. Do not treat a note as a release.",
      git: [
        ["michaelsutton/kaspa-ots-chain", "https://github.com/michaelsutton/kaspa-ots-chain"],
        ["STP-KAS/kaspa-ots-note", "https://github.com/STP-KAS/kaspa-ots-note"],
      ],
    },
    {
      id: "dollar",
      title: "Kaspa Dollar research",
      status: "Research",
      who: "Public roadmap, not this desk",
      keys: ["dollar", "stable", "ksd", "stablecoin", "issuer"],
      blurb: "Public research exists. This desk does not back Kaspa Dollar the product. There is no mint here. Do not fundraise from this page.",
      git: [["kaspa-master-file", "https://github.com/STP-KAS/kaspa-master-file"]],
    },
    {
      id: "si",
      title: "SI helpdesk",
      status: "Test",
      who: "This desk. Slow. Use your own model.",
      keys: ["si", "llm", "helpdesk", "chat", "model", "grok"],
      blurb: "A feed-trained Kaspa desk. It was a test. Prefer the prompt this page writes, in your own model.",
      git: [
        ["SI helpdesk", "https://sixpack.wtf/grok.html"],
        ["Grok.SPCXAI.KAS", "https://github.com/STP-KAS/Grok.SPCXAI.KAS"],
      ],
    },
    {
      id: "tools",
      title: "Testnet tools",
      status: "Live path",
      who: "You run them",
      keys: ["tool", "simulate", "github", "kgas", "manual", "faucet", "mine"],
      blurb: "Go to Testnet 10. Run a node. Mine your own tKAS. Read the GitHub manuals. Simulate before mainnet. Never a seed on this site.",
      git: [
        ["Faucet / mine prompt", "https://sixpack.wtf/faucet.html"],
        ["rusty-kaspa", "https://github.com/kaspanet/rusty-kaspa"],
        ["docs.kaspa.org", "https://docs.kaspa.org/"],
      ],
    },
  ];

  const hillsEl = document.getElementById("pl-hills");
  const empty = document.getElementById("pl-empty");
  const log = document.getElementById("pl-log");
  const thread = document.getElementById("pl-thread");
  const briefForm = document.getElementById("pl-brief");
  const chatForm = document.getElementById("pl-form");
  const box = document.getElementById("pl-q");
  const modal = document.getElementById("pl-modal");
  const history = [];
  let brief = null;

  HILLS.forEach(function (h) {
    const li = document.createElement("li");
    li.innerHTML =
      "<strong>" +
      h.title +
      "</strong><span>" +
      h.status +
      "</span><span>" +
      h.who +
      "</span><p>" +
      h.blurb +
      "</p>";
    hillsEl.append(li);
  });

  function words(s) {
    return String(s || "")
      .toLowerCase()
      .replace(/[^a-z0-9+]+/g, " ")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
  }
  function pick(text) {
    const blob = words(text).join(" ");
    const ranked = HILLS.map(function (h) {
      let n = 0;
      h.keys.forEach(function (k) {
        if (blob.indexOf(k) >= 0) n += k.indexOf(" ") >= 0 ? 3 : 2;
      });
      return { h: h, n: n };
    })
      .filter(function (row) { return row.n > 0; })
      .sort(function (a, b) { return b.n - a.n; });
    const chosen = [];
    ranked.forEach(function (row) {
      if (chosen.length < 4 && chosen.indexOf(row.h) < 0) chosen.push(row.h);
    });
    ["node", "tools"].forEach(function (id) {
      const h = HILLS.find(function (x) { return x.id === id; });
      if (chosen.indexOf(h) < 0) chosen.push(h);
    });
    return chosen;
  }
  function links(hills) {
    const seen = {};
    const out = [];
    hills.forEach(function (h) {
      (h.git || []).forEach(function (pair) {
        if (seen[pair[1]]) return;
        seen[pair[1]] = 1;
        out.push(pair);
      });
    });
    return out;
  }
  function promptFor(b, extra, hills) {
    const lines = [
      "You are helping a company pick Kaspa hills. This is not a sale. This is not Kaspa core speaking.",
      "Never ask for a seed. Stay on Testnet 10 until they have a node and a copyable bench.",
      "",
      "Company: " + (b.company || "(none)"),
      "Branch: " + (b.branch || "(none)"),
      "What they do: " + (b.does || "(none)"),
      "What they know about Kaspa: " + (b.know || "(none)"),
      "What they want: " + (b.want || "(none)"),
    ];
    if (extra && extra.length) {
      lines.push("", "Later notes:");
      extra.forEach(function (x) { lines.push("- " + x); });
    }
    lines.push("", "Matched hills:");
    hills.forEach(function (h) {
      lines.push("- " + h.title + " [" + h.status + "] " + h.blurb);
    });
    lines.push("", "Give: (1) a short plan on Testnet 10, (2) which git to open first, (3) what not to weld, (4) the next bench to copy. Prefer published benches: rusty-kaspa, vprog tic-tac-toe, classroom rails. DAGKnight is proposed. Kaspa Dollar is research; do not back a product.");
    return lines.join("\n");
  }
  function htmlAnswer(hills, prompt) {
    const git = links(hills)
      .map(function (p) {
        return "<li><a href=\"" + p[1] + "\" target=\"_blank\" rel=\"noopener noreferrer\">" + p[0] + "</a></li>";
      })
      .join("");
    const list = hills
      .map(function (h) {
        return "<li><strong>" + h.title + "</strong> — " + h.status + ". " + h.blurb + "</li>";
      })
      .join("");
    return (
      "<div class=\"pl-card\"><h3>Matched hills</h3><ul>" +
      list +
      "</ul><h3>Git to open</h3><ul>" +
      git +
      "</ul><p>Copy this into your own model. The SI helpdesk is a slow test. This page does not need it.</p><pre id=\"pl-prompt\">" +
      prompt.replace(/&/g, "&amp;").replace(/</g, "&lt;") +
      "</pre><p><button type=\"button\" class=\"pl-copy\" id=\"pl-copy\">Copy prompt</button></p></div>"
    );
  }
  function showLog() {
    empty.hidden = true;
    log.hidden = false;
  }
  function addUser(text) {
    showLog();
    const el = document.createElement("div");
    el.className = "gk-msg user";
    el.textContent = text;
    log.append(el);
    thread.scrollTop = thread.scrollHeight;
  }
  function addAssistant(html) {
    showLog();
    const wrap = document.createElement("div");
    wrap.className = "gk-msg assistant";
    const md = document.createElement("div");
    md.className = "gk-md";
    md.innerHTML = html;
    wrap.append(md);
    log.append(wrap);
    const copy = md.querySelector("#pl-copy");
    const pre = md.querySelector("#pl-prompt");
    if (copy && pre) {
      copy.addEventListener("click", function () {
        navigator.clipboard.writeText(pre.textContent || "").then(
          function () { copy.textContent = "Copied"; },
          function () { copy.textContent = "Select the prompt and copy"; }
        );
      });
    }
    thread.scrollTop = thread.scrollHeight;
  }
  function reply(extra) {
    const blob = [brief.company, brief.branch, brief.does, brief.know, brief.want].concat(history).concat(extra ? [extra] : []).join("\n");
    const hills = pick(blob);
    const prompt = promptFor(brief, history.concat(extra ? [extra] : []), hills);
    addAssistant(htmlAnswer(hills, prompt));
  }
  function resize() {
    box.style.height = "auto";
    box.style.height = Math.min(box.scrollHeight, 136) + "px";
  }

  briefForm.addEventListener("submit", function (e) {
    e.preventDefault();
    brief = {
      company: document.getElementById("pl-co").value.trim(),
      branch: document.getElementById("pl-br").value.trim(),
      does: document.getElementById("pl-do").value.trim(),
      know: document.getElementById("pl-know").value.trim(),
      want: document.getElementById("pl-want").value.trim(),
    };
    if (!brief.company && !brief.does && !brief.want) {
      document.getElementById("pl-want").focus();
      return;
    }
    history.length = 0;
    const said = [brief.company, brief.branch, brief.does, brief.know, brief.want].filter(Boolean).join(" · ");
    addUser(said);
    reply("");
  });
  chatForm.addEventListener("submit", function (e) {
    e.preventDefault();
    const t = box.value.trim();
    if (!t) return;
    if (!brief) {
      document.getElementById("pl-want").value = t;
      briefForm.requestSubmit();
      box.value = "";
      resize();
      return;
    }
    history.push(t);
    addUser(t);
    box.value = "";
    resize();
    reply(t);
  });
  box.addEventListener("input", resize);
  box.addEventListener("keydown", function (e) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      chatForm.requestSubmit();
    }
  });
  document.getElementById("pl-new").addEventListener("click", function () {
    brief = null;
    history.length = 0;
    log.replaceChildren();
    log.hidden = true;
    empty.hidden = false;
  });
  function setModal(on) {
    modal.hidden = !on;
  }
  document.getElementById("pl-about").addEventListener("click", function () { setModal(true); });
  document.getElementById("pl-modal-x").addEventListener("click", function () { setModal(false); });
  modal.addEventListener("click", function (e) {
    if (e.target === modal) setModal(false);
  });
})();
