(function () {
  const file = (location.pathname.split("/").pop() || "index.html").toLowerCase();
  const items = [
    { href: "./", files: ["", "index.html"], label: "Home" },
    { href: "rails-why.html", files: ["rails-why.html"], label: "Rails" },
    { href: "drafts.html", files: ["drafts.html"], label: "Drafts" },
    { href: "farce.html", files: ["farce.html"], label: "Farce" },
    { href: "eulogy.html", files: ["eulogy.html"], label: "Eulogy" },
    { href: "random.html", files: ["random.html"], label: "Random" },
    { href: "aigen.html", files: ["aigen.html"], label: "SI gen" },
    { href: "tn14-stream.html", files: ["tn14-stream.html"], label: "TN14 Stream" },
    { href: "rails.html", files: ["rails.html"], label: "1984 raw idea" },
    { href: "1984.html", files: ["1984.html", "kworld.html"], label: "1984" },
    { href: "grok.html", files: ["grok.html"], label: "SI helpdesk" },
    { href: "play.html", files: ["play.html"], label: "Plug and play" },
    { href: "pool-share.html", files: ["pool-share.html"], label: "Pool share" },
    { href: "help.html", files: ["help.html"], label: "Help" },
    { href: "disclaimer.html", files: ["disclaimer.html"], label: "Disclaimer", mobile: true },
  ];
  function paint() {
    const hash = (location.hash || "").toLowerCase();
    const hashed = items.some((item) => item.hash && item.hash === hash && item.files.includes(file));
    for (const nav of document.querySelectorAll("[data-site-nav]")) {
      nav.classList.add("tabs");
      nav.setAttribute("aria-label", "Site");
      nav.replaceChildren();
      for (const item of items) {
        const a = document.createElement("a");
        a.href = item.href;
        a.textContent = item.label;
        const on = item.hash
          ? item.hash === hash && item.files.includes(file)
          : item.files.includes(file) && !hashed;
        if (on) a.className = "on";
        if (item.mobile) a.classList.add("disc-tab");
        nav.append(a);
      }
    }
  }
  paint();
  window.addEventListener("hashchange", paint);

  const src = document.currentScript && document.currentScript.src;
  const root = src ? src.replace(/nav\.js(\?.*)?$/, "") : "";
  function load(path) {
    if (document.querySelector('script[src^="' + path.split("?")[0] + '"]')) return;
    const s = document.createElement("script");
    s.src = path;
    s.async = false;
    document.head.appendChild(s);
  }
  if (root) {
    if (file === "help.html") load(root + "sources.js?v=43");
    if (file !== "random.html" && file !== "grok.html" && file !== "aigen.html" && file !== "1984.html" && file !== "kworld.html" && file !== "revisited.html" && file !== "play.html" && file !== "tn14-stream.html") load(root + "intro.js?v=23");
  }

  if (!document.getElementById("disc")) {
    const note = document.createElement("div");
    note.className = "disc-note";
    note.innerHTML = '<button type="button" id="disc" aria-expanded="false" aria-controls="disc-line">Disclaimer</button><div id="disc-line" class="disc-copy" hidden><p>Programmable high frequency proof of work. Publicly available. Use at will.</p><p>Monthly subscription cost, zero. Purchase license cost, zero.</p><p>There is one cost. When you use Kaspa for your own benefit, each transaction pays a fee, and that fee is low. Running a node is not expensive. The rails are there. The cost depends on what you do on Kaspa.</p><p>The question is whether this is less expensive, and more secure, than what you use now.</p><p>A business, a branch, an industry, a company... these are examples. Not the whole of it. Not the only reason to come here. It is broader than this, and it is not defined.</p><p>What Kaspa will actually be used for is still to be established. A fugazi, in the good way.</p><p>In the future. When all else is benchmarked, or more... By core. By life. Or by a minute.</p></div>';
    document.body.appendChild(note);
    const btn = document.getElementById("disc");
    const line = document.getElementById("disc-line");
    function shut(panel, button) {
      if (!panel || !button) return;
      panel.hidden = true;
      button.setAttribute("aria-expanded", "false");
    }
    btn.addEventListener("click", function () {
      const open = line.hidden;
      if (open) shut(document.getElementById("disc-line-2"), document.getElementById("disc2"));
      line.hidden = !open;
      btn.setAttribute("aria-expanded", open ? "true" : "false");
    });
    if (file !== "1984.html" && file !== "kworld.html") {
      const note2 = document.createElement("div");
      note2.className = "disc-note disc-note-2";
      note2.innerHTML = '<div id="disc-line-2" class="disc-copy" hidden><p>The desk operator\'s baseline operating style ("Storm") includes impulsive pivots, radical ideas, and unconventional or questionable lines of reasoning. Treat this as a fixed operational input rather than something the operator needs to filter or conform away.</p></div><button type="button" id="disc2" aria-expanded="false" aria-controls="disc-line-2">Disclaimer 2</button>';
      document.body.appendChild(note2);
      const btn2 = document.getElementById("disc2");
      const line2 = document.getElementById("disc-line-2");
      btn2.addEventListener("click", function () {
        const open = line2.hidden;
        if (open) shut(line, btn);
        line2.hidden = !open;
        btn2.setAttribute("aria-expanded", open ? "true" : "false");
      });
    }
  }
  if (file !== "1984.html" && file !== "kworld.html" && file !== "grok.html" && !document.querySelector(".site-foot")) {
    const foot = document.createElement("footer");
    foot.className = "site-foot";
    foot.innerHTML = '<a href="https://github.com/STP-KAS">GitHub · STP-KAS</a><a href="https://x.com/StppStp">X · @StppStp</a>';
    document.body.appendChild(foot);
  }
})();
