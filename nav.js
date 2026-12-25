(function () {
  const file = (location.pathname.split("/").pop() || "index.html").toLowerCase();
  const items = [
    { href: "./", files: ["", "index.html"], label: "Home" },
    { href: "rails-why.html", files: ["rails-why.html"], label: "Rails" },
    { href: "farce.html", files: ["farce.html"], label: "Farce" },
    { href: "eulogy.html", files: ["eulogy.html"], label: "Eulogy" },
    { href: "random.html", files: ["random.html"], label: "Random" },
    { href: "aigen.html", files: ["aigen.html"], label: "SI gen" },
    { href: "faucet.html", files: ["faucet.html"], label: "Faucet" },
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
    if (file === "help.html") load(root + "sources.js?v=42");
    if (file !== "faucet.html" && file !== "random.html" && file !== "grok.html" && file !== "aigen.html" && file !== "1984.html" && file !== "kworld.html" && file !== "revisited.html" && file !== "play.html" && file !== "tn14-stream.html") load(root + "intro.js?v=21");
  }

  if (!document.getElementById("disc")) {
    const note = document.createElement("div");
    note.className = "disc-note";
    note.innerHTML = '<button type="button" id="disc" aria-expanded="false" aria-controls="disc-line">Disclaimer</button><p id="disc-line" hidden>Programmable high frequency proof of work. Publicly available. Use at will. Monthly subscription cost, zero. Purchase license cost, zero. Other possible costs or charges: also zero.</p>';
    document.body.appendChild(note);
    const btn = document.getElementById("disc");
    const line = document.getElementById("disc-line");
    btn.addEventListener("click", function () {
      const open = line.hidden;
      line.hidden = !open;
      btn.setAttribute("aria-expanded", open ? "true" : "false");
    });
  }
})();
