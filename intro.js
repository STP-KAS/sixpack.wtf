(function () {
  const file = (location.pathname.split("/").pop() || "index.html").toLowerCase();
  if (file === "random.html" || file === "tn14-stream.html") {
    document.documentElement.classList.add("intro-done");
    return;
  }

  const KEY = "sixpack-intro";
  try {
    if (sessionStorage.getItem(KEY) === "1") document.documentElement.classList.add("intro-done");
  } catch (_) {}

  if (document.documentElement.classList.contains("intro-done")) return;

  let overlay = document.getElementById("intro");
  if (!overlay) {
    overlay = document.createElement("div");
    overlay.id = "intro";
    overlay.className = "intro";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-labelledby", "intro-title");
    overlay.innerHTML =
      '<div class="intro-card">' +
      '<p id="intro-title" class="intro-title">Kaspa already had its north star. Kaspa Dollar is a draft. The draft is Kaspa\'s holy grail, a decentralized stable on proof of work. No freeze.</p>' +
      '<video class="intro-video" controls playsinline webkit-playsinline preload="none"></video>' +
      '<div class="intro-copy">' +
      "<p>-Bitcoin started as proof of work: scarce money, and ownership that does not depend on who already holds the coins.</p>" +
      "<p>-Proof of stake replaced that work with capital. That is a different system.</p>" +
      "<p>-Kaspa kept Bitcoin’s proof of work and made it programmable high-frequency proof of work.</p>" +
      "<p>Michael Sutton said programmable high-frequency proof of work. Only that phrase is his. It is not from this desk. <a href=\"https://x.com/michaelsuttonil/status/2108234606738604166\">https://x.com/michaelsuttonil/status/2108234606738604166</a></p>" +
      "</div>" +
      '<button type="button" class="intro-proceed">Proceed</button>' +
      "</div>";
    document.body.insertBefore(overlay, document.body.firstChild);
  }

  const video = overlay.querySelector("video");
  const proceed = overlay.querySelector(".intro-proceed");
  const film = "kaspa-explained.mp4?v=2";
  if (video) {
    if (!video.poster) video.poster = "kaspa-explained.jpg?v=2";
    video.preload = "auto";
    video.muted = false;
    video.volume = 1;
    if ((video.getAttribute("src") || "").indexOf(film) === -1) {
      const start = function () {
        const pending = video.play();
        if (pending && pending.catch) pending.catch(function () {});
      };
      video.addEventListener("canplay", start, { once: true });
      video.src = film;
      start();
    }
  }

  function stopVideo() {
    if (!video) return;
    video.pause();
    while (video.firstChild) video.removeChild(video.firstChild);
    video.removeAttribute("src");
    video.load();
  }

  function close() {
    try {
      sessionStorage.setItem(KEY, "1");
    } catch (_) {}
    document.documentElement.classList.add("intro-done");
    overlay.hidden = true;
    overlay.setAttribute("aria-hidden", "true");
    document.body.classList.remove("intro-open");
    stopVideo();
    document.removeEventListener("keydown", onKey);
  }

  function onKey(e) {
    if (e.key === "Escape") close();
  }

  document.body.classList.add("intro-open");
  overlay.addEventListener("click", function (e) {
    if (e.target === overlay) close();
  });
  if (proceed) proceed.addEventListener("click", close);
  document.addEventListener("keydown", onKey);
})();
