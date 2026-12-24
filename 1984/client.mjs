import { browserMarker, clearGuest, readIdentity, writeIdentity } from "./identity.mjs";
import { BENCH, REPOS } from "./links.mjs?v=8";
import {
  GUEST_DISCLAIMER,
  RESERVE,
  assertNotMainnetNetwork,
  assertTestnet,
  normalizeKasName,
  centsForSompi,
  formatCents,
  formatTkas,
  lockShare,
  parseDollars,
  parseTkas,
  sompiForCents,
} from "./money.mjs?v=3";
import { pageFeeRate, PAGE_PRIORITY_SOMPI } from "../faucet/fee-rate.mjs";
import { buyAskLine, lockSigner, payKind, redeemAskLine, settleLine, shopBanner, swapAskLine, tn10TxUrl, txidFromWallet } from "./kas-spend.mjs?v=7";
import { RAIL_NAMES, RAILS_NOTE, SWAP_PAY, payRail, railBarHtml, railLegendHtml, shortRail, swapNeed } from "./rails-note.mjs?v=20";
import { SHORLESS_NOTE, shorlessGateHtml, shorlessPay } from "./shorless-note.mjs?v=3";
import { AMM_PAIR, describeSwap, shorlessQuoteForConvert, sideOf, sideName } from "./dex-pool.mjs?v=4";
import { OLAF_NOTE, OLAF_PAY_LINE } from "./olaf-note.mjs?v=5";
import {
  createDepositNote,
  createIdentity,
  ownerTagOf,
  planOlafSend,
  planOlafSpend,
  receiveCodeOf,
  scanNotes,
} from "./olaf-pool.mjs?v=1";
import { REELS, REEL_CAPTION, reelShuffle, reelStep } from "./reels.mjs?v=11";
import { ABYSS_HANG, DRIVE_MS, ENTRY_HINT, FLIGHT_CLIMB, FLIGHT_LIFTOFF, FLIGHT_NOTE, FLIGHT_RELEASE, PAD_LEFT, PAD_LEFT_SECONDS, PAD_RIGHT, PAD_RIGHT_SECONDS, WALK_MS, countdownMs, cruiseLine, cruiseOfferEnd, cruiseProgress, earthJoke, escapeRoom, filmLaunchFill, flightBeat, flightClock, flightLine, flightOfferEnd, flightProgress, flightVoice, mountWorld, roomUse, seat, spaceJoke } from "./view3d.mjs?v=88";
import { HUNTS, LOT_LINE, ROADSTER_PARK, SHOPS, counterFace, destinationFor, driveTile, findPath, huntById, nearShop, shopVisit, standTile, tripBySku, walkable, world } from "./world.mjs?v=10";
import { PAPERS, PAPER_NOTE } from "./paper.mjs?v=3";
const TUNNEL = "https://consultation-focus-hollow-issn.trycloudflare.com";
const PAGE_LIFE = String(Date.now()) + "-" + Math.random().toString(16).slice(2);
const map = world();
const view = document.getElementById("view");
const mini = document.getElementById("mini");
const mctx = mini ? mini.getContext("2d") : null;
const side = document.getElementById("side");
const bar = document.getElementById("bar");
const you = document.getElementById("you");
const panel = document.getElementById("panel");
const chat = document.getElementById("chat");

const state = {
  player: { x: map.spawn.x, y: map.spawn.y },
  path: [],
  facing: { x: 0, y: -1 },
  stepAt: 0,
  mode: "world",
  home: null,
  account: null,
  kasSompi: null,
  oracle: null,
  oracleError: "",
  olafCents: 0n,
  olafNotes: [],
  olafCode: "",
  olafClaiming: false,
  reserve: RESERVE,
  id: loadId(),
  arrived: null,
  bankRail: "kas",
  bankClerk: "",
  shopRail: "poc",
  bankShutter: 0,
  bankFlight: null,
  boothHits: [],
  lapUntil: 0,
  aboard: false,
  inside: false,
  venue: "",
  seated: false,
  huntSpoke: false,
  huntRails: {},
  huntNeeds: {},
  huntBook: null,
  huntFor: "",
  flightStart: 0,
  launchHold: false,
  liftoffWall: null,
  padPhase: "",
  preRoll: false,
  hotOn: false,
  releaseFilmOn: false,
  flightDark: false,
  flightEndedAt: 0,
  flightBackShown: false,
  flightBeat: "",
  cruiseStart: 0,
  cruiseSku: "",
  cruiseFrom: 0,
  jokeSent: -1,
  destOpen: false,
  watching: false,
  showPaid: false,
  ticketAsk: false,
  reelAt: 0,
  snacksOpen: null,
  domainOpen: false,
  streamPick: "",
  streamShare: false,
  streamBook: null,
  streamSeq: 0,
  streamQuotes: null,
};

const SIM_LINE = "You are back on the square, in the roadster. You returned to a simulation of a simulation of a simulation, 255524 deep.";

const PRIVACY =
  "A .kas name that contains your name, your X handle, or anything that points at you ties this public spending to you. Pay at a shop and that payment sits on Testnet-10 next to the name. This desk prefers a plain kaspatest address, or a .kas name that does not identify you. To register a name for another address, use the KNS app. This page inscribes the funded test wallet on this tab.";

let guestBusy = false;

function boxes() {
  return { local: localStorage, session: sessionStorage };
}

function loadId() {
  try {
    return readIdentity(boxes());
  } catch (_) {}
  return { address: "", label: "", kind: "" };
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
}

function say(text, bad, kind) {
  const line = document.createElement("p");
  line.textContent = text;
  if (bad) line.className = "bad";
  else if (kind) line.className = kind;
  chat.append(line);
  while (chat.children.length > 40) chat.removeChild(chat.firstChild);
  chat.scrollTop = chat.scrollHeight;
}

function launchSound() {
  const audio = document.getElementById("launch-sound");
  state.liftoffWall = null;
  if (!audio) {
    state.launchHold = false;
    return;
  }
  claimMedia(audio);
  audio.muted = false;
  audio.volume = 0.9;
  state.launchHold = true;
  try { audio.currentTime = 0; } catch (err) { /* the file may still be opening */ }
  const clearHold = () => { state.launchHold = false; };
  const pending = audio.play();
  if (pending && pending.then) pending.then(clearHold).catch(clearHold);
  else clearHold();
}

/** The countdown follows launch.mp3. After liftoff the wall clock carries the shortened flight. */
function flightElapsed(now) {
  const wall = state.flightStart ? Math.max(0, now - state.flightStart) : 0;
  const audio = document.getElementById("launch-sound");
  const heard = audio && Number.isFinite(audio.currentTime) ? audio.currentTime * 1000 : 0;
  const step = countdownMs(wall, heard, {
    playing: !!(audio && !audio.paused && !audio.ended),
    ended: !!(audio && audio.ended),
    hold: state.launchHold,
    anchored: state.liftoffWall,
  });
  if (step.anchor != null) state.liftoffWall = step.anchor;
  return step.ms;
}

function stopLaunchSound() {
  const audio = document.getElementById("launch-sound");
  if (!audio) return;
  audio.pause();
  try { audio.currentTime = 0; } catch (err) { /* already stopped */ }
}

function commsSound() {
  const audio = document.getElementById("comms-sound");
  if (!audio || state.commsPlayed) return;
  state.commsPlayed = true;
  claimMedia(audio);
  audio.muted = false;
  const launch = document.getElementById("launch-sound");
  if (launch) launch.volume = 0.2;
  audio.volume = 0.9;
  try { audio.currentTime = 0; } catch (err) { /* the file may still be opening */ }
  const pending = audio.play();
  if (pending && pending.catch) pending.catch(() => {});
}

function stopCommsSound() {
  const audio = document.getElementById("comms-sound");
  if (!audio) return;
  audio.pause();
  try { audio.currentTime = 0; } catch (err) { /* already stopped */ }
}

function stopReleaseSound() {
  const audio = document.getElementById("release-sound");
  if (!audio) return;
  audio.pause();
  try { audio.currentTime = 0; } catch (err) { /* already stopped */ }
}

function armMedia(el) {
  if (!el) return;
  const stamp = {};
  el._arm = stamp;
  // A phone allows a later play() only after this tap already started the clip with sound.
  el.muted = false;
  if (typeof el.playsInline === "boolean") {
    el.playsInline = true;
    el.setAttribute("playsinline", "");
    el.setAttribute("webkit-playsinline", "");
  }
  if (el.tagName === "VIDEO") {
    el.hidden = false;
    el.style.cssText = "position:fixed;left:0;top:0;width:320px;height:180px;transform:translateX(-120vw);opacity:1;pointer-events:none";
  }
  const finish = () => {
    if (el._arm !== stamp) return;
    el._arm = null;
    try { el.pause(); } catch (err) { /* already quiet */ }
    try { el.currentTime = 0; } catch (err) { /* the file may still be opening */ }
  };
  const pending = el.play();
  if (pending && pending.then) pending.then(finish).catch(() => { if (el._arm === stamp) el._arm = null; });
  else finish();
}

function claimMedia(el) {
  if (el) el._arm = null;
}

function flightFilm(id) {
  return document.getElementById(id);
}

function hideFlightFilm(el) {
  if (!el) return;
  el.hidden = true;
  try { el.pause(); } catch (err) { /* already quiet */ }
}

function stopFlightFilms() {
  hideFlightFilm(flightFilm("hotstage-film"));
  hideFlightFilm(flightFilm("release-film"));
  state.hotOn = false;
  state.releaseFilmOn = false;
}

function playFlightFilm(el) {
  if (!el) return;
  claimMedia(el);
  el.hidden = false;
  el.muted = false;
  el.volume = 0.9;
  el.style.cssText = "position:fixed;left:0;top:0;width:320px;height:180px;transform:translateX(-120vw);opacity:1;pointer-events:none";
  const pending = el.play();
  if (pending && pending.catch) pending.catch(() => {});
}

function phoneLayout() {
  return window.matchMedia("(max-width: 980px)").matches;
}

/** On a phone the flight card keeps the Earth lines and the abyss lines. */
function jokeForScreen(text, sku) {
  if (!text) return "";
  if (!phoneLayout()) return text;
  if (sku !== "abyss" && sku !== "earth") return "";
  return text;
}

function quietLaunchVoice() {
  const launch = document.getElementById("launch-sound");
  const comms = document.getElementById("comms-sound");
  const heard = launch && Number.isFinite(launch.currentTime) ? launch.currentTime * 1000 : 0;
  const countdownOver = state.liftoffWall != null || heard >= FLIGHT_LIFTOFF || !!(launch && launch.ended) || heard === 0;
  if (!countdownOver) return;
  if (launch && !launch.paused) launch.pause();
  if (comms) {
    if (!comms.paused) comms.pause();
    comms.volume = 0;
  }
}

/** Background communications play on the launch only. Space, the split, the coast, and the release stay quiet. */
function syncFlightFilms(ms) {
  const voice = flightVoice(ms);
  if (voice === "launch" && flightBeat(ms) === "liftoff") commsSound();
  else if (ms >= FLIGHT_CLIMB) {
    quietLaunchVoice();
    stopCommsSound();
  }
  const hot = flightFilm("hotstage-film");
  if (state.hotOn || (hot && !hot.paused)) {
    state.hotOn = false;
    hideFlightFilm(hot);
  }
  if (ms >= FLIGHT_RELEASE) hideFlightFilm(flightFilm("release-film"));
}

function padSlots() {
  const slots = worldView.padVideos && worldView.padVideos();
  return Array.isArray(slots) ? slots.filter(Boolean) : [];
}

function padPath(el) {
  const raw = String((el && (el.currentSrc || el.src)) || "");
  for (const mark of ["1984/", "random/"]) {
    const at = raw.lastIndexOf(mark);
    if (at >= 0) return raw.slice(at);
  }
  return raw;
}

function bindPad(el) {
  if (!el || el.dataset.padBound) return;
  el.dataset.padBound = "1";
  el.addEventListener("ended", () => onPadEnded(el));
  el.addEventListener("error", () => onPadEnded(el));
}

function cuePad(el, src) {
  if (!el || !src) return;
  bindPad(el);
  el.muted = false;
  el.volume = 0.85;
  el.loop = false;
  const shown = padPath(el);
  if (shown !== src) el.src = src;
  try { el.currentTime = 0; } catch (err) { /* the file may still be opening */ }
}

function onPadEnded(el) {
  const slots = padSlots();
  if (!state.preRoll || state.flightStart) return;
  if (el === slots[0] && state.padPhase === "left") startRightFilm();
  else if (el === slots[1] && state.padPhase === "right") beginCountdown();
}

function startLeftFilm() {
  const slots = padSlots();
  state.padOn = true;
  state.padPhase = "left";
  if (worldView.showPadFilms) worldView.showPadFilms();
  if (slots.length < 1) {
    beginCountdown();
    return;
  }
  cuePad(slots[0], PAD_LEFT);
  if (slots[1]) {
    cuePad(slots[1], PAD_RIGHT);
    armMedia(slots[1]);
  }
  claimMedia(slots[0]);
  slots[0].muted = false;
  slots[0].volume = 0.85;
  const pending = slots[0].play();
  if (pending && pending.catch) pending.catch(() => startRightFilm());
}

function startRightFilm() {
  if (state.flightStart || !state.preRoll || state.padPhase === "right") return;
  const slots = padSlots();
  state.padPhase = "right";
  if (slots.length < 2) {
    beginCountdown();
    return;
  }
  claimMedia(slots[1]);
  cuePad(slots[1], PAD_RIGHT);
  const pending = slots[1].play();
  if (pending && pending.catch) pending.catch(() => beginCountdown());
  const line = document.getElementById("flight-line");
  if (line) line.textContent = "Two short films, then the launch. Film on the right.";
}

function beginCountdown() {
  if (state.flightStart || !state.preRoll) return;
  state.preRoll = false;
  state.padPhase = "";
  state.flightStart = performance.now();
  stopPadFilms();
  state.padOn = false;
  launchSound();
  const barLabel = document.getElementById("flight-bar-label");
  const bar = document.getElementById("flight-bar");
  if (barLabel) {
    barLabel.hidden = false;
    barLabel.textContent = "Time before launch";
  }
  if (bar) bar.hidden = false;
  const clock = document.getElementById("flight-clock");
  if (clock) {
    clock.hidden = false;
    clock.textContent = flightClock(0);
  }
}

function stopPadFilms() {
  if (!state.padOn) return;
  state.padOn = false;
  if (worldView.dropPadFilms) worldView.dropPadFilms();
  for (const el of padSlots()) {
    try { el.pause(); } catch (err) { /* already quiet */ }
  }
}

let simTimer = 0;
function showSimBig() {
  const el = document.getElementById("sim-big");
  if (!el) return;
  el.hidden = false;
  el.textContent = SIM_LINE;
  window.clearTimeout(simTimer);
  simTimer = window.setTimeout(() => { el.hidden = true; }, 14000);
}

function bases() {
  const list = [];
  if (location.origin && location.origin !== "null") list.push(location.origin);
  if (window.TOWN_API) list.push(window.TOWN_API);
  if (window.FAUCET_API) list.push(window.FAUCET_API);
  list.push(TUNNEL);
  list.push("http://127.0.0.1:4020");
  return [...new Set(list.map((item) => String(item).replace(/\/$/, "")))];
}

function ledgerHeaders(extra) {
  return Object.assign({ accept: "application/json", "Bypass-Tunnel-Reminder": "true" }, extra || {});
}

async function api(path, options) {
  let last = "The village ledger is offline. Walking still works.";
  for (const base of bases()) {
    try {
      const res = await fetch(base + path, {
        method: options && options.method ? options.method : "GET",
        headers: ledgerHeaders({ "content-type": "application/json" }),
        body: options && options.body ? options.body : undefined,
        signal: AbortSignal.timeout(options && options.timeout ? options.timeout : 45000),
      });
      const text = await res.text();
      if (!text || text[0] === "<" || res.status === 404 || res.status === 405) continue;
      const body = JSON.parse(text);
      body.status = res.status;
      return body;
    } catch (err) {
      last = err.message || last;
    }
  }
  return { ok: false, error: last };
}

function short(address) {
  if (!address) return "not chosen";
  if (address.length < 24) return address;
  return address.slice(0, 14) + "…" + address.slice(-6);
}

function clientNames(account) {
  const out = [];
  const seen = new Set();
  const push = (value) => {
    const text = String(value || "").trim().toLowerCase().replace(/\.kas$/, "");
    if (!text || seen.has(text)) return;
    seen.add(text);
    out.push(text);
  };
  if (account && Array.isArray(account.knsNames)) account.knsNames.forEach(push);
  if (account) {
    push(account.knsName);
    push(account.displayName);
  }
  return out;
}

function payingAddressHtml() {
  const address = state.id.address || "";
  if (!address) return '<p class="bal-line bal-addr"><span class="bal-k">Address:</span> not chosen</p>';
  return '<p class="bal-line bal-addr"><span class="bal-k">Address:</span> <button type="button" class="addr-copy" data-copy-addr>' + esc(address) + '</button> <span class="copied-note"></span></p>';
}

function barChangerHtml() {
  const account = state.account || {};
  const names = clientNames(account);
  const chosen = account.displayName || account.knsName || "";
  const picks = names.map((name) => {
    const on = name === chosen ? " on" : "";
    return '<button type="button" class="bar-name' + on + '" data-kns="' + esc(name) + '">' + esc(name) + ".kas</button>";
  }).join(" ");
  return '<div class="bar-changer" id="bar-changer">' +
    '<p class="bal-extra"><span class="bal-k">Default:</span> ' + esc(chosen ? chosen + ".kas" : "the address") + "</p>" +
    '<p class="bal-extra"><span class="bal-k">Change KNS name</span> ' + picks +
    ' <button type="button" class="bar-name" data-kns="">address</button></p>' +
    "</div>";
}

function paintChrome() {
  const addrDraft = document.getElementById("addr");
  const nameDraft = document.getElementById("kasname");
  const keepAddr = addrDraft && document.activeElement === addrDraft ? addrDraft.value : null;
  const keepName = nameDraft && document.activeElement === nameDraft ? nameDraft.value : null;
  const addrSel = keepAddr != null ? [addrDraft.selectionStart, addrDraft.selectionEnd] : null;
  const nameSel = keepName != null ? [nameDraft.selectionStart, nameDraft.selectionEnd] : null;
  const id = state.id;
  const label = id.label || short(id.address);
  const kasAmt = !id.address ? "—" : state.kasSompi == null ? "…" : formatTkas(state.kasSompi);
  const pocAmt = state.account ? formatCents(state.account.poc) : "—";
  const kusdtAmt = state.account ? formatCents(state.account.kusdt) : "—";
  const olafAmt = state.account ? formatCents(olafHeld()) : "—";
  const frozen = state.account && state.account.kusdtFrozen ? " frozen" : "";
  const guestLine = id.kind === "guest" ? " · this tab only" : "";
  const driving = state.account && state.account.roadster ? (state.aboard ? " · driving" : " · roadster is yours") : "";
  const bankOn = state.mode === "bank" ? " on" : "";
  const names = clientNames(state.account);
  const chosen = state.account && (state.account.displayName || state.account.knsName) || "";
  const domainOn = state.domainOpen ? " on" : "";
  const domainBtn = names.length
    ? '<button type="button" id="bar-domain" class="bar-domain' + domainOn + '">domain/address</button>'
    : "";
  const changer = state.domainOpen && names.length ? barChangerHtml() : "";
  const bankLines = state.mode === "bank"
    ? '<p class="bal-extra"><span class="bal-k">Minted:</span> ' + esc(mintedBarText()) + "</p>" +
      '<p class="bal-extra"><span class="bal-k">Hunt:</span> ' + esc(huntBarText()) + "</p>"
    : "";
  bar.title = label + guestLine + driving;
  bar.innerHTML =
    '<p class="bal-line"><span class="bal-k">tKAS:</span> ' + esc(kasAmt) + "</p>" +
    '<p class="bal-line"><span class="bal-k">K Dollar:</span> ' + esc(pocAmt) + "</p>" +
    (state.account && BigInt(state.account.poolKas || 0) > 0n
      ? '<p class="bal-line"><span class="bal-k">Stored tKAS:</span> ' + esc(formatTkas(state.account.poolKas)) + "</p>"
      : "") +
    (state.account && BigInt(state.account.fiat || 0) > 0n
      ? '<p class="bal-line"><span class="bal-k">EUR classroom:</span> ' + esc(formatCents(state.account.fiat)) + "</p>"
      : "") +
    payingAddressHtml() +
    '<p class="bal-line"><span class="bal-k">Domain:</span> ' + esc(chosen ? chosen + ".kas" : "none") + "</p>" +
    domainBtn +
    '<button type="button" id="bar-bank" class="bar-bank' + bankOn + '">Bank</button>' +
    changer +
    bankLines;

  const buttons = [
    ["world", "Square"],
    ["cafe", "Cafe"],
    ["mint", "Mint"],
    ["paper", "Paper"],
    ["layer", "Layer"],
    ["kachat", "Kachat"],
    ["vault", "Vault"],
    ["pool", "Shorless DEX"],
    ["groceries", "Market"],
    ["hunt", "Hunt"],
    ["bank", "Bank"],
    ["roadster", "Roadster"],
    ["cinema", "Cinema"],
    ["sistream", "SI stream"],
    ["rules", "Rules"],
    ["bench", "Bench"],
    ["guide", "Guide"],
    ["raw", "Raw idea"],
  ];
  side.innerHTML = buttons
    .map(([idName, text]) => {
      const on = state.mode === idName || (state.mode === "world" && state.venue === idName);
      return '<button type="button" data-go="' + idName + '"' + (on ? ' class="on"' : "") + ">" + text + "</button>";
    })
    .join("");

  const guestOn = id.kind === "guest";
  const named = guestOn && id.label && String(id.label).endsWith(".kas");
  you.innerHTML =
    "<h2>Who is paying</h2>" +
    "<p class=\"fine\">A funded wallet is prefunded with tKAS. Spend it at will. There is no risk. tKAS is worthless. This money is tKAS, Testnet-10 KAS. With tKAS you can go to the bank and swap for K Dollar.</p>" +
    shorlessGateHtml() +
    '<p class="fine">Testnet 10 only. A mainnet wallet is refused. Never a seed. Shorless seedless mode never exports the key.</p>' +
    '<button type="button" id="use-guest">Use a funded test address</button>' +
    '<button type="button" id="log-out">Log out</button>' +
    '<p class="warn">' + esc(GUEST_DISCLAIMER) + "</p>" +
    (guestOn
      ? '<p class="warn">This funded wallet stays with this browser' +
        (named ? " as " + esc(id.label) + ". " : ": " + esc(short(id.address)) + ". ") +
        "Another browser cannot be matched. This desk says so.</p>"
      : "") +
    '<label>kaspatest address<input id="addr" spellcheck="false" autocomplete="off" value="' + esc(id.kind === "name" || guestOn ? "" : id.address) + '"></label>' +
    '<button type="button" id="use-addr">Use this address</button>' +
    '<label>.kas name, if you already have one<input id="kasname" spellcheck="false" autocomplete="off" placeholder="name.kas" value="' + esc(id.kind === "name" ? id.label : "") + '"></label>' +
    '<button type="button" id="use-name">Use this name</button>' +
    '<p class="warn">' + esc(PRIVACY) + '</p>' +
    '<p class="fine"><a href="https://app.knsdomains.org" target="_blank" rel="noopener">KNS app</a> · <a href="https://tn10.knsdomains.org" target="_blank" rel="noopener">TN10 names</a></p>';
  const addrBox = document.getElementById("addr");
  const nameBox = document.getElementById("kasname");
  if (addrBox && keepAddr != null) {
    addrBox.value = keepAddr;
    addrBox.focus();
    if (addrSel) addrBox.setSelectionRange(addrSel[0], addrSel[1]);
  }
  if (nameBox && keepName != null) {
    nameBox.value = keepName;
    if (keepAddr == null) nameBox.focus();
    if (nameSel) nameBox.setSelectionRange(nameSel[0], nameSel[1]);
  }
  watchAddressBox(addrBox);
  watchNameBox(nameBox);
  syncRide();
  requestAnimationFrame(() => {
    if (worldView && worldView.resize) worldView.resize();
  });
}

function groundTile() {
  return map.grid[state.player.y] && map.grid[state.player.y][state.player.x];
}

function canLaunch() {
  const owns = !!(state.account && state.account.roadster);
  const outside = driveTile(groundTile()) && !state.inside && !state.venue;
  return owns && state.aboard && outside && !state.flightStart && !state.preRoll;
}

function syncRide() {
  const btn = document.getElementById("ride");
  const owns = !!(state.account && state.account.roadster);
  if (btn) {
    btn.hidden = !owns;
    btn.textContent = state.aboard ? "Get out" : "Drive in your roadster";
  }
  const launch = document.getElementById("launch");
  if (launch) {
    launch.hidden = !canLaunch();
    launch.textContent = "Launch into space";
  }
  const outside = driveTile(groundTile()) && !state.inside && !state.venue && !state.flightStart && !state.preRoll;
  const showLot = !owns && outside && !gateIsOpen();
  const lot = document.getElementById("lot-buy");
  if (lot) {
    lot.hidden = !showLot;
    lot.textContent = LOT_LINE;
  }
  if (btn) btn.classList.toggle("out", !!state.aboard);
  const root = document.querySelector(".kw");
  if (root) {
    root.classList.toggle("driving", owns && state.aboard && outside);
    root.classList.toggle("owns", owns);
    root.classList.toggle("lot", showLot);
  }
}

function startLaunch() {
  if (!canLaunch()) return;
  if (state.mode !== "world") {
    hidePanel();
    state.mode = "world";
    markRoom();
  }
  state.path = [];
  state.arrived = null;
  state.lapUntil = 0;
  state.flightStart = 0;
  state.launchHold = false;
  state.liftoffWall = null;
  state.preRoll = true;
  state.flightDark = false;
  state.flightEndedAt = 0;
  state.flightBackShown = false;
  state.flightBeat = "";
  state.cruiseStart = 0;
  state.cruiseSku = "";
  state.cruiseFrom = 0;
  state.jokeSent = -1;
  state.destOpen = false;
  state.releasePlayed = false;
  state.commsPlayed = false;
  state.hotOn = false;
  state.releaseFilmOn = false;
  state.koniAt = 0;
  state.padOn = false;
  armMedia(document.getElementById("launch-sound"));
  armMedia(document.getElementById("comms-sound"));
  armMedia(flightFilm("hotstage-film"));
  const space = worldView.spaceVideo && worldView.spaceVideo();
  if (space) {
    space.muted = true;
    const pending = space.play();
    if (pending && pending.catch) pending.catch(() => {});
  }
  const card = document.getElementById("flight");
  if (card) {
    card.hidden = false;
    card.classList.remove("ended");
  }
  const clock = document.getElementById("flight-clock");
  const line = document.getElementById("flight-line");
  const bar = document.getElementById("flight-bar");
  const fill = document.getElementById("flight-fill");
  const note = document.getElementById("flight-note");
  const offer = document.getElementById("flight-offer");
  const back = document.getElementById("flight-back");
  const planets = document.getElementById("flight-planets");
  if (clock) {
    clock.hidden = true;
    clock.textContent = "";
  }
  if (line) {
    line.hidden = false;
    line.textContent = "Two short films, then the launch. Film on the left.";
  }
  if (bar) bar.hidden = false;
  if (fill) fill.style.width = "0%";
  const barLabel = document.getElementById("flight-bar-label");
  if (barLabel) {
    barLabel.hidden = false;
    barLabel.textContent = "Time before launch";
  }
  if (note) note.hidden = true;
  if (offer) offer.hidden = true;
  if (planets) {
    planets.hidden = false;
    planets.dataset.rail = "";
  }
  if (back) back.hidden = true;
  const jokeLine = document.getElementById("flight-joke");
  if (jokeLine) {
    jokeLine.hidden = true;
    jokeLine.textContent = "";
  }
  const warn = document.getElementById("flight-warn");
  if (warn) warn.hidden = true;
  const big = document.getElementById("sim-big");
  if (big) big.hidden = true;
  setPayOpen(false);
  markFlight();
  syncRide();
  startLeftFilm();
}

function endAllowed(now) {
  if (!state.flightStart || state.flightDark) return false;
  if (state.cruiseStart) return cruiseOfferEnd(now - state.cruiseStart);
  return flightOfferEnd(flightElapsed(now));
}

function setFlightOffer(on) {
  const root = document.querySelector(".page-1984 .kw");
  if (root) root.classList.toggle("flight-offer-on", !!on);
}

function endLaunch() {
  if (!endAllowed(performance.now())) return;
  stopLaunchSound();
  stopReleaseSound();
  stopCommsSound();
  stopPadFilms();
  stopFlightFilms();
  state.preRoll = false;
  state.flightDark = true;
  state.flightEndedAt = performance.now();
  state.flightBackShown = true;
  const card = document.getElementById("flight");
  if (card) card.classList.add("ended");
  const clock = document.getElementById("flight-clock");
  const line = document.getElementById("flight-line");
  const bar = document.getElementById("flight-bar");
  const note = document.getElementById("flight-note");
  const end = document.getElementById("flight-end");
  const planets = document.getElementById("flight-planets");
  const offer = document.getElementById("flight-offer");
  if (clock) clock.hidden = true;
  if (line) line.hidden = true;
  if (bar) bar.hidden = true;
  if (note) note.hidden = true;
  if (end) end.hidden = true;
  const endPop = document.getElementById("flight-end-pop");
  if (endPop) endPop.hidden = true;
  setFlightOffer(false);
  if (planets) planets.hidden = true;
  state.destOpen = false;
  const dest = document.getElementById("flight-dest");
  if (dest) dest.hidden = true;
  if (offer) offer.hidden = false;
  const back = document.getElementById("flight-back");
  if (back) back.hidden = false;
  const warn = document.getElementById("flight-warn");
  if (warn) warn.hidden = false;
  const veil = document.getElementById("veil");
  if (veil) {
    veil.style.background = "#07080c";
    veil.style.transition = "opacity 0.45s ease";
    veil.style.opacity = "1";
  }
}

function returnFromFlight() {
  if (!state.flightBackShown) return;
  state.flightStart = 0;
  state.launchHold = false;
  state.liftoffWall = null;
  state.preRoll = false;
  state.flightDark = false;
  state.flightEndedAt = 0;
  state.flightBackShown = false;
  state.flightBeat = "";
  state.cruiseStart = 0;
  state.cruiseSku = "";
  state.cruiseFrom = 0;
  state.jokeSent = -1;
  state.destOpen = false;
  state.releasePlayed = false;
  state.commsPlayed = false;
  setFlightOffer(false);
  state.aboard = true;
  state.path = [];
  state.arrived = null;
  state.lapUntil = 0;
  if (state.venue || state.inside || isVisit(state.mode)) openMode("world");
  state.player = { x: ROADSTER_PARK.x, y: ROADSTER_PARK.y };
  state.facing = { x: 0, y: -1 };
  const card = document.getElementById("flight");
  if (card) {
    card.hidden = true;
    card.classList.remove("ended");
  }
  markFlight();
  veilRoom();
  syncRide();
  paintChrome();
  if (worldView.snap) worldView.snap();
  stopLaunchSound();
  stopReleaseSound();
  stopCommsSound();
  stopPadFilms();
  stopFlightFilms();
  const space = worldView.spaceVideo && worldView.spaceVideo();
  if (space) space.pause();
  say(SIM_LINE, false, "sim");
  showSimBig();
}

function paintPlanets() {
  const box = document.getElementById("flight-planets");
  if (!box) return;
  const rail = payRail(state.shopRail);
  const shop = ((state.home && state.home.shops) || []).find((item) => item.id === "orbit");
  const items = shop && shop.items ? shop.items : [];
  if (!items.length) return;
  const sig = rail + ":" + items.map((trip) => trip.sku + "@" + trip.cents).join(",") + ":" + (state.oracle || "") + ":" + (state.kasSompi || "") + ":" + olafHeld().toString() + ":" + (state.account && state.account.kusdtFrozen ? "f" : "");
  if (box.dataset.sig !== sig) {
    box.dataset.sig = sig;
    box.innerHTML = '<p class="flight-dest-title">Choose destination</p><p class="fine">' + esc(SWAP_PAY) + "</p>" + railBarHtml(rail) + olafFine(rail) + items.map((trip) => saleButton(rail, "orbit", trip.sku, trip.cents, trip.name, true)).join("");
  }
}

function showDestList(open) {
  state.destOpen = !!open;
  const box = document.getElementById("flight-planets");
  const button = document.getElementById("flight-dest");
  if (box) box.hidden = !state.destOpen;
  if (button) button.hidden = state.destOpen;
}

function filmLaunchProgress() {
  const slots = padSlots();
  const left = slots[0];
  const right = slots[1];
  const leftDur = left && Number.isFinite(left.duration) && left.duration > 0 ? left.duration : PAD_LEFT_SECONDS;
  const rightDur = right && Number.isFinite(right.duration) && right.duration > 0 ? right.duration : PAD_RIGHT_SECONDS;
  const leftNow = left && Number.isFinite(left.currentTime) ? left.currentTime : 0;
  const rightNow = right && Number.isFinite(right.currentTime) ? right.currentTime : 0;
  return filmLaunchFill(state.padPhase, leftNow, rightNow, leftDur, rightDur);
}

function paintFlightCard(now) {
  if (state.flightDark) return;
  if (state.preRoll && !state.flightStart) {
    const clock = document.getElementById("flight-clock");
    const line = document.getElementById("flight-line");
    if (clock) clock.hidden = true;
    if (line) {
      line.hidden = false;
      line.textContent = state.padPhase === "right"
        ? "Two short films, then the launch. Film on the right."
        : "Two short films, then the launch. Film on the left.";
    }
    const label = document.getElementById("flight-bar-label");
    const bar = document.getElementById("flight-bar");
    const fill = document.getElementById("flight-fill");
    if (label) {
      label.hidden = false;
      label.textContent = "Time before launch";
    }
    if (bar) bar.hidden = false;
    if (fill) fill.style.width = Math.round(filmLaunchProgress() * 100) + "%";
    return;
  }
  const cruising = !!state.cruiseStart;
  const flightMs = flightElapsed(now);
  const ms = cruising ? now - state.cruiseStart : flightMs;
  const progress = cruising ? cruiseProgress(ms) : flightProgress(ms);
  const offer = cruising ? cruiseOfferEnd(ms) : flightOfferEnd(ms);
  const before = !cruising && ms < FLIGHT_LIFTOFF;
  const label = document.getElementById("flight-bar-label");
  const bar = document.getElementById("flight-bar");
  if (label) {
    label.hidden = !before;
    label.textContent = "Time before launch";
  }
  if (bar) bar.hidden = false;
  const fill = document.getElementById("flight-fill");
  if (fill) fill.style.width = Math.round((before ? ms / FLIGHT_LIFTOFF : progress) * 100) + "%";
  const clock = document.getElementById("flight-clock");
  if (clock) clock.textContent = flightClock(ms);
  const beat = cruising ? "cruise" : flightBeat(flightMs);
  if (beat !== state.flightBeat || cruising || beat === "stage" || beat === "orbit" || beat === "space") {
    state.flightBeat = beat;
    const line = document.getElementById("flight-line");
    if (line) {
      if (cruising) {
        const trip = tripBySku(state.cruiseSku);
        line.hidden = false;
        line.textContent = cruiseLine(progress, trip ? trip.name : "that world");
        const joke = spaceJoke(ms, state.cruiseSku);
        const lineJoke = jokeForScreen(joke.text, state.cruiseSku);
        const shown = document.getElementById("flight-joke");
        if (joke.index !== state.jokeSent) {
          state.jokeSent = joke.index;
          if (lineJoke) say(lineJoke);
        }
        if (shown) {
          shown.hidden = !lineJoke;
          shown.textContent = lineJoke;
        }
      } else if (beat === "space") {
        const said = flightLine(beat, flightMs);
        line.textContent = said;
        line.hidden = !said;
        const joke = earthJoke(flightMs);
        const lineJoke = jokeForScreen(joke.text, "earth");
        const shown = document.getElementById("flight-joke");
        if (joke.index !== state.jokeSent) {
          state.jokeSent = joke.index;
          if (lineJoke) say(lineJoke);
        }
        if (shown) {
          shown.hidden = !lineJoke;
          shown.textContent = lineJoke;
        }
      } else {
        const said = flightLine(beat, flightMs);
        line.textContent = said;
        line.hidden = !said;
        const shown = document.getElementById("flight-joke");
        if (shown) shown.hidden = true;
      }
    }
  }
  const note = document.getElementById("flight-note");
  if (note) {
    note.hidden = !(offer || cruising);
    note.textContent = cruising && state.cruiseSku === "abyss"
      ? ABYSS_HANG
      : FLIGHT_NOTE;
  }
  const panel = document.getElementById("flight-offer");
  if (panel) panel.hidden = !offer;
  const end = document.getElementById("flight-end");
  const endPop = document.getElementById("flight-end-pop");
  if (end) end.hidden = !offer;
  if (endPop) endPop.hidden = !offer;
  setFlightOffer(!!offer);
  if (!cruising && flightBeat(flightMs) !== "light") stopPadFilms();
  if (!cruising) syncFlightFilms(flightMs);
  if (state.flightStart && now - (state.koniAt || 0) > 8000) {
    state.koniAt = now;
    readKoni();
  }
  const dest = document.getElementById("flight-dest");
  const planets = document.getElementById("flight-planets");
  if (offer) {
    paintPlanets();
    if (dest) dest.hidden = !!state.destOpen;
    if (planets) planets.hidden = !state.destOpen;
  } else {
    state.destOpen = false;
    if (planets) planets.hidden = true;
    if (dest) dest.hidden = true;
  }
}

function koniKas(sompi) {
  let s = 0n;
  try { s = BigInt(sompi || 0); } catch { s = 0n; }
  if (s < 0n) s = 0n;
  const whole = s / 100000000n;
  const frac = (s % 100000000n) / 1000000n;
  return whole.toString() + "." + frac.toString().padStart(2, "0");
}

async function readKoni() {
  const body = await api("/api/1984/koni");
  const lines = ["KONI", "TN10", "accepted block"];
  const accepted = body && body.ok && body.accepted && body.accepted.id;
  const reward = body && body.ok && body.reward && body.reward.id;
  if (accepted || reward) {
    lines.push(accepted ? String(body.accepted.id).slice(0, 12) : "waiting");
    const blue = (body && body.blue) || (body && body.accepted && body.accepted.blue) || "";
    if (blue) lines.push("score " + String(blue).slice(-8));
    lines.push("mining reward");
    if (reward) lines.push(String(body.reward.id).slice(0, 12) + "  " + koniKas(body.reward.sompi) + " tKAS");
    else lines.push("waiting");
  } else {
    lines.push("waiting");
    lines.push("mining reward");
    lines.push("waiting");
  }
  if (worldView.showKoni) worldView.showKoni(lines);
}

function toggleRide() {
  if (!state.account || !state.account.roadster) return;
  state.aboard = !state.aboard;
  if (state.aboard) {
    showBanner("You drive.");
    say(groundTile() === "i"
      ? "You will drive when you step outside. Inside, you walk."
      : "You are in the roadster. Get out is the gold button.");
  } else {
    showBanner("You walk.");
    say("You got out. The roadster is back on the lot. Click it, or Get in, to drive.");
  }
  paintChrome();
}

async function refreshAccount(quiet) {
  if (!state.id.address) {
    state.account = null;
    state.kasSompi = null;
    paintChrome();
    return { ok: false };
  }
  const body = await api("/api/1984/account?address=" + encodeURIComponent(state.id.address));
  if (!body.ok) {
    if (!quiet) say(body.error || "Could not read the account.", true);
    paintChrome();
    return { ok: false, error: body.error || "Could not read the account." };
  }
  state.account = body.account;
  state.kasSompi = body.kasSompi;
  state.oracle = body.oracle;
  if (body.reserve) state.reserve = body.reserve;
  await refreshOlaf(true);
  await finishOlafPending();
  if (syncDisplayName(body.account)) paintChrome();
  paintBooks();
  maybeSwapNotice();
  return { ok: true, account: body.account };
}

function paintBooks() {
  paintChrome();
  const face = counterFace(state.mode);
  if (face === "bank") paintBank();
  else if (state.mode === "pool") paintPool();
  else if (face === "hunt") paintHunt();
  else if (face === "mint") paintMint();
  else if (face === "paper") paintPaper();
  else if (face === "shop") {
    if (state.mode === "groceries") paintMarket();
    else paintShop(state.mode);
  }
}

function maybeSwapNotice() {
  if (swapTold) return;
  const gateBox = document.getElementById("gate");
  if (gateBox && !gateBox.hidden) return;
  if (state.flightStart || state.preRoll) return;
  if (!state.account) return;
  const text = swapNeed({
    kas: state.id.kind === "guest" || state.kasSompi == null ? null : state.kasSompi,
    poc: state.account.poc || 0,
    kusdt: state.account.kusdt || 0,
  });
  if (!text) {
    swapTold = true;
    return;
  }
  const card = document.getElementById("need-swap");
  const line = document.getElementById("need-swap-line");
  const title = document.getElementById("need-swap-title");
  if (!card || !line) return;
  roadsterCard = false;
  setRoadsterBuys(false);
  if (title) title.textContent = "Pay with a swap";
  line.textContent = text;
  card.hidden = false;
  swapTold = true;
}

function forgetGuest(prev) {
  if (!prev || prev.kind !== "guest" || !prev.token) return;
  api("/api/1984/guest/close", {
    method: "POST",
    body: JSON.stringify({ token: prev.token, address: prev.address, life: PAGE_LIFE }),
  });
}

async function logOut() {
  const prev = state.id;
  if (prev && prev.kind === "guest") forgetGuest(prev);
  try {
    clearGuest(boxes());
  } catch (_) {}
  state.id = loadId();
  state.account = null;
  state.kasSompi = null;
  swapTold = false;
  const needSwap = document.getElementById("need-swap");
  if (needSwap) needSwap.hidden = true;
  closeCounter();
  const gateBox = document.getElementById("gate");
  if (gateBox) gateBox.hidden = false;
  paintChrome();
  if (state.id.address) refreshAccount();
  say(state.id.address
    ? "Logged out. A funded address keeps its history. This money is tKAS. With tKAS you can go to the bank."
    : "Logged out. The welcome gate is the landing.");
}

function setIdentity(next, quiet) {
  const prev = state.id;
  try {
    writeIdentity(boxes(), next);
  } catch (err) {
    say(err.message, true);
    return { ok: false, refused: true, error: err.message };
  }
  state.id = next;
  if (prev && prev.kind === "guest" && prev.token && prev.token !== next.token) forgetGuest(prev);
  paintChrome();
  const pending = refreshAccount(!!quiet);
  if (!quiet) {
    if (next.kind === "guest") say("Paying as this browser's funded wallet. " + GUEST_DISCLAIMER);
    else say("Paying as " + (next.label || next.address) + ". This one keeps its history on this browser.");
  }
  return pending;
}

async function readLiveAddress(kind) {
  try {
    if (kind === "kasware" && window.kasware && window.kasware.getAccounts) {
      const acc = await window.kasware.getAccounts();
      if (Array.isArray(acc) && acc[0]) return String(acc[0]);
    }
    if (kind === "kastle" && window.kastle && window.kastle.getAccount) {
      const acc = await window.kastle.getAccount();
      if (typeof acc === "string") return acc;
      if (acc && acc.address) return String(acc.address);
    }
  } catch (_) {}
  return "";
}

async function readLiveNetwork(kind) {
  try {
    const w = kind === "kasware" ? window.kasware : window.kastle;
    if (w && w.getNetwork) return String((await w.getNetwork()) || "");
  } catch (_) {}
  return "";
}

async function switchToTn10(kind) {
  const label = kind === "kasware" ? "Kasware" : "Kastle";
  const w = kind === "kasware" ? window.kasware : window.kastle;
  if (!w || typeof w.switchNetwork !== "function") {
    throw new Error(label + " has no network switch on this page. Set Testnet 10 in the wallet, then click again.");
  }
  try {
    await w.switchNetwork(kind === "kasware" ? "kaspa_testnet_10" : "testnet-10");
  } catch (err) {
    const detail = err && err.message ? String(err.message) : "";
    throw new Error(
      label + " did not switch to Testnet 10." +
      (detail ? " " + detail : " On a phone the wallet cannot switch from a page. Set Testnet 10 in the wallet, then click again."),
    );
  }
}

async function connectWallet(kind) {
  const kit = window.KaspaWallets;
  if (!kit || !kit.connect) {
    say("Wallet kit is not on this page. Hard-refresh.", true);
    return;
  }
  const name = kind === "kasware" ? "Kasware" : "Kastle";
  gateStatus("Opening " + name + " on Testnet 10…");
  say(name + ": approve the login. This page accepts Testnet 10 only.");
  const got = await kit.connect(kind);
  let switchError = "";
  try {
    await switchToTn10(kind);
  } catch (err) {
    switchError = err && err.message ? err.message : name + " did not switch to Testnet 10.";
  }
  await new Promise((resolve) => setTimeout(resolve, 300));
  let address = await readLiveAddress(kind);
  if (!address) address = (got && got.address) || "";
  let net = await readLiveNetwork(kind);
  if (/main/i.test(net) || (/^kaspa:/i.test(address) && !/^kaspatest:/i.test(address))) {
    try {
      await switchToTn10(kind);
    } catch (err) {
      switchError = switchError || (err && err.message) || name + " did not switch to Testnet 10.";
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
    const again = await readLiveAddress(kind);
    if (again) address = again;
    net = await readLiveNetwork(kind);
  }
  try {
    assertNotMainnetNetwork(net);
    assertTestnet(address);
  } catch (err) {
    try {
      await kit.logout();
    } catch (_) {}
    gateStatus("Testnet 10 only. Mainnet was refused.", true);
    say(name + " is not on Testnet 10. Set Testnet 10 in the wallet and click again. Mainnet is refused.", true);
    if (switchError) say(switchError, true);
    return;
  }
  await enterAddress(address, name);
  if (switchError) say(name + " is on Testnet 10. The wallet did not switch from this page.");
}

const GUEST_STEPS = [
  "Checking today's test wallets",
  "Making a Testnet-10 address",
  "Connecting to Testnet-10",
  "Gathering coins",
  "Putting the coins together",
  "Signing the send",
  "Broadcasting",
];

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function paintGuestWait(step, detail) {
  const el = document.getElementById("gate-status");
  if (!el) return;
  const at = GUEST_STEPS.indexOf(step);
  el.className = "gate-status";
  el.replaceChildren();
  const line = document.createElement("span");
  line.className = "gate-wait";
  line.textContent = at < 0 && step ? step : "Opening a test wallet for this tab.";
  el.append(line);
  const list = document.createElement("ol");
  list.className = "gate-steps";
  for (let i = 0; i < GUEST_STEPS.length; i++) {
    const item = document.createElement("li");
    if (at >= 0 && i < at) item.className = "done";
    else if (i === at) item.className = "on";
    item.textContent = GUEST_STEPS[i];
    list.append(item);
  }
  el.append(list);
  const note = document.createElement("span");
  note.className = "gate-wait-note";
  note.textContent = detail
    ? detail + ". Leave this tab open."
    : "Leave this tab open. This wallet shows up when Testnet 10 takes the coins.";
  el.append(note);
}

async function postGuest() {
  let last = "The village ledger is offline. Walking still works.";
  for (const base of bases()) {
    try {
      const res = await fetch(base + "/api/1984/guest", {
        method: "POST",
        headers: ledgerHeaders({ "content-type": "application/json" }),
        body: JSON.stringify({ network: "testnet-10", life: PAGE_LIFE, progress: true, browser: browserMarker(boxes()) }),
        signal: AbortSignal.timeout(20000),
      });
      const text = await res.text();
      if (!text || text[0] === "<" || res.status === 404 || res.status === 405) continue;
      const body = JSON.parse(text);
      body.status = res.status;
      return { base, body };
    } catch (err) {
      last = err.message || last;
    }
  }
  return { base: "", body: { ok: false, error: last } };
}

async function pollGuest(base, job, onStep) {
  const deadline = Date.now() + 720000;
  let last = "The test wallet is still opening. Leave this tab open and try Test without a wallet again if this stays.";
  while (Date.now() < deadline) {
    try {
      const res = await fetch(base + "/api/1984/guest?job=" + encodeURIComponent(job), {
        headers: ledgerHeaders(),
        signal: AbortSignal.timeout(12000),
      });
      const text = await res.text();
      if (!text || text[0] === "<") throw new Error("The village ledger is offline. Walking still works.");
      const body = JSON.parse(text);
      if (body.step && onStep) onStep(body.step, body.detail || "");
      if (body.pending) {
        await wait(900);
        continue;
      }
      return body;
    } catch (err) {
      last = err.message || last;
      await wait(1500);
    }
  }
  return { ok: false, error: last };
}

function guestReturnLine(body) {
  const amount = formatTkas(body.sompi) + " tKAS. This money is tKAS. With tKAS you can go to the bank.";
  if (body.same) return "Same funded wallet. This browser already had this address. " + amount;
  if (body.replaced) return "The earlier funded wallet for this browser is gone. This desk cannot give that same wallet back. This is a new one. " + amount;
  if (body.remembered) return "This browser had no earlier funded wallet. This address stays with this browser. " + amount;
  return "This desk cannot tell this browser from a new one. This is a new funded wallet. " + amount;
}

async function startGuest(onStep) {
  if (guestBusy) return;
  guestBusy = true;
  try {
    say("Opening a funded test address. This money is tKAS. With tKAS you can go to the bank. " + GUEST_DISCLAIMER);
    const posted = await postGuest();
    let body = posted.body;
    if (body && body.step && onStep) onStep(body.step, body.detail || "");
    if (body && body.pending && body.job && posted.base) body = await pollGuest(posted.base, body.job, onStep);
    if (!body || !body.ok || !body.address || !body.token || body.key || body.privateKey) {
      return { ok: false, error: (body && body.error) || "No test wallet. Use your own Testnet-10 wallet if you want the history kept." };
    }
    setIdentity({ address: body.address, label: "test tab", kind: "guest", token: body.token });
    if (state.id.kind !== "guest" || state.id.token !== body.token) {
      return { ok: false, error: "The test wallet opened, but this tab could not keep it. Use a funded test address again." };
    }
    hideGate();
    gateStatus("");
    say(guestReturnLine(body));
    const address = body.address;
    const later = (ms) => {
      setTimeout(() => {
        if (state.id.kind === "guest" && state.id.address === address && state.kasSompi == null) refreshAccount();
      }, ms);
    };
    later(2500);
    later(8000);
    return { ok: true };
  } finally {
    guestBusy = false;
  }
}

function gateStatus(text, bad) {
  const el = document.getElementById("gate-status");
  if (!el) return;
  el.textContent = text || "";
  el.className = bad ? "gate-status bad" : "gate-status";
}

async function keepGuest() {
  if (state.id.kind !== "guest" || !state.id.token) return;
  const body = await api("/api/1984/guest/keep", {
    method: "POST",
    body: JSON.stringify({ token: state.id.token, address: state.id.address, network: "testnet-10", life: PAGE_LIFE }),
  });
  if (body.ok) return;
  const msg = String(body.error || "");
  if (!/dropped|closing|does not match/i.test(msg)) return;
  try {
    sessionStorage.removeItem("1984-guest-v1");
    sessionStorage.removeItem("kworld-guest-v1");
  } catch (_) {}
  state.id = loadId();
  say(msg || "The test address for this tab is gone.", true);
  paintChrome();
  refreshAccount();
}

function gateIsOpen() {
  const gateBox = document.getElementById("gate");
  return !!(gateBox && !gateBox.hidden);
}

function addressField() {
  const gateInput = document.getElementById("gate-addr");
  const panelInput = document.getElementById("addr");
  if (gateIsOpen() && gateInput && document.activeElement === gateInput) return gateInput;
  if (panelInput && document.activeElement === panelInput) return panelInput;
  if (gateIsOpen() && gateInput && String(gateInput.value || "").trim()) return gateInput;
  return panelInput || gateInput;
}

function nameField() {
  const gateInput = document.getElementById("gate-kasname");
  const panelInput = document.getElementById("kasname");
  if (gateIsOpen() && gateInput && document.activeElement === gateInput) return gateInput;
  if (panelInput && document.activeElement === panelInput) return panelInput;
  if (gateIsOpen() && gateInput && String(gateInput.value || "").trim()) return gateInput;
  return panelInput || gateInput;
}

function pickedField(from, pick) {
  if (from && typeof from.value === "string") return from;
  return pick();
}

function watchAddressBox(input) {
  if (!input || input.dataset.addrWatch) return;
  input.dataset.addrWatch = "1";
  input.addEventListener("paste", (ev) => {
    const text = (ev.clipboardData && ev.clipboardData.getData("text")) || "";
    let address = "";
    try { address = assertTestnet(text); } catch (_) { address = ""; }
    if (!address) return;
    ev.preventDefault();
    input.value = address;
    useAddress(input);
  });
  input.addEventListener("keydown", (ev) => {
    if (ev.key !== "Enter") return;
    ev.preventDefault();
    useAddress(input);
  });
}

function watchNameBox(input) {
  if (!input || input.dataset.nameWatch) return;
  input.dataset.nameWatch = "1";
  input.addEventListener("paste", (ev) => {
    const text = (ev.clipboardData && ev.clipboardData.getData("text")) || "";
    const name = normalizeKasName(text);
    if (!name) return;
    ev.preventDefault();
    input.value = name;
    useName(input);
  });
  input.addEventListener("keydown", (ev) => {
    if (ev.key !== "Enter") return;
    ev.preventDefault();
    useName(input);
  });
}

function accountHasHistory(account) {
  if (!account) return false;
  if (Array.isArray(account.receipts) && account.receipts.length > 0) return true;
  if (account.practice || account.roadster || account.kusdtFrozen) return true;
  if (account.spentDay) return true;
  for (const key of ["poc", "kusdt", "pocBacked", "kusdtBacked", "liability", "spentCents", "seq"]) {
    try {
      if (BigInt(account[key] || "0") !== 0n) return true;
    } catch (_) {
      return true;
    }
  }
  return false;
}

function sessionLine(walletName, loaded) {
  if (!loaded || !loaded.ok) return "The till did not answer. This address is set. Its history is not loaded yet.";
  if (accountHasHistory(loaded.account)) {
    return walletName
      ? walletName + " is on Testnet 10. This address already has a history."
      : "This address already has a history. It is loaded.";
  }
  return walletName
    ? walletName + " is on Testnet 10. Started a session for this address."
    : "Started a session for this address.";
}

const FUNDED_NEED = "That address has no tKAS. This money is tKAS, Testnet-10 KAS. Use a funded test address. With tKAS you can go to the bank.";
const FUNDED_UNREAD = "That address could not be read. A funded address already holds tKAS. This money is tKAS. With tKAS you can go to the bank.";

async function fundedEnough(address) {
  const body = await api("/api/1984/account?address=" + encodeURIComponent(address));
  if (!body.ok || body.kasSompi == null || body.kasSompi === "") return { ok: false, error: FUNDED_UNREAD };
  try {
    if (BigInt(body.kasSompi) <= 0n) return { ok: false, error: FUNDED_NEED };
  } catch {
    return { ok: false, error: FUNDED_UNREAD };
  }
  return { ok: true };
}

async function enterAddress(address, walletName) {
  const check = await fundedEnough(address);
  if (!check.ok) {
    say(check.error, true);
    if (gateIsOpen()) gateStatus(check.error, true);
    return { ok: false, refused: true, error: check.error };
  }
  const kind = walletName === "Kasware" ? "kasware" : walletName === "Kastle" ? "kastle" : "address";
  const loaded = await setIdentity({ address, label: walletName || address, kind }, true);
  if (loaded && loaded.refused) {
    if (gateIsOpen()) gateStatus(loaded.error || "That address was refused.", true);
    return;
  }
  hideGate();
  gateStatus("");
  say(sessionLine(walletName, loaded));
}

function gateAddressProblem(value) {
  const raw = String(value || "").replace(/[\u200b-\u200d\ufeff]/g, "").trim();
  if (!raw) return "Paste a kaspatest address.";
  try {
    assertTestnet(raw);
    return "";
  } catch (err) {
    return (err && err.message) || "Use a Testnet-10 kaspatest: address.";
  }
}

function paintGateAddress() {
  const button = document.getElementById("gate-use-addr");
  const field = document.getElementById("gate-addr");
  if (!button || !field) return;
  const problem = gateAddressProblem(field.value);
  button.disabled = !!problem;
  gateStatus(problem, !!problem);
}

async function useAddress(from) {
  const field = pickedField(from, addressField);
  let address = "";
  try {
    address = assertTestnet(field && field.value);
  } catch (err) {
    say(err.message, true);
    if (gateIsOpen()) gateStatus(err.message, true);
    return;
  }
  if (field) field.value = address;
  if (gateIsOpen() && field && field.id === "gate-addr") {
    await enterAddress(address, "");
    return;
  }
  const check = await fundedEnough(address);
  if (!check.ok) {
    say(check.error, true);
    if (gateIsOpen()) gateStatus(check.error, true);
    return;
  }
  setIdentity({ address, label: address, kind: "address" });
}

async function useName(from) {
  const field = pickedField(from, nameField);
  const raw = field ? field.value : "";
  const body = await api("/api/1984/resolve?name=" + encodeURIComponent(raw));
  if (!body.ok) {
    const msg = body.error || "KNS did not answer.";
    say(msg, true);
    if (gateIsOpen()) gateStatus(msg, true);
    return;
  }
  if (!body.found) {
    const msg = "That name is not on the TN10 KNS resolver. Create it at KNS, or keep the kaspatest address.";
    say(msg, true);
    if (gateIsOpen()) gateStatus(msg, true);
    return;
  }
  let address = "";
  try {
    address = assertTestnet(body.found.address);
  } catch (err) {
    say(err.message, true);
    if (gateIsOpen()) gateStatus(err.message, true);
    return;
  }
  const check = await fundedEnough(address);
  if (!check.ok) {
    say(check.error, true);
    if (gateIsOpen()) gateStatus(check.error, true);
    return;
  }
  say(PRIVACY);
  setIdentity({ address, label: body.found.domain, kind: "name" });
  if (state.id && state.id.kind === "name" && state.id.address === address && gateIsOpen()) {
    hideGate();
    gateStatus("");
  }
}

function quoteSompi(cents) {
  if (!state.oracle) return null;
  try {
    return sompiForCents(cents, state.oracle);
  } catch (_) {
    return null;
  }
}

const RAIL_CHAT = {
  kas: "Swap tKAS for K Dollar. Lock already-held tKAS at the live quote.",
  poc: "K Dollar is the classroom invoice. Redeem returns the locked tKAS.",
  kusdt: "KUSDT is off this classroom. Swap tKAS for K Dollar.",
};

function markRoom() {
  const root = document.querySelector(".kw");
  if (root) root.classList.toggle("room", state.mode !== "world" || !!state.venue);
}

function markFlight() {
  const root = document.querySelector(".kw");
  if (root) root.classList.toggle("flight", !!(state.flightStart || state.preRoll));
}

let keepClerk = false;

function chooseRail(rail) {
  if (rail !== "kas" && rail !== "poc" && rail !== "kusdt") return;
  if (swapBusy) return;
  state.bankFlight = null;
  state.bankRail = rail;
  dexFrom = rail;
  if (dexTo === rail) dexTo = rail === "kas" ? "poc" : "kas";
  state.bankClerk = "";
  state.bankShutter = performance.now();
  if (state.mode !== "bank") {
    keepClerk = true;
    openMode("bank");
    keepClerk = false;
    say(RAIL_CHAT[rail]);
    return;
  }
  say(RAIL_CHAT[rail]);
  paintBank();
}

function isVisit(mode) {
  return shopVisit(mode);
}

function hidePanel() {
  panel.hidden = true;
  panel.innerHTML = "";
  panel.classList.remove("swap-pop", "stall-pop", "mint-board", "si-pop");
  stopMintWatch();
  hideLayerPop();
  const shade = document.getElementById("bank-shade");
  if (shade) shade.hidden = true;
}

function veilRoom() {
  const veil = document.getElementById("veil");
  if (!veil) return;
  veil.style.background = "";
  veil.style.transition = "none";
  veil.style.opacity = "1";
  void veil.offsetWidth;
  veil.style.transition = "opacity 0.48s ease";
  veil.style.opacity = "0";
}

function enterVenue(shop) {
  if (!shopVisit(shop)) return;
  if (shop === "mint" || shop === "bank" || shop === "groceries" || shop === "paper") {
    if (state.mode === shop && state.venue === shop && state.inside) return;
    const changed = state.venue !== shop || !state.inside;
    if (shop !== "cinema") stopShow(true);
    if (changed) veilRoom();
    openMode(shop);
    return;
  }
  if (shop !== "cinema") stopShow(true);
  const changed = state.venue !== shop || !state.inside;
  if (changed) veilRoom();
  state.path = [];
  state.arrived = null;
  if (state.venue !== shop) {
    state.seated = false;
    state.huntSpoke = false;
  }
  state.venue = shop;
  state.inside = true;
  if (state.mode !== "world" && state.mode !== shop) {
    hidePanel();
    state.mode = "world";
  }
  markRoom();
  paintChrome();
  if (state.mode !== shop) {
    const hint = ENTRY_HINT[shop];
    if (hint) say(hint);
  }
}

function arriveVisit(shop) {
  enterVenue(shop);
}

function enterVisit(shop) {
  enterVenue(shop);
}

function closeCounter() {
  if (!isVisit(state.mode)) return;
  hidePanel();
  state.mode = "world";
  markRoom();
  paintChrome();
}

function placeExitHtml() {
  return '<button type="button" id="place-exit">Exit to the square</button>';
}

function placeActs(closeHtml) {
  return '<div class="stall-acts">' + (closeHtml || "") + placeExitHtml() + "</div>";
}

function wirePlaceExit() {
  const exit = document.getElementById("place-exit");
  if (exit) exit.onclick = () => openMode("world");
}

function reelVideo() {
  return worldView && worldView.cinemaVideo ? worldView.cinemaVideo() : null;
}

function snacksOpen() {
  if (state.snacksOpen == null) return !phoneLayout();
  return state.snacksOpen === true;
}

function markShow() {
  const root = document.querySelector(".kw");
  if (root) root.classList.toggle("watching", !!state.watching);
  const card = document.getElementById("show");
  if (card) card.hidden = !state.watching && !state.ticketAsk;
  const pay = document.getElementById("show-pay");
  if (pay) pay.hidden = !state.ticketAsk;
  const reel = card && card.querySelector(".show-reel");
  if (reel) reel.hidden = !state.watching;
  const open = !!state.watching && snacksOpen();
  const box = document.getElementById("show-snacks-box");
  if (box) box.hidden = !open;
  const label = card && card.querySelector(".show-label");
  if (label) label.hidden = !open;
  const snacks = document.getElementById("show-snacks");
  if (snacks) snacks.hidden = !open;
  const tab = document.getElementById("show-snacks-tab");
  if (tab) tab.hidden = !state.watching || open;
  const shut = document.getElementById("show-snacks-close");
  if (shut) shut.hidden = !open;
  const list = document.getElementById("show-list");
  if (list && !state.watching) list.hidden = true;
}

function cinemaShop() {
  const fromHome = ((state.home && state.home.shops) || []).find((item) => item.id === "cinema");
  if (fromHome && fromHome.items && fromHome.items.some((item) => item.sku === "reel")) return fromHome;
  return SHOPS.find((item) => item.id === "cinema");
}

function paintShow() {
  const now = document.getElementById("show-now");
  const clip = REELS[state.reelAt] || REELS[0];
  if (now) {
    now.textContent = state.watching && clip ? REEL_CAPTION : "Ticket";
  }
  paintReelList();
  const rail = payRail(state.shopRail);
  const rails = document.getElementById("show-rails");
  if (rails) rails.innerHTML = railBarHtml(rail);
  const shop = cinemaShop();
  const ticket = shop && shop.items ? shop.items.find((item) => item.sku === "reel") : null;
  const pay = document.getElementById("show-pay");
  if (pay && ticket) {
    pay.innerHTML = "<p>The ticket is " + esc(formatCents(ticket.cents)) + " on this ledger.</p><p class=\"fine\">" + esc(SWAP_PAY) + "</p>" + olafFine(rail) + saleButton(rail, "cinema", "reel", ticket.cents, ticket.name, false);
  }
  const box = document.getElementById("show-snacks");
  if (!box || !shop) return;
  const items = shop.items.filter((item) => item.sku !== "reel");
  box.innerHTML = items.map((item) => saleButton(rail, "cinema", item.sku, item.cents, item.name, true)).join("");
}

function paintReelList() {
  const list = document.getElementById("show-list");
  if (!list) return;
  if (list.dataset.ready !== "1") {
    list.innerHTML = REELS.map((clip, i) => {
      return '<button type="button" data-reel="' + i + '">' + esc(REEL_CAPTION) + "</button>";
    }).join("");
    list.dataset.ready = "1";
  }
  for (const btn of list.querySelectorAll("[data-reel]")) {
    btn.classList.toggle("on", Number(btn.getAttribute("data-reel")) === state.reelAt);
  }
  const on = list.querySelector(".on");
  if (on && !list.hidden && on.scrollIntoView) on.scrollIntoView({ block: "nearest" });
}

function fitReel(video, clip) {
  if (!worldView || !worldView.fitCinema || !clip) return;
  const same = video && video.getAttribute("src") === clip.src && video.videoWidth > 0 && video.videoHeight > 0;
  worldView.fitCinema(same ? video.videoWidth : clip.w, same ? video.videoHeight : clip.h);
}

function warmAhead(index) {
  if (!worldView || !worldView.warmCinema) return;
  const n = REELS.length;
  if (n < 2) return;
  const next = reelStep(index, n, 1);
  const after = reelStep(next, n, 1);
  const keep = new Set();
  if (REELS[next]) keep.add(REELS[next].src);
  if (REELS[after]) keep.add(REELS[after].src);
  if (REELS[next]) worldView.warmCinema(REELS[next].src, keep);
  if (after !== next && REELS[after]) worldView.warmCinema(REELS[after].src, keep);
}

function playReelAt(index, paint) {
  const clip = REELS[index];
  if (!clip) return;
  state.reelAt = index;
  const play = document.getElementById("show-play");
  if (play) play.hidden = true;
  const start = (video) => {
    if (state.reelAt !== index) return;
    if (!video) {
      if (play) play.hidden = false;
      return;
    }
    fitReel(video, clip);
    video.muted = false;
    try { video.currentTime = 0; } catch (err) { /* the file may still be opening */ }
    bindReel();
    const pending = video.play();
    if (pending && pending.catch) pending.catch(() => { if (play) play.hidden = false; });
    warmAhead(index);
  };
  const opening = worldView && worldView.cueCinema ? worldView.cueCinema(clip.src) : null;
  if (paint) paintShow();
  else {
    const now = document.getElementById("show-now");
    if (now && state.watching) now.textContent = REEL_CAPTION;
    paintReelList();
  }
  if (opening) {
    opening.then(start);
    return;
  }
  const video = reelVideo();
  if (!video) return;
  if (video.getAttribute("src") !== clip.src) video.src = clip.src;
  start(video);
}

function primeReel() {
  const clip = REELS[0];
  if (!clip) return;
  state.reelAt = 0;
  const arm = (video) => {
    if (!video) return;
    video.muted = true;
    fitReel(video, clip);
    const pending = video.play();
    if (pending && pending.catch) pending.catch(() => {});
    warmAhead(0);
  };
  if (worldView && worldView.cueCinema) {
    worldView.cueCinema(clip.src).then(arm);
    return;
  }
  const video = reelVideo();
  if (!video) return;
  if (video.getAttribute("src") !== clip.src) video.src = clip.src;
  arm(video);
}

function beginShow(fromStart) {
  if (isVisit(state.mode)) closeCounter();
  state.seated = true;
  state.ticketAsk = false;
  if (fromStart) state.reelAt = 0;
  state.watching = true;
  const video = reelVideo();
  if (fromStart && video) {
    try { video.currentTime = 0; } catch (err) { /* the file may still be opening */ }
  }
  markShow();
  playReelAt(state.reelAt || 0, true);
}

function stopShow(leave) {
  const was = state.watching || state.showPaid || state.ticketAsk;
  state.watching = false;
  state.ticketAsk = false;
  if (leave && worldView && worldView.clearCinema) worldView.clearCinema();
  else if (worldView && worldView.pauseCinema) worldView.pauseCinema();
  else {
    const video = reelVideo();
    if (video) video.pause();
    if (leave && video) {
      video.removeAttribute("src");
      video.load();
    }
  }
  if (leave) {
    state.showPaid = false;
    state.reelAt = 0;
  }
  markShow();
  return was;
}

function offerTicket() {
  state.seated = true;
  state.ticketAsk = true;
  state.watching = false;
  markShow();
  paintShow();
}

function armShuffledReel() {
  state.reelAt = reelShuffle(state.reelAt || 0, REELS.length, Math.random());
  reelArmed = true;
  state.seated = true;
  state.ticketAsk = false;
  state.watching = true;
  markShow();
  playReelAt(state.reelAt, true);
}

function buyReel() {
  reelArmed = false;
  armOnOk = armShuffledReel;
  spend(payRail(state.shopRail), "cinema", "reel").finally(() => {
    armOnOk = null;
    if (!state.showPaid) {
      reelArmed = false;
      state.watching = false;
      if (worldView && worldView.pauseCinema) worldView.pauseCinema();
      state.ticketAsk = true;
      markShow();
      paintShow();
    }
  });
}

function bindReel() {
  const video = reelVideo();
  if (video && !video.dataset.bound) {
    video.dataset.bound = "1";
    let reelErrors = 0;
    const clipNow = () => REELS[state.reelAt];
    video.addEventListener("ended", () => {
      if (!state.watching || reelVideo() !== video) return;
      reelErrors = 0;
      const next = reelStep(state.reelAt, REELS.length, 1);
      if (next === 0) say("The reel starts again.");
      playReelAt(next);
    });
    video.addEventListener("error", () => {
      if (!state.watching) return;
      if (video.error && video.error.code === 1) return;
      const clip = clipNow();
      const src = video.getAttribute("src") || "";
      if (reelVideo() !== video && (!clip || src !== clip.src)) return;
      reelErrors += 1;
      if (reelErrors >= REELS.length) {
        say("This film did not start.", true);
        const play = document.getElementById("show-play");
        if (play) play.hidden = false;
        return;
      }
      playReelAt(reelStep(state.reelAt, REELS.length, 1));
    });
    video.addEventListener("playing", () => {
      if (reelVideo() !== video) return;
      reelErrors = 0;
      const play = document.getElementById("show-play");
      if (play) play.hidden = true;
    });
    video.addEventListener("loadedmetadata", () => {
      if (reelVideo() !== video) return;
      const clip = clipNow();
      if (!clip || video.getAttribute("src") !== clip.src) return;
      if (video.videoWidth > 0 && video.videoHeight > 0) fitReel(video, clip);
    });
  }
  const card = document.getElementById("show");
  if (!card || card.dataset.reelBound) return;
  card.dataset.reelBound = "1";
  card.addEventListener("click", (ev) => {
    if (ev.target.closest("#show-snacks-close")) {
      state.snacksOpen = false;
      markShow();
      return;
    }
    if (ev.target.closest("#show-snacks-tab")) {
      state.snacksOpen = true;
      markShow();
      return;
    }
    const snack = ev.target.closest("[data-snack]");
    const pick = ev.target.closest("[data-rail-pick]");
    if (pick) {
      setShopRail(pick.getAttribute("data-rail-pick"));
      return;
    }
    if (ev.target.closest("[data-rails]")) {
      openRailsNote();
      return;
    }
    const blocked = ev.target.closest("[data-short]");
    if (blocked) {
      punch("shake");
      say(blocked.getAttribute("data-short"), true);
      return;
    }
    const pay = ev.target.closest("[data-pay]");
    if (pay) {
      if (pay.getAttribute("data-sku") === "reel") buyReel();
      else spend(pay.getAttribute("data-pay"), pay.getAttribute("data-shop"), pay.getAttribute("data-sku"));
      return;
    }
    if (snack) {
      spend(payRail(state.shopRail), "cinema", snack.getAttribute("data-snack"));
      return;
    }
    if (ev.target.closest("#show-play")) {
      playReelAt(state.reelAt || 0);
      return;
    }
    if (ev.target.closest("#show-prev")) {
      playReelAt(reelStep(state.reelAt, REELS.length, -1));
      return;
    }
    if (ev.target.closest("#show-next")) {
      playReelAt(reelStep(state.reelAt, REELS.length, 1));
      return;
    }
    if (ev.target.closest("#show-shuffle")) {
      playReelAt(reelShuffle(state.reelAt, REELS.length, Math.random()));
      return;
    }
    const picked = ev.target.closest("[data-reel]");
    if (picked) {
      playReelAt(Number(picked.getAttribute("data-reel")));
      return;
    }
    if (ev.target.closest("#show-over")) {
      const list = document.getElementById("show-list");
      if (list) {
        list.hidden = !list.hidden;
        paintReelList();
      }
      return;
    }
    if (ev.target.closest("#show-exit")) openMode("world");
    if (ev.target.closest("#show-leave")) stopShow(false);
  });
}

function openMode(mode) {
  if (mode !== "cinema") stopShow(true);
  const enteringBank = mode === "bank" && state.mode !== "bank";
  const enteringShop = isVisit(mode) && mode !== "bank" && state.mode !== mode;
  const wasInside = !!state.venue || state.inside;
  if (wasInside && !isVisit(mode)) veilRoom();
  if (mode === "world") {
    const leaving = !!state.venue || state.inside || isVisit(state.mode);
    if (leaving || state.mode !== "world") state.arrived = null;
    if (leaving) {
      state.path = [];
      state.bankClerk = "";
    }
    state.venue = "";
    state.inside = false;
    state.seated = false;
    state.huntSpoke = false;
  } else if (isVisit(mode)) {
    state.venue = mode;
    state.inside = true;
  } else {
    state.venue = "";
    state.inside = false;
    state.seated = false;
    state.huntSpoke = false;
    if (state.mode !== "world") state.arrived = null;
  }
  state.mode = mode;
  if (mode === "olaf") {
    if (location.hash !== "#olaf") {
      history.replaceState(null, "", location.pathname + location.search + "#olaf");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    }
  } else if (location.hash === "#olaf") {
    history.replaceState(null, "", location.pathname + location.search);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  }
  if (mode !== "mint") stopMintWatch();
  if (mode !== "layer") hideLayerPop();
  markRoom();
  paintChrome();
  const shade = document.getElementById("bank-shade");
  const sheet = mode === "mint" || mode === "layer" || mode === "kachat" || mode === "vault" || mode === "pool" || mode === "sistream" || mode === "raw";
  panel.classList.toggle("swap-pop", mode === "bank" || mode === "olaf");
  panel.classList.toggle("si-pop", mode === "sistream" || mode === "raw");
  panel.classList.toggle("stall-pop", ((isVisit(mode) && mode !== "bank") || sheet) && mode !== "sistream" && mode !== "raw");
  panel.classList.toggle("mint-board", mode === "mint" || mode === "groceries" || mode === "paper");
  if (shade) shade.hidden = !(isVisit(mode) || sheet || mode === "olaf");
  if (mode === "world") {
    panel.hidden = true;
    panel.innerHTML = "";
    return;
  }
  panel.hidden = false;
  if (mode === "mint") {
    paintMint();
    startMintWatch();
  }
  else if (mode === "paper") paintPaper();
  else if (mode === "layer") {
    paintLayer();
    refreshLayer();
  }
  else if (mode === "kachat") {
    paintKachat();
    refreshChat();
  }
  else if (mode === "vault") {
    paintVault();
    refreshVault();
  }
  else if (mode === "pool") {
    paintPool();
    refreshPool();
  }
  else if (mode === "bank") {
    if (enteringBank && !keepClerk) {
      state.bankClerk = "";
      state.bankShutter = performance.now();
    }
    paintBank();
    refreshBankHunts();
  } else if (mode === "olaf") paintOlaf();
  else if (mode === "rules") paintRules();
  else if (mode === "bench") paintBench();
  else if (mode === "guide") paintGuide();
  else if (mode === "raw") paintRaw();
  else if (mode === "sistream") paintStream();
  else {
    if (enteringShop && mode !== "hunt") {
      const shop = (state.home && state.home.shops ? state.home.shops : []).find((item) => item.id === mode);
      const keeper = shop ? shop.keeper : (map.npcs.find((npc) => npc.shop === mode) || {}).name;
      say((keeper || "The keeper") + " is at the counter.");
    }
    if (mode === "hunt") {
      paintHunt();
      refreshHuntBook();
    } else if (mode === "groceries") paintMarket();
    else paintShop(mode);
  }
}

function splitCents(total, backed) {
  const have = BigInt(total || 0);
  const lock = BigInt(backed || 0);
  const purse = have > lock ? have - lock : 0n;
  return { have, lock, purse };
}

function balanceSheet() {
  const kas = !state.id.address ? "—" : state.kasSompi == null ? "…" : formatTkas(state.kasSompi) + " tKAS";
  const poc = splitCents(state.account && state.account.poc, state.account && state.account.pocBacked);
  const kusdt = splitCents(state.account && state.account.kusdt, state.account && state.account.kusdtBacked);
  const lockedKas = state.account ? formatTkas(state.account.liability) + " tKAS is locked behind the tags" : "";
  const frozen = state.account && state.account.kusdtFrozen ? " · frozen" : "";
  return (
    '<div class="balances">' +
    "<p><strong>tKAS</strong> " + esc(kas) + "</p>" +
    "<p><strong>POCencept stable</strong> " + esc(formatCents(poc.have)) + " · locked " + esc(formatCents(poc.lock)) + " · purse " + esc(formatCents(poc.purse)) + "</p>" +
    "<p><strong>KUSDT stable</strong> " + esc(formatCents(kusdt.have)) + " · locked " + esc(formatCents(kusdt.lock)) + " · purse " + esc(formatCents(kusdt.purse)) + esc(frozen) + "</p>" +
    "<p><strong>OLAF</strong> " + esc(state.account ? formatCents(olafHeld()) : "—") + "</p>" +
    (lockedKas ? '<p class="fine">' + esc(lockedKas) + "</p>" : "") +
    "</div>"
  );
}

function saleButton(rail, shop, sku, cents, name, withName) {
  const names = RAIL_NAMES;
  const sompi = quoteSompi(cents);
  const kas = sompi == null ? "quote down" : formatTkas(sompi) + " tKAS";
  const price = rail === "kas" ? kas : formatCents(cents) + " " + names[rail];
  const label = (text) => withName ? name + " · " + text : text;
  const blocked = (text, short) =>
    '<button type="button" class="buy short" data-short="' + esc(short) + '">' + esc(label(text)) + "</button>";
  if (rail === "kusdt" && state.account && state.account.kusdtFrozen) {
    return blocked("KUSDT is frozen", "KUSDT is frozen. POCencept and tKAS still spend.");
  }
  if (canPay(rail, cents) === false) {
    const have = rail === "kas"
      ? BigInt(state.kasSompi || 0)
      : rail === "olaf"
        ? olafHeld()
        : BigInt(rail === "kusdt" ? (state.account && state.account.kusdt) || 0 : (state.account && state.account.poc) || 0);
    const line = shortRail(rail, have);
    return blocked(line, line);
  }
  const caption = sku === "keys"
    ? LOT_LINE + " · " + price
    : (withName ? name + " · " + price : "Buy · " + price);
  return '<button type="button" class="buy" data-pay="' + rail + '" data-shop="' + shop + '" data-sku="' + sku + '">' + esc(caption) + "</button>";
}

function setShopRail(rail) {
  if (rail !== "kas" && rail !== "poc" && rail !== "kusdt" && rail !== "olaf") return;
  state.shopRail = payRail(rail);
  if (state.mode === "groceries") paintMarket();
  else if (isVisit(state.mode) && state.mode !== "hunt") paintShop(state.mode);
  paintShow();
  if (state.flightStart && !state.cruiseStart) {
    const box = document.getElementById("flight-planets");
    if (box) box.dataset.sig = "";
    paintPlanets();
  }
}

function fillRailsNote() {
  const title = document.getElementById("rails-title");
  const body = document.getElementById("rails-body");
  if (title) title.textContent = RAILS_NOTE.title;
  if (!body || body.dataset.ready === "1") return;
  const links = RAILS_NOTE.links
    .map(([label, href]) => '<a href="' + esc(href) + '" target="_blank" rel="noopener">' + esc(label) + "</a>")
    .join(" · ");
  body.innerHTML = RAILS_NOTE.lines.map((line) => "<p>" + esc(line) + "</p>").join("") +
    "<h3>" + esc(OLAF_NOTE.title) + "</h3>" +
    OLAF_NOTE.lines.map((line) => "<p>" + esc(line) + "</p>").join("") +
    "<p>" + links + "</p>";
  body.dataset.ready = "1";
}

function openRailsNote() {
  fillRailsNote();
  const note = document.getElementById("rails-note");
  if (note) note.hidden = false;
  const close = document.getElementById("rails-close");
  if (close) close.focus();
}

function closeRailsNote() {
  const note = document.getElementById("rails-note");
  if (note) note.hidden = true;
}

function olafHeld() {
  return BigInt(state.olafCents || 0);
}

async function ensureOlafKey() {
  const saved = readOlafKey();
  if (saved) return saved;
  const made = await createIdentity();
  localStorage.setItem("sq1984-olaf-v2", JSON.stringify({
    spendSecret: made.spendSecret,
    privateJwk: made.privateJwk,
    publicKeyHex: made.publicKeyHex,
  }));
  state.olafCode = made.code;
  return made;
}

function readOlafKey() {
  try {
    const raw = localStorage.getItem("sq1984-olaf-v2");
    if (!raw) return null;
    const saved = JSON.parse(raw);
    if (!saved || !saved.spendSecret || !saved.privateJwk || !saved.publicKeyHex) return null;
    const ownerTag = ownerTagOf(saved.spendSecret);
    return {
      spendSecret: saved.spendSecret,
      privateJwk: saved.privateJwk,
      publicKeyHex: saved.publicKeyHex,
      ownerTag,
      code: receiveCodeOf(saved.publicKeyHex, ownerTag),
    };
  } catch {
    return null;
  }
}

async function refreshOlaf(quiet) {
  const body = await api("/api/1984/olaf");
  if (!body || !body.ok) return;
  try {
    const id = await ensureOlafKey();
    state.olafCode = id.code;
    state.olafNotes = await scanNotes(id, body.notes || [], body.nullifiers || []);
    state.olafCents = state.olafNotes.reduce((total, note) => total + BigInt(note.cents), 0n);
  } catch {
    state.olafNotes = [];
    state.olafCents = 0n;
  }
  if (!quiet) paintChrome();
}

async function finishOlafPending() {
  const rows = (state.account && state.account.olafPending) || [];
  if (!rows.length || state.olafClaiming) return;
  state.olafClaiming = true;
  try {
    const id = await ensureOlafKey();
    for (const row of rows) {
      const note = await createDepositNote(id, row.cents, row.sompi);
      const body = await post("/api/1984/olaf/shield", { txid: row.txid, note, token: guestToken() });
      if (!body.ok) {
        say(body.error || "The shielded note is still waiting.", true);
        return;
      }
    }
    const again = await api("/api/1984/account?address=" + encodeURIComponent(state.id.address));
    if (again.ok) state.account = again.account;
    await refreshOlaf(true);
  } catch (err) {
    say((err && err.message) || "The shielded note is still waiting.", true);
  } finally {
    state.olafClaiming = false;
  }
}

async function copyOlafText(value, okLine) {
  try {
    await navigator.clipboard.writeText(value);
    say(okLine);
  } catch {
    say(okLine + " " + value);
  }
}

function olafDeskHtml() {
  const code = state.olafCode || "";
  const hint = code
    ? "Ready to copy. It ends in " + code.slice(-6) + "."
    : "The receive code appears when this page opens.";
  return '<div class="olaf-bank">' +
    '<div class="olaf-hero">' +
    '<p class="olaf-bal"><strong>' + esc(formatCents(olafHeld())) + '</strong><span>in this browser</span></p>' +
    '<p class="fine">1.00 is one dollar of tKAS at the quote when the note was made.</p>' +
    "</div>" +
    '<section class="olaf-step olaf-get">' +
    "<h3>Get</h3>" +
    '<p class="fine">The bank swaps tKAS into this note. It does not redeem it. POCencept and KUSDT stay on the bank.</p>' +
    '<button type="button" id="olaf-bank">Swap tKAS for OLAF</button>' +
    "</section>" +
    '<section class="olaf-step olaf-receive">' +
    "<h3>Receive</h3>" +
    '<p class="fine" id="olaf-code">' + esc(hint) + "</p>" +
    '<button type="button" id="olaf-copy-code">Copy receive code</button>' +
    "</section>" +
    '<section class="olaf-step olaf-send">' +
    "<h3>Send</h3>" +
    '<label>Amount, like 1.00<input id="olaf-send-amt" inputmode="decimal" autocomplete="off" placeholder="1.00"></label>' +
    '<label>Their receive code<textarea id="olaf-send-to" rows="2" autocomplete="off" placeholder="Paste their receive code"></textarea></label>' +
    '<button type="button" id="olaf-send">Send privately</button>' +
    "</section>" +
    '<details class="olaf-key">' +
    "<summary>Spend key</summary>" +
    '<p class="fine">This key spends every OLAF note in this browser. Copy it before you clear the browser. A lost key cannot be reset.</p>' +
    '<button type="button" id="olaf-copy-key">Copy spend key</button>' +
    "</details></div>";
}

function wireOlafDesk() {
  const code = document.getElementById("olaf-copy-code");
  const key = document.getElementById("olaf-copy-key");
  const send = document.getElementById("olaf-send");
  if (code) code.onclick = () => {
    const id = readOlafKey();
    if (!id) {
      say("The receive code is not ready yet.", true);
      return;
    }
    copyOlafText(id.code, "Receive code copied.");
  };
  if (key) key.onclick = () => {
    const id = readOlafKey();
    if (!id) {
      say("The spend key is not ready yet.", true);
      return;
    }
    copyOlafText(id.spendSecret, "Spend key copied. It spends every OLAF note in this browser.");
  };
  if (send) send.onclick = () => {
    sendOlaf().catch((err) => say((err && err.message) || "The private send did not land.", true));
  };
}

async function sendOlaf() {
  if (!requireId()) return;
  let cents;
  try {
    cents = parseDollars(fieldValue("olaf-send-amt"));
  } catch (err) {
    say(err.message, true);
    return;
  }
  const code = fieldValue("olaf-send-to");
  const id = await ensureOlafKey();
  await refreshOlaf(true);
  const plan = await planOlafSend(id, state.olafNotes, cents, code);
  const body = await post("/api/1984/olaf/send", { inputs: plan.inputs, outputs: plan.outputs, token: guestToken() });
  if (!body.ok) {
    say(body.error || "The private send did not land.", true);
    return;
  }
  say("Sent " + formatCents(cents) + " OLAF. The pool total stayed the same.");
  await refreshOlaf(true);
  paintChrome();
  if (state.mode === "olaf") paintOlaf();
  else if (counterFace(state.mode) === "bank") paintBank();
}

function paintOlaf() {
  panel.innerHTML =
    '<div class="swap">' +
    payingAddressHtml() +
    '<div class="swap-head"><h2>OLAF</h2>' + placeActs('<button type="button" id="olaf-close">Close</button>') + "</div>" +
    olafDeskHtml() +
    "</div>";
  wireOlafDesk();
  const shut = document.getElementById("olaf-close");
  if (shut) shut.onclick = () => openMode("world");
  const toBank = document.getElementById("olaf-bank");
  if (toBank) toBank.onclick = () => {
    dexFrom = "kas";
    dexTo = "olaf";
    state.bankClerk = "";
    openMode("bank");
  };
  wirePlaceExit();
}

function listedCents(shop, sku) {
  const place = ((state.home && state.home.shops) || []).find((item) => item.id === shop);
  const row = place && (place.items || []).find((item) => item.sku === sku);
  if (!row || row.cents == null) throw new Error("That item is not on this counter.");
  return row.cents;
}

async function olafPayPlan(cents) {
  const id = await ensureOlafKey();
  await refreshOlaf(true);
  return planOlafSpend(id, state.olafNotes, cents);
}

async function depositOlafGuest(amountText) {
  const id = await ensureOlafKey();
  let preview = await post("/api/1984/guest/convert", {
    token: state.id.token,
    rail: "olaf",
    amount: amountText,
  }, 90000);
  if (!preview || !preview.ready) return preview;
  let note = await createDepositNote(id, preview.cents, preview.sompi);
  let body = await post("/api/1984/guest/convert", {
    token: state.id.token,
    rail: "olaf",
    amount: amountText,
    note,
  }, 90000);
  const mismatch = body && body.error && String(body.error).match(/cents (\d+) sompi (\d+)/);
  if (mismatch) {
    note = await createDepositNote(id, mismatch[1], mismatch[2]);
    body = await post("/api/1984/guest/convert", {
      token: state.id.token,
      rail: "olaf",
      amount: amountText,
      note,
    }, 90000);
  }
  if (body && body.pending) {
    note = await createDepositNote(id, body.cents, body.sompi);
    body = await post("/api/1984/olaf/shield", { txid: body.txid, note, token: state.id.token });
  }
  return body;
}

async function depositOlafWallet(sompi, txid) {
  if (!state.oracle) throw new Error("The live price is not in yet.");
  const id = await ensureOlafKey();
  let cents = centsForSompi(sompi, state.oracle);
  let note = await createDepositNote(id, cents, sompi);
  let body = await post("/api/1984/convert", { rail: "olaf", txid, note });
  const mismatch = body && body.error && String(body.error).match(/cents (\d+) sompi (\d+)/);
  if (body && body.pending) {
    note = await createDepositNote(id, body.cents, body.sompi);
    body = await post("/api/1984/olaf/shield", { txid: body.txid || txid, note, token: guestToken() });
  } else if (mismatch) {
    note = await createDepositNote(id, mismatch[1], mismatch[2]);
    body = await post("/api/1984/convert", { rail: "olaf", txid, note });
  }
  return body;
}

function olafFine(rail) {
  return rail === "olaf" ? '<p class="fine">' + esc(OLAF_PAY_LINE) + "</p>" : "";
}

function canPay(rail, cents) {
  if (rail === "olaf") {
    if (!state.id.address) return null;
    return olafHeld() >= BigInt(cents);
  }
  if (rail === "kas") {
    const sompi = quoteSompi(cents);
    if (sompi == null || state.kasSompi == null) return null;
    return BigInt(state.kasSompi) >= sompi;
  }
  if (!state.account) return null;
  const have = BigInt(rail === "kusdt" ? state.account.kusdt || 0 : state.account.poc || 0);
  return have >= BigInt(cents);
}

const STALL_FACE = {
  cafe: { tint: "#8d3b2f", letter: "C" },
  restaurant: { tint: "#8a5a2a", letter: "T" },
  groceries: { tint: "#3d6b45", letter: "M" },
  roadster: { tint: "#6e2430", letter: "R" },
  paper: { tint: "#1a4a3c", letter: "P" },
};

function goodsMark(sku) {
  const marks = {
    water: ["#1c4a5c", "#9fd4ea", "M32 8c9 14 16 20 16 32a16 16 0 1 1-32 0C16 28 23 22 32 8z"],
    coffee: ["#4a2a1c", "#f4efe6", "M18 24h22v16a10 10 0 0 1-10 10h-2a10 10 0 0 1-10-10zm22 4h6a6 6 0 0 1 0 12h-6"],
    tea: ["#2a4030", "#d7e6c8", "M20 22h20l-2 26H22zm6-10c2 4 2 6 0 10m8-10c2 4 2 6 0 10"],
    bun: ["#6a4020", "#e7c27a", "M16 36c0-12 8-20 16-20s16 8 16 20z"],
    soup: ["#3a2414", "#e7c27a", "M14 28h36c-2 14-8 22-18 22S16 42 14 28zm6-8c4 2 6 2 8 0m8 0c2 2 4 2 8 0"],
    supper: ["#3a2414", "#f4efe6", "M12 30h40v6H12zm6 6h28l-2 16H20z"],
    cake: ["#5a3028", "#f0c0c8", "M16 28h32v20H16zm0-8h32v8H16m8-8v-6m8 6v-8m8 8v-6"],
    pebble: ["#3a342c", "#c8beb0", "M22 40c-6-2-8-10-4-16 4-8 14-10 20-4 8 6 8 16 2 20-4 4-12 2-18 0z"],
    bread: ["#6a4020", "#e0b060", "M14 36c0-10 8-16 18-16s18 6 18 16v6H14z"],
    milk: ["#e8e4dc", "#f7f4ee", "M24 16h16l4 10v24H20V26zm2 14h12"],
    apples: ["#2a4030", "#d24a3a", "M22 36a10 10 0 1 1 8-16 10 10 0 1 1 8 16c-2 6-6 10-8 10s-6-4-8-10z"],
    keys: ["#6e2430", "#e7c27a", "M18 32a8 8 0 1 1 4 7v5h4v4h4v4H22v-12a8 8 0 0 1-4-8z"],
    postcard: ["#1c3a4a", "#f4efe6", "M12 18h40v28H12zm4 6h14v10H16zm18 2h14m-14 6h14m-14 6h10"],
    sit: ["#2a241c", "#f0a36a", "M16 40h32v6H16zm6-6h8V22h12v12h6l-4 8"],
    lap: ["#6e2430", "#e7c27a", "M10 36c8-14 36-14 44 0M18 36a6 6 0 1 0 0.1 0M46 36a6 6 0 1 0 0.1 0"],
  };
  const pair = marks[sku] || marks.pebble;
  return (
    '<svg class="good-mark" viewBox="0 0 64 64" aria-hidden="true">' +
    '<rect width="64" height="64" rx="8" fill="' + pair[0] + '"/>' +
    '<path d="' + pair[2] + '" fill="none" stroke="' + pair[1] + '" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>' +
    "</svg>"
  );
}

function paintShop(shopId) {
  const shop = (state.home && state.home.shops ? state.home.shops : []).find((item) => item.id === shopId);
  const fallback = map.npcs.find((npc) => npc.shop === shopId);
  if (!shop) {
    panel.innerHTML = '<div class="stall-head"><h2>' + esc(fallback ? fallback.name : "Shop") + "</h2>" + placeActs('<button type="button" id="stall-close">Close</button>') + "</div>" + balanceSheet() + "<p>The menu loads from the village ledger. " + esc(state.oracleError || "It is not reachable from this browser yet.") + "</p>";
    document.getElementById("stall-close").onclick = () => closeCounter();
    wirePlaceExit();
    return;
  }
  const rail = payRail(state.shopRail);
  const face = STALL_FACE[shop.id] || { tint: "#8a7040", letter: "S" };
  const rows = shop.items
    .map((item) => {
      const sompi = quoteSompi(item.cents);
      const kas = sompi == null ? "quote down" : formatTkas(sompi) + " tKAS";
      const button = saleButton(rail, shop.id, item.sku, item.cents, item.name, false);
      return (
        '<article class="good">' + goodsMark(item.sku) +
        "<div><strong>" + esc(item.name) + "</strong><span>" + esc(formatCents(item.cents)) +
        " on this ledger · " + esc(kas) + "</span></div>" + button + "</article>"
      );
    })
    .join("");
  const pasteOpen = shopTxid || (state.id && state.id.kind !== "guest");
  const txid = rail === "kas"
    ? '<details class="paid-already"' + (pasteOpen ? " open" : "") + '><summary>Already sent tKAS? Paste the txid</summary><textarea id="txid" rows="2">' + esc(shopTxid) + "</textarea></details>"
    : "";
  panel.innerHTML =
    '<div class="stall">' +
    '<div class="stall-head">' +
    '<svg class="stall-badge" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="10" fill="' + face.tint + '"/><text x="32" y="42" text-anchor="middle" fill="#f3e6c8" font-size="28" font-family="Georgia, serif">' + face.letter + "</text></svg>" +
    "<div><p class=\"stall-keeper\">" + esc(shop.keeper) + "</p><h2>" + esc(shop.name) + "</h2></div>" +
    placeActs('<button type="button" id="stall-close">Close</button>') + "</div>" +
    "<p>" + esc(shop.line) + "</p>" +
    balanceSheet() +
    railBarHtml(rail) +
    olafFine(rail) +
    rows + txid +
    "<p class=\"fine\">" + esc(payKind("shop")) + "</p>" +
    "<p class=\"fine\">" + esc(SWAP_PAY) + " No tKAS, go to the bank. No POCencept, or no KUSDT, go to the bank and swap.</p>" +
    "<p class=\"fine\">One rail for this buy. A buy asks on this page, then OK. The wallet opens only when you swap tKAS at the bank. The miner fee on that swap is 87 times the standard Testnet 10 rate, and it is extra KAS.</p></div>";
  document.getElementById("stall-close").onclick = () => closeCounter();
  wirePlaceExit();
  const pasted = document.getElementById("txid");
  if (pasted) pasted.addEventListener("input", () => {
    shopTxid = pasted.value.trim();
  });
}

let marketCard = "";
let marketSku = "";
let marketQuery = "";

function marketShop() {
  const lists = [state.home && state.home.shops, SHOPS];
  for (const list of lists) {
    const shop = (list || []).find((item) => item.id === "groceries");
    if (shop && (shop.items || []).some((item) => item.card)) return shop;
  }
  return ((state.home && state.home.shops) || SHOPS).find((item) => item.id === "groceries") || null;
}

function marketCards(shop) {
  const cards = [];
  const by = new Map();
  for (const item of shop.items) {
    const name = item.card || item.name;
    let row = by.get(name);
    if (!row) {
      row = { name, group: item.group || "Cards", items: [] };
      by.set(name, row);
      cards.push(row);
    }
    row.items.push(item);
  }
  for (const row of cards) row.items.sort((a, b) => a.cents - b.cents);
  return cards;
}

function paintMarketBook(cards) {
  const book = document.getElementById("market-book");
  if (!book) return;
  const scroll = book.scrollTop;
  const needle = marketQuery.trim().toLowerCase();
  const fit = cards.filter((row) => !needle || (row.name + " " + row.group).toLowerCase().includes(needle));
  const groups = [];
  for (const row of fit) {
    let group = groups.find((item) => item.name === row.group);
    if (!group) {
      group = { name: row.group, rows: [] };
      groups.push(group);
    }
    group.rows.push(row);
  }
  book.innerHTML = groups.length
    ? groups.map((group) => {
      const tiles = group.rows.map((row) => {
        const from = formatCents(row.items[0].cents);
        const on = row.name === marketCard ? " on" : "";
        return '<li class="mint-tile' + on + '"><button type="button" class="dex-market-row" data-card="' + esc(row.name) + '"><strong>' + esc(row.name) + '</strong><span>' + esc(row.group) + '</span><span>from ' + esc(from) + '</span></button></li>';
      }).join("");
      return '<div class="mint-section"><h3>' + esc(group.name) + '</h3><span>' + group.rows.length + '</span></div><ul class="dex-market">' + tiles + '</ul>';
    }).join("")
    : '<p class="mint-cap-note">' + (needle ? "No card matches." : "No card on this counter.") + "</p>";
  book.scrollTop = scroll;
}

function paintMarket() {
  const shop = marketShop();
  if (!shop) {
    paintShop("groceries");
    return;
  }
  const cards = marketCards(shop);
  if (marketCard && !cards.some((row) => row.name === marketCard)) marketCard = "";
  if (!marketCard && cards[0]) marketCard = cards[0].name;
  const picked = cards.find((row) => row.name === marketCard) || null;
  if (picked && !picked.items.some((item) => item.sku === marketSku)) marketSku = picked.items[0].sku;
  if (!picked) marketSku = "";
  const item = picked ? picked.items.find((row) => row.sku === marketSku) : null;
  const rail = payRail(state.shopRail);
  const findWas = document.activeElement && document.activeElement.id === "market-find";
  const sel = findWas ? [document.activeElement.selectionStart, document.activeElement.selectionEnd] : null;
  const amounts = picked
    ? '<div class="market-amounts">' + picked.items.map((row) => {
      const on = row.sku === marketSku ? " on" : "";
      return '<button type="button" class="market-amt' + on + '" data-face="' + esc(row.sku) + '">' + esc(row.face || formatCents(row.cents)) + "</button>";
    }).join("") + "</div>"
    : "<p>Select a card.</p>";
  const pay = item
    ? saleButton(rail, shop.id, item.sku, item.cents, item.name, true)
    : "";
  const pasteOpen = shopTxid || (state.id && state.id.kind !== "guest");
  const txid = rail === "kas"
    ? '<details class="paid-already"' + (pasteOpen ? " open" : "") + '><summary>Already sent tKAS? Paste the txid</summary><textarea id="txid" rows="2">' + esc(shopTxid) + "</textarea></details>"
    : "";
  panel.innerHTML =
    '<div class="dex"><div class="mint-desk">' +
    '<div class="swap-head"><h2>Market</h2>' + placeActs('<button type="button" id="stall-close">Close</button>') + "</div>" +
    '<div class="mint-work">' +
    '<div class="mint-trade">' +
    "<p class=\"stall-keeper\">" + esc(shop.keeper) + "</p>" +
    "<p>" + esc(shop.line) + "</p>" +
    (picked ? "<p><strong>" + esc(picked.name) + "</strong> · " + esc(picked.group) + "</p>" : "<p>Select a card.</p>") +
    '<p class="mint-cap-note">Select amount</p>' +
    amounts +
    railBarHtml(rail) +
    olafFine(rail) +
    pay + txid +
    '<p class="fine">Names are for identification. This desk is not Coinsbee and it is not those brands. A buy writes a ledger receipt on tKAS, POCencept, KUSDT, or OLAF. It does not email a brand code.</p>' +
    '<p class="fine"><a href="https://www.coinsbee.com/en/buy-gift-cards-with-kaspa/" target="_blank" rel="noopener">Coinsbee Kaspa checkout</a> is where a real code is sent. US face values. The region on that site can differ.</p>' +
    "</div>" +
    '<section class="mint-floor">' +
    '<label class="mint-find">Find a card<input id="market-find" type="search" spellcheck="false" autocomplete="off" placeholder="Amazon, Steam, Netflix" value="' + esc(marketQuery) + '"></label>' +
    '<div id="market-book"></div>' +
    "</section></div>" +
    '<div class="dex-yours"><span>Steps</span><span class="dex-chip">Card</span><span class="dex-chip">Amount</span><span class="dex-chip">Lane</span></div>' +
    "</div></div>";
  document.getElementById("stall-close").onclick = () => closeCounter();
  wirePlaceExit();
  const find = document.getElementById("market-find");
  if (find) {
    find.addEventListener("input", () => {
      marketQuery = find.value;
      paintMarketBook(marketCards(marketShop() || shop));
    });
    if (findWas) {
      find.focus();
      if (sel && sel[0] != null) find.setSelectionRange(sel[0], sel[1]);
    }
  }
  const pasted = document.getElementById("txid");
  if (pasted) pasted.addEventListener("input", () => {
    shopTxid = pasted.value.trim();
  });
  paintMarketBook(cards);
}

let lockDraft = "1";
let redeemDraft = "";
let swapNoteText = "Type an amount, then swap.";
let dexFrom = "kas";
let dexTo = "poc";
const DEX_ASSET = { kas: "tKAS", poc: "K Dollar", kdollar: "K Dollar", kusdt: "KUSDT", kusd: "KUSD", olaf: "OLAF" };

function dexVerb() {
  if (dexTo === "olaf") return "Shield";
  if ((dexFrom === "poc" || dexFrom === "kusdt" || dexFrom === "kusd") && dexTo === "kas") return "Redeem";
  return "Swap";
}
let swapNoteKind = "";
let swapBusy = false;
let swapTold = false;
let spendBusy = false;
let shopTxid = "";
let lockTxid = "";

function fieldValue(id) {
  const el = document.getElementById(id);
  return el ? el.value : "";
}

function rememberSwapFields() {
  const lockEl = document.getElementById("lock-amt");
  const redeemEl = document.getElementById("redeem-amt");
  if (lockEl) lockDraft = lockEl.value;
  if (redeemEl) redeemDraft = redeemEl.value;
}

function swapNote(text, kind) {
  swapNoteText = text;
  swapNoteKind = kind || "";
  const el = document.getElementById("swap-status");
  if (el) {
    el.textContent = text;
    el.className = "swap-status" + (swapNoteKind ? " " + swapNoteKind : "");
  }
  say(text, kind === "bad");
}

function linkedShorless(body) {
  const q = body && body.shorless;
  if (!q || !q.payLabel) return "";
  return " YOU PAY " + q.payLabel + ". YOU RECEIVE " + q.receiveLabel + ".";
}

function paintShorlessLines(el, q) {
  if (!el || !q) return;
  const via =
    q.via === "amm"
      ? "Shorless DEX AMM."
      : q.via === "ratio"
        ? "Shorless DEX ratio pair."
        : q.via === "instant"
          ? "Shorless DEX: classroom euro is 1:1 with K Dollar."
          : q.via === "put"
            ? "Shorless DEX: this put mints pool shares."
            : q.via === "take"
              ? "Shorless DEX: this take burns pool shares."
              : q.via === "spend"
                ? "Shorless DEX: this spend is a shop ticket, not a pool swap."
                : q.via === "open"
                  ? "Shorless DEX: this open spends the purse for Paper Hall escrow."
          : "Shorless DEX: live-price invoice. Put tKAS and K Dollar to swap on the AMM.";
  const ammNote =
    q.amm && q.amm.receiveLabel && q.amm.receiveLabel !== q.receiveLabel
      ? '<p class="fine">Shorless AMM would give ' +
        esc(q.amm.receiveLabel) +
        " for this size. Put and buy on the DEX to swap at that price.</p>"
      : "";
  el.innerHTML =
    "<p><strong>YOU PAY</strong> " + esc(q.payLabel) + "</p>" +
    "<p><strong>YOU RECEIVE</strong> " + esc(q.receiveLabel) + "</p>" +
    "<p><strong>FIAT FACE</strong> " + esc(q.fiatFace) + "</p>" +
    "<p>" + esc(q.slipLabel) + "</p>" +
    '<p class="fine">' + esc(via) + "</p>" +
    ammNote;
}

function paintLockPreview() {
  const el = document.getElementById("lock-preview");
  if (!el) return;
  let sompi;
  try {
    sompi = parseTkas(fieldValue("lock-amt"));
  } catch (err) {
    el.textContent = err.message;
    return;
  }
  if (!state.oracle) {
    el.textContent = formatTkas(sompi) + " tKAS. The live price is not in yet, so the tag amount is not known.";
    return;
  }
  const cents = centsForSompi(sompi, state.oracle);
  const tag = formatCents(cents);
  const price = "$" + Number(state.oracle).toFixed(4);
  if (cents <= 0n) {
    const need = sompiForCents(1n, state.oracle);
    el.textContent = formatTkas(sompi) + " tKAS is below 0.01 at " + price + ". Need at least " + formatTkas(need) + " tKAS to mint 0.01. Swap uses that floor.";
    return;
  }
  if (dexTo === "olaf") {
    el.textContent = formatTkas(sompi) + " tKAS shields about " + tag + " OLAF at " + price + ". 1.00 stays one dollar from that moment. The note stays in this browser.";
    return;
  }
  try {
    const q = shorlessQuoteForConvert({
      dex: poolBook(),
      sompi,
      from: "kas",
      to: "poc",
      oracle: state.oracle,
    });
    paintShorlessLines(el, q);
    const note = document.createElement("p");
    note.className = "fine";
    note.textContent = "Redeem returns this tKAS. A later price does not change the lock. Not Kaspa Dollar. Not a stablecoin.";
    el.appendChild(note);
  } catch (err) {
    el.textContent = formatTkas(sompi) + " tKAS becomes about " + tag + " K Dollar at " + price + ". Redeem returns this tKAS. A later price does not change the lock. Not Kaspa Dollar. Not a stablecoin.";
  }
}

function raiseLockToMintFloor(sompi) {
  if (!state.oracle) return sompi;
  const cents = centsForSompi(sompi, state.oracle);
  if (cents > 0n) return sompi;
  const need = sompiForCents(1n, state.oracle);
  if (need <= 0n) return sompi;
  lockDraft = formatTkas(need);
  const amt = document.getElementById("lock-amt");
  if (amt) amt.value = lockDraft;
  paintLockPreview();
  return need;
}

function clerkFigure(id) {
  if (id === "kas") {
    if (!state.id.address) return "—";
    if (state.kasSompi == null) return "…";
    return formatTkas(state.kasSompi) + " tKAS";
  }
  if (id === "olaf") return formatCents(olafHeld()) + " OLAF";
  if (id === "kusd") return formatCents(state.account && state.account.kusd) + " KUSD";
  if (!state.account) return "—";
  const cents = id === "poc" ? state.account.poc : state.account.kusdt;
  const frozen = id === "kusdt" && state.account.kusdtFrozen ? " · frozen" : "";
  return formatCents(cents) + frozen;
}

function bankFine() {
  const quote = state.oracle ? "Live KAS $" + Number(state.oracle).toFixed(4) + "." : "Live quote unavailable.";
  return '<p class="fine">' + esc(quote) + " Reserve " + esc(state.reserve) + ". Miner fee is extra KAS. " + esc(payingLine()) + "</p>";
}

function statusLine() {
  return '<p id="swap-status" class="swap-status' + (swapNoteKind ? " " + swapNoteKind : "") + '" role="status">' + esc(swapNoteText) + "</p>";
}

function swapLoadHtml() {
  return '<p class="swap-load" id="swap-load" hidden><span class="sspin" aria-hidden="true"></span><span id="swap-load-text">Kasware is opening.</span></p><ol id="swap-steps" class="swap-steps" hidden></ol>';
}

function showSteps(steps, index, headline) {
  const load = document.getElementById("swap-load");
  const text = document.getElementById("swap-load-text");
  const list = document.getElementById("swap-steps");
  const finished = index >= steps.length;
  if (load) load.hidden = finished;
  if (text) text.textContent = headline;
  if (!list) return;
  list.hidden = false;
  list.innerHTML = steps.map((name, i) => {
    const cls = i < index ? "done" : i === index ? "on" : "";
    return '<li class="' + cls + '">' + esc(name) + "</li>";
  }).join("");
}

function hideSteps() {
  const load = document.getElementById("swap-load");
  const list = document.getElementById("swap-steps");
  if (load) load.hidden = true;
  if (list) {
    list.hidden = true;
    list.innerHTML = "";
  }
}

function paintLedgerPreview() {
  const el = document.getElementById("ledger-preview");
  if (!el) return;
  const raw = fieldValue("redeem-amt").trim();
  if (!raw) {
    el.textContent = "Type an amount, like 1.00.";
    return;
  }
  try {
    const cents = parseDollars(raw);
    const account = state.account || {};
    const backed = dexFrom === "kusd"
      ? BigInt(account.kusd || 0)
      : BigInt(dexFrom === "kusdt" ? account.kusdtBacked || 0 : account.pocBacked || 0);
    const debt = dexFrom === "kusd"
      ? BigInt(account.kusdSompi || 0)
      : BigInt(dexFrom === "kusdt" ? account.kusdtLiability || 0 : account.pocLiability || 0);
    if (dexTo === "kas") {
      const sompi = lockShare(debt, backed, cents);
      el.textContent = sompi > 0n
        ? formatCents(cents) + " returns " + formatTkas(sompi) + " tKAS of the lock. A later price does not change that."
        : formatCents(cents) + " on this ledger. Practice coins do not come back as tKAS.";
      return;
    }
    el.textContent = formatCents(cents) + " swaps the tag. Locked tKAS moves with the locked part. The purse stays a purse.";
  } catch (err) {
    el.textContent = err.message;
  }
}

function bondWord(status) {
  if (status === "live") return "bond live";
  if (status === "unbonding") return "bond unbonding";
  return "bond gone";
}

async function fillBooksLine() {
  const line = document.getElementById("books-line");
  if (!line) return;
  const body = await api("/api/1984/statement");
  const bond = body && body.bond;
  const digest = body && body.statement;
  if (!body || body.ok === false || !digest) {
    line.textContent = "Books · " + bondWord(bond && bond.status);
    return;
  }
  const id = bond && bond.id ? bond.id : "";
  line.textContent = "Books · day " + body.day + " · " + digest + " · " + id + " · " + bondWord(bond && bond.status);
}

function paintBank() {
  rememberSwapFields();
  const clerk = state.bankClerk || "";
  const frozen = !!(state.account && state.account.kusdtFrozen);
  const close = placeActs('<button type="button" id="bank-close">Close</button>');
  const back = placeActs('<button type="button" id="clerk-back" data-clerk="">Back</button>');
  if (clerk === "kas" || clerk === "poc" || clerk === "kusdt") {
    dexFrom = clerk;
    if (dexTo === dexFrom || (dexTo === "olaf" && clerk !== "kas")) dexTo = dexFrom === "kas" ? "poc" : "kas";
  }
  let body;
  if (clerk === "books") {
    const poc = splitCents(state.account && state.account.poc, state.account && state.account.pocBacked);
    const kusdt = splitCents(state.account && state.account.kusdt, state.account && state.account.kusdtBacked);
    const card = (title, amount, detail) =>
      '<div class="swap-bal"><span>' + esc(title) + "</span><strong>" + esc(amount) + "</strong><small>" + esc(detail) + "</small></div>";
    body =
      '<div class="swap-head"><h2>The books</h2>' + back + "</div>" +
      railLegendHtml() +
      "<p>Locked tags came from a real tKAS send. That part can come back as tKAS.</p>" +
      "<p>The purse is practice coins. Shops spend the purse first. The purse does not come back as tKAS.</p>" +
      "<p>The public swap is tKAS against K Dollar. Old POCencept and KUSDT piles stay in this book. They are off the bank hall.</p>" +
      "<p>K Dollar has no freeze switch on this classroom. Redeem of tKAS already locked still pays.</p>" +
      "<p>The miner fee is always KAS. On a tKAS send it is extra. It is 87 times the standard Testnet 10 rate. The price is not reduced to pay the miner. A redeem does not take the fee out of the lock.</p>" +
      "<p>A tKAS payment smaller than the quote does not buy the item and does not mint a tag.</p>" +
      "<p>Sending the same accepted txid again, for the same address and the same purchase, returns the receipt already written. A different item or a different address with that txid is refused.</p>" +
      "<p>A lock writes the tag at the quote in that moment and has to increase the amount. Redeem returns the tKAS that was locked. A later quote does not reprice it. A negative threshold counts as zero. POCencept and KUSDT keep different extension commitments, so they do not mix. A freeze changes the KUSDT commitment. A funded test wallet on this tab locks tKAS in a SquarePeg covenant. The script returns that tKAS on redeem. A shop spend sends that share to the reserve. An exchange flips the rail and keeps the sompi. A pasted address still sends tKAS to the reserve, because this tab cannot sign that covenant. Practice coins stay on this square. KCC-20 is Final. The POCencept and KUSDT covenants are separate from this SquarePeg lock.</p>" +
      '<p id="books-line" class="fine">Books</p>' +
      '<div class="swap-bals">' +
      card("K Dollar", formatCents(poc.have), "locked " + formatCents(poc.lock) + " · purse " + formatCents(poc.purse)) +
      (BigInt(kusdt.have || 0) > 0n
        ? card("Old KUSDT", formatCents(kusdt.have), "off the hall. locked " + formatCents(kusdt.lock) + " · purse " + formatCents(kusdt.purse) + (frozen ? " · frozen" : ""))
        : "") +
      card("KUSD", formatCents(state.account && state.account.kusd), "locked tKAS " + formatTkas(state.account && state.account.kusdSompi) + ". No freeze.") +
      card("OLAF", formatCents(olafHeld()), "Shielded in this browser. 1.00 is one dollar from the quote when the note was made.") +
      "</div>" +
      '<div class="kw-row"><button type="button" id="purse" data-act>Practice purse</button><button type="button" id="freeze" data-act>' + (frozen ? "Thaw KUSDT" : "Freeze KUSDT") + "</button></div>" +
      statusLine() + bankFine();
  } else {
    const payKas = dexFrom === "kas";
    const verb = dexVerb();
    const redeemFrozen = frozen && dexFrom === "kusdt" && dexTo === "kas";
    const blocked = frozen && (dexFrom === "kusdt" || dexTo === "kusdt") && !redeemFrozen;
    const payId = payKas ? "lock-amt" : "redeem-amt";
    const payValue = payKas ? lockDraft : redeemDraft;
    const previewId = payKas ? "lock-preview" : "ledger-preview";
    const opt = (selected) => ["kas", "poc"].map((id) =>
      '<option value="' + id + '"' + (id === selected ? " selected" : "") + ">" + DEX_ASSET[id] + "</option>"
    ).join("");
    const kusdNote = dexFrom === "kusd" || dexTo === "kusd"
      ? '<p class="fine">KUSD locks tKAS at this quote. That tKAS stays until redeem. Send moves the claim. No freeze. Experimental. Testnet-10. Not Kaspa core.</p>' +
        (dexFrom === "kusd"
          ? '<div class="kw-row"><input id="kusd-to" placeholder="kaspatest address" autocomplete="off"><button type="button" id="kusd-send">Send</button></div>'
          : "")
      : "";
    body =
      '<div class="dex">' +
      '<div class="swap-head"><h2>' + verb + "</h2>" + close + "</div>" +
      railLegendHtml(dexFrom) +
      '<div class="dex-box"><div class="dex-box-top"><span>You pay</span><span>' + esc(clerkFigure(dexFrom)) + "</span></div>" +
      '<div class="dex-row"><input id="' + payId + '" class="dex-amt" value="' + esc(payValue) + '" inputmode="decimal" autocomplete="off" placeholder="0">' +
      '<select id="dex-from" class="dex-token">' + opt(dexFrom) + "</select></div></div>" +
      '<button type="button" id="dex-flip" class="dex-flip" aria-label="Flip">↓</button>' +
      '<div class="dex-box"><div class="dex-box-top"><span>You receive</span><span>' + esc(clerkFigure(dexTo)) + "</span></div>" +
      '<div class="dex-row"><p class="swap-preview dex-out" id="' + previewId + '"></p>' +
      '<select id="dex-to" class="dex-token">' + opt(dexTo) + "</select></div></div>" +
      (blocked ? '<p class="fine">KUSDT is frozen. Thaw it in the books before this swap.</p>' : "") +
      (redeemFrozen ? '<p class="fine">KUSDT is frozen. This redeem still returns the locked tKAS. The tag does not swap.</p>' : "") +
      '<div class="kw-row"><button type="button" id="dex-go" class="dex-go"' + (blocked ? ' data-hold="1" disabled' : "") + ">" + verb + "</button>" +
      (verb === "Swap" ? '<button type="button" id="dex-redeem" class="dex-go">Redeem</button>' : "") +
      "</div>" +
      swapLoadHtml() +
      (payKas
        ? '<details class="paid-already"' + (lockTxid ? " open" : "") + '><summary>Already sent tKAS? Paste a kaspatest: URI or a txid. Never a seed.</summary><textarea id="lock-txid" rows="2">' + esc(lockTxid) + "</textarea></details>"
        : "") +
      (dexTo === "olaf"
        ? '<p class="fine">tKAS shields OLAF at the live quote. 1.00 OLAF stays one dollar from that moment. The till checks the witness and does not keep it. There is no chain payout.</p>'
        : verb === "Redeem"
          ? '<p class="fine">Redeem returns the locked tKAS. A later quote does not change it. The miner fee is extra tKAS.</p>'
          : '<p class="fine">Only the part that came from tKAS can come back. Practice stays a shop coin.</p>') +
      kusdNote +
      '<button type="button" class="rails-open" data-rails>What are the rails?</button>' +
      '<button type="button" class="clerk-books" data-clerk="books">The books</button>' +
      '<button type="button" id="bank-pool">Shorless DEX</button>' +
      '<button type="button" id="bank-vault">Shorless vault</button>' +
      statusLine() +
      '<p class="fine">' + esc(payKind("bank")) + "</p>" +
      bankFine() +
      "</div>";
  }
  panel.innerHTML = '<div class="swap">' + payingAddressHtml() + body + "</div>";
  if (clerk === "books") fillBooksLine();
  wireOlafDesk();
  if (clerk !== "books") {
    if (dexFrom === "kas") {
      paintLockPreview();
      const amt = document.getElementById("lock-amt");
      if (amt) amt.addEventListener("input", () => {
        lockDraft = fieldValue("lock-amt");
        paintLockPreview();
      });
      const tx = document.getElementById("lock-txid");
      if (tx) tx.addEventListener("input", () => {
        const raw = fieldValue("lock-txid").trim();
        const pay = shorlessPay(raw);
        if (raw && !pay.kind) {
          swapNote("Pay with a kaspatest: URI or a pasted txid. Never a seed.", "bad");
          lockTxid = "";
          return;
        }
        if (pay.kind === "address") {
          lockTxid = "";
          if (pay.amount) {
            lockDraft = pay.amount;
            const amtBox = document.getElementById("lock-amt");
            if (amtBox) amtBox.value = pay.amount;
            paintLockPreview();
          }
          swapNote("That is a pay-to address. Paste the 64-hex txid after the send.", "");
          return;
        }
        lockTxid = pay.value;
      });
    } else {
      paintLedgerPreview();
      const amt = document.getElementById("redeem-amt");
      if (amt) amt.addEventListener("input", () => {
        redeemDraft = fieldValue("redeem-amt");
        paintLedgerPreview();
      });
    }
    const from = document.getElementById("dex-from");
    const to = document.getElementById("dex-to");
    const flip = document.getElementById("dex-flip");
    const go = document.getElementById("dex-go");
    if (from) from.onchange = () => setDexSide("from", from.value);
    if (to) to.onchange = () => setDexSide("to", to.value);
    if (flip) flip.onclick = () => flipDex();
    if (go) go.onclick = () => runDexSwap();
    const redeemBtn = document.getElementById("dex-redeem");
    if (redeemBtn) redeemBtn.onclick = () => pressRedeem();
    const send = document.getElementById("kusd-send");
    if (send) send.onclick = () => sendKusd();
  } else if (clerk === "books") {
    document.getElementById("purse").onclick = practice;
    document.getElementById("freeze").onclick = freeze;
  }
  const shut = document.getElementById("bank-close");
  if (shut) shut.onclick = () => closeCounter();
  const toPool = document.getElementById("bank-pool");
  if (toPool) toPool.onclick = () => openMode("pool");
  const toVault = document.getElementById("bank-vault");
  if (toVault) toVault.onclick = () => openMode("vault");
  wirePlaceExit();
  if (swapBusy) setSwapBusy(true);
}

function setDexSide(which, value) {
  if (value !== "kas" && value !== "poc" && value !== "kusdt" && value !== "kusd" && value !== "olaf") return;
  if (swapBusy) return;
  rememberSwapFields();
  if (value === "kusd") {
    if (which === "from") {
      dexFrom = "kusd";
      dexTo = "kas";
    } else {
      dexTo = "kusd";
      dexFrom = "kas";
    }
    state.bankRail = dexFrom;
    state.bankClerk = "";
    paintBank();
    return;
  }
  if (value === "olaf") {
    dexFrom = "kas";
    dexTo = "olaf";
  } else if (which === "from") {
    dexFrom = value;
    if (dexTo === value || dexTo === "kusd") dexTo = value === "kas" ? "poc" : "kas";
    if (dexTo === "olaf" && dexFrom !== "kas") dexTo = "kas";
  } else {
    dexTo = value;
    if (dexFrom === value || dexFrom === "kusd") dexFrom = value === "kas" ? "poc" : "kas";
  }
  state.bankRail = dexFrom;
  state.bankClerk = "";
  paintBank();
}

function flipDex() {
  if (swapBusy) return;
  rememberSwapFields();
  if (dexFrom === "olaf" || dexTo === "olaf") {
    dexFrom = "kas";
    dexTo = "olaf";
    state.bankRail = dexFrom;
    state.bankClerk = "";
    paintBank();
    swapNote("OLAF is shielded with tKAS. It does not pay tKAS back.", "");
    return;
  }
  const next = dexFrom;
  dexFrom = dexTo;
  dexTo = next;
  state.bankRail = dexFrom;
  state.bankClerk = "";
  paintBank();
}

function pressRedeem() {
  if (swapBusy) return;
  if (dexFrom === "olaf" || dexTo === "olaf") {
    swapNote("OLAF is shielded with tKAS. It does not pay tKAS back.", "bad");
    return;
  }
  const rail = dexFrom === "poc" || dexFrom === "kusdt" || dexFrom === "kusd" ? dexFrom : dexTo;
  if (rail !== "poc" && rail !== "kusdt" && rail !== "kusd") {
    swapNote("Redeem returns K Dollar as tKAS.", "bad");
    return;
  }
  if (dexFrom === rail && dexTo === "kas") {
    redeem(rail);
    return;
  }
  rememberSwapFields();
  dexFrom = rail;
  dexTo = "kas";
  state.bankRail = dexFrom;
  state.bankClerk = "";
  paintBank();
  swapNote("You pay " + DEX_ASSET[rail] + ". You receive tKAS. The arrow still flips the pair. Press Redeem.", "");
  const amt = document.getElementById("redeem-amt");
  if (amt) amt.focus();
}

function runDexSwap() {
  if (dexFrom === dexTo) {
    say("Pick two different assets.", true);
    return;
  }
  if (dexFrom === "olaf" || (dexTo === "olaf" && dexFrom !== "kas")) {
    swapNote("OLAF is shielded with tKAS. It does not pay tKAS back.", "bad");
    return;
  }
  if ((dexFrom === "kusd" || dexTo === "kusd") && dexFrom !== "kas" && dexTo !== "kas") {
    swapNote("KUSD converts with tKAS. It does not swap with the other rails.", "bad");
    return;
  }
  if (dexFrom === "kas") lock(dexTo);
  else if (dexTo === "kas") redeem(dexFrom);
  else exchange(dexFrom, dexTo);
}

function setSwapBusy(on) {
  swapBusy = on;
  const root = panel.querySelector(".swap");
  if (!root) return;
  for (const button of root.querySelectorAll("button")) {
    if (button.id === "bank-close" || button.id === "clerk-back" || button.id === "place-exit" || button.id === "dex-flip" || button.id === "olaf-copy-code" || button.id === "olaf-copy-key" || button.hasAttribute("data-copy-addr")) continue;
    button.disabled = on || button.getAttribute("data-hold") === "1";
  }
}

function rememberHuntFields() {
  panel.querySelectorAll("[data-need]").forEach((el) => {
    state.huntNeeds[el.getAttribute("data-need")] = el.value;
  });
}

function huntRowState(id) {
  const list = state.huntBook && state.huntFor === state.id.address && state.huntBook.hunts;
  if (!list) return null;
  return list.find((item) => item.id === id) || null;
}

function keepHuntBook(book) {
  if (!book) return;
  state.huntBook = book;
  state.huntFor = state.id.address || "";
}

let huntBarMiss = false;

function mintedBarText() {
  if (!state.account) return "—";
  const mine = state.account.tokens || [];
  if (!mine.length) return "None yet.";
  return mine.map((row) => row.amount + " " + row.name).join(", ");
}

function huntBarText() {
  if (!state.id.address) return "—";
  const list = state.huntBook && state.huntFor === state.id.address && state.huntBook.hunts;
  if (!list) return huntBarMiss ? "The hunt book did not answer." : "…";
  const mine = list.filter((row) => row && (row.promise || row.paid));
  if (!mine.length) return "None yet.";
  return mine.map((row) => {
    const bits = [];
    if (row.promise) bits.push("your promise is on the ledger");
    if (row.paid) bits.push("paid");
    return row.name + (bits.length ? " · " + bits.join(", ") : "");
  }).join("; ");
}

async function refreshBankHunts() {
  if (!state.id.address || state.mode !== "bank") return;
  const asked = state.id.address;
  const body = await api("/api/1984/hunts?address=" + encodeURIComponent(asked));
  if (state.mode !== "bank" || state.id.address !== asked) return;
  if (!body || !body.ok || !Array.isArray(body.hunts)) {
    if (state.huntFor !== asked) huntBarMiss = true;
    paintChrome();
    return;
  }
  huntBarMiss = false;
  keepHuntBook(body);
  paintChrome();
}

async function refreshHuntBook() {
  if (!state.id.address || state.mode !== "hunt") return;
  const asked = state.id.address;
  const body = await api("/api/1984/hunts?address=" + encodeURIComponent(asked));
  if (state.mode !== "hunt" || state.id.address !== asked || !body || !body.ok) return;
  keepHuntBook(body);
  paintHunt();
}

function paintHunt() {
  rememberHuntFields();
  const names = { poc: "POCencept", kusdt: "KUSDT", kas: "tKAS" };
  const rows = HUNTS.map((row) => {
    const picked = state.huntRails[row.id];
    const rail = picked && row.rails.includes(picked) ? picked : (row.rails.includes("poc") ? "poc" : row.rails[0]);
    state.huntRails[row.id] = rail;
    const typed = state.huntNeeds[row.id];
    const need = typed != null && typed !== "" ? typed : String(row.need);
    const picks = row.rails
      .map((id) => {
        const on = id === rail ? ' class="on"' : "";
        return '<button type="button" data-hunt="' + row.id + '" data-hunt-rail="' + id + '"' + on + ">" + esc(names[id]) + "</button>";
      })
      .join(" ");
    const mine = huntRowState(row.id);
    let status = "";
    if (mine && mine.paid) {
      const who = Array.isArray(mine.paid.who) ? mine.paid.who.map(short).join(", ") : "";
      status = "<p>" + esc(mine.paid.banner || "Pack paid on this square.") + (who ? " " + esc(who) + "." : "") + "</p>";
    } else if (mine && mine.promise) status = "<p>Your promise is on the ledger.</p>";
    const frozenKusdt = rail === "kusdt" && state.account && state.account.kusdtFrozen;
    const payWord = mine && mine.promise && mine.promise.pay ? "Pay the pack" : "Promise";
    const button = frozenKusdt
      ? '<button type="button" class="buy short" data-short="KUSDT is frozen. POCencept and tKAS still spend.">KUSDT is frozen</button>'
      : '<button type="button" class="buy" data-promise="' + row.id + '">' + payWord + "</button>";
    const drop = mine && mine.promise ? '<button type="button" class="buy short" data-drop="' + row.id + '">Drop promise</button>' : "";
    return (
      '<article class="good"><div><strong>' + esc(row.name) + "</strong><span>" + esc(formatCents(row.cents)) +
      " on this ledger</span></div><p>" + picks + "</p>" +
      '<label>Threshold is yours. <input class="hunt-need" data-need="' + row.id + '" type="number" min="2" max="20" value="' + esc(need) + '"></label>' +
      button + drop + status +
      "<p class=\"fine\">Hidden pack. Pays if enough promises clear. This square's ledger. Not that company.</p></article>"
    );
  }).join("");
  const showKas = HUNTS.some((row) => row.id !== "liquidity" && state.huntRails[row.id] === "kas");
  const huntPasteOpen = shopTxid || (state.id && state.id.kind !== "guest");
  const txid = showKas
    ? '<details class="paid-already"' + (huntPasteOpen ? " open" : "") + '><summary>Already sent tKAS? Paste the txid</summary><textarea id="hunt-txid" rows="2">' + esc(shopTxid) + "</textarea></details>"
    : "";
  panel.innerHTML =
    '<div class="stall"><div class="stall-head"><div><p class="stall-keeper">Reed</p><h2>Hunt Hall</h2></div>' +
    placeActs('<button type="button" id="stall-close">Close</button>') + "</div>" +
    "<p>Classroom pack desk. Tags on this ledger. Not Tether. Not a company till. Hidden until it pays.</p>" +
    balanceSheet() + rows + txid +
    "<p class=\"fine\">" + esc(SWAP_PAY) + "</p>" +
    "<p class=\"fine\">A promise asks on this page, then OK. The pack stays hidden. The wallet opens only when you swap tKAS at the bank.</p></div>";
  const close = document.getElementById("stall-close");
  if (close) close.onclick = () => closeCounter();
  wirePlaceExit();
  const pasted = document.getElementById("hunt-txid");
  if (pasted) pasted.addEventListener("input", () => {
    shopTxid = pasted.value.trim();
  });
}

let huntBusy = false;

async function dropPromise(id) {
  if (huntBusy || !requireId()) return;
  huntBusy = true;
  try {
    const body = await post("/api/1984/hunt/withdraw", { hunt: id });
    if (!body.ok) {
      punch("shake");
      say(body.error || "The promise stayed.", true);
      return;
    }
    if (body.account) state.account = body.account;
    if (body.hunts) keepHuntBook(body.hunts);
    say("The promise is off the ledger.");
    paintHunt();
  } catch (err) {
    punch("shake");
    say(err && err.message ? err.message : "The promise stayed.", true);
  } finally {
    huntBusy = false;
  }
}

async function promiseHunt(id) {
  if (huntBusy || !requireId()) return;
  const row = huntById(id);
  if (!row) return;
  rememberHuntFields();
  const rail = state.huntRails[id] && row.rails.includes(state.huntRails[id]) ? state.huntRails[id] : row.rails[0];
  const raw = Number(state.huntNeeds[id] != null && state.huntNeeds[id] !== "" ? state.huntNeeds[id] : row.need);
  if (!Number.isInteger(raw) || raw < 2 || raw > 20) {
    punch("shake");
    say("Threshold is from 2 to 20.", true);
    return;
  }
  if (rail === "kusdt" && state.account && state.account.kusdtFrozen) {
    punch("shake");
    say("KUSDT is frozen. POCencept and tKAS still spend.", true);
    return;
  }
  const names = RAIL_NAMES;
  const agreed = await askOk("You want to promise " + row.name + " for " + formatCents(row.cents) + " " + names[rail] + " if others do?");
  if (!agreed) return;
  huntBusy = true;
  try {
    const guest = state.id.kind === "guest";
    const extra = guest ? { token: state.id.token } : {};
    let txid = "";
    if (rail === "kas" && !guest && id !== "liquidity") {
      const typed = panel.querySelector("#hunt-txid");
      txid = typed ? typed.value.trim() : shopTxid;
      if (!txid) {
        revealPaste("hunt-txid");
        say("Paste the Testnet 10 txid. The wallet stays closed on this row.", true);
        return;
      }
    }
    const promisePath = rail === "kas" && guest ? "/api/1984/guest/hunt/promise" : "/api/1984/hunt/promise";
    const promised = await post(promisePath, { ...extra, hunt: id, rail, need: raw, confirmed: true });
    if (!promised.ok) {
      punch("shake");
      say(promised.error || "The desk refused the promise.", true);
      return;
    }
    if (promised.hunts) keepHuntBook(promised.hunts);
    if (promised.account) state.account = promised.account;
    const snapPath = rail === "kas" && guest ? "/api/1984/guest/hunt/snap" : "/api/1984/hunt/snap";
    const snapped = await post(snapPath, { ...extra, hunt: id, txid });
    if (snapped.account) state.account = snapped.account;
    if (snapped.hunts) keepHuntBook(snapped.hunts);
    if (snapped.paid && snapped.banner === "Pack paid on this square.") {
      const huntTx = (snapped.receipt && snapped.receipt.txid) || txid || "";
      paySlip({
        title: "Pack paid",
        steps: ["Asking on this page", "Promising", "Paying the pack", "Done"],
        place: "hunt",
        tx: huntTx,
        receipt: snapped.receipt && snapped.receipt.id,
        kind: huntTx ? payKind("lock") : payKind("shop"),
      });
      showBanner("Pack paid on this square.");
      punch("nod");
      const who = Array.isArray(snapped.who) ? snapped.who.map(short).join(", ") : "";
      say("Pack paid on this square." + (who ? " " + who + "." : ""));
    } else if (snapped.held) {
      say("Your tKAS is held for this pack. It pays when the other promises on this row pay.");
    } else if (snapped.ready) {
      say("Paste the Testnet 10 txid. The wallet stays closed on this row.", true);
    } else if (snapped.error) {
      say("Your promise is on the ledger. It pays when enough promises clear.");
    } else say("Your promise is still on the ledger.");
    paintHunt();
    paintChrome();
    await refreshAccount();
  } catch (err) {
    punch("shake");
    say(err && err.message ? err.message : "The desk refused the promise.", true);
  } finally {
    huntBusy = false;
  }
}

function streamSrc(src) {
  const text = String(src || "");
  if (!text) return "";
  if (/^https?:\/\//i.test(text)) return text;
  if (location.protocol === "https:" && window.TOWN_API) return String(window.TOWN_API).replace(/\/$/, "") + text;
  return text;
}

function paintStream() {
  panel.innerHTML =
    '<div class="si-stream">' +
    '<div class="si-head"><h2>SI stream</h2>' + placeActs("") + "</div>" +
    '<p class="si-lede" id="si-lede">SI stream is the picture shelf. The goal is the best of the best world. Good old quality cinema comes from a Plex server. Cinema made with superintelligence sits beside it. That work is good, and it will keep getting better. Will there be a market for it? Yes. This desk likes it, so yes. A title is free, a subscription, or a price. The explanation of the whole idea is 1984 raw idea.</p>' +
    '<div class="si-standard" id="si-standard"></div>' +
    '<div class="si-acts"><button type="button" id="si-share">Share a title</button></div>' +
    '<div id="si-body"><p class="fine">Loading the shelf.</p></div>' +
    "</div>";
  wirePlaceExit();
  const shareBtn = document.getElementById("si-share");
  if (shareBtn) {
    shareBtn.textContent = state.streamShare ? "Close share" : "Share a title";
    shareBtn.onclick = () => {
      state.streamShare = !state.streamShare;
      state.streamPick = "";
      paintStream();
    };
  }
  const seq = (state.streamSeq = (state.streamSeq || 0) + 1);
  const address = state.id && state.id.address ? state.id.address : "";
  const path = "/api/1984/stream" + (address ? "?address=" + encodeURIComponent(address) : "");
  api(path).then((body) => {
    if (state.mode !== "sistream" || state.streamSeq !== seq) return;
    const box = document.getElementById("si-body");
    if (!body || !body.ok) {
      if (box) box.innerHTML = "<p class=\"bad\">" + esc((body && body.error) || "SI stream is offline.") + "</p>";
      return;
    }
    state.streamBook = body;
    const lede = document.getElementById("si-lede");
    if (lede && body.lede) lede.textContent = body.lede;
    paintStreamStandard(body);
    renderStreamBody();
  });
}

function paintStreamStandard(book) {
  const box = document.getElementById("si-standard");
  const std = book && book.standard;
  if (!box || !std) return;
  box.innerHTML =
    (std.poster ? '<img src="' + esc(std.poster) + '" alt="' + esc(std.title || "") + '">' : "") +
    "<div><p class=\"si-standard-title\">" + esc(std.title || "") + "</p><p>" + esc(std.line || "") + "</p></div>";
}

function renderStreamBody() {
  const box = document.getElementById("si-body");
  if (!box || state.mode !== "sistream") return;
  const book = state.streamBook || { kinds: [], titles: [] };
  if (state.streamShare) {
    box.innerHTML = shareFormHtml();
    return;
  }
  const titles = book.titles || [];
  const picked = titles.find((row) => row.id === state.streamPick);
  if (picked) {
    box.innerHTML = streamPlayerHtml(picked);
    if (!picked.locked) startStreamPlay(picked);
    else loadStreamQuote(picked);
    return;
  }
  const kinds = book.kinds && book.kinds.length ? book.kinds : [];
  box.innerHTML = kinds.map((kind) => streamRowHtml(kind, titles.filter((row) => row.kind === kind.id))).join("");
  ensureStreamQuotes(titles);
}

function streamQuoteSompi(row) {
  if (!row || row.free || !state.streamQuotes) return null;
  const hit = state.streamQuotes[String(row.cents)];
  return hit == null || hit === "" ? null : hit;
}

function rememberStreamQuote(cents, sompi) {
  if (!state.streamQuotes) state.streamQuotes = {};
  state.streamQuotes[String(cents)] = String(sompi);
}

function streamKasWords(sompi) {
  return sompi == null ? "tKAS at the live quote" : formatTkas(sompi) + " tKAS";
}

function streamRailPrices(row, sompi) {
  if (row.free || !(Number(row.cents) > 0)) return "Free";
  const face = formatCents(row.cents);
  return streamKasWords(sompi) + " · " + face + " POCencept · " + face + " KUSDT · " + face + " OLAF";
}

function streamShelfPrice(row) {
  if (row.free || !(Number(row.cents) > 0)) return "Free";
  const face = formatCents(row.cents);
  const kas = streamKasWords(streamQuoteSompi(row));
  return kas + "\n" + face + " POCencept\n" + face + " KUSDT\n" + face + " OLAF";
}

function streamKasButton(row) {
  const sompi = streamQuoteSompi(row);
  return sompi == null ? "Pay with tKAS" : "Pay " + formatTkas(sompi) + " tKAS";
}

function streamMeta(row) {
  const who = row.desk ? "This desk." : (row.owner ? short(row.owner) : "");
  if (row.free || !(Number(row.cents) > 0)) return who ? "Free. " + who : "Free";
  const line = streamRailPrices(row, streamQuoteSompi(row));
  return who ? line + ". " + who : line;
}

function streamRowHtml(kind, rows) {
  const cards = rows.length
    ? rows.map((row) => {
      const poster = row.poster ? '<img src="' + esc(row.poster) + '" alt="">' : "";
      return '<button type="button" class="si-card" data-si="' + esc(row.id) + '">' +
        poster +
        '<span class="si-kicker">' + esc(kind.label) + "</span>" +
        "<strong>" + esc(row.title) + "</strong>" +
        '<span class="si-price" data-si-price="' + esc(row.id) + '">' + esc(streamShelfPrice(row)) + "</span></button>";
    }).join("")
    : '<p class="fine si-empty">None yet. Share one.</p>';
  return '<section class="si-row"><h3>' + esc(kind.label) + '</h3><div class="si-rail">' + cards + "</div></section>";
}

function streamBlurbHtml(text) {
  const raw = String(text || "");
  const mark = "https://kosspax.ai/";
  const at = raw.indexOf(mark);
  if (at < 0) return esc(raw);
  return esc(raw.slice(0, at)) +
    '<a href="https://kosspax.ai/" target="_blank" rel="noopener noreferrer">https://kosspax.ai/</a>' +
    esc(raw.slice(at + mark.length));
}

function streamPlayerHtml(row) {
  const price = row.free ? "Free" : formatCents(row.cents);
  const mine = !!(state.id.address && row.owner && String(row.owner).toLowerCase() === state.id.address.toLowerCase());
  const kasKnown = streamQuoteSompi(row) != null;
  const pay = row.locked
    ? '<p id="si-quote" class="fine"' + (kasKnown ? " hidden" : "") + ">Loading the tKAS quote.</p>" +
      '<div class="si-pay">' +
      '<button type="button" class="buy" data-si-buy="kas">' + esc(streamKasButton(row)) + "</button>" +
      '<button type="button" class="buy" data-si-buy="poc">Pay ' + esc(price) + " POCencept</button>" +
      '<button type="button" class="buy" data-si-buy="kusdt">Pay ' + esc(price) + " KUSDT</button>" +
      '<button type="button" class="buy" data-si-buy="olaf">Pay ' + esc(price) + " OLAF</button>" +
      "</div>" +
      (state.id && state.id.address && state.id.kind !== "guest"
        ? '<label class="si-txid">Testnet 10 txid, for a pasted tKAS payment<input id="si-txid" autocomplete="off"></label>'
        : "")
    : "";
  const down = mine ? '<button type="button" data-si-remove="' + esc(row.id) + '">Take this title down</button>' : "";
  const still = row.poster && row.locked ? '<img class="si-still" src="' + esc(row.poster) + '" alt="">' : "";
  return '<button type="button" class="si-back" data-si-back>Back to the shelf</button>' +
    still +
    "<h3>" + esc(row.title) + "</h3>" +
    "<p>" + streamBlurbHtml(row.blurb || "") + "</p>" +
    '<p class="si-meta">' + esc(streamMeta(row)) + "</p>" +
    (row.locked
      ? ""
      : '<div class="si-screen"><video id="si-video" controls playsinline webkit-playsinline preload="auto"></video></div>') +
    pay + down;
}

function shareFormHtml() {
  return '<div class="si-share">' +
    "<label>Title<input id=\"si-title\" maxlength=\"80\"></label>" +
    "<label>Kind<select id=\"si-kind\"><option value=\"series\">Series</option><option value=\"remake\">Remake</option><option value=\"documentary\">Documentary</option><option value=\"short\">Short movie</option></select></label>" +
    "<label>About<textarea id=\"si-blurb\" maxlength=\"280\"></textarea></label>" +
    "<label>Price in dollars, 0 for free<input id=\"si-price\" value=\"0.15\" inputmode=\"decimal\"></label>" +
    "<label>https link to the video<input id=\"si-src\" placeholder=\"https://\"></label>" +
    '<button type="button" class="buy" id="si-post">Share</button>' +
    '<p class="fine">A price keeps the link hidden until it is paid. A free title plays at once. You send an https link. A Plex server belongs here as that link. A picture made with superintelligence belongs here too, beside a real film. This desk keeps the films it already has.</p>' +
    "</div>";
}

function applyStreamQuoteToOpen(row) {
  const meta = document.querySelector("#si-body .si-meta");
  if (meta) meta.textContent = streamMeta(row);
  const kasBtn = document.querySelector('#si-body [data-si-buy="kas"]');
  if (kasBtn) kasBtn.textContent = streamKasButton(row);
  const line = document.getElementById("si-quote");
  if (line && streamQuoteSompi(row) != null) line.hidden = true;
}

function loadStreamQuote(row) {
  const seq = state.streamSeq;
  api("/api/1984/stream/quote?id=" + encodeURIComponent(row.id)).then((body) => {
    if (state.mode !== "sistream" || state.streamPick !== row.id || state.streamSeq !== seq) return;
    const line = document.getElementById("si-quote");
    if (!body || !body.ok) {
      if (line) {
        line.hidden = false;
        line.textContent = (body && body.error) || "No tKAS quote.";
      }
      return;
    }
    rememberStreamQuote(row.cents, body.sompi);
    applyStreamQuoteToOpen(row);
  });
}

function ensureStreamQuotes(titles) {
  const seq = state.streamSeq;
  const pending = [];
  const seen = new Set();
  for (const row of titles || []) {
    if (!row || row.free || !(Number(row.cents) > 0)) continue;
    const key = String(row.cents);
    if (state.streamQuotes && Object.prototype.hasOwnProperty.call(state.streamQuotes, key)) continue;
    if (seen.has(key)) continue;
    seen.add(key);
    pending.push(row);
  }
  if (!pending.length) return;
  Promise.all(pending.map((row) => api("/api/1984/stream/quote?id=" + encodeURIComponent(row.id)).then((body) => {
    if (body && body.ok && body.sompi != null) rememberStreamQuote(row.cents, body.sompi);
  }))).then(() => {
    if (state.mode !== "sistream" || state.streamSeq !== seq) return;
    if (state.streamPick) {
      const open = ((state.streamBook && state.streamBook.titles) || []).find((item) => item.id === state.streamPick);
      if (open) applyStreamQuoteToOpen(open);
      return;
    }
    document.querySelectorAll("[data-si-price]").forEach((el) => {
      const id = el.getAttribute("data-si-price");
      const row = ((state.streamBook && state.streamBook.titles) || []).find((item) => item.id === id);
      if (row) el.textContent = streamShelfPrice(row);
    });
  });
}

function holdStreamFrame(video) {
  const frame = video && video.closest ? video.closest(".si-screen") : null;
  if (!frame || frame.dataset.fit === "1") return;
  if (!(video.videoWidth > 0) || !(video.videoHeight > 0)) return;
  frame.dataset.fit = "1";
  frame.style.aspectRatio = video.videoWidth + " / " + video.videoHeight;
}

async function startStreamPlay(row) {
  const address = state.id && state.id.address ? "&address=" + encodeURIComponent(state.id.address) : "";
  const body = await api("/api/1984/stream/open?id=" + encodeURIComponent(row.id) + address);
  if (state.mode !== "sistream" || state.streamPick !== row.id) return;
  const video = document.getElementById("si-video");
  if (!body || !body.ok || !body.src) {
    say((body && body.error) || "That title did not open.", true);
    return;
  }
  if (!video) return;
  video.hidden = false;
  video.preload = "auto";
  const src = streamSrc(body.src);
  if (video.getAttribute("src") !== src) video.src = src;
  video.addEventListener("loadedmetadata", () => holdStreamFrame(video), { once: true });
  if (video.readyState >= 1) holdStreamFrame(video);
  video.play().catch(() => {});
}

async function buyStreamTitle(rail) {
  if (spendBusy) return;
  if (!requireId()) return;
  const row = ((state.streamBook && state.streamBook.titles) || []).find((item) => item.id === state.streamPick);
  if (!row || !row.locked) return;
  spendBusy = true;
  try {
    let price = formatCents(row.cents);
    if (rail === "kas") {
      const quote = await api("/api/1984/stream/quote?id=" + encodeURIComponent(row.id));
      if (!quote.ok) {
        say(quote.error || "No quote.", true);
        return;
      }
      price = formatTkas(quote.sompi) + " tKAS";
    } else price = formatCents(row.cents) + " " + (RAIL_NAMES[rail] || "");
    const agreed = await askOk("Pay " + price + " for " + row.title + "?");
    if (!agreed) return;
    const guest = state.id.kind === "guest";
    let txid = "";
    if (rail === "kas" && !guest) {
      const typed = document.getElementById("si-txid");
      txid = typed ? typed.value.trim() : "";
      if (!txid) {
        say("Paste the Testnet 10 txid. The wallet stays closed for this title.", true);
        return;
      }
    }
    const path = guest && rail === "kas" ? "/api/1984/guest/stream/buy" : "/api/1984/stream/buy";
    const olafSpend = rail === "olaf" ? await olafPayPlan(row.cents) : null;
    const body = await post(path, {
      id: row.id,
      rail,
      txid,
      token: guestToken(),
      confirmed: true,
      ...(olafSpend ? { inputs: olafSpend.inputs, change: olafSpend.change } : {}),
    }, 90000);
    if (body && body.ready) {
      say("Paste the Testnet 10 txid. The wallet stays closed for this title.", true);
      return;
    }
    if (!body || !body.ok) {
      say((body && body.error) || "SI stream refused the payment.", true);
      return;
    }
    if (body.account) state.account = body.account;
    row.locked = false;
    row.free = false;
    say(row.title + " is open.");
    renderStreamBody();
    paintChrome();
  } catch (err) {
    say(err && err.message ? err.message : "SI stream refused the payment.", true);
  } finally {
    spendBusy = false;
  }
}

async function shareStream() {
  if (!requireId()) return;
  const titleEl = document.getElementById("si-title");
  const kindEl = document.getElementById("si-kind");
  const blurbEl = document.getElementById("si-blurb");
  const priceEl = document.getElementById("si-price");
  const srcEl = document.getElementById("si-src");
  const title = titleEl ? titleEl.value : "";
  const body = await post("/api/1984/stream/share", {
    title,
    kind: kindEl ? kindEl.value : "",
    blurb: blurbEl ? blurbEl.value : "",
    price: priceEl ? priceEl.value : "",
    src: srcEl ? srcEl.value : "",
    token: guestToken(),
  });
  if (!body || !body.ok) {
    say((body && body.error) || "That title did not go up.", true);
    return;
  }
  state.streamBook = body;
  state.streamShare = false;
  state.streamPick = body.id || "";
  const shareBtn = document.getElementById("si-share");
  if (shareBtn) shareBtn.textContent = "Share a title";
  say(String(title || "The title").trim() + " is on SI stream.");
  renderStreamBody();
}

async function removeStream(id) {
  if (!requireId()) return;
  const agreed = await askOk("Take this title down?");
  if (!agreed) return;
  const body = await post("/api/1984/stream/remove", { id, token: guestToken() });
  if (!body || !body.ok) {
    say((body && body.error) || "That title stayed up.", true);
    return;
  }
  state.streamBook = body;
  state.streamPick = "";
  say("That title is down.");
  renderStreamBody();
}

function paintRaw() {
  panel.innerHTML =
    '<div class="stall-head"><h2>1984 raw idea</h2>' + placeActs("") + "</div>" +
    '<div id="raw-body"><p class="fine">Loading the note.</p></div>';
  wirePlaceExit();
  const seq = (state.rawSeq = (state.rawSeq || 0) + 1);
  fetch("rails.html").then((res) => res.text()).then((text) => {
    if (state.mode !== "raw" || state.rawSeq !== seq) return;
    const box = document.getElementById("raw-body");
    if (!box) return;
    const doc = new DOMParser().parseFromString(text, "text/html");
    const lede = doc.querySelector(".lede");
    const sections = [...doc.querySelectorAll("main section")];
    if (!sections.length) {
      box.innerHTML = '<p>The note is on <a href="rails.html">1984 raw idea</a>.</p>';
      return;
    }
    const tabs = sections.map((section, i) => {
      const title = (section.querySelector("h2") || {}).textContent || "Topic";
      return '<button type="button" data-raw="' + i + '"' + (i === 0 ? ' class="on"' : "") + ">" + esc(title) + "</button>";
    }).join("");
    box.innerHTML =
      (lede ? "<p>" + esc(lede.textContent) + "</p>" : "") +
      '<div class="raw-tabs" id="raw-tabs">' + tabs + "</div>" +
      '<div id="raw-topic"></div>';
    const show = (index) => {
      const section = sections[index];
      const topic = document.getElementById("raw-topic");
      if (!topic || !section) return;
      topic.innerHTML = section.innerHTML;
      box.querySelectorAll("[data-raw]").forEach((btn) => {
        btn.classList.toggle("on", Number(btn.getAttribute("data-raw")) === index);
      });
    };
    const row = document.getElementById("raw-tabs");
    if (row) {
      row.onclick = (ev) => {
        const btn = ev.target.closest("[data-raw]");
        if (!btn) return;
        show(Number(btn.getAttribute("data-raw")));
      };
    }
    show(0);
  }).catch(() => {
    const box = document.getElementById("raw-body");
    if (box && state.mode === "raw" && state.rawSeq === seq) {
      box.innerHTML = '<p>The note is on <a href="rails.html">1984 raw idea</a>.</p>';
    }
  });
}

function paintRules() {
  const rules = (state.account && state.account.rules) || { dailyCapCents: 0, shops: [], rails: [], confirmOverCents: 0 };
  const shops = ["cafe", "restaurant", "groceries", "roadster"]
    .map((id) => '<label><input type="checkbox" data-shop value="' + id + '"' + (rules.shops.includes(id) ? " checked" : "") + "> " + id + "</label>")
    .join("");
  const rails = ["kas", "poc", "kusdt", "olaf"]
    .map((id) => '<label><input type="checkbox" data-rail value="' + id + '"' + (rules.rails.includes(id) ? " checked" : "") + "> " + (id === "olaf" ? "OLAF" : id) + "</label>")
    .join("");
  panel.innerHTML =
    '<div class="stall-head"><h2>Spending rules</h2>' + placeActs("") + "</div>" +
    "<p>These are the square's rules for this address. An empty list means every shop and every rail. They are a stand-in for a covenant: a limit you chose, checked before the payment.</p>" +
    '<label>Daily cap on this ledger, 0 for none<input id="cap" value="' + esc((Number(rules.dailyCapCents) / 100).toFixed(2)) + '"></label>' +
    '<label>Ask again above this amount, 0 for never<input id="confirm" value="' + esc((Number(rules.confirmOverCents) / 100).toFixed(2)) + '"></label>' +
    "<p>Shops you allow. Leave all off to allow every shop.</p>" + shops +
    "<p>Rails you allow. Leave all off to allow every rail.</p>" + rails +
    '<button type="button" id="save-rules">Save rules</button>' +
    '<p class="fine">The live quote sets a tKAS shop price and the tag written when tKAS is locked. Redeem returns that locked tKAS. It does not pay a new dollar price. PegLab is the classroom where a thin peg breaks. This bank is not that peg. Grams are not this dollar. BitCoffee\'s covenant KUSD is a different object and is not minted here.</p>' +
    '<p class="fine">A real covenant would enforce this on Testnet-10 without trusting this page. SilverScript and the Kaspero freelancer sheet are on the bench. This page checks the rule before it moves a ledger balance. A vProg guest can sequence a step. This square does not claim the shop spend is that step.</p>';
  document.getElementById("save-rules").onclick = saveRules;
  wirePlaceExit();
}

function paintBench() {
  const blocks = BENCH.map((block) => {
    const links = block.hrefs.map(([label, href]) => '<a href="' + esc(href) + '" target="_blank" rel="noopener">' + esc(label) + "</a>").join(" · ");
    return "<h2>" + esc(block.title) + "</h2><p>" + esc(block.text) + "</p><p>" + links + "</p>";
  }).join("");
  const repos = REPOS.map((name) => '<a href="https://github.com/STP-KAS/' + encodeURIComponent(name) + '" target="_blank" rel="noopener">' + esc(name) + "</a>").join(" ");
  panel.innerHTML = placeActs("") + blocks + "<h2>STP-KAS repos</h2><div class=\"repo-cloud\">" + repos + "</div>";
  wirePlaceExit();
}

function paintGuide() {
  panel.innerHTML =
    '<div class="stall-head"><h2>How to try this on Testnet 10</h2>' + placeActs("") + "</div>" +
    "<ol>" +
    "<li>A funded wallet is prefunded with tKAS. Spend it at will. There is no risk. tKAS is worthless. The welcome gate takes that address. This money is tKAS, Testnet-10 KAS. With tKAS you can go to the bank. The same browser gets the same funded wallet. If this desk cannot tell it is the same browser, it says so. A mainnet address is refused.</li>" +
    "<li>A kaspatest address, or a .kas name that already resolves on TN10, is accepted when that address already holds tKAS. An empty address stays outside. The welcome gate takes a funded address.</li>" +
    "<li>Need coins: Use a funded test address on the welcome gate. The list of those addresses is on 1984 raw idea. The faucet is closed. Mine your own tKAS. The practice purse is in the books desk at the bank. That purse is play money.</li>" +
    "<li class=\"only-desk\">On a computer, hold the left mouse button and move to look all the way around. Click the ground to point where you walk, or use the keyboard. Stand next to a building and click it to walk in. The bank opens as a swap. In the cafe, take a seat and the menu blinks, or order at the blinking counter. The mint opens as soon as you walk in. The market opens at the counter. Buy a roadster. See what happens. The gold button on the square buys it, and the parking lot sells it. Once it is yours, Launch into space is the gold button. The showroom still opens when you click Pike or the sign. W A S D move the way you look. The arrow keys do too. G gets in or out. Get out is the gold button. Esc closes the card, then leaves the room. Square leaves too. Exit to the square is on the shop, the bank, Hunt Hall, and the cinema.</li>" +
    "<li class=\"only-phone\">On a phone, drag a finger to look. Tap the ground to walk or drive. Tap a building you are next to and you walk in. Sit in the cafe, then the menu or the card. The mint and the bank open as soon as you walk in. Square leaves the room. Exit to the square is on the shop, the bank, Hunt Hall, and the cinema. Buy a roadster. See what happens. That gold button is on the square, and the parking lot sells it. Once it is yours, Launch into space is the gold button. Get out walks. Use a funded test address. This money is tKAS. With tKAS you can go to the bank.</li>" +
    "<li>To pay for something, swap tKAS for K Dollar at the bank, or mint K Dollar in the mint building. No tKAS, go to the bank. No K Dollar, go to the mint or the bank and lock already-held tKAS. A shop buy asks on this page: you want this for that price, then OK. Close puts that ask away. The miner fee on a tKAS swap is 87 times the standard Testnet 10 rate, and it is extra KAS. When a payment settles, it goes through. On a tKAS send, confirmations are still ongoing. The steps and the transaction stay on the page. Close that card when you are done. Open the transaction, or start a new purchase on the card that stays open. Log out returns you to the welcome gate.</li>" +
    "<li>Venn's bank opens as a swap. You pay one asset and you receive another. tKAS is the coin. K Dollar is the classroom invoice. The bank locks already-held tKAS in a SquarePeg covenant and invoices K Dollar at the live quote. Redeem returns that lock. A later quote does not reprice it. This is not Kaspa Dollar the product and not a stablecoin. The Result line says whether a swap landed. While the wallet is opening for a tKAS swap, the steps stay on the card. What are the rails? opens the same note. Rails is the short page.</li>" +
    "<li>Buy a roadster. See what happens. The gold button on the square buys it, and the parking lot sells it. Click the car or the sign on the lot. Once it is yours, you are in the car and Launch into space is the large gold button. Get out is the other gold button. Thrusters show while it moves. Inside a shop you are on foot. In the cafe, take a seat and the menu blinks, or order at the counter. The mint opens when you walk in. Launch, while you are in the car and outside, plays two short films beside the rocket first, with the sound on, for context. The left film plays, then the right film. A bar fills across both films, so the launch is on its way. The launch starts when the second film ends. When both films are done, those screens go. The stack stands on the launch mount. The tower stands beside it. The ship lifts off the mount when the count reaches zero. Communications play on the launch, then stay quiet. They stay off in space. The ship and the booster separate in a short shot. After the booster is gone, the ship coasts, then the roadster leaves. The coast and the release stay quiet. A bar fills until the car leaves the ship. End the flight shows then. Simulation theory is the click after you end it. That button warns that it brings you back to the simulation on Earth. From there you can pay for the Moon, Mars, Jupiter, Saturn, or go into the abyss, with tKAS, POCencept stable, KUSDT stable, or OLAF. Go into the abyss: the roadster leaves Earth, flies through the Milky Way, and keeps going past it. The old roadster is already out there. The way there is ten seconds. The Moon, Mars, Jupiter, and Saturn fill the window the way the Earth does. Once you arrive, the same rails can send you to another world, or into the abyss. The card lines are the flight. On that hop the end popup waits ten seconds.</li>" +
    "<li>The Moon map is NASA. Mars and Jupiter are <a href=\"https://www.solarsystemscope.com/textures\" target=\"_blank\" rel=\"noopener\">Solar System Scope</a>, CC BY 4.0. The Earth limb plays the Earth film. One play is one full turn, west to east. The Earth is already turning on the pad, before liftoff, and the turn is slow. The Saturn cruise plays the Saturn film.</li>" +
    "<li>The balances stay in a clear bar under the site tabs, on the square, in a shop, in the cinema, and on a flight. It reads tKAS, POC, KUSDT, and OLAF, then the kaspatest address and the chosen .kas name. domain/address on that bar changes the default name. Bank is on that bar. With the bank open, that bar lists the minted tokens and the hunt you are in.</li>" +
    "<li>Lux's cinema is the dark building. Take a seat, then the screen. The ticket and the snacks take tKAS, POCencept stable, KUSDT stable, or OLAF. What are the rails? opens the short note, and OLAF is under it. That button is the opener on the whole square. One ticket plays every film, from a seat. Every film is labeled this desk agrees. Prev, Next, and Shuffle move the reel. Overview lists every film. The card sits to the left of the film. On a phone, the snacks start as a small tab so the film stays clear. Close snacks puts that list away. Snacks brings it back. Neither one starts a purchase. The current film stays up until the next one has a picture. The next film starts when one ends. Exit to the square leaves the cinema.</li>" +
    "<li>SI stream is the tab next to Cinema. The goal is the best of the best world. Good old quality cinema comes from a person's own Plex server. Cinema made with superintelligence sits beside it. That work is good, and it will keep getting better. Will there be a market for it? Yes. This desk likes it, so yes. A title is free, a subscription, or a price on tKAS, POCencept, KUSDT, or OLAF. The desk films are 0.15 POCencept, 0.15 KUSDT, or 0.15 OLAF. tKAS follows the live quote. Life Is Beautiful is the standard on that shelf. This desk does not sell that film. The explanation of the whole idea is Raw idea, on the side rail, and on 1984 raw idea.</li>" +
    "<li>Reed's Hunt Hall is the timber building east of the lot. Click Reed, then the board. Every row takes tKAS, POCencept stable, or KUSDT stable. Promise is not Buy. The pack stays hidden until it pays.</li>" +
    "<li>The goal of a peer-to-peer chain is a settlement between two people, including while almost nobody takes the coin. That bill is a car, an SI service, a game purchase, or a rented service. The ceiling is a till a stranger can receive on. Proof of stake hands the next block to coins already held. Kaspa is proof of work. It sequences the coin now. Sequencing applications on that work is in process, and this square is not that product. <a href=\"https://github.com/STP-KAS/stable-staghunt-theory/blob/main/CEILING.md\" target=\"_blank\" rel=\"noopener\">The ceiling</a> is the longer note.</li>" +
    "<li>The best case is stable money you can spend anywhere. Kaspa is volatile. A stable is the other way to hold a spend. Without one of those, the coin has no point. Peer to peer is the payment. Five percent of this portfolio is crypto. A profit stays in crypto, in a stable, to hold or to spend, rather than cashed out to fiat. The use is to spend it, and to use it, fast, anywhere. Applications and the other utilities matter as much as the coin, and sometimes more. Kaspa needs both before it leaves the bubble. Proof of stake offers part of that spend. It does not offer what scalable proof of work offers. That is settled. This square is still the classroom.</li>" +
    "<li>Mint is the building with the Mint sign. Walk in and the mint card is open on Mint K Dollar. 5 tKAS, 20 tKAS, 50 tKAS, 200 tKAS, or Max locks already-held tKAS and invoices classroom K Dollar at the live quote. Spend it at the cafe, the market, cinema, and the roadster. Redeem returns this lock. It is not Kaspa Dollar the product, not a stablecoin, and not a KSD mint. Miners are paid tKAS. They do not mint dollars into a pool. Max leaves the miner fee. Name, Trade, and About sit under that line for open-name square-ledger tokens. Trade offers one open name for another. Copy puts an address on the clipboard. Mint more, send, or open a new name. Only the address that opened a name can mint more of it. The card shows that address. KAS, tKAS, USDT, KUSDT, POC, POCencept, OLAF, and 1984 are reserved. Open names sit on the card. Click a name to see the addresses, the amounts, and the ledger lines. A name that has reached its cap is under Completed. It is a square-ledger token. KCC-20 is Final. This open name is not the POCencept or KUSDT covenant. Type 0 in Cap for no cap. There is no maximum.</li>" +
    "<li>Layer-Kaspa is on the side rail. Open a .kas name, or make one. The funded test wallet on this tab can inscribe more than one name. The first name is the default. domain/address on the balance bar changes it. This square keeps an index of names it inscribed or verified. The KNS testnet index is still the network record. No covenant is deployed. Visitors see the page. Only the owner can change it. The window has the title, a tagline, the welcome, a color, a link, and offers. A private note is separate. A short one is ciphertext in a Testnet-10 payload. A longer one stays encrypted on this desk. A pasted address uses the KNS app. This layer does not hide the path. It is not Tor.</li>" +
    "<li>Kachat is on the side rail. Paste the other kaspatest address and send a handshake. They accept it. Then you send messages. Each step is 0.01 POCencept. Messages only. The KaChat app on the chain is a different program.</li>" +
    "<li>Vault is on the side rail. It keeps a note on this square ledger and a rule for who may read it and when. The labels are a note, an NDA, an enterprise file, or other. A real secret does not belong here. This page checks the readers and the time. A covenant mark is a label. No covenant is deployed. Seal keeps the note and the rule.</li>" +
    "<li>Rules: a daily cap, a shop list, a rail list, a confirm line.</li>" +
    "<li>The freeze switch is only on KUSDT.</li>" +
    "</ol>" +
    "<p>Also on the bench: KNS, tic-tac-toe, KaChat, Kaspero Labs, SilverScript, Argent. Tidewater is an MIT fishing island; this square did not copy that ocean. The Go topic list is markers and private-server code. This page uses neither of those, and it does not ship a soundtrack.</p>" +
    "<p class=\"warn\">" + esc(PRIVACY) + "</p>" +
    "<h2>Name</h2><p>This tab is called 1984.</p>";
  wirePlaceExit();
}

function requireId() {
  if (!state.id.address) {
    say("Use a funded test address, or paste one that already holds tKAS. This money is tKAS. With tKAS you can go to the bank.", true);
    return false;
  }
  return true;
}

async function post(path, body, timeout) {
  const token = body && Object.prototype.hasOwnProperty.call(body, "token") ? body.token : guestToken();
  return api(path, {
    method: "POST",
    body: JSON.stringify({ ...body, token, address: state.id.address, network: "testnet-10" }),
    timeout,
  });
}

function guestToken() {
  return state.id && state.id.kind === "guest" ? state.id.token : undefined;
}

function paidKind(body) {
  const rail = body && body.receipt && body.receipt.rail;
  const tx = (body && body.txids && body.txids[0]) || (body && body.receipt && body.receipt.txid);
  if (body && body.peg && tx && rail !== "kas") return payKind("covenant");
  return payKind("shop");
}

function tookPayment(body, sku) {
  const trip = tripBySku(sku);
  if (trip && state.flightStart && !state.flightDark) {
    state.cruiseFrom = flightElapsed(performance.now());
    state.cruiseStart = performance.now();
    state.cruiseSku = sku;
    state.jokeSent = -1;
    state.destOpen = false;
    state.flightBeat = "";
    showBanner("Paid.");
    punch("nod");
    say(body.shop + " took the payment for " + body.item + ". " + (sku === "abyss" ? ABYSS_HANG + " " : "") + FLIGHT_NOTE + linkedShorless(body));
    paintFlightCard(performance.now());
    return;
  }
  if (sku === "reel") {
    state.showPaid = true;
    showBanner("Paid.");
    punch("nod");
    say(body.shop + " took the payment for " + body.item + ". " + paidKind(body) + linkedShorless(body));
    if (!reelArmed) state.reelAt = reelShuffle(state.reelAt || 0, REELS.length, Math.random());
    reelArmed = false;
    beginShow(false);
    return;
  }
  showBanner(shopBanner(sku));
  if (sku === "keys") {
    state.aboard = true;
    state.path = [];
    state.arrived = null;
    state.lapUntil = 0;
    if (state.venue || state.inside || isVisit(state.mode)) openMode("world");
    state.player = { x: ROADSTER_PARK.x, y: ROADSTER_PARK.y + 1 };
    state.facing = { x: 0, y: -1 };
    punch("nod");
    say("The roadster is yours. Launch into space is the gold button." + linkedShorless(body));
    syncRide();
    paintChrome();
    if (worldView.snap) worldView.snap();
  } else if (sku === "lap") {
    punch("lap");
    if (state.account && state.account.roadster) state.lapUntil = performance.now() + 6000;
    say(body.shop + " took the payment for " + body.item + ". " + paidKind(body) + linkedShorless(body));
  } else {
    punch("nod");
    say(body.shop + " took the payment for " + body.item + ". " + paidKind(body) + linkedShorless(body));
  }
}

function payingLine() {
  if (state.id.kind === "kasware") return "Paying as Kasware. The wallet signs a tKAS swap.";
  if (state.id.kind === "kastle") return "Paying as Kastle. The wallet signs a tKAS swap.";
  if (state.id.kind === "guest") return "Paying as this tab's test address.";
  if (state.id.kind === "name") return "Paying as " + (state.id.label || "a .kas name") + ".";
  if (state.id.address) return "Paying as a pasted address. This money is tKAS. With tKAS you can go to the bank.";
  return "Choose who pays before locking.";
}

function signerRefusal(plan) {
  if (plan === "mainnet") return "The wallet is on mainnet. This square takes Testnet 10 only. Nothing moved.";
  if (plan === "mismatch") return "The open wallet is a different address than this page. Nothing moved.";
  if (plan === "absent") return "This page is logged in with the wallet, and the extension is not in this tab. Unlock it, then press Lock again. Nothing moved.";
  return "Use a funded test address. This money is tKAS. With tKAS you can go to the bank. Or paste the txid of tKAS already sent to the reserve. Nothing moved.";
}

async function signerNow() {
  const kaswareAddress = await readLiveAddress("kasware");
  const kastleAddress = await readLiveAddress("kastle");
  return lockSigner({
    kind: state.id.kind,
    pageAddress: state.id.address,
    kit: !!(window.KaspaWallets && typeof window.KaspaWallets.sendKaspa === "function"),
    kaswareReady: !!(window.kasware && typeof window.kasware.sendKaspa === "function"),
    kastleReady: !!(window.kastle && typeof window.kastle.sendKaspa === "function"),
    kaswareAddress,
    kastleAddress,
  });
}

async function signerForSpend() {
  let plan = await signerNow();
  if (plan === "stop" || plan === "absent") {
    if (window.kasware && typeof window.kasware.requestAccounts === "function" && !(await readLiveAddress("kasware"))) {
      try {
        await window.kasware.requestAccounts();
      } catch (_) {}
      plan = await signerNow();
    }
  }
  if ((plan === "stop" || plan === "absent") && state.id.kind !== "kasware") {
    if (window.kastle && typeof window.kastle.connect === "function" && !(await readLiveAddress("kastle"))) {
      try {
        await window.kastle.connect();
      } catch (_) {}
      plan = await signerNow();
    }
  }
  return plan;
}

function rememberWalletKind(plan) {
  if (plan !== "kasware" && plan !== "kastle") return;
  if (state.id.kind === plan) return;
  const label = plan === "kasware" ? "Kasware" : "Kastle";
  const next = { address: state.id.address, label, kind: plan };
  try {
    writeIdentity(boxes(), next);
  } catch (_) {
    return;
  }
  state.id = next;
}

async function sendFromWallet(plan, sompi) {
  const opts = { priorityFee: PAGE_PRIORITY_SOMPI, feeRate: await walletFeeRate() };
  const amount = Number(sompi);
  if (plan === "kit") {
    return window.KaspaWallets.sendKaspa(state.reserve, amount, opts);
  }
  const provider = plan === "kastle" ? window.kastle : window.kasware;
  if (!provider || typeof provider.sendKaspa !== "function") throw new Error("The wallet is not in this tab.");
  return txidFromWallet(await provider.sendKaspa(state.reserve, amount, opts));
}

async function walletFeeRate() {
  const body = await api("/api/1984/fee");
  const n = Number(body && body.feerate);
  const floor = pageFeeRate(null);
  if (body && body.ok && Number.isFinite(n) && n >= floor) return n;
  return floor;
}

function revealPaste(id) {
  const box = panel.querySelector("#" + id);
  if (!box) return;
  const details = box.closest("details");
  if (details) details.open = true;
  box.focus();
}

function rememberShopTxid(txid) {
  shopTxid = String(txid || "").trim();
  const box = panel.querySelector("#txid");
  if (!box || !shopTxid) return;
  box.value = shopTxid;
  const details = box.closest("details");
  if (details) details.open = true;
}

function goodsName(shop, sku) {
  const lists = [state.home && state.home.shops, SHOPS];
  for (const list of lists) {
    const place = (list || []).find((item) => item.id === shop);
    const row = place && place.items.find((item) => item.sku === sku);
    if (row) return row.name;
  }
  return "this";
}

let askBusy = false;
let armOnOk = null;
let reelArmed = false;

function askOk(line) {
  const shade = document.getElementById("ask");
  const text = document.getElementById("ask-line");
  const ok = document.getElementById("ask-ok");
  const no = document.getElementById("ask-no");
  const close = document.getElementById("ask-close");
  if (askBusy || !shade || !text || !ok || !no) return Promise.resolve(false);
  askBusy = true;
  text.textContent = line;
  shade.hidden = false;
  return new Promise((resolve) => {
    const finish = (yes) => {
      askBusy = false;
      shade.hidden = true;
      ok.removeEventListener("click", onOk);
      no.removeEventListener("click", onNo);
      if (close) close.removeEventListener("click", onNo);
      shade.removeEventListener("click", onShade);
      document.removeEventListener("keydown", onKey);
      resolve(yes);
    };
    const onOk = () => {
      if (armOnOk) armOnOk();
      finish(true);
    };
    const onNo = () => finish(false);
    const onShade = (ev) => {
      if (ev.target === shade) finish(false);
    };
    const onKey = (ev) => {
      if (ev.key !== "Escape") return;
      ev.stopPropagation();
      finish(false);
    };
    ok.addEventListener("click", onOk);
    no.addEventListener("click", onNo);
    if (close) close.addEventListener("click", onNo);
    shade.addEventListener("click", onShade);
    document.addEventListener("keydown", onKey);
    ok.focus();
  });
}

async function spend(rail, shop, sku) {
  if (spendBusy) return;
  if (!requireId()) return;
  spendBusy = true;
  try {
    const names = RAIL_NAMES;
    const paySteps = ["Asking on this page", "Paying", "Writing the receipt", "Done"];
    let price = names[rail] || "this";
    let txid = "";
    if (rail === "kas") {
      const quote = await api("/api/1984/quote?shop=" + encodeURIComponent(shop) + "&sku=" + encodeURIComponent(sku));
      if (!quote.ok) {
        say(quote.error || "No quote.", true);
        return;
      }
      price = formatTkas(quote.sompi) + " tKAS";
    } else {
      const place = ((state.home && state.home.shops) || []).find((item) => item.id === shop);
      const row = place && place.items.find((item) => item.sku === sku);
      if (row) price = formatCents(row.cents) + " " + (names[rail] || "");
    }
    const agreed = await askOk(buyAskLine(goodsName(shop, sku), price) + (sku === "abyss" ? " " + ABYSS_HANG : ""));
    if (!agreed) return;
    let olafSpend = null;
    if (rail === "olaf") olafSpend = await olafPayPlan(listedCents(shop, sku));
    paySlip({ title: "Payment", steps: paySteps, index: 1, place: shop, kind: "" });
    if (state.id.kind === "guest" && (rail === "kas" || rail === "poc")) {
      say(rail === "kas" ? "Paying from this browser's funded wallet." : "Spending classroom K Dollar from the lock.");
      const body = await post("/api/1984/guest/spend", { token: state.id.token, shop, sku, rail, confirmed: true });
      if (!body.ok) {
        punch("shake");
        say(body.error || "The shop refused the payment.", true);
        return;
      }
      if (body.account) state.account = body.account;
      const guestTx = body.receipt && body.receipt.txid ? body.receipt.txid : "";
      paySlip({
        title: "Paid",
        steps: paySteps,
        place: shop,
        tx: guestTx,
        receipt: body.receipt && body.receipt.id,
        kind: guestTx ? payKind("lock") : payKind("shop"),
      });
      tookPayment(body, sku);
      paintBooks();
      await refreshAccount();
      return;
    }
    if (rail === "kas") {
      const typed = panel.querySelector("#txid");
      txid = typed ? typed.value.trim() : shopTxid;
      if (!txid) {
        revealPaste("txid");
        say("Paste the Testnet 10 txid. The wallet stays closed for a shop. Swapping tKAS at the bank asks the wallet to sign.", true);
        return;
      }
    }
    const body = await post("/api/1984/spend", {
      shop,
      sku,
      rail,
      txid,
      confirmed: true,
      token: guestToken(),
      ...(olafSpend ? { inputs: olafSpend.inputs, change: olafSpend.change } : {}),
    }, 90000);
    if (!body.ok) {
      punch("shake");
      const kept = rail === "kas" && txid ? " The txid stays in the paste box. Buy again claims it and does not send a second time." : "";
      say((body.error || "The shop refused the payment.") + kept, true);
      return;
    }
    if (rail === "kas") shopTxid = "";
    if (body.account) state.account = body.account;
    const chainShop = !!(body.peg && (rail === "poc" || rail === "kusdt"));
    const paidTx = chainShop
      ? String((body.txids && body.txids[0]) || (body.receipt && body.receipt.txid) || "")
      : ((body.receipt && body.receipt.txid) || txid || "");
    paySlip({
      title: "Paid",
      steps: paySteps,
      place: shop,
      tx: paidTx,
      receipt: body.receipt && body.receipt.id,
      kind: chainShop ? payKind("covenant") : (paidTx ? payKind("lock") : payKind("shop")),
    });
    tookPayment(body, sku);
    paintBooks();
    await refreshAccount();
  } catch (err) {
    punch("shake");
    say(err && err.message ? err.message : "The shop refused the payment.", true);
  } finally {
    spendBusy = false;
  }
}

function tagName(rail) {
  if (rail === "kusd") return "KUSD";
  return RAIL_NAMES[rail] || "stable";
}

let payPlace = "";

function paySlip(info) {
  const box = document.getElementById("pay-slip");
  if (!box) return;
  box.hidden = false;
  const steps = info.steps || [];
  const at = info.index == null ? steps.length : info.index;
  const title = document.getElementById("pay-slip-title");
  const list = document.getElementById("pay-slip-steps");
  const tx = document.getElementById("pay-slip-tx");
  const kind = document.getElementById("pay-slip-kind");
  const open = document.getElementById("pay-slip-open");
  if (title) title.textContent = info.title || "Payment";
  if (list) {
    list.innerHTML = steps.map((name, i) => {
      const cls = i < at ? "done" : i === at ? "on" : "";
      return '<li class="' + cls + '">' + esc(name) + "</li>";
    }).join("");
  }
  const chain = String(info.tx || "").trim();
  const href = tn10TxUrl(chain);
  const receipt = info.receipt ? "Ledger receipt " + info.receipt + ". No Testnet 10 tx." : "";
  if (tx) tx.textContent = chain ? "Tx " + chain : receipt;
  if (kind) kind.textContent = info.kind ? settleLine(!!chain) + " " + info.kind : "";
  if (open) {
    if (href) {
      open.hidden = false;
      open.href = href;
    } else {
      open.hidden = true;
      open.removeAttribute("href");
    }
  }
  if (info.place) payPlace = info.place;
  const again = document.getElementById("pay-slip-again");
  if (again) again.textContent = spaceSlip() ? "Close this tab" : "New purchase";
}

function spaceSlip() {
  return payPlace === "orbit" || !!(state.flightStart && !state.flightDark);
}

function closePaySlip() {
  const box = document.getElementById("pay-slip");
  if (box) box.hidden = true;
}

function newPurchase() {
  const box = document.getElementById("pay-slip");
  const inSpace = spaceSlip();
  if (box) box.hidden = true;
  if (inSpace || !payPlace) return;
  openMode(payPlace);
}

function putRedeemAmount(amount) {
  redeemDraft = amount;
  const el = document.getElementById("redeem-amt");
  if (el) el.value = amount;
}

function walletWord(plan) {
  if (plan === "kastle" || state.id.kind === "kastle") return "Kastle";
  if (plan === "kasware" || state.id.kind === "kasware") return "Kasware";
  return "the wallet";
}

async function lock(rail) {
  if (swapBusy) return;
  const name = tagName(rail);
  if (!requireId()) {
    punch("shake");
    swapNote("Not swapped. Use a funded test address. This money is tKAS. With tKAS you can go to the bank. Nothing moved.", "bad");
    return;
  }
  let sompi;
  try {
    sompi = parseTkas(fieldValue("lock-amt"));
  } catch (err) {
    punch("shake");
    swapNote("Not swapped. " + err.message, "bad");
    return;
  }
  sompi = raiseLockToMintFloor(sompi);
  const shown = formatTkas(sompi) + " tKAS";
  const buying = rail === "olaf";
  setSwapBusy(true);
  swapNote(buying ? "Shielding " + name + " with " + shown + "…" : "Locking " + shown + " into " + name + "…", "wait");
  let sent = false;
  try {
    let body;
    if (state.id.kind === "guest") {
      const steps = buying
        ? ["Checking the amount", "Paying from this tab", "Sealing the note", "Done"]
        : ["Checking the amount", "Paying from this tab", "Adding the tag", "Done"];
      showSteps(steps, 1, "Paying from this tab.");
      body = buying
        ? await depositOlafGuest(fieldValue("lock-amt").trim())
        : await post(rail === "kusd" ? "/api/1984/kusd/mint" : "/api/1984/guest/convert", rail === "kusd" ? {
          token: state.id.token,
          amount: fieldValue("lock-amt").trim(),
        } : {
          token: state.id.token,
          rail,
          amount: fieldValue("lock-amt").trim(),
        }, 90000);
    } else {
      const txField = document.getElementById("lock-txid");
      let pasted = (txField && txField.value.trim()) || lockTxid;
      const pay = shorlessPay(pasted);
      if (pasted && !pay.kind) {
        punch("shake");
        hideSteps();
        swapNote("Pay with a kaspatest: URI or a pasted txid. Never a seed.", "bad");
        return;
      }
      if (pay.kind === "address") {
        punch("shake");
        hideSteps();
        swapNote("That is a pay-to address. Paste the 64-hex txid after the send.", "bad");
        return;
      }
      let txid = pay.kind === "txid" ? pay.value : "";
      let steps;
      if (!txid) {
        const who = walletWord();
        steps = ["Checking the amount", "Opening " + who, "Approve the send in " + who, "Waiting for Testnet 10 to settle", buying ? "Sealing the note" : "Adding the tag"];
        showSteps(steps, 1, who === "the wallet" ? "The wallet is opening." : who + " is opening.");
        const plan = await signerForSpend();
        if (plan !== "kit" && plan !== "kasware" && plan !== "kastle") {
          punch("shake");
          hideSteps();
          swapNote("Not swapped. " + signerRefusal(plan), "bad");
          return;
        }
        const named = walletWord(plan);
        steps = ["Checking the amount", "Opening " + named, "Approve the send in " + named, "Waiting for Testnet 10 to settle", buying ? "Sealing the note" : "Adding the tag"];
        showSteps(steps, 2, "Approve the send in " + named + ".");
        swapNote("Approve " + shown + " in " + named + ". The miner fee is 87 times the standard rate, and it is extra KAS.", "wait");
        rememberWalletKind(plan);
        txid = await sendFromWallet(plan, sompi);
        showSteps(steps, 3, "Waiting for Testnet 10 to settle.");
      } else {
        steps = ["Checking the amount", "Waiting for Testnet 10 to settle", buying ? "Sealing the note" : "Adding the tag"];
        showSteps(steps, 1, "Waiting for Testnet 10 to settle.");
      }
      sent = !!txid;
      if (txid) {
        lockTxid = txid;
        const box = document.getElementById("lock-txid");
        if (box) {
          box.value = txid;
          const details = box.closest("details");
          if (details) details.open = true;
        }
      }
      showSteps(steps, steps.length - 1, buying ? "Sealing the note." : "Adding the tag.");
      swapNote(buying ? "Waiting for Testnet 10 to settle. Sealing the OLAF note…" : "Waiting for Testnet 10 to settle. Adding the " + name + " tag…", "wait");
      body = buying
        ? await depositOlafWallet(sompi, txid)
        : await post(rail === "kusd" ? "/api/1984/kusd/mint" : "/api/1984/convert", rail === "kusd" ? { txid } : { rail, txid });
    }
    if (!body.ok) {
      punch("shake");
      hideSteps();
      swapNote("Not swapped. " + (body.error || "The lock did not clear.") + (sent ? " The txid is in the paste box. Press Swap again to claim it. That does not send a second time." : " Nothing moved."), "bad");
      return;
    }
    hideSteps();
    punch("nod");
    const paid = (body.receipt && body.receipt.txid) || lockTxid || "";
    const kind = body.peg ? payKind("covenant") : payKind("lock");
    paySlip({
      title: "Swapped",
      steps: ["Checking the amount", "Paying", "Adding the tag", "Done"],
      place: "bank",
      tx: paid,
      receipt: body.receipt && body.receipt.id,
      kind,
    });
    lockTxid = "";
    const got = body.cents == null || body.cents === "" ? "" : formatCents(body.cents);
    if (got) putRedeemAmount(got);
    const tx = paid ? " Tx " + paid.slice(0, 10) + "…." : "";
    const linked = !buying ? linkedShorless(body) : "";
    const landed = buying
      ? "Shielded. " + shown + " became " + (got || "OLAF") + " OLAF. The note stays in this browser."
      : (got ? "Swapped. " + shown + " became " + got + " " + name + "." + linked : "Swapped. " + shown + " locked into " + name + "." + linked);
    swapNote(settleLine(!!paid) + " " + landed + tx + " " + kind, "ok");
    await refreshAccount();
  } catch (err) {
    punch("shake");
    hideSteps();
    swapNote("Not swapped. " + (err && err.message ? err.message : "The lock did not clear.") + (sent ? " The txid is in the paste box. Press Swap again to claim it. That does not send a second time." : " Nothing moved."), "bad");
  } finally {
    setSwapBusy(false);
  }
}

async function redeem(rail) {
  if (swapBusy) return;
  const name = tagName(rail);
  if (!requireId()) {
    punch("shake");
    swapNote("Not swapped. Choose who pays first. Nothing moved.", "bad");
    return;
  }
  const amount = fieldValue("redeem-amt").trim();
  if (!amount) {
    punch("shake");
    swapNote("Not swapped. Type an amount, like 1.00.", "bad");
    return;
  }
  try {
    parseDollars(amount);
  } catch (err) {
    punch("shake");
    swapNote("Not swapped. " + err.message, "bad");
    return;
  }
  const agreed = await askOk(redeemAskLine(amount, name));
  if (!agreed) {
    swapNote("Not swapped. Nothing moved.", "");
    return;
  }
  const steps = ["Checking the amount", "Taking the locked tag", "Sending tKAS back", "Done"];
  setSwapBusy(true);
  showSteps(steps, 1, "Taking the locked tag.");
  swapNote("Redeeming " + amount + " " + name + "…", "wait");
  showSteps(steps, 2, "Sending tKAS back.");
  try {
    const body = await post(rail === "kusd" ? "/api/1984/kusd/redeem" : "/api/1984/redeem", { rail, amount, token: guestToken() }, 90000);
    if (!body.ok) {
      punch("shake");
      hideSteps();
      const kept = body.moved ? " Part of this redeem is already on Testnet 10." : " The tag was put back.";
      swapNote("Not redeemed. " + (body.error || "The redeem did not clear.") + kept, "bad");
      await refreshAccount();
      return;
    }
    hideSteps();
    showSteps(steps, steps.length, "Done.");
    punch("nod");
    const backTx = body.txids && body.txids[0] ? String(body.txids[0]) : "";
    const tx = backTx ? " Tx " + backTx : "";
    const kind = body.peg ? payKind("covenant") : (backTx ? payKind("lock") : payKind("shop"));
    paySlip({
      title: "Redeemed",
      steps: ["Checking the amount", "Taking the locked tag", "Sending tKAS back", "Done"],
      place: "bank",
      tx: backTx,
      receipt: body.receipt && body.receipt.id,
      kind,
    });
    if (body.partial && body.note) {
      swapNote(body.note, "ok");
    } else {
      swapNote(settleLine(!!backTx) + " Redeemed. " + amount + " " + name + " came back as tKAS." + tx + " " + kind, "ok");
    }
    await refreshAccount();
  } catch (err) {
    punch("shake");
    hideSteps();
    swapNote("Not redeemed. " + (err && err.message ? err.message : "The redeem did not clear.") + " The tag was put back.", "bad");
  } finally {
    setSwapBusy(false);
  }
}

async function sendKusd() {
  if (swapBusy) return;
  if (!requireId()) {
    punch("shake");
    swapNote("Not sent. Choose who pays first. Nothing moved.", "bad");
    return;
  }
  const amount = fieldValue("redeem-amt").trim();
  const to = fieldValue("kusd-to").trim();
  if (!amount || !to) {
    punch("shake");
    swapNote("Not sent. Type an amount and a kaspatest address.", "bad");
    return;
  }
  setSwapBusy(true);
  swapNote("Sending " + amount + " KUSD…", "wait");
  try {
    const body = await post("/api/1984/kusd/send", { amount, to, token: guestToken() }, 90000);
    if (!body.ok) {
      punch("shake");
      swapNote("Not sent. " + (body.error || "The send did not clear."), "bad");
      return;
    }
    punch("nod");
    swapNote("Sent. " + amount + " KUSD moved. The locked tKAS stays until that address redeems.", "ok");
    await refreshAccount();
  } catch (err) {
    punch("shake");
    swapNote("Not sent. " + (err && err.message ? err.message : "The send did not clear."), "bad");
  } finally {
    setSwapBusy(false);
  }
}

async function exchange(from, to) {
  if (swapBusy) return;
  const source = tagName(from);
  const dest = tagName(to);
  if (!requireId()) {
    punch("shake");
    swapNote("Not swapped. Choose who pays first. Nothing moved.", "bad");
    return;
  }
  const amount = fieldValue("redeem-amt").trim();
  if (!amount) {
    punch("shake");
    swapNote("Not swapped. Type an amount, like 1.00.", "bad");
    return;
  }
  try {
    parseDollars(amount);
  } catch (err) {
    punch("shake");
    swapNote("Not swapped. " + err.message, "bad");
    return;
  }
  const agreed = await askOk(swapAskLine(amount, source, dest));
  if (!agreed) {
    swapNote("Not swapped. Nothing moved.", "");
    return;
  }
  const steps = ["Checking the amount", "Moving the tag", "Done"];
  setSwapBusy(true);
  showSteps(steps, 1, "Moving the tag.");
  swapNote("Swapping " + amount + " " + source + " to " + dest + "…", "wait");
  try {
    const body = await post("/api/1984/exchange", { from, to, amount, token: guestToken() }, 90000);
    if (!body.ok) {
      punch("shake");
      hideSteps();
      swapNote("Not swapped. " + (body.error || "The swap did not clear.") + " Nothing moved.", "bad");
      return;
    }
    hideSteps();
    showSteps(steps, steps.length, "Done.");
    punch("nod");
    const swapTx = body.peg && body.txids && body.txids[0] ? String(body.txids[0]) : "";
    const kind = body.peg ? payKind("covenant") : payKind("shop");
    const moved = body.peg
      ? "The covenant moved the locked tKAS with the cents. "
      : "Locked stayed locked. The purse stayed a purse. ";
    paySlip({
      title: "Swapped",
      steps: ["Checking the amount", "Moving the tag", "Done"],
      place: "bank",
      tx: swapTx,
      receipt: body.receipt && body.receipt.id,
      kind,
    });
    const line = body.peg ? settleLine(true) : settleLine(false);
    swapNote(line + " Swapped. " + amount + " " + source + " is now " + dest + ". " + moved + (swapTx ? "Tx " + swapTx.slice(0, 10) + "…. " : "") + kind, "ok");
    await refreshAccount();
  } catch (err) {
    punch("shake");
    hideSteps();
    swapNote("Not swapped. " + (err && err.message ? err.message : "The swap did not clear.") + " Nothing moved.", "bad");
  } finally {
    setSwapBusy(false);
  }
}

async function practice() {
  if (!requireId()) return;
  const body = await post("/api/1984/practice", {});
  if (!body.ok) {
    punch("shake");
    swapNote("No purse. " + (body.error || "The practice purse was not given."), "bad");
    return;
  }
  punch("purse");
  swapNote("Practice purse taken. 20.00 POCencept and 20.00 KUSDT. That purse does not redeem.", "ok");
  await refreshAccount();
}

async function freeze() {
  if (!requireId()) return;
  const next = !(state.account && state.account.kusdtFrozen);
  const body = await post("/api/1984/freeze", { frozen: next, token: guestToken() }, 90000);
  if (!body.ok) {
    punch("shake");
    swapNote("Not changed. " + (body.error || "The freeze did not stick."), "bad");
    return;
  }
  swapNote(next ? "KUSDT is frozen. POCencept and tKAS still move." : "KUSDT is thawed.", "ok");
  await refreshAccount();
}

let layerVisit = "";
let layerOwns = false;
let layerKns = "";
let chatPeer = "";
let vaultFocus = "";

function moneyLabel(cents) {
  return formatCents(cents);
}

function layerKey(value) {
  return String(value || "").trim().toLowerCase().replace(/\.kas$/, "");
}

function layerSite(name) {
  const key = layerKey(name);
  return ((state.home && state.home.sites) || []).find((row) => row.name === key) || null;
}

function hideLayerPop() {
  layerVisit = "";
  layerOwns = false;
  layerKns = "";
  const pop = document.getElementById("layer-pop");
  if (!pop) return;
  pop.hidden = true;
  pop.innerHTML = "";
  pop.className = "kw-panel layer-pop";
}

let layerPlace = "";
let sealPlace = "";
let sealEcho = "";

function guestHere() {
  return !!(state.id && state.id.kind === "guest" && state.id.token && state.id.address);
}

function pickedDomain(raw) {
  let text = String(raw || "").trim().toLowerCase();
  if (text.endsWith(".kas")) text = text.slice(0, -4);
  if (!text) return "";
  if (!/^[a-z][a-z0-9-]{0,31}$/.test(text) || text.endsWith("-")) return "Use letters, digits, and hyphens.";
  return text + ".kas";
}

function paintPicked(raw) {
  const line = document.getElementById("layer-picked");
  if (!line) return;
  line.textContent = pickedDomain(raw);
}

function layerMakeHtml() {
  const guest = guestHere();
  const place = layerPlace || (guest ? "funded" : "this");
  const funded = guest
    ? '<button type="button" id="layer-funded"' + (place === "funded" ? ' class="on"' : "") + ">Funded test wallet</button> "
    : "";
  return "<p><strong>Make a domain.</strong> Type a name. This page adds .kas. Inscribe now uses the funded test wallet on this tab. Another address uses the KNS app. No tKAS is sent to an address this desk cannot sign.</p>" +
    '<label class="mint-line"><span>Name</span><input id="layer-name" maxlength="36" spellcheck="false" autocomplete="off" placeholder="name"></label>' +
    '<p id="layer-picked" class="layer-picked"></p>' +
    funded +
    '<button type="button" id="layer-this"' + (place === "this" ? ' class="on"' : "") + ">This address</button> " +
    '<label class="mint-line"><span>Address</span><input id="layer-choice" maxlength="80" spellcheck="false" autocomplete="off" placeholder="kaspatest:"></label>' +
    '<button type="button" id="layer-make">Inscribe now</button>';
}

function sealFitText(text) {
  const n = new TextEncoder().encode(text || "").length;
  if (!n) return "Type a private note. 988 bytes or less can go on Testnet-10 from the funded test wallet. Up to 8000 bytes stays encrypted on this desk.";
  if (n > 8000) return n + " bytes. A private note is at most 8000 bytes.";
  if (n <= 988) return n + " bytes. The funded test wallet can put the ciphertext in a Testnet-10 payload.";
  return n + " bytes. Too large for a payload. The ciphertext stays on this desk.";
}

function sealStatus() {
  const seal = state.account && state.account.seal;
  if (!seal && !sealEcho) return "";
  const where = seal && seal.where === "chain" ? "Testnet-10 payload" : "this desk";
  const tx = seal && seal.txid ? " Tx " + seal.txid.slice(0, 10) + "…." : "";
  const held = seal && seal.deskHoldsKey
    ? " This desk holds the funded test key, so it can read this note."
    : " Open it here with the passphrase. This desk did not keep one.";
  const opened = sealEcho ? "<p>" + esc(sealEcho) + "</p>" : "";
  return "<p class=\"mint-cap-note\">A sealed note is on this tab (" + where + ")." + esc(tx) + held + "</p>" + opened;
}

function layerSealHtml() {
  const guest = guestHere();
  const place = sealPlace || (guest ? "funded" : "this");
  const funded = guest
    ? '<button type="button" id="seal-funded"' + (place === "funded" ? ' class="on"' : "") + ">Funded test wallet</button> "
    : "";
  return "<p><strong>Private note.</strong> The title, welcome, and offers stay readable. A note of 988 bytes or less goes out as ciphertext in a Testnet-10 payload when the funded test wallet signs it. A larger note, up to 8000 bytes, stays encrypted on this desk. This desk holds that test key, so it can read a note for the funded wallet. A chosen address is sealed in this browser. This desk stores the ciphertext and does not keep the passphrase. No tKAS is sent to that address. No covenant is deployed.</p>" +
    '<label class="mint-line"><span>Note</span><textarea id="layer-note" class="layer-field" maxlength="8000" rows="3"></textarea></label>' +
    '<p id="layer-seal-fit" class="mint-cap-note">' + esc(sealFitText("")) + "</p>" +
    funded +
    '<button type="button" id="seal-this"' + (place === "this" ? ' class="on"' : "") + ">This address</button> " +
    '<label class="mint-line"><span>Address</span><input id="seal-choice" maxlength="80" spellcheck="false" autocomplete="off" placeholder="kaspatest:"></label>' +
    '<label class="mint-line"><span>Passphrase</span><input id="layer-seal-pass" type="password" maxlength="200" autocomplete="new-password" spellcheck="false"></label>' +
    '<button type="button" id="layer-seal">Seal note</button> ' +
    '<button type="button" id="layer-seal-open">Read note</button>' +
    sealStatus();
}

function restoreLayerDrafts(drafts) {
  for (const [id, value] of Object.entries(drafts)) {
    const el = document.getElementById(id);
    if (el && value != null) el.value = value;
  }
  const fit = document.getElementById("layer-seal-fit");
  const note = document.getElementById("layer-note");
  if (fit && note && note.value) fit.textContent = sealFitText(note.value);
  const name = document.getElementById("layer-name");
  if (name) paintPicked(name.value);
}

function wireLayerMake() {
  const funded = document.getElementById("layer-funded");
  const here = document.getElementById("layer-this");
  const choice = document.getElementById("layer-choice");
  const name = document.getElementById("layer-name");
  if (name) name.oninput = () => paintPicked(name.value);
  const make = document.getElementById("layer-make");
  if (funded) funded.onclick = () => { layerPlace = "funded"; paintLayer(); };
  if (here) here.onclick = () => { layerPlace = "this"; paintLayer(); };
  if (choice) choice.oninput = () => {
    layerPlace = "choice";
    const picked = document.getElementById("layer-funded");
    const current = document.getElementById("layer-this");
    if (picked) picked.classList.remove("on");
    if (current) current.classList.remove("on");
  };
  if (make) make.onclick = () => { makeDomain().catch((err) => say(err.message, true)); };
}

function wireLayerSeal() {
  const note = document.getElementById("layer-note");
  const fit = document.getElementById("layer-seal-fit");
  if (note && fit) note.oninput = () => { fit.textContent = sealFitText(note.value); };
  const funded = document.getElementById("seal-funded");
  const here = document.getElementById("seal-this");
  const choice = document.getElementById("seal-choice");
  if (funded) funded.onclick = () => { sealPlace = "funded"; paintLayer(); };
  if (here) here.onclick = () => { sealPlace = "this"; paintLayer(); };
  if (choice) choice.oninput = () => {
    sealPlace = "choice";
    const picked = document.getElementById("seal-funded");
    const current = document.getElementById("seal-this");
    if (picked) picked.classList.remove("on");
    if (current) current.classList.remove("on");
  };
  const seal = document.getElementById("layer-seal");
  const open = document.getElementById("layer-seal-open");
  if (seal) seal.onclick = () => { sealNote().catch((err) => say(err.message, true)); };
  if (open) open.onclick = () => { openSealedNote().catch((err) => say(err.message, true)); };
}

function bytesToB64(bytes) {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

function b64ToBytes(text) {
  const bin = atob(String(text || ""));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

async function sealInBrowser(plain, passphrase) {
  if (!crypto.subtle) throw new Error("This browser cannot seal a note.");
  const enc = new TextEncoder();
  const hash = await crypto.subtle.digest("SHA-256", enc.encode("sixpack-layer-seal-v1\0" + passphrase));
  const key = await crypto.subtle.importKey("raw", hash, "AES-GCM", false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, enc.encode(plain)));
  const tag = cipher.slice(cipher.length - 16);
  const body = cipher.slice(0, cipher.length - 16);
  const packed = new Uint8Array(12 + 16 + body.length);
  packed.set(iv, 0);
  packed.set(tag, 12);
  packed.set(body, 28);
  return bytesToB64(packed);
}

async function openInBrowser(cipher, passphrase) {
  if (!crypto.subtle) throw new Error("This browser cannot open a note.");
  const packed = b64ToBytes(cipher);
  if (packed.length < 29) throw new Error("The sealed note did not open.");
  const iv = packed.slice(0, 12);
  const tag = packed.slice(12, 28);
  const body = packed.slice(28);
  const merged = new Uint8Array(body.length + tag.length);
  merged.set(body, 0);
  merged.set(tag, body.length);
  const enc = new TextEncoder();
  const hash = await crypto.subtle.digest("SHA-256", enc.encode("sixpack-layer-seal-v1\0" + passphrase));
  const key = await crypto.subtle.importKey("raw", hash, "AES-GCM", false, ["decrypt"]);
  try {
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, merged);
    return new TextDecoder().decode(plain);
  } catch {
    throw new Error("The sealed note did not open.");
  }
}

async function makeDomain() {
  if (!requireId()) return;
  const name = (document.getElementById("layer-name") || {}).value || "";
  if (!String(name).trim()) {
    say("Type a name.", true);
    return;
  }
  const guest = guestHere();
  const place = layerPlace || (guest ? "funded" : "this");
  const typed = (document.getElementById("layer-choice") || {}).value || "";
  if (place === "choice" && !typed.trim()) {
    say("Type a kaspatest address, or click the funded test wallet.", true);
    return;
  }
  const mine = guest && (place === "funded" || place === "this" || (place === "choice" && typed.trim().toLowerCase() === state.id.address.toLowerCase()));
  if (!mine) {
    say("This desk inscribes the funded test wallet it handed you. The address you chose uses the KNS app. No tKAS was sent.", true);
    return;
  }
  layerVisit = name;
  await inscribeLayer();
}

async function sealNote() {
  if (!requireId()) return;
  const text = (document.getElementById("layer-note") || {}).value || "";
  const n = new TextEncoder().encode(text).length;
  if (!text.trim()) {
    say("Type the private note.", true);
    return;
  }
  if (n > 8000) {
    say("A private note is at most 8000 bytes.", true);
    return;
  }
  const guest = guestHere();
  const place = sealPlace || (guest ? "funded" : "this");
  const typed = (document.getElementById("seal-choice") || {}).value || "";
  if (place === "choice" && !typed.trim()) {
    say("Type a kaspatest address, or click the funded test wallet.", true);
    return;
  }
  const mine = guest && (place === "funded" || place === "this" || (place === "choice" && typed.trim().toLowerCase() === state.id.address.toLowerCase()));
  const payload = { place, to: typed };
  if (mine) {
    payload.plain = text;
    payload.token = state.id.token;
    say(n <= 988 ? "Sealing this note into a Testnet-10 payload." : "This note is too large for a payload. Sealing it on this desk.");
  } else {
    const pass = (document.getElementById("layer-seal-pass") || {}).value || "";
    if (!pass) {
      say("Type a passphrase. This desk does not keep it.", true);
      return;
    }
    payload.cipher = await sealInBrowser(text, pass);
    payload.bytes = n + 28;
    say("Sealing this note in the browser. This desk stores the ciphertext.");
  }
  const body = await post("/api/1984/layer/seal", payload, mine && n <= 988 ? 90000 : 20000);
  if (!body.ok) {
    say(body.error || "The note was not sealed.", true);
    return;
  }
  if (body.account) state.account = body.account;
  sealEcho = "";
  say(body.note || "Sealed.");
  paintChrome();
  paintLayer();
}

async function openSealedNote() {
  if (!requireId()) return;
  const seal = state.account && state.account.seal;
  if (!seal || !seal.cipher) {
    say("This address has no sealed note.", true);
    return;
  }
  if (seal.deskHoldsKey) {
    if (!guestHere()) {
      say("This desk opens a funded note for the test tab that sealed it.", true);
      return;
    }
    const body = await post("/api/1984/layer/seal/open", { token: state.id.token });
    if (!body.ok) {
      say(body.error || "The sealed note did not open.", true);
      return;
    }
    sealEcho = body.plain || "";
    say("Opened. This desk holds the funded test key, so it can read this note.");
    paintLayer();
    return;
  }
  const pass = (document.getElementById("layer-seal-pass") || {}).value || "";
  if (!pass) {
    say("Type the passphrase. This desk did not keep it.", true);
    return;
  }
  sealEcho = await openInBrowser(seal.cipher, pass);
  say("Opened in this browser. This desk did not keep the passphrase.");
  paintLayer();
}

async function chooseBarName(name) {
  if (!requireId()) return;
  const saved = await post("/api/1984/layer/default", { name });
  if (!saved.ok) {
    say(saved.error || "The default was not changed.", true);
    return;
  }
  if (saved.account) {
    state.account = saved.account;
    syncDisplayName(saved.account);
  }
  if (saved.sites) {
    if (!state.home) state.home = {};
    state.home.sites = saved.sites;
  }
  state.domainOpen = true;
  say(saved.note || "Saved.");
  paintChrome();
  if (state.mode === "layer") {
    paintLayer();
    if (layerVisit) paintLayerPop();
  }
}

function layerIndexHtml() {
  const rows = (state.home && Array.isArray(state.home.kns) && state.home.kns) || [];
  if (!rows.length) return "<p class=\"mint-cap-note\">No name is on this square's index yet.</p>";
  return "<ul class=\"layer-scroll\">" + rows.map((row) => {
    const id = row.inscriptionId ? "<span class=\"mint-addr\">" + esc(row.inscriptionId) + "</span>" : "";
    const via = row.source === "kns" ? "verified" : "inscribed";
    return "<li><button type=\"button\" data-visit=\"" + esc(row.name) + "\">" + esc(row.name) + ".kas</button> " + esc(via) + "<span class=\"mint-addr\">" + esc(row.owner || "") + "</span>" + id + "</li>";
  }).join("") + "</ul>";
}

function paintLayer() {
  const drafts = {};
  for (const id of ["layer-name", "layer-choice", "layer-note", "seal-choice", "layer-seal-pass"]) {
    const el = document.getElementById(id);
    drafts[id] = el ? el.value : null;
  }
  const sites = (state.home && state.home.sites) || [];
  const directory = sites.length
    ? "<ul class=\"layer-scroll\">" + sites.map((row) => {
      const mark = row.kns === "tn10" ? " · KNS index" : " · earlier square page";
      return "<li><button type=\"button\" data-visit=\"" + esc(row.name) + "\">" + esc(row.host) + "</button> " + esc(row.title) + esc(mark) + "</li>";
    }).join("") + "</ul>"
    : "<p class=\"mint-cap-note\">No page yet. Open a name that is owned on the KNS testnet index.</p>";
  panel.innerHTML =
    '<div class="stall-head"><h2>Layer-Kaspa</h2>' + placeActs("") + "</div>" +
    layerMakeHtml() +
    layerSealHtml() +
    '<button type="button" id="layer-open">Open</button> ' +
    '<button type="button" id="layer-bank">Bank</button>' +
    "<p><strong>What.</strong> Layer-Kaspa opens a .kas name from the KNS testnet index. Visitors can open a published page. Only the address that owns the name can change it.</p>" +
    "<p><strong>How.</strong> Type a name. This page adds .kas. The name you picked shows in red under the box. Inscribe now sends the KNS testnet fee from the funded test wallet on this tab. Click that wallet when this tab has one. Five letters or more is 35 tKAS. A shorter name costs more. This address, or an address you type, uses the <a href=\"https://app.knsdomains.org\" target=\"_blank\" rel=\"noopener\">KNS app</a>. More than one name can be inscribed. The first one is the default. domain/address on the balance bar changes it. The testnet index is <a href=\"https://tn10.knsdomains.org\" target=\"_blank\" rel=\"noopener\">tn10.knsdomains.org</a>. Open the name here. If this address owns it, a window opens with the page options. Visitors get the page without those controls. No covenant is deployed.</p>" +
    "<p><strong>Why.</strong> So a name you already own on the Kaspa testnet index can have a page on this square. It is not Tor, and it does not hide the path. No covenant is deployed.</p>" +
    "<p><strong>Index.</strong> This square's index lists names this desk inscribed or verified. The KNS testnet index is still the network record. While that network index is quiet or has not listed the name, the recorded owner can open and edit the page. When it names another address, that address wins. No covenant is deployed.</p>" +
    layerIndexHtml() +
    "<p><strong>Pages.</strong> Open one to visit. The owner is the only one who can change it.</p>" +
    directory;
  document.getElementById("layer-open").onclick = () => openLayer((document.getElementById("layer-name") || {}).value || "");
  document.getElementById("layer-bank").onclick = () => openMode("bank");
  restoreLayerDrafts(drafts);
  wireLayerMake();
  wireLayerSeal();
  for (const button of panel.querySelectorAll("[data-visit]")) {
    button.onclick = () => openLayer(button.getAttribute("data-visit"));
  }
  wirePlaceExit();
}

function layerOfferRows(site) {
  return [0, 1, 2, 3, 4, 5].map((i) => {
    const row = site && site.offers[i];
    return "<div class=\"mint-line\" data-offer><input class=\"offer-name\" maxlength=\"40\" placeholder=\"Offer\" value=\"" + esc(row ? row.name : "") + "\">" +
      "<input class=\"offer-cents\" inputmode=\"numeric\" placeholder=\"cents\" value=\"" + esc(row ? row.cents : "") + "\">" +
      "<select class=\"offer-kind\"><option value=\"product\"" + (row && row.kind === "service" ? "" : " selected") + ">Product</option>" +
      "<option value=\"service\"" + (row && row.kind === "service" ? " selected" : "") + ">Service</option></select></div>";
  }).join("");
}

function layerVisitHtml(site) {
  if (!site) {
    if (layerKns === "") return "<p>Checking the KNS testnet index.</p>";
    if (layerKns === "error") return "<p>The KNS testnet index did not answer. Open the name again in a moment.</p>";
    if (layerKns === "other") return "<p>This name is on the KNS testnet index for another address. That owner has not published a page here. Visitors cannot change it.</p>";
    if (layerKns === "other-square") return "<p>This name is on this square's index for another address. The KNS testnet index did not name a different owner. Visitors cannot change it. No covenant is deployed.</p>";
    if (clientNames(state.account).includes(layerKey(layerVisit))) {
      return "<p>This name was inscribed for this address. The KNS testnet index has not listed it yet. Open it again in a moment. No covenant was deployed.</p>";
    }
    return "<p>This name is not on the KNS testnet index. Inscribe it for the funded test wallet on this tab. The KNS fee for five letters or more is 35 tKAS. A shorter name costs more. Another address uses the <a href=\"https://app.knsdomains.org\" target=\"_blank\" rel=\"noopener\">KNS app</a>. More names can follow. The first one is the default. No covenant is deployed.</p>" +
      '<button type="button" id="layer-inscribe">Inscribe this name</button>';
  }
  const link = site.linkUrl ? "<p><a href=\"" + esc(site.linkUrl) + "\" target=\"_blank\" rel=\"noopener\">" + esc(site.linkLabel || site.linkUrl) + "</a></p>" : "";
  const offers = site.offers.length
    ? site.offers.map((item) =>
      "<p>" + esc(item.name) + " · " + esc(item.kind) + " · " + esc(moneyLabel(item.cents)) +
      " <button type=\"button\" data-buy=\"" + esc(site.name) + "|" + esc(item.id) + "|poc\">POCencept</button>" +
      " <button type=\"button\" data-buy=\"" + esc(site.name) + "|" + esc(item.id) + "|kusdt\">KUSDT</button></p>"
    ).join("")
    : "<p>No offer yet.</p>";
  const ownerLine = layerKns === "square" || layerKns === "other-square"
    ? "You are visiting. This square's index names the owner. The KNS testnet index is still the network record. Only that owner can change this page."
    : "You are visiting. Only the owner on the KNS testnet index can change this page.";
  return "<p class=\"mint-cap-note\">" + ownerLine + "</p>" +
    (site.tagline ? "<p><strong>" + esc(site.tagline) + "</strong></p>" : "") +
    "<p>" + esc(site.about || "No description yet.") + "</p>" +
    (site.welcome ? "<p>" + esc(site.welcome) + "</p>" : "") +
    link +
    offers;
}

function paintLayerPop() {
  const pop = document.getElementById("layer-pop");
  if (!pop) return;
  if (!layerVisit) {
    hideLayerPop();
    return;
  }
  const site = layerSite(layerVisit);
  const accent = site ? site.accent : "stone";
  pop.className = "kw-panel layer-pop layer-accent-" + accent;
  pop.hidden = false;
  const host = layerKey(layerVisit) + ".kas";
  if (layerOwns) {
    const picked = (value) => (site && site.accent === value ? " selected" : (!site && value === "stone" ? " selected" : ""));
    pop.innerHTML =
      '<div class="stall-head"><h2>' + esc(host) + '</h2><div class="stall-acts"><button type="button" id="layer-pop-close">Close</button></div></div>' +
      (layerKns === "square"
        ? "<p>You own this name on this square's index. The KNS testnet index has not listed it, or it did not answer. That network index still wins when it names another address. Visitors can open the page. They cannot change it. No covenant is deployed.</p>"
        : "<p>You own this name on the KNS testnet index. Visitors can open the page. They cannot change it. The private note is on the Layer card, and visitors do not see it. No covenant is deployed.</p>") +
      '<label class="mint-line"><span>Show</span><input id="layer-show-name" type="checkbox"' + (site && site.showName ? " checked" : "") + "> Show this name instead of the tKAS address</label>" +
      '<label class="mint-line"><span>Title</span><input id="layer-title" maxlength="48" value="' + esc(site ? site.title : "") + '"></label>' +
      '<label class="mint-line"><span>Tagline</span><input id="layer-tagline" maxlength="80" value="' + esc(site ? site.tagline : "") + '"></label>' +
      '<label class="mint-line"><span>About</span><input id="layer-about" maxlength="280" value="' + esc(site ? site.about : "") + '"></label>' +
      '<label class="mint-line"><span>Welcome</span><textarea id="layer-welcome" class="layer-field" maxlength="400" rows="4">' + esc(site ? site.welcome : "") + "</textarea></label>" +
      '<label class="mint-line"><span>Color</span><select id="layer-accent">' +
      '<option value="stone"' + picked("stone") + ">Stone</option>" +
      '<option value="gold"' + picked("gold") + ">Gold</option>" +
      '<option value="green"' + picked("green") + ">Green</option>" +
      '<option value="blue"' + picked("blue") + ">Blue</option>" +
      "</select></label>" +
      '<label class="mint-line"><span>Link</span><input id="layer-link-label" maxlength="32" placeholder="Label" value="' + esc(site ? site.linkLabel : "") + '"></label>' +
      '<label class="mint-line"><span>https</span><input id="layer-link-url" maxlength="180" spellcheck="false" placeholder="https://" value="' + esc(site ? site.linkUrl : "") + '"></label>' +
      "<p><strong>Offers.</strong> Up to six. A price is whole cents. Visitors can buy. They cannot edit.</p>" +
      layerOfferRows(site) +
      '<button type="button" id="layer-publish">Save page</button>';
    document.getElementById("layer-publish").onclick = publishSite;
    const showName = document.getElementById("layer-show-name");
    if (showName) showName.onchange = () => chooseLayerName(showName.checked);
  } else {
    pop.innerHTML =
      '<div class="stall-head"><h2>' + esc(host) + '</h2><div class="stall-acts"><button type="button" id="layer-pop-close">Close</button></div></div>' +
      layerVisitHtml(site);
  }
  document.getElementById("layer-pop-close").onclick = () => hideLayerPop();
  const inscribe = document.getElementById("layer-inscribe");
  if (inscribe) inscribe.onclick = () => inscribeLayer();
  for (const button of pop.querySelectorAll("[data-buy]")) {
    button.onclick = () => buyOffer(button.getAttribute("data-buy"));
  }
}

async function refreshLayer() {
  const body = await api("/api/1984");
  if (!body.ok || !body.sites) return;
  if (!state.home) state.home = {};
  state.home.sites = body.sites;
  if (Array.isArray(body.kns)) state.home.kns = body.kns;
  if (state.mode !== "layer") return;
  const pop = document.getElementById("layer-pop");
  const focus = document.activeElement;
  if (focus && panel.contains(focus)) return;
  paintLayer();
  if (focus && pop && pop.contains(focus)) return;
  if (layerVisit) paintLayerPop();
}

async function openLayer(name) {
  const raw = String(name || "").trim();
  if (!raw) {
    say("Type a name.", true);
    return;
  }
  layerVisit = raw;
  layerOwns = false;
  layerKns = "";
  paintLayerPop();
  const body = await api("/api/1984/resolve?name=" + encodeURIComponent(raw));
  if (state.mode !== "layer" || layerVisit !== raw) return;
  const found = body.ok ? body.found : null;
  if (!body.ok) layerKns = "error";
  else if (found && found.address && state.id.address && found.address.toLowerCase() === state.id.address.toLowerCase()) {
    layerOwns = true;
    layerKns = found.index === "square" ? "square" : "tn10";
  } else if (found && found.address) layerKns = found.index === "square" ? "other-square" : "other";
  else layerKns = "none";
  paintLayerPop();
}

function syncDisplayName(account) {
  if (!state.id || state.id.kind !== "guest" || !state.id.token) return false;
  const name = account && typeof account.displayName === "string" ? account.displayName : "";
  const nextLabel = name ? name + ".kas" : (String(state.id.label || "").endsWith(".kas") ? "test tab" : state.id.label);
  if (!nextLabel || nextLabel === state.id.label) return false;
  state.id = { ...state.id, label: nextLabel };
  try {
    writeIdentity(boxes(), state.id);
  } catch (_) {}
  return true;
}

async function inscribeLayer() {
  if (!requireId()) return;
  if (state.id.kind !== "guest" || !state.id.token) {
    say("This desk inscribes the funded test wallet it handed you. A pasted address uses the KNS app.", true);
    return;
  }
  say("Inscribing this name on the KNS testnet index.");
  const body = await api("/api/1984/layer/inscribe", {
    method: "POST",
    timeout: 120000,
    body: JSON.stringify({
      address: state.id.address,
      network: "testnet-10",
      token: state.id.token,
      name: layerVisit,
    }),
  });
  if (!body.ok) {
    const msg = body.error || "The name was not inscribed.";
    const line = document.getElementById("layer-picked");
    if (line && /not available/i.test(msg)) line.textContent = "This domain is not available.";
    say(msg, true);
    return;
  }
  if (body.account) {
    state.account = body.account;
    syncDisplayName(body.account);
    paintChrome();
  }
  if (Array.isArray(body.kns)) {
    if (!state.home) state.home = {};
    state.home.kns = body.kns;
  }
  say(body.note || "Inscribed.");
  if (state.mode === "layer") paintLayer();
  if (!body.pending) await openLayer(layerVisit);
}

async function chooseLayerName(show) {
  if (!requireId()) return;
  if (!layerOwns) {
    say("Only the owner of this name on the KNS testnet index can show it.", true);
    return;
  }
  const saved = await post("/api/1984/layer/display", { name: layerVisit, show: show === true });
  if (!saved.ok) {
    say(saved.error || "The name was not shown.", true);
    return;
  }
  if (!state.home) state.home = {};
  if (saved.sites) state.home.sites = saved.sites;
  if (saved.account) {
    state.account = saved.account;
    syncDisplayName(saved.account);
  }
  say(saved.note || "Saved.");
  paintChrome();
  paintLayer();
  paintLayerPop();
}

async function publishSite() {
  if (!requireId()) return;
  if (!layerOwns) {
    say("Only the owner of this name on the KNS testnet index can change the page.", true);
    return;
  }
  const pop = document.getElementById("layer-pop");
  const read = (id) => (document.getElementById(id) || {}).value || "";
  const offers = [...pop.querySelectorAll("[data-offer]")].map((row) => ({
    name: (row.querySelector(".offer-name") || {}).value || "",
    cents: (row.querySelector(".offer-cents") || {}).value || "",
    kind: (row.querySelector(".offer-kind") || {}).value || "product",
  })).filter((row) => String(row.name).trim());
  const saved = await post("/api/1984/layer/save", {
    name: layerVisit,
    title: read("layer-title"),
    tagline: read("layer-tagline"),
    about: read("layer-about"),
    welcome: read("layer-welcome"),
    accent: read("layer-accent") || "stone",
    linkLabel: read("layer-link-label"),
    linkUrl: read("layer-link-url"),
    offers,
  });
  if (!saved.ok) {
    say(saved.error || "The page was not saved.", true);
    return;
  }
  if (!state.home) state.home = {};
  state.home.sites = saved.sites || [];
  say(saved.note || "Saved.");
  paintLayer();
  paintLayerPop();
}

async function buyOffer(spec) {
  if (!requireId()) return;
  const [name, offer, rail] = String(spec || "").split("|");
  const body = await post("/api/1984/layer/buy", { name, offer, rail });
  if (!body.ok) {
    say(body.error || "The offer was not bought.", true);
    return;
  }
  if (body.account) state.account = body.account;
  if (body.sites && state.home) state.home.sites = body.sites;
  say(body.note || "Bought.");
  paintChrome();
  paintLayer();
  if (layerVisit) paintLayerPop();
}

function paintKachat() {
  const book = state.chat || { hands: [], notes: [] };
  const me = (state.id.address || "").toLowerCase();
  const incoming = (book.hands || []).filter((row) => row.status === "open" && row.to.toLowerCase() === me);
  const ready = (book.hands || []).filter((row) => row.status === "done" && (row.from.toLowerCase() === me || row.to.toLowerCase() === me));
  const thread = (book.notes || []).filter((row) => {
    if (!chatPeer) return false;
    const peer = chatPeer.toLowerCase();
    return (row.from.toLowerCase() === me && row.to.toLowerCase() === peer) || (row.to.toLowerCase() === me && row.from.toLowerCase() === peer);
  });
  const asks = incoming.length
    ? "<ul class=\"chat-scroll\">" + incoming.map((row) => "<li>" + esc(short(row.from)) + " <button type=\"button\" data-accept=\"" + esc(row.from) + "\">Accept</button></li>").join("") + "</ul>"
    : "<p class=\"mint-cap-note\">No handshake is waiting.</p>";
  const people = ready.length
    ? "<ul class=\"chat-scroll\">" + ready.map((row) => {
      const other = row.from.toLowerCase() === me ? row.to : row.from;
      return "<li><button type=\"button\" data-peer=\"" + esc(other) + "\">" + esc(short(other)) + "</button></li>";
    }).join("") + "</ul>"
    : "<p class=\"mint-cap-note\">No connection yet.</p>";
  const lines = thread.length
    ? "<ul class=\"chat-scroll\">" + thread.map((row) => "<li><strong>" + esc(short(row.from)) + "</strong> " + esc(row.text) + "</li>").join("") + "</ul>"
    : "<p class=\"mint-cap-note\">No message in this thread yet.</p>";
  panel.innerHTML =
    '<div class="stall-head"><h2>Kachat</h2>' + placeActs("") + "</div>" +
    "<p><strong>What.</strong> Messages on this square's ledger. A handshake first, then text. Each step is 0.01 POCencept. Messages only. This desk does not seal a payload into a Kaspa transaction.</p>" +
    "<p><strong>How to connect.</strong> Your kaspatest address is in the box below. Copy it and give it to the other person. Paste their kaspatest address in To and press Send handshake. They open Kachat and press Accept. Then pick the connection and send a message. Swap tKAS at the bank if you have no POCencept, or take the practice purse in the bank books.</p>" +
    "<p><strong>Why.</strong> So two funded addresses can pass a note here for a small fee. The chain app is <a href=\"https://kachat.app/home\" target=\"_blank\" rel=\"noopener\">KaChat</a>. That one encrypts on the device and rides in a transaction. This one does not.</p>" +
    '<label class="mint-line"><span>You</span><input id="chat-me" readonly spellcheck="false" value="' + esc(state.id.address || "") + '"></label>' +
    '<label class="mint-line"><span>To</span><input id="chat-to" spellcheck="false" autocomplete="off" placeholder="kaspatest address" value="' + esc(chatPeer) + '"></label>' +
    '<button type="button" id="chat-hand">Send handshake</button> ' +
    '<button type="button" id="chat-bank">Bank</button>' +
    "<p><strong>Waiting.</strong></p>" + asks +
    "<p><strong>Connected.</strong></p>" + people +
    "<p><strong>Messages.</strong></p>" + lines +
    '<label class="mint-line"><span>Text</span><input id="chat-text" maxlength="240" autocomplete="off"></label>' +
    '<button type="button" id="chat-send">Send message</button>';
  document.getElementById("chat-hand").onclick = sendHandshake;
  document.getElementById("chat-send").onclick = sendChat;
  document.getElementById("chat-bank").onclick = () => openMode("bank");
  for (const button of panel.querySelectorAll("[data-accept]")) {
    button.onclick = () => acceptHandshake(button.getAttribute("data-accept"));
  }
  for (const button of panel.querySelectorAll("[data-peer]")) {
    button.onclick = () => { chatPeer = button.getAttribute("data-peer") || ""; paintKachat(); };
  }
  wirePlaceExit();
}

async function refreshChat() {
  if (!state.id.address) return;
  const body = await api("/api/1984/chat?address=" + encodeURIComponent(state.id.address));
  if (!body.ok) return;
  state.chat = body;
  if (state.mode !== "kachat") return;
  if (panel.querySelector("input:focus, textarea:focus")) return;
  paintKachat();
}

function takeChat(body) {
  if (body.account) state.account = body.account;
  if (body.hands) state.chat = body;
  paintChrome();
  paintKachat();
}

async function sendHandshake() {
  if (!requireId()) return;
  const to = (document.getElementById("chat-to") || {}).value || "";
  chatPeer = to.trim();
  const body = await post("/api/1984/chat/handshake", { to: chatPeer });
  if (!body.ok) {
    say(body.error || "The handshake did not send.", true);
    return;
  }
  say(body.note || "Handshake sent.");
  takeChat(body);
}

async function acceptHandshake(from) {
  if (!requireId()) return;
  const body = await post("/api/1984/chat/accept", { from });
  if (!body.ok) {
    say(body.error || "The handshake was not accepted.", true);
    return;
  }
  chatPeer = from || chatPeer;
  say(body.note || "Accepted.");
  takeChat(body);
}

async function sendChat() {
  if (!requireId()) return;
  const to = chatPeer || (document.getElementById("chat-to") || {}).value || "";
  const text = (document.getElementById("chat-text") || {}).value || "";
  const body = await post("/api/1984/chat/send", { to, text });
  if (!body.ok) {
    say(body.error || "The message did not send.", true);
    return;
  }
  chatPeer = to;
  say(body.note || "Sent.");
  takeChat(body);
}

function vaultStamp(ms) {
  const n = Number(ms || 0);
  if (!n) return "";
  const date = new Date(n);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (part) => String(part).padStart(2, "0");
  return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate()) + "T" + pad(date.getHours()) + ":" + pad(date.getMinutes());
}

function vaultName(row) {
  const purpose = { note: "Note", nda: "NDA", enterprise: "Enterprise", other: "Other" }[row.purpose] || "Note";
  if (!row.readable) return "Waiting · " + purpose;
  return purpose + " · " + (row.title || "Note");
}

function vaultRows() {
  return state.vaultBook || [];
}

function paintVault() {
  const me = (state.id.address || "").toLowerCase();
  const rows = vaultRows();
  const focus = rows.find((row) => row.id === vaultFocus) || null;
  const own = !!(focus && focus.owner && focus.owner.toLowerCase() === me && focus.readable);
  const sealed = !!(own && focus.sealed);
  const purpose = own ? focus.purpose : "note";
  const basis = own ? focus.basis : "desk";
  const title = own ? (focus.title || "") : "";
  const note = own ? (focus.body || "") : "";
  const readers = own ? (focus.readers || []).join("\n") : "";
  const openAt = own ? vaultStamp(focus.openAt) : "";
  const lock = sealed ? " disabled" : "";
  const picked = (value, current) => (value === current ? " selected" : "");
  const mine = rows.filter((row) => row.owner && row.owner.toLowerCase() === me);
  const shared = rows.filter((row) => !row.owner || row.owner.toLowerCase() !== me);
  const list = (items) => items.length
    ? "<ul class=\"vault-scroll\">" + items.map((row) => "<li><button type=\"button\" data-vault=\"" + esc(row.id) + "\">" + esc(vaultName(row)) + "</button></li>").join("") + "</ul>"
    : "<p class=\"mint-cap-note\">None yet.</p>";
  const waiting = focus && !focus.readable
    ? "<p class=\"mint-cap-note\">The open time has not arrived. This page is still holding the note.</p>"
    : "";
  const sharedNote = focus && focus.readable && focus.owner && focus.owner.toLowerCase() !== me
    ? "<p><strong>Note.</strong> " + esc(focus.body || "") + "</p>"
    : "";
  const actions = sealed
    ? '<button type="button" id="vault-new">New note</button>'
    : (own
      ? '<button type="button" id="vault-save">Save</button> <button type="button" id="vault-seal">Seal</button>'
      : '<button type="button" id="vault-save">Save</button>');
  const sealedLine = sealed ? "<p class=\"mint-cap-note\">Sealed. The note and the rule stay. This page still checks who may read it.</p>" : "";
  panel.innerHTML =
    '<div class="stall-head"><h2>Vault</h2>' + placeActs("") + "</div>" +
    "<p><strong>What.</strong> A note on this square ledger, with a rule for who may read it and when. The labels are a note, an NDA, an enterprise file, or other. Those names are for this classroom. A real NDA, a real enterprise secret, and an intelligence file do not belong here. This page shows the note only to the owner, and to a listed reader after the open time. The note sits in this square's book. It is not encrypted, so this desk can read it. It is not a worldwide vault.</p>" +
    "<p><strong>How.</strong> Write a title and a note. List the kaspatest addresses that may read it, one on each line. Leave that list empty and only this address can read it. An open time can wait. This page checks the list and the time. Mark the rule as this page, or mark it covenant-shaped. A covenant mark is a label. No covenant is deployed. Seal keeps the note and the rule. After that they stay.</p>" +
    "<p><strong>Why.</strong> So a funded address can try a rule for a note on Testnet 10. The chain does not hold the note, and it does not enforce the rule.</p>" +
    "<p><strong>The three things.</strong> This Shorless vault holds notes. The Shorless DEX stores tKAS and K Dollar and quotes every swap. The bank locks already-held tKAS at the live quote. Highly theoretical. There is no real dollar.</p>" +
    '<p class="mint-cap-note">This wallet follows <a href="https://shorless.com/how-it-works/" target="_blank" rel="noopener">Shorless</a>: hash-based keys, never a seed on this page.</p>' +
    '<button type="button" id="vault-pool">Open the Shorless DEX</button>' +
    '<label class="mint-line"><span>Label</span><select id="vault-purpose"' + lock + '>' +
    '<option value="note"' + picked("note", purpose) + ">Note</option>" +
    '<option value="nda"' + picked("nda", purpose) + ">NDA</option>" +
    '<option value="enterprise"' + picked("enterprise", purpose) + ">Enterprise</option>" +
    '<option value="other"' + picked("other", purpose) + ">Other</option>" +
    "</select></label>" +
    '<label class="mint-line"><span>Rule</span><select id="vault-basis"' + lock + '>' +
    '<option value="desk"' + picked("desk", basis) + ">This page checks the rule</option>" +
    '<option value="covenant"' + picked("covenant", basis) + ">Covenant-shaped label</option>" +
    "</select></label>" +
    '<p class="mint-cap-note">A covenant-shaped label does not deploy a covenant. This page still checks the readers and the time.</p>' +
    '<label class="mint-line"><span>Title</span><input id="vault-title" maxlength="80" autocomplete="off"' + lock + ' value="' + esc(title) + '"></label>' +
    '<label class="mint-line"><span>Note</span><textarea id="vault-body" class="vault-field" maxlength="2000" rows="5"' + lock + ">" + esc(note) + "</textarea></label>" +
    '<label class="mint-line"><span>Readers</span><textarea id="vault-readers" class="vault-field" maxlength="800" rows="3" spellcheck="false" autocomplete="off" placeholder="One kaspatest address on each line"' + lock + ">" + esc(readers) + "</textarea></label>" +
    '<p class="mint-cap-note">Empty means only this address can read it. At most 8 readers.</p>' +
    '<label class="mint-line"><span>Opens</span><input id="vault-open" type="datetime-local"' + lock + ' value="' + esc(openAt) + '"></label>' +
    '<p class="mint-cap-note">Leave the time empty and a listed reader can read it now.</p>' +
    actions +
    sealedLine +
    waiting +
    sharedNote +
    "<p><strong>On this address.</strong></p>" + list(mine) +
    "<p><strong>You may read.</strong></p>" + list(shared);
  const save = document.getElementById("vault-save");
  if (save) save.onclick = saveVault;
  const seal = document.getElementById("vault-seal");
  if (seal) seal.onclick = sealVault;
  const fresh = document.getElementById("vault-new");
  if (fresh) fresh.onclick = () => { vaultFocus = ""; paintVault(); };
  const toPool = document.getElementById("vault-pool");
  if (toPool) toPool.onclick = () => openMode("pool");
  for (const button of panel.querySelectorAll("[data-vault]")) {
    button.onclick = () => {
      vaultFocus = button.getAttribute("data-vault") || "";
      paintVault();
    };
  }
  wirePlaceExit();
}

async function refreshVault() {
  if (!state.id.address) return;
  const body = await api("/api/1984/vault?address=" + encodeURIComponent(state.id.address));
  if (!body.ok) return;
  if (state.mode !== "vault") return;
  state.vaultBook = body.vaults || [];
  if (panel.querySelector("input:focus, textarea:focus, select:focus")) return;
  paintVault();
}

function takeVault(body) {
  state.vaultBook = body.vaults || [];
  if (body.focus) vaultFocus = body.focus;
  paintChrome();
  paintVault();
}

async function saveVault() {
  if (!requireId()) return;
  const purpose = (document.getElementById("vault-purpose") || {}).value || "note";
  const basis = (document.getElementById("vault-basis") || {}).value || "desk";
  const title = (document.getElementById("vault-title") || {}).value || "";
  const text = (document.getElementById("vault-body") || {}).value || "";
  const readers = (document.getElementById("vault-readers") || {}).value || "";
  const when = (document.getElementById("vault-open") || {}).value || "";
  const openAt = when ? new Date(when).getTime() : 0;
  if (when && !Number.isFinite(openAt)) {
    say("That open time is not a time.", true);
    return;
  }
  const row = vaultRows().find((item) => item.id === vaultFocus);
  const own = row && state.id.address && row.owner && row.owner.toLowerCase() === state.id.address.toLowerCase() && !row.sealed;
  const body = await post("/api/1984/vault/save", {
    id: own ? row.id : "",
    purpose,
    basis,
    title,
    body: text,
    readers,
    openAt,
  });
  if (!body.ok) {
    say(body.error || "The note was not saved.", true);
    return;
  }
  say(body.note || "Saved.");
  takeVault(body);
}

async function sealVault() {
  if (!requireId()) return;
  const row = vaultRows().find((item) => item.id === vaultFocus);
  if (!row) {
    say("Save the note before you seal it.", true);
    return;
  }
  const body = await post("/api/1984/vault/seal", { id: row.id });
  if (!body.ok) {
    say(body.error || "The note was not sealed.", true);
    return;
  }
  say(body.note || "Sealed.");
  takeVault(body);
}

let poolKasDraft = "5";
let poolDolDraft = "1.00";
let poolBuyDraft = "1";
let poolWantDraft = "5.00";
let poolBuyFrom = "kas";
let poolBuyTo = "poc";
let poolQuoteMode = "want";
let poolToDraft = "";
let poolShareDraft = "";
let poolKind = "shares";
let poolBusy = false;
let poolPairId = AMM_PAIR;
let poolRegQuote = "kas";
let poolRegBase = "poc";
let poolRegQuoteAmt = "46.30";
let poolRegBaseAmt = "1.00";
let poolMoveFrom = AMM_PAIR;
let poolMoveTo = "";
let poolMoveAsset = "poc";
let poolMoveAmt = "1.00";
let poolPairPutQuote = "10";
let poolPairPutBase = "1.00";

function poolBook() {
  const dex = (state.home && state.home.dex) || state.dex || { sompi: "0", cents: "0", shares: "0", mine: "0", holders: 0, note: "" };
  const mine = state.account && state.account.poolShares ? state.account.poolShares : dex.mine || "0";
  return { ...dex, mine };
}

function paintPoolPreview() {
  const el = document.getElementById("pool-quote");
  if (!el) return;
  const dex = poolBook();
  try {
    const from = sideOf(poolBuyFrom);
    const to = sideOf(poolBuyTo);
    const args = { dex, from, to, oracle: state.oracle, pair: poolPairId };
    if (poolQuoteMode === "want") {
      const raw = fieldValue("pool-want-amt") || poolWantDraft;
      if (to === "kas") args.wantSompi = parseTkas(raw);
      else args.wantCents = parseDollars(raw);
    } else {
      const raw = fieldValue("pool-buy-amt") || poolBuyDraft;
      if (from === "kas") args.paySompi = parseTkas(raw);
      else args.payCents = parseDollars(raw);
    }
    const q = describeSwap(args);
    el.innerHTML =
      "<p><strong>YOU PAY</strong> " + esc(q.payLabel) + "</p>" +
      "<p><strong>YOU RECEIVE</strong> " + esc(q.receiveLabel) + "</p>" +
      "<p><strong>FIAT FACE</strong> " + esc(q.fiatFace) + "</p>" +
      "<p>" + esc(q.slipLabel) + "</p>" +
      '<p class="fine">' + esc(q.chainFee) + "</p>";
    const payBox = document.getElementById("pool-buy-amt");
    const wantBox = document.getElementById("pool-want-amt");
    if (poolQuoteMode === "want" && payBox && document.activeElement !== payBox) {
      poolBuyDraft = from === "kas" ? formatTkas(q.paySompi) : formatCents(q.payCents);
      payBox.value = poolBuyDraft;
    }
    if (poolQuoteMode === "pay" && wantBox && document.activeElement !== wantBox) {
      poolWantDraft = to === "kas" ? formatTkas(q.receiveSompi) : formatCents(q.receiveCents);
      wantBox.value = poolWantDraft;
    }
  } catch (err) {
    el.textContent = err.message || "Type an amount.";
  }
}

function sideOption(id, picked) {
  return '<option value="' + id + '"' + (picked === id ? " selected" : "") + ">" + esc(sideName(id)) + "</option>";
}

function poolPairs(dex) {
  return Array.isArray(dex.pairs) && dex.pairs.length ? dex.pairs : [{ id: AMM_PAIR, quote: "kas", base: "poc", kind: "amm", quoteName: "tKAS", baseName: "K Dollar", num: "0", den: "0", quoteAmt: dex.sompi || "0", baseAmt: dex.cents || "0", swaps: "0", reserveMoves: "0" }];
}

function selectedPair(dex) {
  const rows = poolPairs(dex);
  return rows.find((row) => row.id === poolPairId) || rows[0];
}

function pairPickerHtml(dex) {
  const rows = poolPairs(dex);
  if (!rows.some((row) => row.id === poolPairId)) poolPairId = rows[0].id;
  const picked = selectedPair(dex);
  let html = "<h3>DexCore registry</h3><p class=\"fine\">Classroom analog of Sutton DexCore. Each DexPair is quote against base. The AMM pair uses constant product. Ratio pairs use quote/base at a fixed ratio, with partial fills (the Argent demo was whole-lot only). Swaps do not contend on Core.</p><label class=\"mint-line\"><span>Pair</span><select id=\"pool-pair\">";
  for (const row of rows) {
    html += '<option value="' + esc(row.id) + '"' + (row.id === poolPairId ? " selected" : "") + ">" + esc(row.id) + " · " + esc(row.kind) + " · " + esc(row.quoteName) + "/" + esc(row.baseName) + "</option>";
  }
  html += "</select></label>";
  html += '<p class="fine">This pair: ' + esc(picked.kind) + ". Quote " + esc(picked.quoteName) + " " + esc(picked.kind === "amm" ? formatTkas(picked.quoteAmt) : picked.quote === "kas" ? formatTkas(picked.quoteAmt) : formatCents(picked.quoteAmt)) + ". Base " + esc(picked.baseName) + " " + esc(picked.kind === "amm" || picked.base === "kas" ? (picked.base === "kas" ? formatTkas(picked.baseAmt) : formatCents(picked.baseAmt)) : formatCents(picked.baseAmt)) + ". Swaps " + esc(picked.swaps || "0") + ". Reserve moves " + esc(picked.reserveMoves || "0") + (picked.kind === "ratio" ? ". Ratio " + esc(picked.num) + "/" + esc(picked.den) : "") + ".</p>";
  return html;
}

function pairFundHtml(dex) {
  const picked = selectedPair(dex);
  if (!picked || picked.kind !== "ratio") return "";
  return "<h3>Fund this pair</h3><p class=\"fine\">Transfer quote and/or base into the pair covenant analog, as Sutton funds DexPair reserves.</p>" +
    '<label class="mint-line"><span>' + esc(picked.quoteName) + '</span><input id="pool-pair-quote" inputmode="decimal" autocomplete="off" value="' + esc(poolPairPutQuote) + '"></label>' +
    '<label class="mint-line"><span>' + esc(picked.baseName) + '</span><input id="pool-pair-base" inputmode="decimal" autocomplete="off" value="' + esc(poolPairPutBase) + '"></label>' +
    '<button type="button" id="pool-pair-put">Fund the pair</button>';
}

function pairRegisterHtml() {
  return "<h3>Register a pair</h3><p class=\"fine\">DexCore.register_pair analog. Type how much quote one base unit costs. Label C.</p>" +
    '<label class="mint-line"><span>Quote</span><select id="pool-reg-quote">' + sideOption("kas", poolRegQuote) + sideOption("poc", poolRegQuote) + sideOption("fiat", poolRegQuote) + "</select></label>" +
    '<label class="mint-line"><span>Base</span><select id="pool-reg-base">' + sideOption("poc", poolRegBase) + sideOption("kas", poolRegBase) + sideOption("fiat", poolRegBase) + "</select></label>" +
    '<label class="mint-line"><span>Quote amount</span><input id="pool-reg-qamt" inputmode="decimal" autocomplete="off" value="' + esc(poolRegQuoteAmt) + '"></label>' +
    '<label class="mint-line"><span>Base amount</span><input id="pool-reg-bamt" inputmode="decimal" autocomplete="off" value="' + esc(poolRegBaseAmt) + '"></label>' +
    '<button type="button" id="pool-register">Register pair</button>';
}

function pairMoveHtml(dex) {
  const rows = poolPairs(dex);
  if (rows.length < 2) return "<h3>Move reserve</h3><p class=\"fine\">Register a second pair, then move a reserve through DexCore.witness_registry.</p>";
  if (!rows.some((row) => row.id === poolMoveFrom)) poolMoveFrom = rows[0].id;
  if (!poolMoveTo || poolMoveTo === poolMoveFrom) poolMoveTo = rows.find((row) => row.id !== poolMoveFrom).id;
  let fromOpts = "";
  let toOpts = "";
  for (const row of rows) {
    fromOpts += '<option value="' + esc(row.id) + '"' + (row.id === poolMoveFrom ? " selected" : "") + ">" + esc(row.id) + "</option>";
    toOpts += '<option value="' + esc(row.id) + '"' + (row.id === poolMoveTo ? " selected" : "") + ">" + esc(row.id) + "</option>";
  }
  return "<h3>Move reserve</h3><p class=\"fine\">Classroom analog of Sutton DexPair.move_reserve. Core only witnesses the registry. The other asset on the source pair is not moved.</p>" +
    '<label class="mint-line"><span>From</span><select id="pool-move-from">' + fromOpts + "</select></label>" +
    '<label class="mint-line"><span>To</span><select id="pool-move-to">' + toOpts + "</select></label>" +
    '<label class="mint-line"><span>Asset</span><select id="pool-move-asset">' + sideOption("kas", poolMoveAsset) + sideOption("poc", poolMoveAsset) + sideOption("fiat", poolMoveAsset) + "</select></label>" +
    '<label class="mint-line"><span>Amount</span><input id="pool-move-amt" inputmode="decimal" autocomplete="off" value="' + esc(poolMoveAmt) + '"></label>' +
    '<button type="button" id="pool-move-go">Move reserve</button>';
}

function paintPool() {
  const dex = poolBook();
  const stored = state.account ? formatTkas(state.account.poolKas || 0) : "0";
  const poc = state.account ? formatCents(state.account.poc || 0) : "0.00";
  const fiat = state.account ? formatCents(state.account.fiat || 0) : "0.00";
  poolBuyFrom = sideOf(poolBuyFrom);
  poolBuyTo = sideOf(poolBuyTo);
  if (poolBuyFrom === poolBuyTo) poolBuyTo = poolBuyFrom === "kas" ? "poc" : "kas";
  const from = poolBuyFrom;
  const to = poolBuyTo;
  const buyGet = sideName(to);
  panel.innerHTML =
    '<div class="stall-head"><h2>Shorless DEX</h2>' + placeActs('<button type="button" id="pool-close">Close</button>') + "</div>" +
    shorlessGateHtml() +
    "<p><strong>The three things.</strong> This Shorless DEX stores tKAS and classroom K Dollar. DexCore registers pairs. The AMM pair is tKAS against K Dollar. Ratio pairs follow Sutton's Argent DexPair draft, with partial fills. Swaps do not touch Core. Move reserve checks the registry. The Shorless vault holds notes. The bank locks already-held tKAS at the live quote. Every swap shows exact YOU PAY and YOU RECEIVE. Classroom euro is 1:1 with K Dollar, near instant. Highly theoretical. There is no real dollar. This is not Kaspa Dollar. Label C. Not on-chain Argent.</p>" +
    '<p class="fine">' + esc(dex.note || "Shorless DEX.") + "</p>" +
    '<div class="swap-bals">' +
    '<div class="swap-bal"><span>Pool tKAS</span><strong>' + esc(formatTkas(dex.sompi || 0)) + "</strong><small>" + esc(dex.holders || 0) + " holders</small></div>" +
    '<div class="swap-bal"><span>Pool K Dollar</span><strong>' + esc(formatCents(dex.cents || 0)) + "</strong><small>shares " + esc(dex.shares || "0") + "</small></div>" +
    '<div class="swap-bal"><span>Your shares</span><strong>' + esc(dex.mine || "0") + "</strong><small>stored tKAS " + esc(stored) + "</small></div>" +
    '<div class="swap-bal"><span>Your K Dollar</span><strong>' + esc(poc) + "</strong><small>EUR classroom " + esc(fiat) + "</small></div>" +
    "</div>" +
    pairPickerHtml(dex) +
    '<div class="kw-row"><button type="button" id="pool-vault">Shorless vault</button><button type="button" id="pool-bank">Bank lock</button></div>' +
    "<h3>Put</h3>" +
    "<p class=\"fine\">Incremental. The first put needs both sides. Later you can add tKAS, K Dollar, or both. Stored tKAS is used before a new send.</p>" +
    '<label class="mint-line"><span>tKAS</span><input id="pool-kas" inputmode="decimal" autocomplete="off" value="' + esc(poolKasDraft) + '"></label>' +
    '<label class="mint-line"><span>K Dollar</span><input id="pool-dollar" inputmode="decimal" autocomplete="off" value="' + esc(poolDolDraft) + '"></label>' +
    '<button type="button" id="pool-put">Put into the pool</button>' +
    "<h3>Swap</h3>" +
    "<p class=\"fine\">tKAS against K Dollar in this pool. Classroom euro is 1:1 with K Dollar on this till, near instant. Type what you want, or type what you pay. The other side fills. Not a SquarePeg lock. Not Kaspa Dollar.</p>" +
    '<div class="dex-box"><div class="dex-box-top"><span>You pay</span><span>' + esc(sideName(from)) + "</span></div>" +
    '<div class="dex-row"><input id="pool-buy-amt" class="dex-amt" inputmode="decimal" autocomplete="off" value="' + esc(poolBuyDraft) + '">' +
    '<select id="pool-buy-from" class="dex-token">' +
    sideOption("kas", from) + sideOption("poc", from) + sideOption("fiat", from) +
    "</select></div></div>" +
    '<button type="button" id="pool-buy-flip" class="dex-flip" aria-label="Flip">↓</button>' +
    '<div class="dex-box"><div class="dex-box-top"><span>You want / you receive</span><span>' + esc(buyGet) + "</span></div>" +
    '<div class="dex-row"><input id="pool-want-amt" class="dex-amt" inputmode="decimal" autocomplete="off" value="' + esc(poolWantDraft) + '">' +
    '<select id="pool-buy-to" class="dex-token">' +
    sideOption("poc", to) + sideOption("kas", to) + sideOption("fiat", to) +
    "</select></div>" +
    '<div class="swap-preview dex-out" id="pool-quote"></div></div>' +
    '<button type="button" id="pool-buy">Swap</button>' +
    "<h3>Transfer</h3>" +
    "<p class=\"fine\">Move shares, stored tKAS, or K Dollar to another kaspatest address. Paste a kaspatest: URI. Never a seed.</p>" +
    '<label class="mint-line"><span>To</span><input id="pool-to" spellcheck="false" autocomplete="off" value="' + esc(poolToDraft) + '" placeholder="kaspatest:"></label>' +
    '<label class="mint-line"><span>What</span><select id="pool-kind">' +
    '<option value="shares"' + (poolKind === "shares" ? " selected" : "") + ">Shares</option>" +
    '<option value="kas"' + (poolKind === "kas" ? " selected" : "") + ">Stored tKAS</option>" +
    '<option value="poc"' + (poolKind === "poc" ? " selected" : "") + ">K Dollar</option>" +
    "</select></label>" +
    '<label class="mint-line"><span>Amount</span><input id="pool-move" inputmode="decimal" autocomplete="off" value="' + esc(poolShareDraft) + '"></label>' +
    '<button type="button" id="pool-send">Transfer</button>' +
    "<h3>Take</h3>" +
    "<p class=\"fine\">Burn shares. K Dollar returns to the book. tKAS returns as stored tKAS on this address.</p>" +
    '<label class="mint-line"><span>Shares</span><input id="pool-take" inputmode="numeric" autocomplete="off" value="' + esc(poolShareDraft) + '"></label>' +
    '<button type="button" id="pool-out">Take from the pool</button>' +
    pairFundHtml(dex) +
    pairRegisterHtml() +
    pairMoveHtml(dex) +
    statusLine();
  const shut = document.getElementById("pool-close");
  if (shut) shut.onclick = () => openMode("world");
  const vault = document.getElementById("pool-vault");
  if (vault) vault.onclick = () => openMode("vault");
  const bank = document.getElementById("pool-bank");
  if (bank) bank.onclick = () => openMode("bank");
  const kas = document.getElementById("pool-kas");
  if (kas) kas.addEventListener("input", () => { poolKasDraft = fieldValue("pool-kas"); });
  const dol = document.getElementById("pool-dollar");
  if (dol) dol.addEventListener("input", () => { poolDolDraft = fieldValue("pool-dollar"); });
  const put = document.getElementById("pool-put");
  if (put) put.onclick = () => runPoolPut();
  const buyAmt = document.getElementById("pool-buy-amt");
  if (buyAmt) buyAmt.addEventListener("input", () => {
    poolQuoteMode = "pay";
    poolBuyDraft = fieldValue("pool-buy-amt");
    paintPoolPreview();
  });
  const wantAmt = document.getElementById("pool-want-amt");
  if (wantAmt) wantAmt.addEventListener("input", () => {
    poolQuoteMode = "want";
    poolWantDraft = fieldValue("pool-want-amt");
    paintPoolPreview();
  });
  const buyFrom = document.getElementById("pool-buy-from");
  if (buyFrom) buyFrom.onchange = () => {
    poolBuyFrom = sideOf(buyFrom.value);
    if (poolBuyFrom === poolBuyTo) poolBuyTo = poolBuyFrom === "kas" ? "poc" : "kas";
    paintPool();
  };
  const buyTo = document.getElementById("pool-buy-to");
  if (buyTo) buyTo.onchange = () => {
    poolBuyTo = sideOf(buyTo.value);
    if (poolBuyFrom === poolBuyTo) poolBuyFrom = poolBuyTo === "kas" ? "poc" : "kas";
    paintPool();
  };
  const flip = document.getElementById("pool-buy-flip");
  if (flip) flip.onclick = () => {
    const prev = poolBuyFrom;
    poolBuyFrom = poolBuyTo;
    poolBuyTo = prev;
    const pay = poolBuyDraft;
    poolBuyDraft = poolWantDraft;
    poolWantDraft = pay;
    paintPool();
  };
  const buy = document.getElementById("pool-buy");
  if (buy) buy.onclick = () => runPoolBuy();
  const toBox = document.getElementById("pool-to");
  if (toBox) toBox.addEventListener("input", () => {
    const raw = fieldValue("pool-to");
    const pay = shorlessPay(raw);
    if (pay.kind === "address") poolToDraft = pay.value;
    else poolToDraft = raw;
  });
  const kind = document.getElementById("pool-kind");
  if (kind) kind.onchange = () => { poolKind = kind.value; };
  const move = document.getElementById("pool-move");
  if (move) move.addEventListener("input", () => { poolShareDraft = fieldValue("pool-move"); });
  const send = document.getElementById("pool-send");
  if (send) send.onclick = () => runPoolTransfer();
  const takeAmt = document.getElementById("pool-take");
  if (takeAmt) takeAmt.addEventListener("input", () => { poolShareDraft = fieldValue("pool-take"); });
  const take = document.getElementById("pool-out");
  if (take) take.onclick = () => runPoolTake();
  const pairSel = document.getElementById("pool-pair");
  if (pairSel) pairSel.onchange = () => {
    poolPairId = pairSel.value;
    const picked = selectedPair(dex);
    if (picked && picked.kind === "ratio") {
      poolBuyFrom = picked.quote;
      poolBuyTo = picked.base;
    }
    paintPool();
  };
  const pairQuote = document.getElementById("pool-pair-quote");
  if (pairQuote) pairQuote.addEventListener("input", () => { poolPairPutQuote = fieldValue("pool-pair-quote"); });
  const pairBase = document.getElementById("pool-pair-base");
  if (pairBase) pairBase.addEventListener("input", () => { poolPairPutBase = fieldValue("pool-pair-base"); });
  const pairPut = document.getElementById("pool-pair-put");
  if (pairPut) pairPut.onclick = () => runPoolPairPut();
  const regQ = document.getElementById("pool-reg-quote");
  if (regQ) regQ.onchange = () => { poolRegQuote = sideOf(regQ.value); };
  const regB = document.getElementById("pool-reg-base");
  if (regB) regB.onchange = () => { poolRegBase = sideOf(regB.value); };
  const regQa = document.getElementById("pool-reg-qamt");
  if (regQa) regQa.addEventListener("input", () => { poolRegQuoteAmt = fieldValue("pool-reg-qamt"); });
  const regBa = document.getElementById("pool-reg-bamt");
  if (regBa) regBa.addEventListener("input", () => { poolRegBaseAmt = fieldValue("pool-reg-bamt"); });
  const regGo = document.getElementById("pool-register");
  if (regGo) regGo.onclick = () => runPoolRegister();
  const mvFrom = document.getElementById("pool-move-from");
  if (mvFrom) mvFrom.onchange = () => { poolMoveFrom = mvFrom.value; };
  const mvTo = document.getElementById("pool-move-to");
  if (mvTo) mvTo.onchange = () => { poolMoveTo = mvTo.value; };
  const mvAsset = document.getElementById("pool-move-asset");
  if (mvAsset) mvAsset.onchange = () => { poolMoveAsset = sideOf(mvAsset.value); };
  const mvAmt = document.getElementById("pool-move-amt");
  if (mvAmt) mvAmt.addEventListener("input", () => { poolMoveAmt = fieldValue("pool-move-amt"); });
  const mvGo = document.getElementById("pool-move-go");
  if (mvGo) mvGo.onclick = () => runPoolMoveReserve();
  paintPoolPreview();
  wirePlaceExit();
}

async function refreshPool() {
  if (state.mode !== "pool") return;
  const q = state.id.address ? "?address=" + encodeURIComponent(state.id.address) : "";
  const body = await api("/api/1984/pool" + q);
  if (!body.ok) return;
  if (state.mode !== "pool") return;
  state.dex = body;
  if (state.home) state.home.dex = body;
  if (panel.querySelector("input:focus, textarea:focus, select:focus")) return;
  paintPool();
}

function takePoolResult(body, line) {
  if (body.account) state.account = body.account;
  if (body.dex) {
    state.dex = body.dex;
    if (state.home) state.home.dex = body.dex;
  }
  paintChrome();
  paintPool();
  say(line);
}

async function runPoolPut() {
  if (!requireId() || poolBusy) return;
  poolKasDraft = fieldValue("pool-kas");
  poolDolDraft = fieldValue("pool-dollar");
  poolBusy = true;
  try {
    const body = await post("/api/1984/guest/pool/put", { kas: poolKasDraft, dollar: poolDolDraft }, 90000);
    if (!body.ok) {
      say(body.error || "The put did not land.", true);
      return;
    }
    takePoolResult(body, "Put into the pool. Shares " + (body.minted || "") + ". Not Kaspa Dollar." + linkedShorless(body));
  } catch (err) {
    say((err && err.message) || "The put did not land.", true);
  } finally {
    poolBusy = false;
  }
}

async function runPoolRegister() {
  if (!requireId() || poolBusy) return;
  poolRegQuote = sideOf((document.getElementById("pool-reg-quote") || {}).value || poolRegQuote);
  poolRegBase = sideOf((document.getElementById("pool-reg-base") || {}).value || poolRegBase);
  poolRegQuoteAmt = fieldValue("pool-reg-qamt");
  poolRegBaseAmt = fieldValue("pool-reg-bamt");
  poolBusy = true;
  try {
    const body = await post("/api/1984/guest/pool/register", {
      quote: poolRegQuote,
      base: poolRegBase,
      quoteAmt: poolRegQuoteAmt,
      baseAmt: poolRegBaseAmt,
    });
    if (!body.ok) {
      say(body.error || "The pair did not register.", true);
      return;
    }
    if (body.pair && body.pair.id) poolPairId = body.pair.id;
    takePoolResult(body, "Registered DexPair " + (body.pair && body.pair.id) + ". Label C. Not on-chain Argent.");
  } catch (err) {
    say((err && err.message) || "The pair did not register.", true);
  } finally {
    poolBusy = false;
  }
}

async function runPoolPairPut() {
  if (!requireId() || poolBusy) return;
  poolPairPutQuote = fieldValue("pool-pair-quote");
  poolPairPutBase = fieldValue("pool-pair-base");
  poolBusy = true;
  try {
    const body = await post("/api/1984/guest/pool/pair-put", {
      pair: poolPairId,
      quoteAmt: poolPairPutQuote,
      baseAmt: poolPairPutBase,
    }, 90000);
    if (!body.ok) {
      say(body.error || "The pair was not funded.", true);
      return;
    }
    takePoolResult(body, "Funded DexPair " + poolPairId + ". Not Kaspa Dollar.");
  } catch (err) {
    say((err && err.message) || "The pair was not funded.", true);
  } finally {
    poolBusy = false;
  }
}

async function runPoolMoveReserve() {
  if (!requireId() || poolBusy) return;
  poolMoveFrom = (document.getElementById("pool-move-from") || {}).value || poolMoveFrom;
  poolMoveTo = (document.getElementById("pool-move-to") || {}).value || poolMoveTo;
  poolMoveAsset = sideOf((document.getElementById("pool-move-asset") || {}).value || poolMoveAsset);
  poolMoveAmt = fieldValue("pool-move-amt");
  poolBusy = true;
  try {
    const body = await post("/api/1984/guest/pool/move", {
      from: poolMoveFrom,
      to: poolMoveTo,
      asset: poolMoveAsset,
      amount: poolMoveAmt,
    });
    if (!body.ok) {
      say(body.error || "The reserve did not move.", true);
      return;
    }
    takePoolResult(body, "Moved reserve from " + poolMoveFrom + " to " + poolMoveTo + ". DexCore witnessed the registry. Label C.");
  } catch (err) {
    say((err && err.message) || "The reserve did not move.", true);
  } finally {
    poolBusy = false;
  }
}

async function runPoolBuy() {
  if (!requireId() || poolBusy) return;
  poolBuyDraft = fieldValue("pool-buy-amt");
  poolWantDraft = fieldValue("pool-want-amt");
  poolBusy = true;
  try {
    const from = sideOf(poolBuyFrom);
    const to = sideOf(poolBuyTo);
    const payload = { from, to, pair: poolPairId };
    if (poolQuoteMode === "want") payload.want = poolWantDraft;
    else if (from === "kas") {
      payload.kas = poolBuyDraft;
      payload.amount = poolBuyDraft;
    } else {
      payload.dollar = poolBuyDraft;
      payload.amount = poolBuyDraft;
    }
    const body = await post("/api/1984/guest/pool/buy", payload, 90000);
    if (!body.ok) {
      say(body.error || "The swap did not land.", true);
      return;
    }
    const quote = body.quote;
    const line = quote && quote.payLabel
      ? "YOU PAY " + quote.payLabel + ". YOU RECEIVE " + quote.receiveLabel + ". Not Kaspa Dollar."
      : "Swapped on the Shorless DEX. Not Kaspa Dollar.";
    takePoolResult(body, line);
  } catch (err) {
    say((err && err.message) || "The swap did not land.", true);
  } finally {
    poolBusy = false;
  }
}

async function runPoolTransfer() {
  if (!requireId() || poolBusy) return;
  const raw = fieldValue("pool-to");
  const pay = shorlessPay(raw);
  if (raw && !pay.kind) {
    say("Pay with a kaspatest: URI. Never a seed.", true);
    return;
  }
  const to = pay.kind === "address" ? pay.value : raw;
  poolToDraft = to;
  poolKind = (document.getElementById("pool-kind") || {}).value || poolKind;
  poolShareDraft = fieldValue("pool-move");
  const payload = { to, kind: poolKind };
  if (poolKind === "shares") payload.shares = poolShareDraft;
  else if (poolKind === "kas") payload.kas = poolShareDraft;
  else payload.dollar = poolShareDraft;
  poolBusy = true;
  try {
    const body = await post("/api/1984/guest/pool/transfer", payload, 90000);
    if (!body.ok) {
      say(body.error || "The transfer did not land.", true);
      return;
    }
    takePoolResult(body, "Transferred. Classroom pool. Not Kaspa Dollar.");
  } catch (err) {
    say((err && err.message) || "The transfer did not land.", true);
  } finally {
    poolBusy = false;
  }
}

async function runPoolTake() {
  if (!requireId() || poolBusy) return;
  poolShareDraft = fieldValue("pool-take") || fieldValue("pool-move");
  poolBusy = true;
  try {
    const body = await post("/api/1984/guest/pool/take", { shares: poolShareDraft }, 90000);
    if (!body.ok) {
      say(body.error || "The take did not land.", true);
      return;
    }
    takePoolResult(body, "Took " + formatTkas(body.sompi || 0) + " stored tKAS and " + formatCents(body.cents || 0) + " K Dollar." + linkedShorless(body));
  } catch (err) {
    say((err && err.message) || "The take did not land.", true);
  } finally {
    poolBusy = false;
  }
}

let paperPick = "tesla";
let paperShares = "1";
let paperTxid = "";
let paperTo = "";

function paperFloor() {
  const book = state.home && state.home.papers;
  if (book && Array.isArray(book.papers) && book.papers.length) return book;
  return {
    note: PAPER_NOTE,
    argent: { pin: "a7675a3203608b3c0220f287f82ce49503399fa9", app: "PaperHall" },
    papers: PAPERS.map((row) => ({
      id: row.id,
      ticker: row.ticker,
      name: row.name,
      cents: String(row.cents),
      supply: "0",
    })),
    escrows: [],
  };
}

function paintPaper() {
  const book = paperFloor();
  const bag = (state.account && state.account.paper) || {};
  const rail = payRail(state.shopRail === "olaf" ? "poc" : state.shopRail);
  const pick = paperPick;
  const chosen = (book.papers || []).find((row) => row.id === pick) || (book.papers || [])[0];
  const quote = chosen ? BigInt(chosen.cents || 0) : 0n;
  const shares = BigInt(paperShares || "1") > 0n ? BigInt(paperShares || "1") : 1n;
  const due = quote * shares;
  const sompi = quoteSompi(due);
  const kas = sompi == null ? "quote down" : formatTkas(sompi) + " tKAS";
  const rows = (book.papers || [])
    .map((row) => {
      const held = String(bag[row.id] || "0");
      const on = row.id === pick ? " on" : "";
      return (
        '<button type="button" class="mint-tile' + on + '" data-paper="' + esc(row.id) + '">' +
        "<strong>" + esc(row.ticker) + "</strong>" +
        "<span>" + esc(formatCents(row.cents)) + " · held " + esc(held) + " · supply " + esc(String(row.supply || "0")) + "</span>" +
        "</button>"
      );
    })
    .join("");
  const buyKas = rail === "kas"
    ? '<details class="paid-already"' + (paperTxid || (state.id && state.id.kind !== "guest") ? " open" : "") + '><summary>Already sent tKAS? Paste the txid</summary><textarea id="paper-txid" rows="2">' + esc(paperTxid) + "</textarea></details>"
    : "";
  const sellRails = '<button type="button" class="buy" data-paper-sell="poc">Sell to K Dollar</button>';
  const openBtn = rail === "poc" || rail === "kusdt" || rail === "kas"
    ? '<button type="button" class="buy" data-paper-open="' + esc(rail) + '">Open escrow ' + esc(chosen ? chosen.ticker : "TESLA") + "</button>"
    : "";
  const mine = String((state.id && state.id.address) || "").toLowerCase();
  const escrowRows = ((book.escrows || []).filter((row) => String(row.address || "").toLowerCase() === mine))
    .map((row) =>
      '<p class="fine">Escrow ' + esc(String(row.id)) + " · " + esc(row.ticker || row.paper) + " × " + esc(String(row.shares)) +
      ' <button type="button" class="buy" data-paper-fill="' + esc(String(row.id)) + '">Fill</button>' +
      ' <button type="button" class="buy" data-paper-cancel="' + esc(String(row.id)) + '">Cancel</button></p>'
    )
    .join("");
  panel.innerHTML =
    '<div class="dex"><div class="mint-desk">' +
    '<div class="swap-head"><h2>Paper</h2>' + placeActs('<button type="button" id="stall-close">Close</button>') + "</div>" +
    "<p>" + esc(book.note || PAPER_NOTE) + "</p>" +
    '<p class="fine">Argent ' + esc((book.argent && book.argent.app) || "PaperHall") + ". Floor quotes. An escrow Paper fills into a live share. Testnet paper. Not a security.</p>" +
    balanceSheet() +
    railBarHtml(rail) +
    '<div class="mint-work"><div class="mint-trade">' +
    '<div class="dex-box"><div class="dex-box-top"><span>Shares</span></div>' +
    '<input id="paper-shares" class="dex-amt" inputmode="numeric" spellcheck="false" autocomplete="off" value="' + esc(String(shares)) + '">' +
    "</div>" +
    '<p><strong>' + esc(chosen ? chosen.ticker : "TESLA") + "</strong> " + esc(formatCents(due)) + " on this ledger · " + esc(kas) + "</p>" +
    '<button type="button" class="dex-go" data-paper-buy="' + esc(rail) + '">Buy ' + esc(chosen ? chosen.ticker : "TESLA") + "</button>" +
    openBtn +
    buyKas +
    escrowRows +
    '<div class="stall-acts">' + sellRails + "</div>" +
    '<div class="dex-box"><div class="dex-box-top"><span>Transfer to</span></div>' +
    '<input id="paper-to" class="dex-amt" spellcheck="false" autocomplete="off" placeholder="kaspatest:…" value="' + esc(paperTo) + '">' +
    "</div>" +
    '<button type="button" class="buy" data-paper-transfer="1">Transfer ' + esc(chosen ? chosen.ticker : "TESLA") + "</button>" +
    '<button type="button" class="buy" data-paper-redeem="1">Redeem ' + esc(chosen ? chosen.ticker : "TESLA") + "</button>" +
    '<p class="fine">Buy and open escrow with tKAS or K Dollar. Buy, hold, sell. No perpetuals. Open escrow is Argent Floor.open. Fill is Paper.fill. Cancel is Paper.cancel and refunds K Dollar. A tKAS escrow fills or stays. Redeem is Argent Paper.redeem and burns the live share (emits none). Sell back to K Dollar. Transfer is Argent Paper.transfer. Classroom TESLA, SPACEX, NVIDIA, KEYENCE. Not a company share. Not Kaspa core.</p>' +
    "</div>" +
    '<section class="mint-floor"><div id="paper-book">' + rows + "</div></section>" +
    "</div></div></div>";
  const close = document.getElementById("stall-close");
  if (close) close.onclick = () => closeCounter();
  wirePlaceExit();
  const sharesBox = document.getElementById("paper-shares");
  if (sharesBox) {
    sharesBox.oninput = () => {
      paperShares = sharesBox.value.trim() || "1";
    };
  }
  const pasted = document.getElementById("paper-txid");
  if (pasted) pasted.addEventListener("input", () => {
    paperTxid = pasted.value.trim();
  });
  const toBox = document.getElementById("paper-to");
  if (toBox) {
    toBox.oninput = () => {
      paperTo = toBox.value.trim();
    };
  }
}

async function buyPaper(rail) {
  if (spendBusy) return;
  if (!requireId()) return;
  const book = paperFloor();
  const chosen = (book.papers || []).find((row) => row.id === paperPick) || (book.papers || [])[0];
  if (!chosen) {
    say("That paper is not on this floor.", true);
    return;
  }
  const shares = BigInt(paperShares || "1");
  if (shares <= 0n) {
    say("Type a share count above zero.", true);
    return;
  }
  const pay = rail === "olaf" ? "poc" : payRail(rail);
  if (pay !== "kas" && pay !== "poc" && pay !== "kusdt") {
    say("Pick tKAS or K Dollar.", true);
    return;
  }
  spendBusy = true;
  try {
    const due = BigInt(chosen.cents || 0) * shares;
    const price = pay === "kas"
      ? ((quoteSompi(due) == null) ? "quote down" : formatTkas(quoteSompi(due)) + " tKAS")
      : formatCents(due) + " " + (RAIL_NAMES[pay] || pay);
    const agreed = await askOk("Buy " + shares.toString() + " " + chosen.ticker + " for " + price + "? Testnet paper. Not a security.");
    if (!agreed) return;
    paySlip({ title: "Paper", steps: ["Asking on this page", "Filling the escrow", "Writing the share", "Done"], index: 1, place: "paper", kind: "" });
    let txid = "";
    if (pay === "kas" && state.id.kind !== "guest") {
      const typed = panel.querySelector("#paper-txid");
      txid = typed ? typed.value.trim() : paperTxid;
      if (!txid) {
        revealPaste("paper-txid");
        say("Paste the Testnet 10 txid. Guest wallets pay from this browser.", true);
        return;
      }
    }
    const path = state.id.kind === "guest" ? "/api/1984/guest/paper/buy" : "/api/1984/paper/buy";
    const body = await post(path, {
      token: guestToken(),
      paper: chosen.id,
      shares: String(shares),
      rail: pay,
      txid,
      confirmed: true,
    }, 90000);
    if (body && body.ready) {
      say("Send " + formatTkas(body.sompi) + " tKAS, then paste the txid.", true);
      return;
    }
    if (!body.ok) {
      punch("shake");
      say(body.error || "The floor refused that fill.", true);
      return;
    }
    if (body.account) state.account = body.account;
    if (body.book) {
      if (!state.home) state.home = {};
      state.home.papers = body.book;
    }
    if (pay === "kas") paperTxid = "";
    const paidTx = (body.txids && body.txids[0]) || (body.receipt && body.receipt.txid) || txid || "";
    paySlip({
      title: "Filled",
      steps: ["Asking on this page", "Filling the escrow", "Writing the share", "Done"],
      place: "paper",
      tx: paidTx,
      receipt: body.receipt && body.receipt.id,
      kind: body.peg ? payKind("covenant") : payKind("shop"),
    });
    punch("nod");
    say("Quill filled " + (body.ticker || chosen.ticker) + " × " + String(body.shares || shares) + ". Testnet paper. Not a security." + linkedShorless(body));
    paintPaper();
    await refreshAccount();
  } finally {
    spendBusy = false;
  }
}

async function sellPaper(rail) {
  if (spendBusy) return;
  if (!requireId()) return;
  const book = paperFloor();
  const chosen = (book.papers || []).find((row) => row.id === paperPick) || (book.papers || [])[0];
  if (!chosen) {
    say("That paper is not on this floor.", true);
    return;
  }
  const shares = BigInt(paperShares || "1");
  if (shares <= 0n) {
    say("Type a share count above zero.", true);
    return;
  }
  const pay = rail === "kusdt" ? "kusdt" : "poc";
  spendBusy = true;
  try {
    const due = BigInt(chosen.cents || 0) * shares;
    const agreed = await askOk("Sell " + shares.toString() + " " + chosen.ticker + " back for " + formatCents(due) + " " + (RAIL_NAMES[pay] || pay) + "?");
    if (!agreed) return;
    const path = state.id.kind === "guest" ? "/api/1984/guest/paper/sell" : "/api/1984/paper/sell";
    const body = await post(path, {
      token: guestToken(),
      paper: chosen.id,
      shares: String(shares),
      rail: pay,
    }, 90000);
    if (!body.ok) {
      punch("shake");
      say(body.error || "The floor refused that redeem.", true);
      return;
    }
    if (body.account) state.account = body.account;
    if (body.book) {
      if (!state.home) state.home = {};
      state.home.papers = body.book;
    }
    punch("nod");
    say("Sold " + (body.ticker || chosen.ticker) + " × " + String(body.shares || shares) + "." + linkedShorless(body));
    paintPaper();
    await refreshAccount();
  } finally {
    spendBusy = false;
  }
}

async function transferPaper() {
  if (spendBusy) return;
  if (!requireId()) return;
  const book = paperFloor();
  const chosen = (book.papers || []).find((row) => row.id === paperPick) || (book.papers || [])[0];
  if (!chosen) {
    say("That paper is not on this floor.", true);
    return;
  }
  const shares = BigInt(paperShares || "1");
  if (shares <= 0n) {
    say("Type a share count above zero.", true);
    return;
  }
  const to = String(paperTo || "").trim();
  if (!to) {
    say("Paste a Testnet-10 kaspatest address.", true);
    return;
  }
  spendBusy = true;
  try {
    const agreed = await askOk("Transfer " + shares.toString() + " " + chosen.ticker + " to that address? Argent Paper.transfer. Testnet paper. Not a security.");
    if (!agreed) return;
    const path = state.id.kind === "guest" ? "/api/1984/guest/paper/transfer" : "/api/1984/paper/transfer";
    const body = await post(path, {
      token: guestToken(),
      paper: chosen.id,
      shares: String(shares),
      to,
    }, 90000);
    if (!body.ok) {
      punch("shake");
      say(body.error || "The floor refused that transfer.", true);
      return;
    }
    if (body.account) state.account = body.account;
    if (body.book) {
      if (!state.home) state.home = {};
      state.home.papers = body.book;
    }
    punch("nod");
    say("Transferred " + (body.ticker || chosen.ticker) + " × " + String(body.shares || shares) + ".");
    paintPaper();
    await refreshAccount();
  } finally {
    spendBusy = false;
  }
}

async function openPaperEscrow(rail) {
  if (spendBusy) return;
  if (!requireId()) return;
  const book = paperFloor();
  const chosen = (book.papers || []).find((row) => row.id === paperPick) || (book.papers || [])[0];
  if (!chosen) {
    say("That paper is not on this floor.", true);
    return;
  }
  const shares = BigInt(paperShares || "1");
  if (shares <= 0n) {
    say("Type a share count above zero.", true);
    return;
  }
  const pay = rail === "kusdt" ? "kusdt" : rail === "kas" ? "kas" : "poc";
  spendBusy = true;
  try {
    const due = BigInt(chosen.cents || 0) * shares;
    const agreed = await askOk("Open escrow for " + shares.toString() + " " + chosen.ticker + " at " + formatCents(due) + " " + (RAIL_NAMES[pay] || pay) + "? Argent Floor.open. Testnet paper. Not a security.");
    if (!agreed) return;
    paySlip({ title: "Paper", steps: ["Asking on this page", "Opening the escrow", "Waiting on fill", "Done"], index: 1, place: "paper", kind: "" });
    const path = state.id.kind === "guest" ? "/api/1984/guest/paper/open" : "/api/1984/paper/open";
    const body = await post(path, {
      token: guestToken(),
      paper: chosen.id,
      shares: String(shares),
      rail: pay,
      confirmed: true,
      txid: pay === "kas" ? paperTxid : undefined,
    }, 90000);
    if (!body.ok) {
      punch("shake");
      say(body.error || "The floor refused that escrow.", true);
      return;
    }
    if (body.account) state.account = body.account;
    if (body.book) {
      if (!state.home) state.home = {};
      state.home.papers = body.book;
    }
    paySlip({
      title: "Escrow",
      steps: ["Asking on this page", "Opening the escrow", "Waiting on fill", "Done"],
      place: "paper",
      tx: (body.txids && body.txids[0]) || (body.receipt && body.receipt.txid) || "",
      receipt: body.receipt && body.receipt.id,
      kind: body.peg ? payKind("covenant") : payKind("shop"),
    });
    punch("nod");
    say("Quill opened escrow " + String(body.escrow) + " for " + (body.ticker || chosen.ticker) + " × " + String(body.shares || shares) + ". Fill or cancel it. Testnet paper. Not a security." + linkedShorless(body));
    paintPaper();
    await refreshAccount();
  } finally {
    spendBusy = false;
  }
}

async function fillPaperEscrow(id) {
  if (spendBusy) return;
  if (!requireId()) return;
  spendBusy = true;
  try {
    const agreed = await askOk("Fill escrow " + String(id) + "? Argent Paper.fill. Testnet paper. Not a security.");
    if (!agreed) return;
    const path = state.id.kind === "guest" ? "/api/1984/guest/paper/fill" : "/api/1984/paper/fill";
    const body = await post(path, { token: guestToken(), escrow: id }, 90000);
    if (!body.ok) {
      punch("shake");
      say(body.error || "The floor refused that fill.", true);
      return;
    }
    if (body.account) state.account = body.account;
    if (body.book) {
      if (!state.home) state.home = {};
      state.home.papers = body.book;
    }
    punch("nod");
    say("Quill filled " + (body.ticker || "paper") + " × " + String(body.shares || "1") + ". Testnet paper. Not a security.");
    paintPaper();
    await refreshAccount();
  } finally {
    spendBusy = false;
  }
}

async function cancelPaperEscrow(id) {
  if (spendBusy) return;
  if (!requireId()) return;
  spendBusy = true;
  try {
    const agreed = await askOk("Cancel escrow " + String(id) + "? Argent Paper.cancel refunds the till. Testnet paper. Not a security.");
    if (!agreed) return;
    const path = state.id.kind === "guest" ? "/api/1984/guest/paper/cancel" : "/api/1984/paper/cancel";
    const body = await post(path, { token: guestToken(), escrow: id }, 90000);
    if (!body.ok) {
      punch("shake");
      say(body.error || "The floor refused that cancel.", true);
      return;
    }
    if (body.account) state.account = body.account;
    if (body.book) {
      if (!state.home) state.home = {};
      state.home.papers = body.book;
    }
    punch("nod");
    say("Cancelled escrow " + String(body.escrow || id) + ". The till credited " + String(body.cents || "0") + " cents.");
    paintPaper();
    await refreshAccount();
  } finally {
    spendBusy = false;
  }
}

async function redeemPaperShare() {
  if (spendBusy) return;
  if (!requireId()) return;
  const book = paperFloor();
  const chosen = (book.papers || []).find((row) => row.id === paperPick) || (book.papers || [])[0];
  if (!chosen) {
    say("That paper is not on this floor.", true);
    return;
  }
  const shares = BigInt(paperShares || "1");
  if (shares <= 0n) {
    say("Type a share count above zero.", true);
    return;
  }
  spendBusy = true;
  try {
    const agreed = await askOk("Redeem " + shares.toString() + " " + chosen.ticker + "? Argent Paper.redeem burns the live share and does not pay tKAS back. Testnet paper. Not a security.");
    if (!agreed) return;
    const path = state.id.kind === "guest" ? "/api/1984/guest/paper/redeem" : "/api/1984/paper/redeem";
    const body = await post(path, {
      token: guestToken(),
      paper: chosen.id,
      shares: String(shares),
    }, 90000);
    if (!body.ok) {
      punch("shake");
      say(body.error || "The floor refused that redeem.", true);
      return;
    }
    if (body.account) state.account = body.account;
    if (body.book) {
      if (!state.home) state.home = {};
      state.home.papers = body.book;
    }
    punch("nod");
    say("Redeemed " + (body.ticker || chosen.ticker) + " × " + String(body.shares || shares) + ". The share is gone.");
    paintPaper();
    await refreshAccount();
  } finally {
    spendBusy = false;
  }
}

function paintMint() {
  const open = ((state.home && state.home.mints) || []).filter((row) => !mintIsDone(row));
  const names = open.map((row) => {
    return '<option value="' + esc(row.name) + '">' + esc(row.name) + "</option>";
  }).join("");
  const start = names ? "more" : "new";
  const tab = (value, label) =>
    '<label class="dex-tab"><input type="radio" name="mint-opt" value="' + value + '"' + (start === value ? " checked" : "") + "><span>" + label + "</span></label>";
  panel.innerHTML =
    '<div class="dex"><div class="mint-desk">' +
    '<div class="swap-head"><h2>Mint</h2>' + placeActs("") + "</div>" +
    '<div class="mint-work">' +
    '<div class="mint-trade">' +
    '<div class="mint-cmc">' +
    '<div class="mint-cmc-top"><div id="mint-face"></div><button type="button" id="mint-copy">Copy address</button></div>' +
    '<div class="mint-chart-well" id="mint-chart-slot"></div>' +
    "</div>" +
    '<div class="mint-views">' +
    '<button type="button" data-mint-view="kdollar">K Dollar</button>' +
    '<button type="button" data-mint-view="mint">Name</button>' +
    '<button type="button" data-mint-view="trade">Trade</button>' +
    '<button type="button" data-mint-view="about">About</button>' +
    "</div>" +
    '<div id="mint-pane-kdollar">' +
    '<div class="dex-box"><div class="dex-box-top"><span>You lock</span><span id="mint-kdollar-have"></span></div>' +
    '<div class="dex-row"><input id="mint-kdollar-amt" class="dex-amt" value="20" inputmode="decimal" autocomplete="off" placeholder="0">' +
    '<span class="dex-token">tKAS</span></div></div>' +
    '<p class="swap-preview" id="mint-kdollar-preview"></p>' +
    '<div class="market-amounts mint-tkas">' +
    '<button type="button" data-mint-tkas="5" data-mint-for="kdollar">5 tKAS</button>' +
    '<button type="button" data-mint-tkas="20" data-mint-for="kdollar">20 tKAS</button>' +
    '<button type="button" data-mint-tkas="50" data-mint-for="kdollar">50 tKAS</button>' +
    '<button type="button" data-mint-tkas="200" data-mint-for="kdollar">200 tKAS</button>' +
    '<button type="button" data-mint-tkas="max" data-mint-for="kdollar">Max</button>' +
    "</div>" +
    '<button type="button" id="mint-kdollar-go" class="dex-go">Mint K Dollar</button>' +
    '<p class="fine">This locks already-held tKAS and invoices classroom K Dollar at the live quote. Spend it at the cafe, the market, cinema, and the roadster. Redeem returns this lock. It is not Kaspa Dollar the product, not a stablecoin, and not a KSD mint. Miners are paid tKAS. KVOT is a price vote, not a mint of dollars. <a href="https://github.com/STP-KAS/kas-vault-lab" target="_blank" rel="noopener">kas-vault-lab</a>.</p>' +
    "</div>" +
    '<div id="mint-pane-mint">' +
    '<div class="dex-tabs">' + tab("more", "Mint") + tab("send", "Send") + tab("new", "New") + "</div>" +
    '<div class="dex-box"><div class="dex-box-top"><span id="mint-pay-label">You mint</span></div>' +
    '<div class="dex-row">' +
    '<input id="mint-amount" class="dex-amt" inputmode="numeric" spellcheck="false" autocomplete="off" placeholder="0">' +
    '<select id="mint-pick" class="dex-token"' + (names ? "" : " hidden") + '><option value="">Choose</option>' + names + "</select>" +
    '<input id="mint-name" class="dex-name" maxlength="12" spellcheck="false" autocomplete="off" placeholder="NAME">' +
    "</div></div>" +
    '<div class="dex-box" id="mint-cap-row">' +
    '<div class="dex-box-top"><span>Cap</span></div>' +
    '<input id="mint-cap" class="dex-amt" inputmode="numeric" value="0" spellcheck="false" autocomplete="off">' +
    '<p id="mint-cap-note" class="mint-cap-note">0 means no cap. There is no maximum.</p>' +
    "</div>" +
    '<div class="dex-box" id="mint-to-row" hidden><div class="dex-box-top"><span>To</span></div>' +
    '<input id="mint-to" class="dex-addr" spellcheck="false" autocomplete="off" placeholder="kaspatest address"></div>' +
    '<div class="market-amounts mint-tkas">' +
    '<button type="button" data-mint-tkas="25">25 tKAS</button>' +
    '<button type="button" data-mint-tkas="50">50 tKAS</button>' +
    '<button type="button" data-mint-tkas="max">Max</button>' +
    "</div>" +
    '<button type="button" id="mint-go" class="dex-go">Mint</button>' +
    '<p class="fine">Open-name mint stays on this tab. 25 tKAS, 50 tKAS, or Max still mints that many units of a name you opened. Square ledger. KCC-20 is Final. This open name is not the POCencept or KUSDT covenant. Any funded address can mint more of a name it opened. Type 0 in Cap for no cap. K Dollar is on the K Dollar tab.</p>' +
    "</div>" +
    '<div id="mint-pane-trade" hidden>' +
    '<div class="dex-box"><div class="dex-box-top"><span>You pay</span></div>' +
    '<div class="dex-row"><input id="trade-pay-amt" class="dex-amt" inputmode="numeric" spellcheck="false" autocomplete="off" placeholder="0">' +
    '<select id="trade-pay-name" class="dex-token">' + mintNameOptions("") + "</select></div></div>" +
    '<button type="button" id="trade-flip" class="mint-flip">Flip</button>' +
    '<div class="dex-box"><div class="dex-box-top"><span>You receive</span></div>' +
    '<div class="dex-row"><input id="trade-recv-amt" class="dex-amt" inputmode="numeric" spellcheck="false" autocomplete="off" placeholder="0">' +
    '<select id="trade-recv-name" class="dex-token">' + mintNameOptions("") + "</select></div></div>" +
    '<button type="button" id="trade-offer" class="dex-go">Offer</button>' +
    '<div id="mint-offers"></div>' +
    '<p class="fine">You pay one open name and you receive another. The pay side waits on this square until someone who holds the other name takes it, or you pull it back. Not Zealous Swap. Not Kaspa.com. No covenant.</p>' +
    "</div>" +
    '<div id="mint-pane-about" hidden>' +
    '<p class="fine">The list is the Kaspa.com shape: name, supply, holders, minted share, and age. Copy puts an address on the clipboard. The two boxes are the Zealous shape: what you pay, then what you receive. The line is supply on this square. Not a KAS price. It is not a CoinMarketCap price. KCC-20 is Final. This open name is not the POCencept or KUSDT covenant.</p>' +
    "</div>" +
    "</div>" +
    '<section class="mint-floor">' +
    '<label class="mint-find">Find a name<input id="mint-find" type="search" spellcheck="false" autocomplete="off" placeholder="Name"></label>' +
    '<div id="mint-book"></div>' +
    "</section></div></div></div>";
  const pick = document.getElementById("mint-pick");
  if (pick) {
    pick.onchange = () => {
      const box = document.getElementById("mint-name");
      if (box && pick.value) box.value = pick.value;
    };
  }
  for (const input of panel.querySelectorAll('input[name="mint-opt"]')) input.onchange = syncMintOption;
  const capBox = document.getElementById("mint-cap");
  const amountBox = document.getElementById("mint-amount");
  if (capBox) capBox.oninput = syncCapNote;
  if (amountBox) amountBox.oninput = syncCapNote;
  document.getElementById("mint-go").onclick = saveMint;
  const kgo = document.getElementById("mint-kdollar-go");
  if (kgo) kgo.onclick = () => mintKdollarGo();
  const kamt = document.getElementById("mint-kdollar-amt");
  if (kamt) kamt.addEventListener("input", paintKdollarPreview);
  paintKdollarPreview();
  const offer = document.getElementById("trade-offer");
  if (offer) offer.onclick = () => saveTrade("offer", "");
  const flip = document.getElementById("trade-flip");
  if (flip) flip.onclick = flipTrade;
  const copy = document.getElementById("mint-copy");
  if (copy) copy.onclick = () => copySquareText(state.id.address || "");
  const find = document.getElementById("mint-find");
  if (find) find.addEventListener("input", () => paintMintBoards());
  syncMintOption();
  syncMintView();
  wirePlaceExit();
  paintMintBoards();
}

function flipTrade() {
  const payAmt = document.getElementById("trade-pay-amt");
  const recvAmt = document.getElementById("trade-recv-amt");
  const payName = document.getElementById("trade-pay-name");
  const recvName = document.getElementById("trade-recv-name");
  if (payAmt && recvAmt) {
    const saved = payAmt.value;
    payAmt.value = recvAmt.value;
    recvAmt.value = saved;
  }
  if (payName && recvName) {
    const saved = payName.value;
    payName.value = recvName.value;
    recvName.value = saved;
  }
}

async function saveTrade(option, offerId) {
  if (!requireId()) return;
  const body = {
    option,
    offer: offerId || "",
    name: (document.getElementById("trade-pay-name") || {}).value || "",
    amount: (document.getElementById("trade-pay-amt") || {}).value || "",
    recvName: (document.getElementById("trade-recv-name") || {}).value || "",
    recvAmount: (document.getElementById("trade-recv-amt") || {}).value || "",
  };
  const result = await post("/api/1984/mint", body);
  if (!result.ok) {
    say(result.error || "The trade did not land.", true);
    return;
  }
  state.account = result.account;
  if (!state.home) state.home = {};
  if (result.mints) state.home.mints = result.mints;
  if (result.offers) state.home.offers = result.offers;
  say(result.receipt && result.receipt.note ? result.receipt.note : "Traded.");
  paintChrome();
  paintMint();
}

const MINT_MAX = 1000000000000000000n;

function capMeaning(value) {
  const text = String(value || "").trim();
  const amountText = String((document.getElementById("mint-amount") || {}).value || "").trim();
  const amountOk = /^[0-9]+$/.test(amountText) && amountText !== "0";
  if (text !== "" && text !== "0" && /^[0-9]+$/.test(text) && amountOk && BigInt(text) < BigInt(amountText)) {
    return "This cap is below the amount. Type 0 for no cap, or raise the cap to at least the amount.";
  }
  if (text === "" || text === "0") return "0 means no cap. There is no maximum.";
  if (/^[0-9]+$/.test(text)) return "The most that can be minted is " + text + ".";
  return "Type a whole number. 0 means no cap.";
}

function mintProblem(option, amount, cap) {
  const text = String(amount || "").trim();
  if (!/^[0-9]+$/.test(text) || text === "0") return "Type a whole amount above zero.";
  const value = BigInt(text);
  if (value > MINT_MAX) return "That amount is too large. One mint can be at most " + MINT_MAX.toString() + ".";
  if (option !== "new") return "";
  const capText = String(cap || "").trim();
  if (capText === "" || capText === "0") return "";
  if (!/^[0-9]+$/.test(capText)) return "Type a whole number. 0 means no cap.";
  if (BigInt(capText) < value) {
    return "The cap is smaller than this amount. Type 0 for no cap, or raise the cap to at least " + text + ".";
  }
  return "";
}

let mintPoll = 0;
let mintSeen = "";
let offerSeen = "";
let mintFocus = "";
let mintView = "kdollar";
let mintBusy = false;

function mintIsDone(row) {
  if (!row || row.cap == null || row.cap === "" || row.cap === "0") return false;
  try {
    return BigInt(row.supply || "0") >= BigInt(row.cap);
  } catch {
    return false;
  }
}

function mintWhen(at) {
  const n = Number(at);
  if (!Number.isFinite(n) || n <= 0) return "";
  const d = new Date(n);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 16).replace("T", " ");
}

function mintOp(op) {
  if (op === "new") return "Opened";
  if (op === "more") return "Minted";
  if (op === "send") return "Sent";
  if (op === "offer") return "Offered";
  if (op === "trade") return "Traded";
  if (op === "pull") return "Pulled";
  return "Ledger";
}

function mintedShare(row) {
  try {
    const cap = BigInt(row.cap || "0");
    if (cap <= 0n) return "No cap";
    const supply = BigInt(row.supply || "0");
    const bps = (supply * 10000n) / cap;
    return (bps / 100n).toString() + "." + (bps % 100n).toString().padStart(2, "0") + "%";
  } catch {
    return "";
  }
}

function mintAge(row) {
  const times = (row.txs || []).map((tx) => Number(tx.at)).filter((n) => n > 0);
  if (!times.length) return "";
  const days = Math.floor((Date.now() - Math.min(...times)) / 86400000);
  if (days <= 0) return "Today";
  if (days === 1) return "1 day";
  return days + " days";
}

function mintSeries(row) {
  const points = [];
  let supply = 0n;
  for (const tx of row.txs || []) {
    if (tx.op !== "new" && tx.op !== "more") continue;
    try { supply += BigInt(tx.amount || "0"); } catch { /* skip a line with no amount */ }
    points.push(supply);
  }
  if (points.length === 1) points.push(points[0]);
  return points;
}

function mintChart(row) {
  const series = mintSeries(row);
  if (series.length < 2) {
    return "<p class=\"mint-cap-note\">Supply shows here after two mints. This is not a KAS price.</p>";
  }
  const w = 320;
  const h = 112;
  const pad = 8;
  let min = series[0];
  let max = series[0];
  for (const value of series) {
    if (value < min) min = value;
    if (value > max) max = value;
  }
  const span = max - min;
  const pts = series.map((value, i) => {
    const x = pad + (i * (w - pad * 2)) / (series.length - 1);
    let y = h / 2;
    if (span > 0n) {
      const usable = BigInt(Math.round((h - pad * 2) * 10));
      y = pad + (h - pad * 2) - Number(((value - min) * usable) / span) / 10;
    }
    return x.toFixed(1) + "," + y.toFixed(1);
  });
  const up = series[series.length - 1] >= series[0];
  const stroke = up ? "#3ddc97" : "#ff5d5d";
  const fill = up ? "rgba(61,220,151,0.28)" : "rgba(255,93,93,0.28)";
  const last = pts[pts.length - 1].split(",")[0];
  const first = pts[0].split(",")[0];
  const area = pts.join(" ") + " " + last + "," + (h - pad) + " " + first + "," + (h - pad);
  return "<svg class=\"mint-chart\" viewBox=\"0 0 320 112\" role=\"img\" aria-label=\"Supply on this square\"><polygon points=\"" + area + "\" fill=\"" + fill + "\"></polygon><polyline points=\"" + pts.join(" ") + "\" fill=\"none\" stroke=\"" + stroke + "\" stroke-width=\"2\"></polyline></svg>";
}

function mintNameOptions(selected) {
  const open = ((state.home && state.home.mints) || []).filter((row) => !mintIsDone(row));
  const names = open.map((row) => "<option value=\"" + esc(row.name) + "\"" + (row.name === selected ? " selected" : "") + ">" + esc(row.name) + "</option>").join("");
  return "<option value=\"\">Name</option>" + names;
}

function mintOffersHtml() {
  const rows = (state.home && state.home.offers) || [];
  if (!rows.length) return "<p class=\"mint-cap-note\">No offer yet. You pay one name. You receive another. The pay side waits on this square.</p>";
  const mine = (state.id.address || "").toLowerCase();
  return "<ul class=\"mint-open\">" + rows.map((row) => {
    const own = mine && row.address.toLowerCase() === mine;
    const act = own
      ? "<button type=\"button\" data-pull=\"" + esc(row.id) + "\">Pull back</button>"
      : "<button type=\"button\" data-take=\"" + esc(row.id) + "\">Take</button>";
    return "<li><strong>" + esc(row.payAmount) + " " + esc(row.payName) + "</strong> for " + esc(row.recvAmount) + " " + esc(row.recvName) +
      "<span class=\"mint-addr\">" + esc(row.address) + "</span> " +
      "<button type=\"button\" data-copy=\"" + esc(row.address) + "\">Copy</button> " + act + "</li>";
  }).join("") + "</ul>";
}

function paintMintFace() {
  const face = document.getElementById("mint-face");
  const chart = document.getElementById("mint-chart-slot");
  const offers = document.getElementById("mint-offers");
  const rows = (state.home && state.home.mints) || [];
  const row = rows.find((item) => item.name === mintFocus) || rows.find((item) => !mintIsDone(item)) || rows[0];
  if (face) {
    face.innerHTML = row
      ? "<p class=\"mint-tick\">" + esc(row.name) + "</p><p class=\"mint-price\">" + esc(row.supply) + "</p><p class=\"mint-change\">" + esc(mintedShare(row)) + " · " + esc(String(row.holderCount || 0)) + " holders · Supply on this square. Not a KAS price.</p>"
      : "<p class=\"mint-tick\">No name yet</p><p class=\"mint-price\">0</p><p class=\"mint-change\">Supply on this square. Not a KAS price.</p>";
  }
  if (chart) chart.innerHTML = row ? mintChart(row) : "<p class=\"mint-cap-note\">Open a name and the supply line shows here.</p>";
  if (offers) offers.innerHTML = mintOffersHtml();
}

function syncMintView() {
  const view = mintView === "trade" || mintView === "about" || mintView === "mint" ? mintView : "kdollar";
  for (const name of ["kdollar", "mint", "trade", "about"]) {
    const el = document.getElementById("mint-pane-" + name);
    if (el) el.hidden = name !== view;
  }
  for (const button of panel.querySelectorAll("[data-mint-view]")) {
    button.classList.toggle("on", button.getAttribute("data-mint-view") === view);
  }
}

let addrCopyTimer = 0;

async function copyPayingAddress() {
  const address = state.id.address || "";
  if (!address) return;
  try {
    if (!navigator.clipboard || !navigator.clipboard.writeText) throw new Error("copy");
    await navigator.clipboard.writeText(address);
  } catch {
    say("Copy did not land.", true);
    return;
  }
  const notes = document.querySelectorAll("#bar .copied-note, #panel .copied-note");
  for (const note of notes) note.textContent = "copied";
  clearTimeout(addrCopyTimer);
  addrCopyTimer = setTimeout(() => {
    for (const note of document.querySelectorAll("#bar .copied-note, #panel .copied-note")) note.textContent = "";
  }, 1600);
}

async function copySquareText(text) {
  const value = String(text || "");
  if (!value) {
    say("Nothing to copy.", true);
    return;
  }
  try {
    if (!navigator.clipboard || !navigator.clipboard.writeText) throw new Error("copy");
    await navigator.clipboard.writeText(value);
    say("Copied.");
  } catch {
    say("Copy did not land.", true);
  }
}

function mintDetail(row) {
  const holders = row.holders || [];
  const txs = row.txs || [];
  const people = holders.length
    ? "<ul class=\"mint-open\">" + holders.map((item) =>
      "<li><span class=\"mint-addr\">" + esc(item.address) + "</span> " + esc(item.amount) + " <button type=\"button\" data-copy=\"" + esc(item.address) + "\">Copy</button></li>"
    ).join("") + "</ul>"
    : "<p class=\"mint-cap-note\">No address holds this yet.</p>";
  const lines = txs.length
    ? "<ul class=\"mint-open\">" + txs.map((tx) =>
      "<li><strong>" + esc(mintOp(tx.op)) + (tx.amount ? " " + esc(String(tx.amount)) : "") + "</strong>" +
      (mintWhen(tx.at) ? " · " + esc(mintWhen(tx.at)) : "") +
      " · line " + esc(tx.id || "") +
      "<span class=\"mint-addr\">" + esc(tx.address || "") + (tx.to ? " to " + esc(tx.to) : "") + "</span>" +
      (tx.note ? "<span class=\"mint-note\">" + esc(tx.note) + "</span>" : "") +
      "</li>"
    ).join("") + "</ul>"
    : "<p class=\"mint-cap-note\">No ledger line for this name yet.</p>";
  const join = mintIsDone(row)
    ? "<p class=\"mint-cap-note\">This name has reached its cap.</p>"
    : '<button type="button" data-join="' + esc(row.name) + '">Join</button>';
  const opener = row.opener
    ? "<p><strong>Opened by.</strong> <span class=\"mint-addr\">" + esc(row.opener) + "</span></p>"
    : "<p><strong>Opened by.</strong> This name has no opener on the book.</p>";
  return "<div class=\"mint-detail\">" + opener + "<p><strong>Holders.</strong> " + esc(String(row.holderCount || holders.length)) + " addresses.</p>" +
    people +
    "<p><strong>Lines.</strong> These are this square's ledger lines. A mint here does not broadcast a Kaspa transaction.</p>" +
    lines + join + "</div>";
}

function mintRow(row) {
  const cap = !row.cap || row.cap === "0" ? "No cap" : "Cap " + row.cap;
  const count = String(row.holderCount != null ? row.holderCount : (row.holders || []).length);
  const people = count === "1" ? "1 holder" : count + " holders";
  const on = mintFocus === row.name ? " on" : "";
  return "<li class=\"mint-tile" + on + "\"><button type=\"button\" class=\"dex-market-row\" data-mint=\"" + esc(row.name) + "\"><strong>" + esc(row.name) + "</strong><span>" + esc(row.supply) + "</span><span>" + esc(people) + "</span><span>" + esc(mintedShare(row)) + "</span><span>" + esc(mintAge(row) || cap) + "</span></button>" +
    (mintFocus === row.name ? mintDetail(row) : "") + "</li>";
}

function paintOneMintPop(id, title, rows, empty) {
  const el = document.getElementById(id);
  if (!el) return;
  const scroll = el.scrollTop;
  el.hidden = false;
  el.innerHTML = "<h2>" + title + "</h2>" + (rows.length
    ? "<ul class=\"mint-open mint-names\">" + rows.map(mintRow).join("") + "</ul>"
    : "<p class=\"mint-cap-note\">" + empty + "</p>");
  el.scrollTop = scroll;
}

function paintMintBoards() {
  const rows = (state.home && state.home.mints) || [];
  mintSeen = JSON.stringify(rows);
  const book = document.getElementById("mint-book");
  for (const id of ["mint-open-pop", "mint-done-pop"]) {
    const pop = document.getElementById(id);
    if (pop) pop.hidden = true;
  }
  if (!book) return;
  const scroll = book.scrollTop;
  const find = document.getElementById("mint-find");
  const needle = find ? find.value.trim().toLowerCase() : "";
  const fit = (row) => !needle || String(row.name || "").toLowerCase().includes(needle);
  const open = rows.filter((row) => !mintIsDone(row) && fit(row));
  const done = rows.filter((row) => mintIsDone(row) && fit(row));
  const list = (items, empty) => items.length
    ? '<ul class="dex-market">' + items.map(mintRow).join("") + "</ul>"
    : '<p class="mint-cap-note">' + empty + "</p>";
  const openEmpty = needle ? "No open name matches." : "No open mint yet.";
  const doneEmpty = needle ? "No completed name matches." : "No mint has reached its cap.";
  const showOlaf = !needle || "olaf".includes(needle);
  const available = open.filter((row) => row.name !== "OLAF");
  const finished = done.filter((row) => row.name !== "OLAF");
  const availHead = '<div class="mint-section"><h3>Available mints</h3><span>' + (available.length + (showOlaf ? 1 : 0)) + "</span></div>";
  const cols = "<div class=\"mint-cols\"><span>Name</span><span>Supply</span><span>Holders</span><span>Minted</span><span>Age</span></div>";
  const olafCard = showOlaf ? olafMintCard() : "";
  const openList = available.length
    ? cols + '<ul class="dex-market">' + available.map(mintRow).join("") + "</ul>"
    : (showOlaf ? "" : '<p class="mint-cap-note">' + openEmpty + "</p>");
  book.innerHTML =
    '<section class="mint-hold"><h3>Your holdings</h3>' + mintHoldingsHtml() + "</section>" +
    '<section class="mint-avail">' + availHead + olafCard + openList + "</section>" +
    "<details class=\"dex-done\"><summary>Completed <span>" + finished.length + "</span></summary>" + list(finished, doneEmpty) + "</details>";
  book.scrollTop = scroll;
  paintMintFace();
}

function bindMintPops() {
  for (const id of ["mint-open-pop", "mint-done-pop"]) {
    const el = document.getElementById(id);
    if (!el || el.dataset.bound) continue;
    el.dataset.bound = "1";
    el.addEventListener("click", (ev) => {
      const join = ev.target.closest("[data-join]");
      if (join) {
        joinMint(join.getAttribute("data-join") || "");
        return;
      }
      const button = ev.target.closest("[data-mint]");
      if (!button) return;
      const name = button.getAttribute("data-mint") || "";
      mintFocus = mintFocus === name ? "" : name;
      paintMintBoards();
    });
  }
}

function stopMintWatch() {
  if (mintPoll) clearInterval(mintPoll);
  mintPoll = 0;
  mintFocus = "";
  mintSeen = "";
  offerSeen = "";
  panel.classList.remove("mint-form-pop");
  for (const id of ["mint-open-pop", "mint-done-pop"]) {
    const el = document.getElementById(id);
    if (!el) continue;
    el.hidden = true;
    el.innerHTML = "";
  }
}

function startMintWatch() {
  if (mintPoll) clearInterval(mintPoll);
  panel.classList.remove("mint-form-pop");
  bindMintPops();
  paintMintBoards();
  refreshMints();
  refreshAccount(true).then(() => {
    if (state.mode === "mint") paintMintBoards();
  });
  mintPoll = setInterval(() => { refreshMints(); }, 2000);
}

function mintHoldingsHtml() {
  const mine = (state.account && state.account.tokens) || [];
  const rows = mine.map((row) => "<li><strong>" + esc(row.name) + "</strong><span>" + esc(String(row.amount)) + "</span></li>");
  rows.unshift("<li><strong>OLAF</strong><span>" + esc(formatCents(olafHeld())) + " shielded</span></li>");
  return '<ul class="mint-hold-list">' + rows.join("") + "</ul>";
}

function olafMintCard() {
  const code = state.olafCode || "The receive code appears when this page opens.";
  return '<div class="mint-olaf"><p><strong>OLAF</strong> ' + esc(formatCents(olafHeld())) + " shielded. 1.00 is one dollar of tKAS at the quote when the note was made.</p>" +
    "<p>The old public supply is deleted. 25 tKAS, 50 tKAS, or Max shields a new note to this browser. The till checks it and does not keep the secret. There is no chain payout. OLAF on the left bar holds the receive code and a private send.</p>" +
    '<p class="mint-addr">' + esc(code) + "</p>" +
    mintTkasButtons("OLAF") + "</div>";
}

function mintTkasButtons(name) {
  const who = esc(name || "");
  return '<div class="market-amounts mint-tkas">' +
    '<button type="button" data-mint-tkas="25" data-mint-for="' + who + '">25 tKAS</button>' +
    '<button type="button" data-mint-tkas="50" data-mint-for="' + who + '">50 tKAS</button>' +
    '<button type="button" data-mint-tkas="max" data-mint-for="' + who + '">Max</button>' +
    "</div>";
}

function mintTkasSompi(kind) {
  if (kind === "max") {
    if (state.kasSompi == null) throw new Error("The tKAS balance is not in yet.");
    const have = BigInt(state.kasSompi);
    if (have <= 0n) throw new Error("This wallet has no tKAS to mint with.");
    return have;
  }
  if (kind !== "5" && kind !== "20" && kind !== "25" && kind !== "50" && kind !== "200") {
    throw new Error("Pick 5, 20, 25, 50, 200 tKAS, or Max.");
  }
  return BigInt(kind) * 100_000_000n;
}

function paintKdollarPreview() {
  const el = document.getElementById("mint-kdollar-preview");
  const have = document.getElementById("mint-kdollar-have");
  if (have) {
    have.textContent = state.kasSompi == null ? "…" : formatTkas(state.kasSompi) + " tKAS";
  }
  if (!el) return;
  let sompi;
  try {
    sompi = parseTkas(fieldValue("mint-kdollar-amt") || "0");
  } catch (err) {
    el.textContent = err.message;
    return;
  }
  if (!state.oracle) {
    el.textContent = formatTkas(sompi) + " tKAS. The live price is not in yet, so the invoice is not known.";
    return;
  }
  const cents = centsForSompi(sompi, state.oracle);
  const tag = formatCents(cents);
  const price = "$" + Number(state.oracle).toFixed(4);
  if (cents <= 0n) {
    el.textContent = formatTkas(sompi) + " tKAS is below 0.01 at this price. Lock more tKAS.";
    return;
  }
  try {
    const q = shorlessQuoteForConvert({
      dex: poolBook(),
      sompi,
      from: "kas",
      to: "poc",
      oracle: state.oracle,
    });
    paintShorlessLines(el, q);
    const note = document.createElement("p");
    note.className = "fine";
    note.textContent = "Redeem returns this tKAS. Not Kaspa Dollar. Not a stablecoin.";
    el.appendChild(note);
  } catch (err) {
    el.textContent = formatTkas(sompi) + " tKAS becomes about " + tag + " K Dollar at " + price + ". Redeem returns this tKAS. Not Kaspa Dollar. Not a stablecoin.";
  }
}

async function mintKdollarGo() {
  if (!requireId()) return;
  if (mintBusy) return;
  mintBusy = true;
  try {
    let sompi;
    try {
      sompi = parseTkas(fieldValue("mint-kdollar-amt") || "");
    } catch (err) {
      say(err.message, true);
      return;
    }
    await mintKdollarSompi(sompi);
  } finally {
    mintBusy = false;
  }
}

async function mintKdollarSompi(sompi) {
  if (!requireId()) return;
  if (state.id.kind !== "guest") {
    say("Mint K Dollar on a funded test address. The bank swap is the same lock.", true);
    return;
  }
  if (state.kasSompi != null && sompi > BigInt(state.kasSompi)) {
    say("That is more tKAS than this wallet holds.", true);
    return;
  }
  const shown = formatTkas(sompi) + " tKAS";
  say("Locking " + shown + " into K Dollar…");
  try {
    const body = await post("/api/1984/guest/mint", {
      token: state.id.token,
      amount: formatTkas(sompi),
    }, 90000);
    if (!body || !body.ok) {
      say((body && body.error) || "The lock did not land.", true);
      return;
    }
    const got = body.cents == null || body.cents === "" ? "" : formatCents(body.cents);
    say(got ? "Minted " + got + " K Dollar from " + shown + "." + linkedShorless(body) + " Redeem returns this lock." : "Locked " + shown + " into K Dollar." + linkedShorless(body));
    await refreshAccount(true);
    if (state.mode === "mint") paintMint();
  } catch (err) {
    say((err && err.message) || "The lock did not land.", true);
  }
}

/** The guest payer keeps rate × 250,000 sompi aside for the miner. Max leaves that in the wallet. */
async function olafFeeReserve() {
  let rate = pageFeeRate(null);
  try {
    rate = await walletFeeRate();
  } catch {
    rate = pageFeeRate(null);
  }
  const scaled = BigInt(Math.ceil(Number(rate))) * 250_000n;
  const floor = 50_000_000n;
  return scaled > floor ? scaled : floor;
}

async function olafSpendSompi(kind) {
  const sompi = mintTkasSompi(kind);
  if (kind !== "max") return sompi;
  const reserve = await olafFeeReserve();
  if (sompi <= reserve) throw new Error("Not enough tKAS left after the miner fee.");
  return sompi - reserve;
}

async function buyOlafFromMint(sompi) {
  if (!requireId()) return;
  const shown = formatTkas(sompi) + " tKAS";
  say("Shielding OLAF with " + shown + "…");
  try {
    let body;
    if (state.id.kind === "guest") {
      body = await depositOlafGuest(formatTkas(sompi));
    } else {
      const plan = await signerForSpend();
      if (plan !== "kit" && plan !== "kasware" && plan !== "kastle") {
        say(signerRefusal(plan), true);
        return;
      }
      const txid = await sendFromWallet(plan, sompi);
      body = await depositOlafWallet(sompi, txid);
    }
    if (!body || !body.ok) {
      say((body && body.error) || "The note did not seal.", true);
      return;
    }
    const got = body.cents == null || body.cents === "" ? "" : formatCents(body.cents);
    say(got ? "Shielded " + got + " OLAF with " + shown + "." : "OLAF shielded.");
    await refreshAccount(true);
    if (state.mode === "mint") paintMint();
  } catch (err) {
    say((err && err.message) || "The note did not seal.", true);
  }
}

async function mintWithTkas(kind, name) {
  if (!requireId()) return;
  if (mintBusy) return;
  mintBusy = true;
  try {
    const picked = String(name || mintChosenName() || "").trim();
    const buyKdollar = picked.toLowerCase() === "kdollar" || picked.toLowerCase() === "k dollar";
    const buyOlaf = picked.toUpperCase() === "OLAF";
    let sompi;
    try {
      sompi = buyKdollar || buyOlaf ? await olafSpendSompi(kind) : mintTkasSompi(kind);
    } catch (err) {
      say(err.message, true);
      return;
    }
    if (state.kasSompi != null && sompi > BigInt(state.kasSompi)) {
      say("That is more tKAS than this wallet holds.", true);
      return;
    }
    if (buyKdollar) {
      const amt = document.getElementById("mint-kdollar-amt");
      if (amt) amt.value = formatTkas(sompi);
      paintKdollarPreview();
      await mintKdollarSompi(sompi);
      return;
    }
    if (buyOlaf) {
      await buyOlafFromMint(sompi);
      return;
    }
    if (!picked) {
      say("Choose a name, or Mint K Dollar on the K Dollar tab.", true);
      return;
    }
    const box = document.getElementById("mint-name");
    if (box) box.value = picked;
    const pick = document.getElementById("mint-pick");
    if (pick && [...pick.options].some((option) => option.value === picked)) pick.value = picked;
    const amount = document.getElementById("mint-amount");
    if (amount) amount.value = (sompi / 100_000_000n).toString();
    await saveMint();
  } finally {
    mintBusy = false;
  }
}

function mintChosenName() {
  const picked = panel.querySelector('input[name="mint-opt"]:checked');
  const option = picked ? picked.value : "new";
  if (option === "new") return (document.getElementById("mint-name") || {}).value || "";
  const pick = document.getElementById("mint-pick");
  return (pick && pick.value) || (document.getElementById("mint-name") || {}).value || "";
}

function syncMintPick() {
  const pick = document.getElementById("mint-pick");
  const row = document.getElementById("mint-pick-row");
  if (!pick) return;
  const open = ((state.home && state.home.mints) || []).filter((item) => !mintIsDone(item));
  const current = pick.value;
  const names = open.map((item) => '<option value="' + esc(item.name) + '">' + esc(item.name) + "</option>").join("");
  pick.innerHTML = '<option value="">Choose</option>' + names;
  if ([...pick.options].some((option) => option.value === current)) pick.value = current;
  if (row) row.hidden = !open.length;
}

function joinMint(name) {
  const radio = panel.querySelector('input[name="mint-opt"][value="more"]');
  if (radio) radio.checked = true;
  syncMintOption();
  const box = document.getElementById("mint-name");
  if (box) box.value = name || "";
  const pick = document.getElementById("mint-pick");
  if (pick && [...pick.options].some((option) => option.value === name)) pick.value = name;
  const amount = document.getElementById("mint-amount");
  if (amount) amount.focus();
}

function syncCapNote() {
  const box = document.getElementById("mint-cap");
  const note = document.getElementById("mint-cap-note");
  if (box && note) note.textContent = capMeaning(box.value);
}

async function refreshMints() {
  if (state.mode !== "mint") return;
  const body = await api("/api/1984");
  if (state.mode !== "mint" || !body || !body.ok || !body.mints) return;
  const next = JSON.stringify(body.mints);
  const offers = JSON.stringify(body.offers || []);
  if (next === mintSeen && offers === offerSeen) return;
  if (!state.home) state.home = {};
  state.home.mints = body.mints;
  if (body.offers) state.home.offers = body.offers;
  offerSeen = offers;
  paintMintBoards();
  syncMintPick();
}

function syncMintOption() {
  const picked = panel.querySelector('input[name="mint-opt"]:checked');
  const option = picked ? picked.value : "new";
  const cap = document.getElementById("mint-cap-row");
  const to = document.getElementById("mint-to-row");
  const go = document.getElementById("mint-go");
  const pick = document.getElementById("mint-pick");
  const name = document.getElementById("mint-name");
  const label = document.getElementById("mint-pay-label");
  if (cap) cap.hidden = option !== "new";
  if (to) to.hidden = option !== "send";
  if (pick) pick.hidden = option === "new";
  if (name) name.hidden = option !== "new";
  if (label) label.textContent = option === "send" ? "You send" : option === "new" ? "You open" : "You mint";
  if (go) go.textContent = option === "send" ? "Send" : "Mint";
  syncCapNote();
}

async function saveMint() {
  if (!requireId()) return;
  const picked = panel.querySelector('input[name="mint-opt"]:checked');
  const option = picked ? picked.value : "new";
  const name = String(mintChosenName() || "").trim();
  if (!name) {
    say("Choose a name. K Dollar is on the K Dollar tab.", true);
    return;
  }
  if (name.toUpperCase() === "OLAF") {
    say("OLAF is a shielded note. 25 tKAS, 50 tKAS, or Max seals it in this browser.", true);
    return;
  }
  const amount = (document.getElementById("mint-amount") || {}).value || "";
  const capRaw = String((document.getElementById("mint-cap") || {}).value || "").trim();
  const cap = capRaw === "" ? "0" : capRaw;
  const to = (document.getElementById("mint-to") || {}).value || "";
  const problem = mintProblem(option, amount, cap);
  if (problem) {
    say(problem, true);
    return;
  }
  const body = await post("/api/1984/mint", { option, name, amount, cap, to });
  if (!body.ok) {
    say(body.error || "The mint did not land.", true);
    return;
  }
  state.account = body.account;
  if (!state.home) state.home = {};
  if (body.mints) state.home.mints = body.mints;
  if (body.token && body.token.name) mintFocus = body.token.name;
  say(body.receipt && body.receipt.note ? body.receipt.note : "Minted.");
  paintChrome();
  paintMint();
}

async function saveRules() {
  if (!requireId()) return;
  const dollars = (id) => {
    const n = Number(document.getElementById(id).value);
    if (!Number.isFinite(n) || n < 0) throw new Error("Use a zero or a positive amount.");
    return Math.round(n * 100);
  };
  let rules;
  try {
    rules = {
      dailyCapCents: dollars("cap"),
      confirmOverCents: dollars("confirm"),
      shops: [...panel.querySelectorAll("[data-shop]:checked")].map((el) => el.value),
      rails: [...panel.querySelectorAll("[data-rail]:checked")].map((el) => el.value),
    };
  } catch (err) {
    say(err.message, true);
    return;
  }
  const body = await post("/api/1984/rules", { rules });
  if (!body.ok) {
    say(body.error || "Rules were not saved.", true);
    return;
  }
  say("Spending rules saved for this address.");
  await refreshAccount();
  openMode("rules");
}

function paintMini() {
  if (!mini || !mctx) return;
  mctx.fillStyle = "#1a1612";
  mctx.fillRect(0, 0, mini.width, mini.height);
  const sx = mini.width / map.w;
  const sy = mini.height / map.h;
  for (let y = 0; y < map.h; y++) {
    for (let x = 0; x < map.w; x++) {
      const tile = map.grid[y][x];
      if (tile === "g") continue;
      mctx.fillStyle = tile === "w" ? "#3d82ad" : tile === "t" ? "#1d4a2c" : "#c6a15a";
      mctx.fillRect(x * sx, y * sy, sx, sy);
    }
  }
  mctx.fillStyle = "#f2d16b";
  const px = state.player.x * sx + 1.5;
  const py = state.player.y * sy + 1.5;
  mctx.fillRect(state.player.x * sx, state.player.y * sy, 3, 3);
  mctx.strokeStyle = "#f2d16b";
  mctx.lineWidth = 1;
  mctx.beginPath();
  mctx.moveTo(px, py);
  mctx.lineTo(px + state.facing.x * 7, py + state.facing.y * 7);
  mctx.stroke();
}

function step(now) {
  if (state.bankFlight && now >= state.bankFlight.until) {
    const rail = state.bankFlight.rail;
    state.bankFlight = null;
    state.bankRail = rail;
    state.bankShutter = now;
    if (state.mode === "bank") paintBank();
  }
  if (state.flightStart || state.preRoll) {
    paintFlightCard(now);
  }
  const ridingLap = !state.flightStart && state.lapUntil && now < state.lapUntil;
  if (!state.flightStart && !ridingLap) {
    if (state.lapUntil) state.lapUntil = 0;
    const ground = map.grid[state.player.y] && map.grid[state.player.y][state.player.x];
    const pace = state.inside ? WALK_MS : seat(!!(state.account && state.account.roadster), state.aboard, ground) === "drive" ? DRIVE_MS : WALK_MS;
    if (state.path.length && now - state.stepAt > pace) {
      const next = state.path[0];
      const nextTile = map.grid[next.y] && map.grid[next.y][next.x];
      if (state.aboard && state.account && state.account.roadster && !state.inside && !driveTile(nextTile)) {
        state.path = [];
        state.arrived = null;
      } else {
        state.path.shift();
        state.facing = { x: next.x - state.player.x, y: next.y - state.player.y };
        state.player = next;
        state.stepAt = now;
        if (!state.path.length && state.arrived) {
          const fn = state.arrived;
          state.arrived = null;
          fn();
        }
      }
    }
  }
  worldView.render(now);
  paintMini();
  requestAnimationFrame(step);
}

function walkTo(x, y, then) {
  const dest = destinationFor(x, y);
  if (!dest) {
    say("That is not a path.", true);
    return;
  }
  const driving = !!(state.account && state.account.roadster && state.aboard) && !state.inside && !state.venue;
  let goal = dest;
  if (driving && !driveTile(map.grid[goal.y] && map.grid[goal.y][goal.x])) {
    const beside = standTile(map, goal.x, goal.y);
    goal = { x: beside.x, y: beside.y, shop: null };
    then = null;
  }
  const path = findPath(map.grid, state.player, goal, driving ? driveTile : walkable);
  if (!path) {
    say("No path there.", true);
    return;
  }
  state.path = path.slice(1);
  state.arrived = then || (dest.shop ? () => enterVenue(dest.shop) : null);
  if (!state.path.length && state.arrived) {
    const fn = state.arrived;
    state.arrived = null;
    fn();
  }
}
const worldView = mountWorld(view, map, {
  mode: () => state.mode,
  rail: () => state.bankRail,
  player: () => state.player,
  facing: () => state.facing,
  flight() {
    if (state.flightDark) return -1;
    if (state.preRoll) return 1;
    if (!state.flightStart) return 0;
    const ms = flightElapsed(performance.now());
    return ms > 0 ? ms : 0.001;
  },
  cruise() {
    if (!state.cruiseStart || state.flightDark) return null;
    return { ms: performance.now() - state.cruiseStart, sku: state.cruiseSku, from: state.cruiseFrom };
  },
  walk(x, y) {
    if (state.flightStart) return;
    const npc = map.npcs.find((item) => item.x === x && item.y === y);
    walkTo(x, y, npc ? () => arriveVisit(npc.shop) : null);
  },
  near(shop) {
    return nearShop(map, state.player.x, state.player.y, shop);
  },
  enter(shop) {
    if (state.flightStart) return;
    enterVisit(shop);
  },
  room: () => state.inside,
  venue: () => state.venue,
  seated: () => state.seated,
  huntSpoke: () => state.huntSpoke,
  watching: () => state.watching,
  clerk: () => state.bankClerk,
  use(hit, rail) {
    if (state.flightStart || state.watching) return;
    if (!state.venue) return;
    if (state.venue === "hunt") {
      const hall = roomUse("hunt", state.huntSpoke, hit);
      if (hall.spoke) state.huntSpoke = true;
      if (hall.say) say(hall.say);
      if (hall.open === "hunt") openMode("hunt");
      return;
    }
    const act = roomUse(state.venue, state.seated, hit);
    if (act.play) {
      state.seated = true;
      if (state.showPaid) beginShow();
      else offerTicket();
      return;
    }
    if (act.sit) state.seated = true;
    if (act.open === "bank" && act.clerk === "books") {
      state.bankClerk = "books";
      state.bankShutter = performance.now();
      keepClerk = true;
      openMode("bank");
      keepClerk = false;
      say("The books are locked coins and the practice purse. A clerk does the swap.");
      return;
    }
    if (act.open === "bank") {
      const next = rail === "poc" || rail === "kusdt" || rail === "kas" ? rail : "kas";
      chooseRail(next);
      return;
    }
    if (act.say) say(act.say);
    if (act.open) openMode(act.open);
  },
  step(dx, dy) {
    if (state.flightStart) return;
    if (!dx && !dy) return;
    state.path = [];
    state.arrived = null;
    const tries = [{ x: dx, y: dy }];
    if (dx && dy) tries.push({ x: dx, y: 0 }, { x: 0, y: dy });
    for (const t of tries) {
      const x = state.player.x + t.x;
      const y = state.player.y + t.y;
      if (y < 0 || x < 0 || y >= map.h || x >= map.w) continue;
      const tile = map.grid[y][x];
      const driving = !!(state.account && state.account.roadster && state.aboard) && !state.inside && !state.venue;
      if (driving ? driveTile(tile) : walkable(tile)) {
        state.player = { x, y };
        state.facing = { x: t.x, y: t.y };
        return;
      }
    }
  },
  booth(rail) {
    chooseRail(rail);
  },
  car() {
    if (state.flightStart) return;
    const owns = !!(state.account && state.account.roadster);
    if (!owns) {
      buyRoadster();
      return;
    }
    const hopIn = () => {
      state.aboard = true;
      if (state.venue || state.inside || isVisit(state.mode)) openMode("world");
      showBanner("You drive.");
      say("You are in the roadster. Get out is the gold button.");
      syncRide();
    };
    const dist = Math.max(Math.abs(state.player.x - ROADSTER_PARK.x), Math.abs(state.player.y - ROADSTER_PARK.y));
    if (dist <= 2) hopIn();
    else walkTo(ROADSTER_PARK.x, ROADSTER_PARK.y, hopIn);
  },
  frozen: () => !!(state.account && state.account.kusdtFrozen),
  driving() {
    const ground = map.grid[state.player.y] && map.grid[state.player.y][state.player.x];
    return seat(!!(state.account && state.account.roadster), state.aboard, ground) === "drive";
  },
  place(x, y) {
    if (state.flightStart) return;
    state.path = [];
    state.arrived = null;
    state.player = { x, y };
    state.lapUntil = 0;
  },
});
bindReel();

let bannerTimer = 0;
function showBanner(text) {
  const el = document.getElementById("juice-banner");
  if (!el) return;
  el.hidden = false;
  el.textContent = text;
  window.clearTimeout(bannerTimer);
  bannerTimer = window.setTimeout(() => {
    el.hidden = true;
  }, 2200);
}
function punch(kind) {
  if (worldView && worldView.feel) worldView.feel(kind);
}

window.addEventListener("keydown", (ev) => {
  const key = ev.key.toLowerCase();
  if (key !== "e" && key !== "escape" && key !== "g") return;
  if (ev.target && (ev.target.tagName === "INPUT" || ev.target.tagName === "TEXTAREA")) return;
  if (key === "escape") {
    const need = document.getElementById("need-swap");
    if (need && !need.hidden) {
      ev.preventDefault();
      need.hidden = true;
      return;
    }
    const rails = document.getElementById("rails-note");
    if (rails && !rails.hidden) {
      ev.preventDefault();
      closeRailsNote();
      return;
    }
  }
  ev.preventDefault();
  if (state.flightStart || state.preRoll) {
    if (key === "escape") {
      const ask = document.getElementById("ask");
      if (ask && !ask.hidden) return;
      if (endAllowed(performance.now())) endLaunch();
    }
    return;
  }
  if (key === "g") {
    toggleRide();
    return;
  }
  if (key === "escape") {
    const ask = document.getElementById("ask");
    if (ask && !ask.hidden) return;
    if (state.watching || state.ticketAsk) {
      stopShow(false);
      return;
    }
    const act = escapeRoom(isVisit(state.mode), !!state.venue);
    if (act === "counter") closeCounter();
    else openMode("world");
    return;
  }
  let best = null;
  let bestD = 99;
  for (const npc of map.npcs) {
    const d = Math.abs(npc.x - state.player.x) + Math.abs(npc.y - state.player.y);
    if (d < bestD) {
      best = npc;
      bestD = d;
    }
  }
  if (best && nearShop(map, state.player.x, state.player.y, best.shop)) enterVisit(best.shop);
  else if (best) walkTo(best.x, best.y, () => arriveVisit(best.shop));
});

window.addEventListener("resize", () => worldView.resize());
function walkInto(mode) {
  if (state.flightStart || state.preRoll) return;
  if (!shopVisit(mode)) {
    openMode(mode);
    return;
  }
  const near = nearShop(map, state.player.x, state.player.y, mode);
  if (state.venue && state.venue !== mode) {
    stopShow(true);
    if (!near) veilRoom();
    state.venue = "";
    state.inside = false;
    state.seated = false;
    state.huntSpoke = false;
    if (state.mode !== "world") hidePanel();
    state.mode = "world";
    markRoom();
    paintChrome();
  }
  if (near) enterVenue(mode);
  else {
    const npc = map.npcs.find((item) => item.shop === mode);
    if (npc) walkTo(npc.x, npc.y, () => enterVenue(mode));
  }
}
side.addEventListener("click", (ev) => {
  if (state.flightStart || state.preRoll) return;
  const button = ev.target.closest("[data-go]");
  if (!button) return;
  walkInto(button.getAttribute("data-go"));
});
bar.addEventListener("click", (ev) => {
  if (ev.target.closest("[data-rails]")) {
    openRailsNote();
    return;
  }
  if (ev.target.closest("[data-copy-addr]")) {
    copyPayingAddress();
    return;
  }
  if (ev.target.closest("#bar-domain")) {
    state.domainOpen = !state.domainOpen;
    paintChrome();
    return;
  }
  const pick = ev.target.closest("[data-kns]");
  if (pick) {
    chooseBarName(pick.getAttribute("data-kns") || "").catch((err) => say(err.message, true));
    return;
  }
  if (!ev.target.closest("#bar-bank")) return;
  const notice = document.getElementById("need-swap");
  if (notice) notice.hidden = true;
  if (state.flightStart || state.preRoll) {
    openMode("bank");
    return;
  }
  walkInto("bank");
});
you.addEventListener("pointerdown", (ev) => {
  if (!ev.target.closest("#use-guest")) return;
  startFundedTest(ev);
});
you.addEventListener("click", (ev) => {
  if (ev.target.id === "log-out") logOut().catch((err) => say(err.message, true));
  if (ev.target.id === "use-kasware") connectWallet("kasware").catch((err) => say(err.message, true));
  if (ev.target.id === "use-kastle") connectWallet("kastle").catch((err) => say(err.message, true));
  if (ev.target.closest("#use-guest")) startFundedTest(ev);
  if (ev.target.closest("#use-addr")) useAddress(document.getElementById("addr"));
  if (ev.target.closest("#use-name")) useName(document.getElementById("kasname"));
});

const gate = document.getElementById("gate");
function hideGate() {
  if (gate) gate.hidden = true;
  maybeSwapNotice();
  syncRide();
}
const clearLogout = document.getElementById("log-out-clear");
if (clearLogout) clearLogout.addEventListener("click", () => logOut().catch((err) => say(err.message, true)));
const payToggle = document.getElementById("pay-toggle");
function setPayOpen(open) {
  you.hidden = !open;
  if (!payToggle) return;
  payToggle.setAttribute("aria-expanded", open ? "true" : "false");
  payToggle.textContent = open ? "Close" : "Who pays";
}
if (payToggle) payToggle.addEventListener("click", () => setPayOpen(you.hidden));
for (const button of document.querySelectorAll("[data-turn]")) {
  const turn = button.getAttribute("data-turn");
  const code = turn === "left" ? "TurnLeft" : turn === "right" ? "TurnRight" : "KeyW";
  const down = (ev) => {
    ev.preventDefault();
    try { button.setPointerCapture(ev.pointerId); } catch { /* the hold still starts */ }
    if (worldView.hold) worldView.hold(code, true);
  };
  const up = () => {
    if (worldView.hold) worldView.hold(code, false);
  };
  button.addEventListener("pointerdown", down);
  button.addEventListener("pointerup", up);
  button.addEventListener("pointercancel", up);
  button.addEventListener("lostpointercapture", up);
}
function roadsterCents() {
  const place = SHOPS.find((row) => row.id === "roadster");
  const keys = place && place.items.find((row) => row.sku === "keys");
  return keys ? keys.cents : 100;
}

function railHave(rail) {
  if (rail === "kas") return BigInt(state.kasSompi || 0);
  if (rail === "olaf") return olafHeld();
  if (rail === "kusdt") return BigInt((state.account && state.account.kusdt) || 0);
  return BigInt((state.account && state.account.poc) || 0);
}

let roadsterCard = false;

function setRoadsterBuys(shown) {
  for (const id of ["need-swap-poc", "need-swap-kusdt", "need-swap-kas", "need-swap-olaf"]) {
    const el = document.getElementById(id);
    if (el) el.hidden = !shown;
  }
}

function roadsterBalanceLine() {
  const kas = !state.id.address ? "— tKAS" : state.kasSompi == null ? "… tKAS" : formatTkas(state.kasSompi) + " tKAS";
  const poc = state.account ? formatCents(state.account.poc) + " POCencept" : "— POCencept";
  const kusdt = state.account ? formatCents(state.account.kusdt) + " KUSDT" : "— KUSDT";
  const olaf = state.account ? formatCents(olafHeld()) + " OLAF" : "— OLAF";
  return kas + " · " + poc + " · " + kusdt + " · " + olaf;
}

function showRoadsterChoice() {
  const card = document.getElementById("need-swap");
  const line = document.getElementById("need-swap-line");
  const title = document.getElementById("need-swap-title");
  const text = roadsterBalanceLine() + ". The roadster is " + formatCents(roadsterCents()) + " on this ledger. Buy it with POCencept, KUSDT, or tKAS, or with OLAF. To convert tKAS, POCencept, or KUSDT, go to the bank. Shield OLAF there. The note stays in this browser.";
  roadsterCard = true;
  setRoadsterBuys(true);
  if (title) title.textContent = "Buy a roadster";
  if (line) line.textContent = text;
  if (card) card.hidden = false;
  say("Buy the roadster with POCencept, KUSDT, or tKAS, or with OLAF. To convert, go to the bank.");
}

function buyRoadsterOn(rail) {
  const card = document.getElementById("need-swap");
  if (card) card.hidden = true;
  roadsterCard = false;
  setRoadsterBuys(false);
  setShopRail(rail);
  if (rail === "kusdt" && state.account && state.account.kusdtFrozen) {
    say("KUSDT is frozen. POCencept and tKAS still spend.", true);
    return;
  }
  if (canPay(rail, roadsterCents()) === false) {
    walkInto("bank");
    say(shortRail(rail, railHave(rail)) + " Convert tKAS, POCencept, or KUSDT at the bank.", true);
    return;
  }
  spend(rail, "roadster", "keys").catch((err) => say(err && err.message ? err.message : "The shop refused the payment.", true));
}

function buyRoadster() {
  if (state.flightStart || state.preRoll || gateIsOpen()) return;
  if (state.account && state.account.roadster) return;
  if (!requireId()) return;
  showRoadsterChoice();
}
const rideButton = document.getElementById("ride");
if (rideButton) rideButton.addEventListener("click", toggleRide);
const lotBuy = document.getElementById("lot-buy");
if (lotBuy) lotBuy.addEventListener("click", buyRoadster);
const launchButton = document.getElementById("launch");
if (launchButton) launchButton.addEventListener("click", startLaunch);
const flightEnd = document.getElementById("flight-end");
if (flightEnd) flightEnd.addEventListener("click", endLaunch);
const flightBack = document.getElementById("flight-back");
if (flightBack) flightBack.addEventListener("click", returnFromFlight);
const simBig = document.getElementById("sim-big");
if (simBig) simBig.addEventListener("click", () => { simBig.hidden = true; });
const payAgain = document.getElementById("pay-slip-again");
if (payAgain) payAgain.addEventListener("click", newPurchase);
const payClose = document.getElementById("pay-slip-close");
if (payClose) payClose.addEventListener("click", closePaySlip);
const siteTab = document.querySelector(".tabs a.on");
if (siteTab && siteTab.parentElement) {
  const parent = siteTab.parentElement;
  const left = siteTab.offsetLeft - (parent.clientWidth - siteTab.offsetWidth) / 2;
  parent.scrollLeft = Math.max(0, left);
}
const needSwapCard = document.getElementById("need-swap");
if (needSwapCard) {
  needSwapCard.addEventListener("click", (ev) => {
    if (ev.target === needSwapCard || ev.target.closest("#need-swap-ok")) {
      needSwapCard.hidden = true;
      roadsterCard = false;
      setRoadsterBuys(false);
    }
  });
}
const needSwapBank = document.getElementById("need-swap-bank");
if (needSwapBank) {
  needSwapBank.addEventListener("click", () => {
    const converting = roadsterCard;
    if (needSwapCard) needSwapCard.hidden = true;
    roadsterCard = false;
    setRoadsterBuys(false);
    walkInto("bank");
    say(converting ? "Convert tKAS, POCencept, or KUSDT at the bank." : SWAP_PAY);
  });
}
for (const [id, rail] of [["need-swap-poc", "poc"], ["need-swap-kusdt", "kusdt"], ["need-swap-kas", "kas"], ["need-swap-olaf", "olaf"]]) {
  const button = document.getElementById(id);
  if (button) button.addEventListener("click", () => buyRoadsterOn(rail));
}
const railsNote = document.getElementById("rails-note");
if (railsNote) {
  railsNote.addEventListener("click", (ev) => {
    if (ev.target === railsNote || ev.target.closest("#rails-close")) closeRailsNote();
  });
}
const flightDest = document.getElementById("flight-dest");
if (flightDest) flightDest.addEventListener("click", () => {
  paintPlanets();
  showDestList(true);
});
const flightPlanets = document.getElementById("flight-planets");
if (flightPlanets) flightPlanets.addEventListener("click", (ev) => {
  const pick = ev.target.closest("[data-rail-pick]");
  if (pick) {
    setShopRail(pick.getAttribute("data-rail-pick"));
    return;
  }
  if (ev.target.closest("[data-rails]")) {
    openRailsNote();
    return;
  }
  const blocked = ev.target.closest("[data-short]");
  if (blocked) {
    punch("shake");
    say(blocked.getAttribute("data-short"), true);
    return;
  }
  const btn = ev.target.closest("[data-pay]");
  if (!btn || btn.disabled) return;
  showDestList(false);
  spend(btn.getAttribute("data-pay"), "orbit", btn.getAttribute("data-sku"));
});
const gateAddr = document.getElementById("gate-addr");
const gateName = document.getElementById("gate-kasname");
const gateUseAddr = document.getElementById("gate-use-addr");
const gateUseName = document.getElementById("gate-use-name");
if (gateAddr) {
  gateAddr.addEventListener("input", paintGateAddress);
  gateAddr.addEventListener("paste", (ev) => {
    const text = (ev.clipboardData && ev.clipboardData.getData("text")) || "";
    let address = "";
    try { address = assertTestnet(text); } catch (_) { address = ""; }
    if (!address) return;
    ev.preventDefault();
    gateAddr.value = address;
    paintGateAddress();
    enterAddress(address, "").catch((err) => {
      gateStatus(err.message, true);
      say(err.message, true);
    });
  });
  gateAddr.addEventListener("keydown", (ev) => {
    if (ev.key !== "Enter") return;
    ev.preventDefault();
    const problem = gateAddressProblem(gateAddr.value);
    if (problem) {
      paintGateAddress();
      return;
    }
    enterAddress(assertTestnet(gateAddr.value), "").catch((err) => {
      gateStatus(err.message, true);
      say(err.message, true);
    });
  });
}
if (gateUseAddr) {
  gateUseAddr.addEventListener("click", () => {
    if (gateUseAddr.disabled || !gateAddr) return;
    const problem = gateAddressProblem(gateAddr.value);
    if (problem) {
      paintGateAddress();
      return;
    }
    enterAddress(assertTestnet(gateAddr.value), "").catch((err) => {
      gateStatus(err.message, true);
      say(err.message, true);
    });
  });
}
if (gateUseName) gateUseName.addEventListener("click", () => useName(gateName));
watchNameBox(gateName);
paintGateAddress();
function primaryPress(ev) {
  if (!ev || ev.button == null || ev.button === 0 || ev.button === -1) return true;
  return false;
}
let fundedOpen = false;
let eatClick = false;
function startFundedTest(ev) {
  if (!primaryPress(ev)) return;
  // The click that follows pointerdown is the same press. A later press can try again.
  if (ev && ev.type === "click" && eatClick) return;
  const fromEvent = ev && ev.target && ev.target.closest ? ev.target.closest("#gate-guest, #use-guest") : null;
  const own = ev && ev.currentTarget && (ev.currentTarget.id === "gate-guest" || ev.currentTarget.id === "use-guest") ? ev.currentTarget : null;
  const button = fromEvent || own;
  if (!button) return;
  if (!ev || ev.type !== "click") {
    eatClick = true;
    setTimeout(() => { eatClick = false; }, 0);
  }
  openFundedTest(button);
}
function openFundedTest(button) {
  if (guestBusy || fundedOpen) return;
  fundedOpen = true;
  if (button) {
    button.setAttribute("aria-busy", "true");
    button.textContent = "Opening the funded wallet";
  }
  const gateEl = document.getElementById("gate");
  if (gateEl && !gateEl.hidden) paintGuestWait("", "");
  else say("Opening a funded test address.");
  const status = document.getElementById("gate-status");
  if (status && gateEl && !gateEl.hidden && status.scrollIntoView) status.scrollIntoView({ block: "nearest" });
  let last = "";
  startGuest((step, detail) => {
    const line = detail ? step + " (" + detail + ")" : step;
    if (!line || line === last) return;
    last = line;
    const gateNow = document.getElementById("gate");
    if (gateNow && !gateNow.hidden) paintGuestWait(step, detail);
    else say(line);
  })
    .then((result) => {
      if (result && result.ok) return;
      if (result && result.error) {
        if (gateIsOpen()) gateStatus(result.error, true);
        say(result.error, true);
      }
    })
    .catch((err) => {
      if (gateIsOpen()) gateStatus(err.message, true);
      say(err.message, true);
    })
    .finally(() => {
      fundedOpen = false;
      if (!button) return;
      button.removeAttribute("aria-busy");
      if (button.isConnected) button.textContent = "Use a funded test address";
    });
}
const gateGuest = document.getElementById("gate-guest");
if (gateGuest) {
  gateGuest.addEventListener("pointerdown", startFundedTest);
  gateGuest.addEventListener("click", startFundedTest);
  if (gateGuest.dataset.pressed === "1") openFundedTest(gateGuest);
}
for (const [id, kind] of [["gate-kasware", "kasware"], ["gate-kastle", "kastle"]]) {
  const button = document.getElementById(id);
  if (!button) continue;
  button.addEventListener("click", () => {
    button.disabled = true;
    connectWallet(kind).catch((err) => {
      gateStatus(err.message, true);
      say(err.message, true);
    }).finally(() => {
      button.disabled = false;
    });
  });
}
const bankShade = document.getElementById("bank-shade");
if (bankShade) bankShade.addEventListener("click", () => {
  if (isVisit(state.mode)) closeCounter();
  else openMode("world");
});
panel.addEventListener("click", (ev) => {
  if (ev.target.closest("[data-copy-addr]")) {
    copyPayingAddress();
    return;
  }
  if (state.mode === "sistream") {
    if (ev.target.closest("[data-si-back]")) {
      state.streamPick = "";
      renderStreamBody();
      return;
    }
    const card = ev.target.closest("[data-si]");
    if (card && !ev.target.closest("[data-si-buy]") && !ev.target.closest("[data-si-remove]")) {
      state.streamPick = card.getAttribute("data-si") || "";
      state.streamShare = false;
      renderStreamBody();
      return;
    }
    const buy = ev.target.closest("[data-si-buy]");
    if (buy) {
      buyStreamTitle(buy.getAttribute("data-si-buy") || "").catch((err) => say(err.message, true));
      return;
    }
    const down = ev.target.closest("[data-si-remove]");
    if (down) {
      removeStream(down.getAttribute("data-si-remove") || "").catch((err) => say(err.message, true));
      return;
    }
    if (ev.target.closest("#si-post")) {
      shareStream().catch((err) => say(err.message, true));
      return;
    }
  }
  if (state.mode === "paper") {
    const pick = ev.target.closest("[data-paper]");
    if (pick && !ev.target.closest("[data-paper-buy]") && !ev.target.closest("[data-paper-sell]") && !ev.target.closest("[data-paper-transfer]") && !ev.target.closest("[data-paper-redeem]") && !ev.target.closest("[data-paper-open]") && !ev.target.closest("[data-paper-fill]") && !ev.target.closest("[data-paper-cancel]")) {
      paperPick = pick.getAttribute("data-paper") || "tesla";
      const sharesBox = document.getElementById("paper-shares");
      if (sharesBox) paperShares = sharesBox.value.trim() || "1";
      const toBox = document.getElementById("paper-to");
      if (toBox) paperTo = toBox.value.trim();
      paintPaper();
      return;
    }
    const buy = ev.target.closest("[data-paper-buy]");
    if (buy) {
      const sharesBox = document.getElementById("paper-shares");
      if (sharesBox) paperShares = sharesBox.value.trim() || "1";
      buyPaper(buy.getAttribute("data-paper-buy") || "poc").catch((err) => say((err && err.message) || "The floor refused that fill.", true));
      return;
    }
    const open = ev.target.closest("[data-paper-open]");
    if (open) {
      const sharesBox = document.getElementById("paper-shares");
      if (sharesBox) paperShares = sharesBox.value.trim() || "1";
      openPaperEscrow(open.getAttribute("data-paper-open") || "poc").catch((err) => say((err && err.message) || "The floor refused that escrow.", true));
      return;
    }
    const fill = ev.target.closest("[data-paper-fill]");
    if (fill) {
      fillPaperEscrow(fill.getAttribute("data-paper-fill") || "").catch((err) => say((err && err.message) || "The floor refused that fill.", true));
      return;
    }
    const cancel = ev.target.closest("[data-paper-cancel]");
    if (cancel) {
      cancelPaperEscrow(cancel.getAttribute("data-paper-cancel") || "").catch((err) => say((err && err.message) || "The floor refused that cancel.", true));
      return;
    }
    const sell = ev.target.closest("[data-paper-sell]");
    if (sell) {
      const sharesBox = document.getElementById("paper-shares");
      if (sharesBox) paperShares = sharesBox.value.trim() || "1";
      sellPaper(sell.getAttribute("data-paper-sell") || "poc").catch((err) => say((err && err.message) || "The floor refused that redeem.", true));
      return;
    }
    const burn = ev.target.closest("[data-paper-redeem]");
    if (burn) {
      const sharesBox = document.getElementById("paper-shares");
      if (sharesBox) paperShares = sharesBox.value.trim() || "1";
      redeemPaperShare().catch((err) => say((err && err.message) || "The floor refused that redeem.", true));
      return;
    }
    const move = ev.target.closest("[data-paper-transfer]");
    if (move) {
      const sharesBox = document.getElementById("paper-shares");
      if (sharesBox) paperShares = sharesBox.value.trim() || "1";
      const toBox = document.getElementById("paper-to");
      if (toBox) paperTo = toBox.value.trim();
      transferPaper().catch((err) => say((err && err.message) || "The floor refused that transfer.", true));
      return;
    }
  }
  if (state.mode === "mint") {
    const copyBtn = ev.target.closest("[data-copy]");
    if (copyBtn) {
      copySquareText(copyBtn.getAttribute("data-copy") || "");
      return;
    }
    const take = ev.target.closest("[data-take]");
    if (take) {
      saveTrade("take", take.getAttribute("data-take") || "");
      return;
    }
    const pull = ev.target.closest("[data-pull]");
    if (pull) {
      saveTrade("pull", pull.getAttribute("data-pull") || "");
      return;
    }
    const view = ev.target.closest("[data-mint-view]");
    if (view) {
      mintView = view.getAttribute("data-mint-view") || "kdollar";
      syncMintView();
      return;
    }
    const join = ev.target.closest("[data-join]");
    if (join) {
      joinMint(join.getAttribute("data-join") || "");
      return;
    }
    const tkas = ev.target.closest("[data-mint-tkas]");
    if (tkas) {
      mintWithTkas(tkas.getAttribute("data-mint-tkas") || "", tkas.getAttribute("data-mint-for") || "").catch((err) => say((err && err.message) || "The mint did not land.", true));
      return;
    }
    const mintBtn = ev.target.closest("[data-mint]");
    if (mintBtn) {
      const name = mintBtn.getAttribute("data-mint") || "";
      mintFocus = mintFocus === name ? "" : name;
      paintMintBoards();
      return;
    }
  }
  if (state.mode === "groceries") {
    const card = ev.target.closest("[data-card]");
    if (card) {
      marketCard = card.getAttribute("data-card") || "";
      marketSku = "";
      paintMarket();
      return;
    }
    const faceBtn = ev.target.closest("[data-face]");
    if (faceBtn) {
      marketSku = faceBtn.getAttribute("data-face") || "";
      paintMarket();
      return;
    }
  }
  if (ev.target.closest("[data-rails]")) {
    openRailsNote();
    return;
  }
  const huntRail = ev.target.closest("[data-hunt-rail]");
  if (huntRail) {
    rememberHuntFields();
    state.huntRails[huntRail.getAttribute("data-hunt")] = huntRail.getAttribute("data-hunt-rail");
    if (state.mode === "hunt") paintHunt();
    return;
  }
  const drop = ev.target.closest("[data-drop]");
  if (drop) {
    dropPromise(drop.getAttribute("data-drop"));
    return;
  }
  const promised = ev.target.closest("[data-promise]");
  if (promised) {
    promiseHunt(promised.getAttribute("data-promise"));
    return;
  }
  const pick = ev.target.closest("[data-rail-pick]");
  if (pick) {
    setShopRail(pick.getAttribute("data-rail-pick"));
    return;
  }
  const short = ev.target.closest("[data-short]");
  if (short) {
    punch("shake");
    say(short.getAttribute("data-short"), true);
    return;
  }
  const clerkBtn = ev.target.closest("[data-clerk]");
  if (clerkBtn) {
    if (swapBusy) return;
    state.bankClerk = clerkBtn.getAttribute("data-clerk") || "";
    paintBank();
    return;
  }
  const booth = ev.target.closest("[data-booth]");
  if (booth) {
    chooseRail(booth.getAttribute("data-booth"));
    return;
  }
  const button = ev.target.closest("[data-pay]");
  if (!button) return;
  spend(button.getAttribute("data-pay"), button.getAttribute("data-shop"), button.getAttribute("data-sku"), false).catch((err) => say(err.message, true));
});

requestAnimationFrame(step);
paintChrome();
say("1984. LUMBRIDGE. Testnet 10. The gate asks who pays.");
window.addEventListener("pagehide", () => {
  if (state.id.kind !== "guest" || !state.id.token) return;
  const payload = JSON.stringify({ token: state.id.token, address: state.id.address, life: PAGE_LIFE });
  for (const base of bases()) {
    fetch(base + "/api/1984/guest/close", {
      method: "POST",
      headers: ledgerHeaders({ "content-type": "application/json" }),
      body: payload,
      keepalive: true,
    }).catch(() => {});
  }
});
keepGuest();
setInterval(keepGuest, 45_000);
api("/api/1984").then(async (body) => {
  if (!body.ok) {
    state.oracleError = body.error || "Ledger offline.";
    say(state.oracleError, true);
    return;
  }
  state.home = body;
  state.oracle = body.oracle;
  state.oracleError = body.oracleError || "";
  state.reserve = body.reserve || RESERVE;
  if (state.oracle) say("Live KAS $" + Number(state.oracle).toFixed(4) + ". Shop tags stay on this ledger.");
  else if (state.oracleError) say(state.oracleError, true);
  await refreshOlaf(true);
  paintChrome();
  if (state.mode !== "world") openMode(state.mode);
  if (location.hash === "#sistream") openMode("sistream");
  if (location.hash === "#raw") openMode("raw");
  if (location.hash === "#olaf") openMode("olaf");
});
window.addEventListener("hashchange", () => {
  if (location.hash === "#sistream" && state.mode !== "sistream") openMode("sistream");
  if (location.hash === "#raw" && state.mode !== "raw") openMode("raw");
  if (location.hash === "#olaf" && state.mode !== "olaf") openMode("olaf");
});
if (state.id.address) refreshAccount();
