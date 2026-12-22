(function () {
  const HILLS = [
    {
      id: "node",
      title: "kaspad / rusty-kaspa",
      status: "Live",
      who: "Kaspa core",
      keys: ["node", "kaspad", "rusty", "miner", "wallet", "sync", "rpc", "testnet", "mainnet", "infra"],
      lane: "onboard",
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
      lane: "onboard",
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
      status: "Draft",
      who: "Kaspa core — Michael Sutton, Yonatan Sompolinsky",
      keys: ["dagknight", "kip-2", "kip2", "confirmation", "latency", "sutton", "governance", "responsive", "urgent"],
      lane: "onboard",
      draft: true,
      blurb: "KIP-2. Still a draft. Not live. Urgent core work. A testnet is a target, not a date on this page.",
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
      lane: "onboard",
      blurb: "L1 lineage tools. A coin can prove where it came from without dragging the whole ancestor list. Tokens and locks sit on this.",
      git: [
        ["kaspanet/kips", "https://github.com/kaspanet/kips"],
        ["kaspanet/kccs", "https://github.com/kaspanet/kccs"],
      ],
    },
    {
      id: "vprogs",
      title: "vProgs · tic-tac-toe bench",
      status: "Draft bench",
      who: "Kaspa contributors (hmoog, Maxim)",
      keys: ["vprog", "vprogs", "tic", "tac", "toe", "tictactoe", "game", "guest", "based", "rollup", "app", "kgas"],
      lane: "onboard",
      draft: true,
      blurb: "Still a draft. The published application bench is tic-tac-toe. Copy that path. You can build other apps.",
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
      lane: "desk",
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
      lane: "desk",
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
      lane: "desk",
      keys: ["vault", "peg", "oracle", "study", "kvot"],
      blurb: "A public study of vault and vote shapes on Testnet 10. We are not claiming a stablecoin. There is no Kaspa Dollar mint on this network.",
      git: [["kas-vault-lab", "https://github.com/STP-KAS/kas-vault-lab"]],
    },
    {
      id: "ots",
      title: "Origin / OTS / PQ vault notes",
      status: "Research",
      who: "Core research plus this desk’s notes",
      lane: "desk",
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
      lane: "desk",
      draft: true,
      keys: ["dollar", "stable", "ksd", "stablecoin", "issuer"],
      blurb: "Public research exists. This desk does not back Kaspa Dollar the product. There is no mint here. Do not fundraise from this page.",
      git: [["kaspa-master-file", "https://github.com/STP-KAS/kaspa-master-file"]],
    },
    {
      id: "si",
      title: "SI helpdesk",
      status: "Test",
      who: "This desk. Slow. Use your own model.",
      lane: "desk",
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
      lane: "onboard",
      keys: ["tool", "simulate", "github", "kgas", "manual", "faucet", "mine"],
      blurb: "Go to Testnet 10. Run a node. Mine your own tKAS. Read the GitHub manuals. Simulate before mainnet. Never a seed on this site.",
      git: [
        ["Faucet / mine prompt", "https://sixpack.wtf/faucet.html"],
        ["rusty-kaspa", "https://github.com/kaspanet/rusty-kaspa"],
        ["docs.kaspa.org", "https://docs.kaspa.org/"],
      ],
    },
    {
      id: "odoo",
      title: "Odoo ERP study",
      status: "Study",
      who: "This desk. Not Odoo SA. Not Kaspa core.",
      lane: "desk",
      keys: ["odoo", "erp", "accounting", "payment provider", "subsidiary", "journal", "invoice"],
      blurb: "A sourced gap study of Kaspa next to Odoo community 19.0. No Kaspa module in that tree. A reading, not a product.",
      git: [["STP-KAS/kaspa-odoo", "https://github.com/STP-KAS/kaspa-odoo"]],
    },
    {
      id: "powrail",
      title: "PoW rails · SpaceX / Tesla reading",
      status: "Study",
      who: "This desk. Not those companies.",
      lane: "desk",
      keys: ["pow rail", "pow-rail", "tesla", "spacex", "starlink", "starship", "umbrella", "watts", "seal", "optimus", "boring", "elon"],
      blurb: "A reading of programmable proof of work next to public SpaceX and Tesla engineering. It does not claim those companies use Kaspa.",
      git: [["STP-KAS/pow-rail", "https://github.com/STP-KAS/pow-rail"]],
    },
  ];

  const DISCORD = "https://discord.gg/kaspa";
  const HELP = "https://sixpack.wtf/help.html";
  const EXAMPLE = {
    company: "Independent reading, not those companies",
    branch: "Odoo community ERP; SpaceX, Tesla, and the companies around them",
    does: "Invoices, lots, and journals sit in Odoo. The question is whether a public proof-of-work clock can sit next to those factories as a seal, not as a product those firms already run.",
    know: "GHOSTDAG is live. DAGKnight is proposed. Odoo 19.0 has no Kaspa payment module. The PoW rails repo is a reading, not a trial at those companies.",
    want: "A Testnet-10 path, the two study GitHubs, a prompt for our own model, and a plain-text pack with Discord if we need a human.",
  };

  const hillsOnboard = document.getElementById("pl-hills-onboard");
  const hillsDesk = document.getElementById("pl-hills-desk");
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
    (h.lane === "onboard" ? hillsOnboard : hillsDesk).append(li);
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
      "This page is a raw idea on sixpack.wtf. It is not a benchmark. It does not work. Do not take it seriously.",
      "The right place for this kind of path is kaspa.org, the main Kaspa website, if there is consensus. This site is not that place.",
      "Nothing is for sale. This is not Kaspa core speaking.",
      "If you still sketch: onboard rails come from Kaspa core and contributors. Label drafts as drafts. Tic-tac-toe is a published vprog path, not a reason to use this page.",
      "Never ask for a seed.",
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
    lines.push("", "If you sketch anyway: (1) Testnet 10, (2) which git to open first, (3) what not to weld. Prefer rusty-kaspa, GHOSTDAG, covenants, and the tic-tac-toe vprog path. DAGKnight is still a draft. Classroom 1984 is this desk, not core. Kaspa Dollar is research; do not back a product. Repeat that this page is not a benchmark and should not be used.");
    return lines.join("\n");
  }
  function packFor(b, extra, hills) {
    const git = links(hills);
    const lines = [
      "PLAY PACK",
      "Raw idea. Nothing concrete. Not a benchmark. Don't use it. It does not work.",
      "If you landed here by accident, leave. Do not take this seriously.",
      "The right place is kaspa.org, the main Kaspa website, if there is consensus. sixpack.wtf is not that place.",
      "Nothing is for sale. Never a seed.",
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
    lines.push("", "Links:");
    const always = [
      ["Play", "https://sixpack.wtf/play.html"],
      ["Odoo study", "https://github.com/STP-KAS/kaspa-odoo"],
      ["PoW rails (SpaceX / Tesla reading)", "https://github.com/STP-KAS/pow-rail"],
      ["Worked Play example", "https://github.com/STP-KAS/play-odoo-pow-rail"],
      ["rusty-kaspa", "https://github.com/kaspanet/rusty-kaspa"],
      ["docs.kaspa.org", "https://docs.kaspa.org/"],
      ["kaspa.org", "https://kaspa.org"],
      ["kaspaexplained.com", "https://kaspaexplained.com/"],
      ["Kaspa Discord", DISCORD],
      ["Help on this site", HELP],
    ];
    const seen = {};
    git.concat(always).forEach(function (p) {
      if (seen[p[1]]) return;
      seen[p[1]] = 1;
      lines.push("- " + p[0] + "  " + p[1]);
    });
    lines.push("");
    lines.push("If you need a human, go to Kaspa Discord.");
    lines.push("Join: " + DISCORD);
    lines.push("Then browse the room (wallets, development, covenants, research, mining, merchants).");
    lines.push("Site help: " + HELP);
    lines.push("Do not paste a seed. Do not ask for a price.");
    lines.push("");
    lines.push("Test on Testnet 10. Run a node. Simulate. This desk does not back Kaspa Dollar.");
    lines.push("The Odoo and PoW rails pages are studies. They do not claim Odoo SA, SpaceX, or Tesla use Kaspa.");
    lines.push("");
    lines.push("Experimental. Intentions are good; thought process is questionable. Sorry for the time.");
    return lines.join("\n");
  }
  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
  }
  function htmlAnswer(hills, prompt, pack) {
    function items(list) {
      return list
        .map(function (h) {
          return "<li><strong>" + h.title + "</strong> — " + h.status + ". " + h.blurb + "</li>";
        })
        .join("");
    }
    const git = links(hills)
      .map(function (p) {
        return "<li><a href=\"" + p[1] + "\" target=\"_blank\" rel=\"noopener noreferrer\">" + p[0] + "</a></li>";
      })
      .join("");
    const onboard = hills.filter(function (h) { return h.lane === "onboard"; });
    const desk = hills.filter(function (h) { return h.lane !== "onboard"; });
    const drafts = onboard.filter(function (h) { return h.draft; });
    const hasToe = hills.some(function (h) { return h.id === "vprogs"; });
    let body =
      "<div class=\"pl-card\"><p>Don't use this. Raw idea. Nothing concrete. Not a benchmark. It does not work. The right place would be <a href=\"https://kaspa.org\">kaspa.org</a>, the main Kaspa website. This site is not that place. Do not take it seriously. Nothing is for sale.</p>";
    if (hasToe) {
      body += "<p>Tic-tac-toe is a published vprog path. That does not make this page a benchmark.</p>";
    }
    if (onboard.length) {
      body += "<h3>Sketch notes (not a benchmark)</h3><ul>" + items(onboard) + "</ul>";
    }
    if (drafts.length) {
      body += "<p>Still draft: " + drafts.map(function (h) { return h.title; }).join("; ") + ".</p>";
    }
    if (desk.length) {
      body += "<h3>This desk</h3><ul>" + items(desk) + "</ul>";
    }
    body +=
      "<h3>Git to open</h3><ul>" +
      git +
      "</ul><p>Copy the prompt into your own model. The SI helpdesk is a slow test. This page does not need it.</p><pre class=\"pl-prompt\">" +
      esc(prompt) +
      "</pre><p class=\"pl-actions\"><button type=\"button\" class=\"pl-copy\" data-copy=\"prompt\">Copy prompt</button></p>" +
      "<h3>Plain-text pack</h3><p>When the steps are enough, copy this. It is the brief, the rails, the git, and Kaspa Discord if you need a human.</p><pre class=\"pl-pack\">" +
      esc(pack) +
      "</pre><p class=\"pl-actions\"><button type=\"button\" class=\"pl-copy\" data-copy=\"pack\">Copy pack</button></p>" +
      "<p>Need a human? <a href=\"" + DISCORD + "\" target=\"_blank\" rel=\"noopener noreferrer\">Kaspa Discord</a> · <a href=\"" + HELP + "\">Help</a>. Never a seed.</p></div>";
    return body;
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
    md.querySelectorAll(".pl-copy").forEach(function (btn) {
      btn.addEventListener("click", function () {
        const kind = btn.getAttribute("data-copy");
        const pre = md.querySelector(kind === "pack" ? ".pl-pack" : ".pl-prompt");
        navigator.clipboard.writeText((pre && pre.textContent) || "").then(
          function () { btn.textContent = "Copied"; },
          function () { btn.textContent = "Select the text and copy"; }
        );
      });
    });
    thread.scrollTop = thread.scrollHeight;
  }
  function reply(extra) {
    const notes = history.concat(extra ? [extra] : []);
    const blob = [brief.company, brief.branch, brief.does, brief.know, brief.want].concat(notes).join("\n");
    const hills = pick(blob);
    const prompt = promptFor(brief, notes, hills);
    const pack = packFor(brief, notes, hills);
    addAssistant(htmlAnswer(hills, prompt, pack));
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
  document.getElementById("pl-example").addEventListener("click", function () {
    document.getElementById("pl-co").value = EXAMPLE.company;
    document.getElementById("pl-br").value = EXAMPLE.branch;
    document.getElementById("pl-do").value = EXAMPLE.does;
    document.getElementById("pl-know").value = EXAMPLE.know;
    document.getElementById("pl-want").value = EXAMPLE.want;
    document.getElementById("pl-want").focus();
  });
  document.getElementById("pl-pack").addEventListener("click", function () {
    if (!brief) {
      document.getElementById("pl-example").click();
      return;
    }
    const notes = history.slice();
    const blob = [brief.company, brief.branch, brief.does, brief.know, brief.want].concat(notes).join("\n");
    const hills = pick(blob);
    addUser("Give me the pack.");
    addAssistant(htmlAnswer(hills, promptFor(brief, notes, hills), packFor(brief, notes, hills)));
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
