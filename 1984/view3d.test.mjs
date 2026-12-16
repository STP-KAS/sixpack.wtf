import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as THREE from "./vendor/three.module.js";
import { world } from "./world.mjs";
import { APPROACH_MS, CAR_NOSE, CINEMA_EYE, CINEMA_LOOK, CRUISE_END_MS, CRUISE_MS, DRIVE_MS, ENTRY_HINT, FLIGHT_CLIMB, FLIGHT_LIFTOFF, FLIGHT_NOTE, FLIGHT_ORBIT, FLIGHT_PLUME_PITCH, FLIGHT_COAST, FLIGHT_RELEASE, FLIGHT_SECO, FLIGHT_SPACE, FLIGHT_STAGE, HOT_STAGE_MS, JOKE_MS, LOOK_PITCH, LOOK_YAW, PAD_LEAD, PAD_LEFT, PAD_LEFT_SECONDS, PAD_RIGHT, PAD_RIGHT_SECONDS, filmLaunchFill, PITCH_MAX, PITCH_MIN, ROOM_DISTANCE, ROOM_LOOK_Y, ROOM_LOOK_Z, ROOM_PITCH, ROOM_YAW, SCREEN_H, SCREEN_W, THRUST_PITCH, WALK_MS, CAM_FOLLOW, squarePixelRatio, followBlend, glideBlend, assembleInteriors, buildFlight, BUILDING_SIGN_H, BUILDING_SIGN_W, buildingBoxes, buildingSignPose, clearCamera, cruiseLine, cruiseOfferEnd, cruisePose, cruiseProgress, countdownMs, COUNT_HOLD_MS, cruiseWatch, abyssWatch, raceWatch, flightFog, spaceBackdrop, spaceSkyMode, drives, EARTH_RADIUS, EARTH_SURFACE, EARTH_LIMB_V, EARTH_TURN_MS, HANG_RADIUS, WORLD_RADIUS, SATURN_FILM_H, SATURN_WATCH, saturnFilmFrame, aimUpright, earthCenter, earthFilmFrame, earthTurn, stratosphereExitMs, stratopauseAlt, escapeRoom, fitScreen, portraitDistance, pointerScale, flightBeat, flightCamera, limbShot, flightClock, flightLine, flightVoice, SEP_COMMS_MS, flightOfferEnd, flightPose, flightProgress, flightWatch, groundStep, headingYaw, invite, koniSpot, menuLines, moveIntent, orbitOffset, orbitPeriod, orbitRadius, armPadFilms, erasePadFilms, padPair, placeFlight, returnReady, roomUse, screenFit, spareReelSlot, streamPictureUp, EARTH_JOKE_DELAY, earthJoke, jokeRows, BENCH_JOKES, benchWalk, benchLinePose, dressBenchLine, seat, spaceJoke, thrustCone, thrustLength } from "./view3d.mjs";

function outwardness(cam, pose, center) {
  const ox = pose.carX - center.x;
  const oy = pose.carY - center.y;
  const oz = pose.carZ - center.z;
  const cx = cam.x - pose.carX;
  const cy = cam.y - pose.carY;
  const cz = cam.z - pose.carZ;
  const ol = Math.hypot(ox, oy, oz) || 1;
  const cl = Math.hypot(cx, cy, cz) || 1;
  return (ox * cx + oy * cy + oz * cz) / (ol * cl);
}

test("a long left-button drag turns most of a circle and stays short of two", () => {
  const sweep = 1000 * LOOK_YAW;
  assert.ok(sweep > Math.PI / 2);
  assert.ok(sweep < 2.2 * Math.PI);
  assert.ok(LOOK_PITCH > 0 && LOOK_PITCH < LOOK_YAW);
  assert.ok(PITCH_MIN > 0 && PITCH_MIN < 0.5);
  assert.ok(PITCH_MAX > 1.2 && PITCH_MAX < Math.PI / 2);
  const here = orbitOffset(0.4, 0.9);
  const around = orbitOffset(0.4 + Math.PI * 2, 0.9);
  assert.ok(Math.abs(here.x - around.x) < 1e-9);
  assert.ok(Math.abs(here.y - around.y) < 1e-9);
  assert.ok(Math.abs(here.z - around.z) < 1e-9);
});

test("yaw 0 and a right-angle pitch puts the camera on +Z", () => {
  const offset = orbitOffset(0, Math.PI / 2);
  assert.ok(Math.abs(offset.x) < 1e-6);
  assert.ok(Math.abs(offset.y) < 1e-6);
  assert.ok(offset.z > 0.99);
});

test("pitch 0 looks straight down from above", () => {
  const offset = orbitOffset(0.4, 0);
  assert.ok(offset.y > 0.99);
  assert.ok(Math.hypot(offset.x, offset.z) < 1e-6);
});

test("the roadster keeps its color and breathes cold gas", () => {
  const ctx = new Proxy({}, {
    get(_target, key) {
      if (key === "canvas") return { width: 64, height: 64 };
      if (key === "createLinearGradient" || key === "createRadialGradient") return () => ({ addColorStop() {} });
      return () => {};
    },
    set() {
      return true;
    },
  });
  const previous = globalThis.document;
  globalThis.document = {
    createElement() {
      return { width: 64, height: 64, getContext: () => ctx };
    },
  };
  let flight;
  try {
    flight = buildFlight();
  } finally {
    globalThis.document = previous;
  }
  const car = flight.car;
  const nozzles = [];
  car.traverse((node) => {
    if (node.name === "cold-nozzle") nozzles.push(node);
  });
  assert.equal(nozzles.length, 10);
  assert.equal(car.userData.flames.length, 10);
  assert.ok(car.getObjectByName("suction-fan"));
  assert.ok(car.getObjectByName("active-wing"));
  const red = car.children.find((node) => node.material && node.material.color && node.material.color.getHexString() === "c0392b");
  assert.ok(red, "body color");
  for (const plume of car.userData.flames) {
    const hex = plume.material.color.getHexString();
    assert.ok(hex === "f4fbff" || hex === "b9e7f6", hex);
  }
  const aim = (plume) => new THREE.Vector3(0, 1, 0).applyQuaternion(plume.quaternion);
  const rear = car.userData.flames.filter((plume) => !plume.userData.hot);
  assert.equal(rear.length, 4);
  for (const plume of rear) {
    const tip = aim(plume);
    assert.ok(tip.z > 0.99, tip.toArray().join(","));
  }
  const down = car.userData.flames.filter((plume) => plume.userData.hot && Math.abs(plume.position.x) < 0.5);
  assert.equal(down.length, 4);
  for (const plume of down) {
    const tip = aim(plume);
    assert.ok(tip.y < -0.99, tip.toArray().join(","));
  }
  const side = car.userData.flames.filter((plume) => Math.abs(plume.position.x) > 0.5);
  assert.equal(side.length, 2);
  for (const plume of side) {
    const tip = aim(plume);
    assert.ok(tip.x * Math.sign(plume.position.x) > 0.99, tip.toArray().join(","));
  }
  assert.equal(flight.engines, 33);
});

test("a stopped roadster has no thrust and a moving one throws a long plume", () => {
  assert.equal(thrustLength(false), 0);
  assert.ok(thrustLength(true) > 2);
  const tip = new THREE.Vector3(0, 1, 0).applyAxisAngle(new THREE.Vector3(1, 0, 0), THRUST_PITCH);
  assert.ok(tip.z > 0.99);
  assert.ok(Math.abs(tip.y) < 1e-6);
  assert.ok(Math.abs(tip.x) < 1e-6);
  assert.ok(CAR_NOSE.z < 0);
  const cone = thrustCone();
  cone.computeBoundingBox();
  assert.ok(Math.abs(cone.boundingBox.min.y) < 1e-6);
  assert.ok(cone.boundingBox.max.y > 0.99);
});

test("a figure nose follows the tile the player steps toward", () => {
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const yaw = headingYaw(dx, dz);
    const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    const nose = new THREE.Vector3(0, 1.12, -0.16).applyQuaternion(turn);
    const chest = new THREE.Vector3(0, 1.12, 0.04).applyQuaternion(turn);
    const cue = nose.sub(chest).setY(0).normalize();
    const move = new THREE.Vector3(dx, 0, dz).normalize();
    assert.ok(cue.dot(move) > 0.9, cue.dot(move) + " for " + dx + "," + dz);
  }
});

test("the roadster hood follows the way the car travels", () => {
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const yaw = headingYaw(dx, dz);
    const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    const nose = new THREE.Vector3(CAR_NOSE.x, CAR_NOSE.y, CAR_NOSE.z).applyQuaternion(turn);
    const mid = new THREE.Vector3(0, CAR_NOSE.y, 0).applyQuaternion(turn);
    const cue = nose.sub(mid).setY(0).normalize();
    const move = new THREE.Vector3(dx, 0, dz).normalize();
    assert.ok(cue.dot(move) > 0.9, cue.dot(move) + " for " + dx + "," + dz);
  }
});

test("you drive on the grass and walk inside a shop", () => {
  assert.equal(drives(true, "g"), true);
  assert.equal(drives(true, "d"), false);
  assert.equal(drives(true, "i"), false);
  assert.equal(drives(false, "g"), false);
  assert.equal(drives(false, "i"), false);
  assert.equal(WALK_MS, 140);
  assert.ok(DRIVE_MS < WALK_MS);
  assert.ok(glideBlend(1.15, WALK_MS / 1000, WALK_MS) > 0.99);
  assert.ok(glideBlend(1.15, DRIVE_MS / 1000, DRIVE_MS) > 0.99);
  assert.ok(glideBlend(1.15, 0.016, WALK_MS) < 0.2);
  assert.ok(followBlend(WALK_MS / 1000, CAM_FOLLOW) > 0.9);
  const move = readFileSync(new URL("./view3d.mjs", import.meta.url), "utf8");
  assert.match(move, /glideBlend\(shown\.distanceTo\(bodyGoal\), dt, pace\)/);
  assert.match(move, /glideBlend\(car\.position\.distanceTo\(carGoal\), dt, DRIVE_MS\)/);
  assert.match(move, /followBlend\(dt, CAM_FOLLOW\)/);
  assert.equal(squarePixelRatio(1), 1);
  assert.equal(squarePixelRatio(2), 1);
  assert.equal(squarePixelRatio(3), 1);
  assert.match(move, /squarePixelRatio\(window\.devicePixelRatio\)/);
  assert.match(move, /alpha: false/);
  assert.match(move, /shadowMap\.autoUpdate = false/);
  assert.match(move, /PCFShadowMap/);
  assert.match(move, /mapSize\.set\(1024, 1024\)/);
  assert.match(move, /player\.traverse\(\(obj\) => \{ obj\.castShadow = false; \}\)/);
  assert.match(move, /distanceToSquared\(shadowMark\)/);
  assert.match(move, /ResizeObserver/);
  assert.match(move, /thrustLight\.visible = false/);
  const lantern = move.slice(move.indexOf("function hangLantern"), move.indexOf("function frontTrim"));
  assert.equal(lantern.includes("PointLight"), false);
});

test("get in drives outdoors, get out walks, and a shop is on foot", () => {
  assert.equal(seat(false, true, "g"), "none");
  assert.equal(seat(true, false, "g"), "foot");
  assert.equal(seat(true, true, "g"), "drive");
  assert.equal(seat(true, true, "d"), "foot");
  assert.equal(seat(true, true, "i"), "foot");
  assert.equal(seat(true, false, "i"), "foot");
});

test("at the opening view, forward is north and right is east", () => {
  const camera = new THREE.PerspectiveCamera(48, 1, 0.08, 240);
  const target = new THREE.Vector3(0, 1.15, 0);
  const up = new THREE.Vector3(0, 1, 0);
  const offset = orbitOffset(0, Math.PI / 2);
  camera.position.set(target.x + offset.x * 12, target.y + offset.y * 12, target.z + offset.z * 12);
  camera.up.copy(up);
  camera.lookAt(target);
  camera.updateMatrixWorld(true);
  const fwd = new THREE.Vector3();
  camera.getWorldDirection(fwd);
  fwd.y = 0;
  fwd.normalize();
  const right = new THREE.Vector3().crossVectors(fwd, up).normalize();
  assert.deepEqual(groundStep(fwd.x, fwd.z, right.x, right.z, 1, 0), { x: 0, y: -1 });
  assert.deepEqual(groundStep(fwd.x, fwd.z, right.x, right.z, -1, 0), { x: 0, y: 1 });
  assert.deepEqual(groundStep(fwd.x, fwd.z, right.x, right.z, 0, 1), { x: 1, y: 0 });
  assert.deepEqual(groundStep(fwd.x, fwd.z, right.x, right.z, 0, -1), { x: -1, y: 0 });
});

test("arrow keys walk like W A S D, and the on-screen buttons still turn", () => {
  const camera = new THREE.PerspectiveCamera(48, 1, 0.08, 240);
  const target = new THREE.Vector3(0, 1.15, 0);
  const up = new THREE.Vector3(0, 1, 0);
  const offset = orbitOffset(0, Math.PI / 2);
  camera.position.set(target.x + offset.x * 12, target.y + offset.y * 12, target.z + offset.z * 12);
  camera.up.copy(up);
  camera.lookAt(target);
  camera.updateMatrixWorld(true);
  const fwd = new THREE.Vector3();
  camera.getWorldDirection(fwd);
  fwd.y = 0;
  fwd.normalize();
  const right = new THREE.Vector3().crossVectors(fwd, up).normalize();
  const step = (code) => {
    const intent = moveIntent(new Set([code]));
    return { intent, tile: groundStep(fwd.x, fwd.z, right.x, right.z, intent.forward, intent.strafe) };
  };
  const ahead = step("ArrowUp");
  assert.deepEqual(ahead.intent, { forward: 1, strafe: 0, spin: 0 });
  assert.deepEqual(ahead.tile, step("KeyW").tile);
  assert.deepEqual(ahead.tile, { x: 0, y: -1 });
  const east = step("ArrowRight");
  assert.deepEqual(east.intent, { forward: 0, strafe: 1, spin: 0 });
  assert.deepEqual(east.tile, step("KeyD").tile);
  assert.deepEqual(east.tile, { x: 1, y: 0 });
  const west = step("ArrowLeft");
  assert.deepEqual(west.intent, { forward: 0, strafe: -1, spin: 0 });
  assert.deepEqual(west.tile, step("KeyA").tile);
  assert.deepEqual(west.tile, { x: -1, y: 0 });
  assert.deepEqual(step("ArrowDown").intent, { forward: -1, strafe: 0, spin: 0 });
  assert.deepEqual(step("ArrowDown").tile, step("KeyS").tile);
  assert.deepEqual(moveIntent(new Set(["KeyQ"])), { forward: 0, strafe: 0, spin: 1 });
  assert.deepEqual(moveIntent(new Set(["TurnLeft"])), { forward: 0, strafe: 0, spin: 1 });
  assert.deepEqual(moveIntent(new Set(["KeyR"])), { forward: 0, strafe: 0, spin: -1 });
  assert.deepEqual(moveIntent(new Set(["TurnRight"])), { forward: 0, strafe: 0, spin: -1 });
});

test("a turned camera still steps the way it looks", () => {
  const camera = new THREE.PerspectiveCamera(48, 1, 0.08, 240);
  const up = new THREE.Vector3(0, 1, 0);
  for (const yaw of [0.4, 2.55, -1.1, Math.PI]) {
    const offset = orbitOffset(yaw, 0.72);
    camera.position.set(offset.x * 12, 1.15 + offset.y * 12, offset.z * 12);
    camera.up.copy(up);
    camera.lookAt(0, 1.15, 0);
    camera.updateMatrixWorld(true);
    const fwd = new THREE.Vector3();
    camera.getWorldDirection(fwd);
    fwd.y = 0;
    fwd.normalize();
    const right = new THREE.Vector3().crossVectors(fwd, up).normalize();
    const step = groundStep(fwd.x, fwd.z, right.x, right.z, 1, 0);
    const move = new THREE.Vector3(step.x, 0, step.y).normalize();
    assert.ok(move.dot(fwd) > 0.7, yaw + " cos " + move.dot(fwd));
    const side = groundStep(fwd.x, fwd.z, right.x, right.z, 0, 1);
    const sideMove = new THREE.Vector3(side.x, 0, side.y).normalize();
    assert.ok(sideMove.dot(right) > 0.7, yaw + " right cos " + sideMove.dot(right));
  }
});

test("a building sign stands in front of the eave and above the tiles", () => {
  const shop = buildingSignPose(0, 0, 1, 0, 3.45);
  const eave = 3.45 + 0.12;
  assert.ok(shop.x > 0.8);
  assert.ok(shop.y - BUILDING_SIGN_H / 2 > eave + 0.4);
  const bank = buildingSignPose(2, -4, 0, -1, 5.1);
  assert.ok(bank.z < -4 - 0.8);
  assert.ok(bank.y - BUILDING_SIGN_H / 2 > 5.1 + 0.12 + 0.4);
  assert.ok(BUILDING_SIGN_W > 3);
  assert.ok(BUILDING_SIGN_H > 0.8);
});

test("a camera inside a roof is lifted above it", () => {
  const map = world();
  const boxes = buildingBoxes(map);
  const road = boxes.find((box) => box.id === "roadster");
  const buried = { x: (road.minX + road.maxX) / 2, y: 1.2, z: (road.minZ + road.maxZ) / 2 };
  assert.ok(clearCamera(buried, boxes) > road.roofY);
  assert.equal(clearCamera({ x: 0, y: 8, z: 0 }, boxes), 8);
});

test("walking into a room starts the camera inside the walls", () => {
  const offset = orbitOffset(ROOM_YAW, ROOM_PITCH);
  const x = offset.x * ROOM_DISTANCE;
  const y = ROOM_LOOK_Y + offset.y * ROOM_DISTANCE;
  const z = ROOM_LOOK_Z + offset.z * ROOM_DISTANCE;
  assert.ok(Math.abs(x) < 1.4, "x " + x);
  assert.ok(y > 1.4 && y < 3.4, "y " + y);
  assert.ok(z > 1 && z < 4.0, "z " + z);
});

test("the wall menu uses the shop prices", () => {
  assert.equal(menuLines("cafe")[1], "Coffee 2.50");
  assert.equal(menuLines("restaurant")[1], "Supper 14.00");
  assert.equal(menuLines("groceries")[0], "Amazon 10.00");
  assert.equal(menuLines("groceries")[1], "Steam 5.00");
  assert.equal(menuLines("groceries").length, 5);
  assert.equal(menuLines("roadster")[0], "The roadster 1.00");
  assert.equal(menuLines("cinema")[0], "The reel 5.00");
  assert.equal(menuLines("cinema")[1], "Popcorn 1.50");
  assert.equal(menuLines("cinema")[4], "Cocaine 6.00");
  assert.equal(menuLines("cinema")[5], "Xanax 4.00");
});

test("a room opens the card only from the counter, a clerk, or a seat", () => {
  assert.equal(roomUse("bank", false, "").open, "bank");
  assert.equal(roomUse("bank", false, "").say, "");
  assert.equal(roomUse("bank", false, "clerk").open, "bank");
  assert.equal(roomUse("bank", false, "books").clerk, "books");
  assert.equal(roomUse("cafe", false, "").open, "");
  assert.equal(roomUse("cafe", false, "").say, "Take a seat, or order at the counter.");
  assert.equal(roomUse("cafe", false, "seat").sit, true);
  assert.equal(roomUse("cafe", false, "seat").open, "");
  assert.equal(roomUse("cafe", false, "seat").say, "You are seated. The menu is blinking.");
  assert.equal(roomUse("cafe", true, "").say, "The menu is blinking.");
  assert.equal(roomUse("cafe", false, "menu").open, "");
  assert.equal(roomUse("cafe", false, "qr").say, "Take a seat for that menu. The counter takes an order too.");
  assert.equal(roomUse("cafe", false, "counter").open, "cafe");
  assert.equal(roomUse("cafe", false, "counter").sit, false);
  assert.equal(roomUse("cafe", true, "menu").open, "cafe");
  assert.equal(roomUse("cafe", true, "qr").open, "cafe");
  assert.equal(roomUse("mint", false, "").open, "mint");
  assert.equal(roomUse("mint", false, "").say, "");
  assert.equal(roomUse("mint", false, "counter").open, "mint");
  assert.equal(roomUse("mint", false, "keeper").open, "mint");
  assert.equal(roomUse("mint", true, "seat").open, "mint");
  assert.equal(roomUse("paper", false, "").open, "paper");
  assert.equal(roomUse("paper", false, "counter").open, "paper");
  assert.equal(roomUse("paper", false, "keeper").open, "paper");
  assert.equal(roomUse("groceries", false, "").say, "Click the counter.");
  assert.equal(roomUse("groceries", false, "counter").open, "groceries");
  assert.equal(roomUse("groceries", false, "seat").open, "");
  assert.equal(roomUse("roadster", false, "keeper").open, "roadster");
  assert.equal(roomUse("roadster", false, "sign").open, "roadster");
  assert.equal(roomUse("roadster", false, "").say, "Click Pike or the sign.");
  assert.equal(roomUse("cinema", false, "").say, "Take a seat. The screen starts the reel.");
  assert.equal(roomUse("cinema", false, "seat").sit, true);
  assert.equal(roomUse("cinema", false, "seat").open, "");
  assert.equal(roomUse("cinema", false, "seat").play, undefined);
  assert.equal(roomUse("cinema", false, "screen").play, true);
  assert.equal(roomUse("cinema", false, "screen").sit, true);
  assert.equal(roomUse("cinema", false, "counter").open, "cinema");
  assert.equal(roomUse("cinema", false, "keeper").open, "cinema");
  assert.equal(roomUse("cinema", true, "").say, "The screen starts the reel.");
  assert.equal(roomUse("hunt", false, "keeper").open, "");
  assert.equal(roomUse("hunt", false, "keeper").spoke, true);
  assert.equal(roomUse("hunt", false, "keeper").say, "Promise a month if others do. I will not tell you how many already did.");
  assert.equal(roomUse("hunt", false, "board").open, "");
  assert.equal(roomUse("hunt", false, "board").say, "Click Reed.");
  assert.equal(roomUse("hunt", true, "board").open, "hunt");
  assert.equal(escapeRoom(true, true), "counter");
  assert.equal(escapeRoom(false, true), "leave");
  assert.equal(escapeRoom(false, false), "close");
});

test("the room glows only the next step", () => {
  assert.equal(ENTRY_HINT.bank, "");
  assert.equal(ENTRY_HINT.cafe, "Take a seat, or order at the counter.");
  assert.equal(ENTRY_HINT.mint, "");
  assert.equal(ENTRY_HINT.paper, "");
  assert.equal(ENTRY_HINT.groceries, "Click the counter.");
  assert.equal(ENTRY_HINT.roadster, "Click Pike or the sign.");
  assert.equal(ENTRY_HINT.cinema, "Take a seat. The screen starts the reel.");
  assert.equal(ENTRY_HINT.hunt, "Click Reed. Then the board.");
  assert.deepEqual(invite("bank", false), ["clerk"]);
  assert.deepEqual(invite("cafe", false), ["seat", "counter", "keeper"]);
  assert.deepEqual(invite("cafe", true), ["menu", "qr"]);
  assert.deepEqual(invite("mint", false), ["counter", "keeper"]);
  assert.deepEqual(invite("mint", true), ["counter", "keeper"]);
  assert.deepEqual(invite("paper", false), ["counter", "keeper"]);
  assert.deepEqual(invite("paper", true), ["counter", "keeper"]);
  assert.deepEqual(invite("groceries", false), ["counter", "keeper"]);
  assert.deepEqual(invite("roadster", false), ["keeper", "sign"]);
  assert.deepEqual(invite("cinema", false), ["seat", "counter", "keeper"]);
  assert.deepEqual(invite("cinema", true), ["counter"]);
  assert.deepEqual(invite("hunt", false), ["keeper"]);
  assert.deepEqual(invite("hunt", true), ["board"]);
  assert.deepEqual(invite("", false), []);
  assert.ok(CINEMA_LOOK.z < CINEMA_EYE.z, "the seat looks toward the screen");
  assert.ok(CINEMA_EYE.y > 0.9 && CINEMA_EYE.y < 1.5);
});

test("the rooms contain clerks, seats, a menu, and a scan card", () => {
  const ctx = new Proxy({}, {
    get(_target, key) {
      if (key === "canvas") return { width: 64, height: 64 };
      if (key === "createLinearGradient" || key === "createRadialGradient") return () => ({ addColorStop() {} });
      return () => {};
    },
    set() {
      return true;
    },
  });
  const previous = globalThis.document;
  globalThis.document = {
    createElement() {
      return { width: 64, height: 64, getContext: () => ctx };
    },
  };
  let rooms;
  try {
    rooms = assembleInteriors();
  } finally {
    globalThis.document = previous;
  }
  assert.ok(rooms.clerkNoseZ > 0.9);
  assert.equal(rooms.clerks, 1);
  assert.ok(rooms.bankClerkPicks >= 3);
  assert.ok(rooms.books >= 1);
  assert.equal(rooms.wallsFaceBothWays, true);
  assert.ok(rooms.cafeSeats >= 4);
  assert.ok(rooms.cafeCards >= 2);
  assert.ok(rooms.cafeMenu >= 1);
  assert.ok(rooms.mintKeeper >= 1);
  assert.ok(rooms.mintCounter >= 2);
  assert.ok(rooms.paperKeeper >= 1);
  assert.ok(rooms.paperCounter >= 2);
  assert.ok(rooms.marketCounter >= 1);
  assert.ok(rooms.showroomSign >= 1);
  assert.ok(rooms.showroomKeeper >= 1);
  assert.equal(rooms.cinemaSeats, 8);
  assert.equal(rooms.cinemaScreen, 1);
  assert.ok(rooms.cinemaSeatNoseZ < -0.9, "seat nose " + rooms.cinemaSeatNoseZ);
  assert.ok(rooms.cinemaFaceZ > 0.9, "picture faces the seats " + rooms.cinemaFaceZ);
  assert.equal(rooms.cinemaPictureScaleX, 1);
  assert.equal(rooms.cinemaPictureScaleY, 1);
  assert.equal(rooms.invites, 34);
  assert.equal(rooms.huntKeeper, 1);
  assert.equal(rooms.huntBoard, 1);
  assert.ok(rooms.huntNoseZ > 0.05, "Reed faces into the hall " + rooms.huntNoseZ);
  assert.equal(rooms.inviteMarked, 0);
  assert.equal(rooms.inviteBad, 0);
  assert.ok(rooms.seatRingUp > 0.9, "seat ring " + rooms.seatRingUp);
  assert.ok(rooms.clerkRingForward > 0.9, "clerk ring " + rooms.clerkRingForward);
  assert.ok(rooms.menuRingForward > 0.9, "menu ring " + rooms.menuRingForward);
  assert.deepEqual(rooms.railLabels, { "K Dollar": 1 });
});

test("a scaled phone turns as far as the same stretch of the desk", () => {
  assert.equal(pointerScale(1280, 1280), 1);
  assert.equal(pointerScale(1280, 390), 1280 / 390);
  assert.equal(pointerScale(0, 390), 1);
  assert.equal(pointerScale(1280, 0), 1);
});

test("a narrow screen steps the camera back and a wide screen stays", () => {
  assert.equal(portraitDistance(24, 1.8), 24);
  assert.equal(portraitDistance(24, 1), 24);
  const phone = portraitDistance(24, 0.7);
  assert.ok(phone > 28 && phone < 32, "phone distance " + phone);
  assert.ok(Math.abs(phone - 24 * (0.86 / 0.7)) < 1e-9);
  assert.equal(portraitDistance(36, 0.45), 40);
  assert.equal(portraitDistance(0, 0.5), 0);
});

test("each film keeps its own shape inside the glass", () => {
  const night = screenFit(576, 1024);
  assert.ok(Math.abs(night.w / night.h - 576 / 1024) < 1e-9);
  assert.ok(night.w < 2.1 && night.w > 1.9);
  assert.ok(Math.abs(night.h - SCREEN_H) < 1e-9);
  assert.ok(night.scaleX < 0.3);
  assert.ok(Math.abs(night.scaleY - 1) < 1e-9);
  const wide = screenFit(1920, 1080);
  assert.ok(Math.abs(wide.w / wide.h - 16 / 9) < 1e-6);
  assert.ok(wide.w < SCREEN_W && wide.w > 6);
  assert.ok(Math.abs(wide.h - SCREEN_H) < 1e-9);
  const strip = screenFit(1280, 578);
  assert.equal(strip.scaleX, 1);
  assert.ok(strip.h < SCREEN_H);
  assert.ok(Math.abs(strip.w / strip.h - 1280 / 578) < 1e-9);
  const idle = screenFit(0, 0);
  assert.equal(idle.scaleX, 1);
  assert.equal(idle.scaleY, 1);
  assert.equal(idle.w, SCREEN_W);
  assert.equal(idle.h, SCREEN_H);
  const mesh = { scale: { set(x, y, z) { this.x = x; this.y = y; this.z = z; } } };
  const fitted = fitScreen(mesh, 576, 1024);
  assert.equal(mesh.scale.x, fitted.scaleX);
  assert.equal(mesh.scale.y, fitted.scaleY);
  assert.equal(mesh.scale.z, 1);
  assert.equal(fitScreen(null, 1920, 1080).scaleX, wide.scaleX);
});

test("an SI stream film holds the town draw", () => {
  const playing = { hidden: false, currentSrc: "", getAttribute: () => "https://example.test/film.mp4" };
  assert.equal(streamPictureUp("sistream", playing), true);
  assert.equal(streamPictureUp("cinema", playing), false);
  assert.equal(streamPictureUp("sistream", { hidden: true, getAttribute: () => "https://example.test/film.mp4" }), false);
  assert.equal(streamPictureUp("sistream", { hidden: false, getAttribute: () => "" }), false);
  assert.equal(streamPictureUp("sistream", null), false);
});

test("the ship climbs, drops the booster, then lets the roadster out toward +X", () => {
  assert.equal(flightBeat(0), "light");
  assert.equal(flightBeat(FLIGHT_LIFTOFF - 1), "light");
  assert.equal(flightBeat(FLIGHT_LIFTOFF), "liftoff");
  assert.equal(flightClock(0), "T- 00:00:15");
  assert.equal(flightClock(14000), "T- 00:00:01");
  assert.equal(flightClock(FLIGHT_LIFTOFF - 1), "T- 00:00:01");
  assert.equal(flightClock(FLIGHT_LIFTOFF), "T+ 0:00");
  const heardStart = countdownMs(0, 0, { playing: true });
  assert.equal(heardStart.ms, 0);
  assert.equal(heardStart.anchor, null);
  assert.equal(flightClock(heardStart.ms), "T- 00:00:15");
  const waiting = countdownMs(3000, 0, { hold: true });
  assert.equal(waiting.ms, 0);
  const withVoice = countdownMs(5000, 1000, { playing: true });
  assert.equal(withVoice.ms, 1000);
  assert.equal(flightClock(withVoice.ms), "T- 00:00:14");
  const lastSecond = countdownMs(14000, 14000, { playing: true });
  assert.equal(lastSecond.ms, 14000);
  assert.equal(flightClock(lastSecond.ms), "T- 00:00:01");
  const liftoffHeard = countdownMs(15100, 15000, { playing: true });
  assert.equal(liftoffHeard.ms, 15000);
  assert.equal(liftoffHeard.anchor, 100);
  assert.equal(flightClock(liftoffHeard.ms), "T+ 0:00");
  const afterFile = countdownMs(40000, 46000, { playing: true, anchored: liftoffHeard.anchor });
  assert.equal(afterFile.ms, 39900);
  assert.equal(afterFile.anchor, 100);
  const paused = countdownMs(9000, 3000, { playing: false, ended: false });
  assert.equal(paused.ms, 3000);
  const missed = countdownMs(5000, 0, { hold: false, playing: false });
  assert.equal(missed.ms, 5000);
  assert.equal(countdownMs(COUNT_HOLD_MS - 1, 0, { hold: true }).ms, 0);
  assert.equal(countdownMs(COUNT_HOLD_MS, 0, { hold: true }).ms, COUNT_HOLD_MS);
  assert.equal(flightPose(0).stackY, 0);
  assert.ok(flightPose(0).plume < 0.02);
  assert.ok(flightPose(FLIGHT_LIFTOFF - 500).plume > 0.5);
  assert.equal(flightBeat(FLIGHT_CLIMB), "climb");
  assert.equal(flightBeat(FLIGHT_STAGE), "stage");
  assert.equal(flightBeat(FLIGHT_ORBIT), "orbit");
  assert.equal(flightBeat(FLIGHT_RELEASE), "release");
  assert.equal(flightBeat(FLIGHT_SPACE), "space");
  const pad = flightPose(FLIGHT_LIFTOFF);
  const high = flightPose(FLIGHT_ORBIT);
  assert.ok(high.stackY > pad.stackY + 40);
  assert.ok(high.shipY > pad.shipY);
  const at = flightPose(FLIGHT_STAGE);
  const later = flightPose(FLIGHT_ORBIT - 500);
  assert.ok(later.boosterY < at.boosterY);
  assert.ok(later.boosterY < later.shipY - 8);
  const before = flightPose(FLIGHT_RELEASE - 1);
  const space = flightPose(FLIGHT_SPACE);
  assert.ok(before.carX < 0.05);
  assert.ok(space.carX > 6);
  assert.equal(returnReady(1000, 5999), false);
  assert.equal(returnReady(1000, 6000), false);
  assert.equal(returnReady(1000, 100000), false);
  assert.equal(flightProgress(0), 0);
  assert.ok(flightProgress(FLIGHT_SPACE / 2) > 0.49 && flightProgress(FLIGHT_SPACE / 2) < 0.51);
  assert.equal(flightProgress(FLIGHT_SPACE), 1);
  assert.equal(flightOfferEnd(FLIGHT_SPACE - 1), false);
  assert.equal(flightOfferEnd(FLIGHT_SPACE), true);
  assert.equal(cruiseOfferEnd(CRUISE_END_MS - 1), false);
  assert.equal(cruiseOfferEnd(CRUISE_END_MS), true);
  assert.equal(cruiseProgress(0), 0);
  assert.equal(cruiseProgress(CRUISE_MS), 1);
  assert.match(FLIGHT_NOTE, /10 blocks per second/);
  assert.match(cruiseLine(0.1, "Mars"), /Mars/);
  assert.match(cruiseLine(0.1, "Mars"), /On the way/);
  assert.match(cruiseLine(0.3, "Mars"), /another world/);
  assert.match(cruiseLine(0.3, "Mars"), /abyss/);
  const preStage = flightPose(FLIGHT_STAGE - 200);
  assert.ok(preStage.shipPlume < 0.02, "ship waits " + preStage.shipPlume);
  assert.ok(FLIGHT_ORBIT - FLIGHT_STAGE < HOT_STAGE_MS, "separation is shorter than the clip");
  assert.equal(FLIGHT_ORBIT - FLIGHT_STAGE, 14000, "the separation shot is short");
  const done = flightPose(FLIGHT_ORBIT - 1);
  assert.ok(Math.abs(Math.abs(done.boosterRoll - done.shipRoll) - Math.PI) < 0.2, "turned before the camera leaves");
  assert.equal(flightBeat(FLIGHT_ORBIT - 1), "stage");
  const lighting = flightPose(FLIGHT_STAGE + 9000);
  assert.ok(lighting.shipPlume > 0.9, "ship lights " + lighting.shipPlume);
  const together = flightPose(FLIGHT_CLIMB + 2000);
  assert.ok(together.lean > 0.05);
  assert.ok(Math.abs(together.shipRoll - together.boosterRoll) < 1e-9);
  assert.ok(later.shipX > later.boosterX + 4, "ahead " + later.shipX + " " + later.boosterX);
  assert.ok(Math.abs(later.boosterRoll) > Math.abs(at.boosterRoll) + 1);
  const onShip = flightPose(FLIGHT_LIFTOFF + 15000);
  assert.equal(flightClock(FLIGHT_LIFTOFF + 15000), "T+ 0:15");
  assert.equal(flightLine("light"), "Countdown.");
  assert.equal(flightLine("liftoff"), "Liftoff.");
  assert.equal(flightLine("climb"), "");
  assert.equal(flightLine("stage", FLIGHT_LIFTOFF + 15000), "Booster on the ship.");
  assert.equal(onShip.line, "Booster on the ship.");
  assert.equal(flightLine("stage", FLIGHT_STAGE + 2501), "Booster on the ship.");
  assert.equal(flightLine("stage", FLIGHT_STAGE + 6200), "Ship pulls away.");
  assert.equal(flightLine("stage", FLIGHT_STAGE + SEP_COMMS_MS), "");
  assert.equal(flightLine("orbit", FLIGHT_ORBIT), "");
  assert.equal(flightLine("orbit", FLIGHT_SECO), "");
  assert.equal(flightVoice(0), "launch");
  assert.equal(flightVoice(FLIGHT_CLIMB - 1), "launch");
  assert.equal(flightVoice(FLIGHT_CLIMB), "");
  assert.equal(flightVoice(FLIGHT_STAGE - 1), "");
  assert.equal(flightVoice(FLIGHT_STAGE), "separation");
  assert.equal(flightVoice(FLIGHT_STAGE + SEP_COMMS_MS - 1), "separation");
  assert.equal(flightVoice(FLIGHT_STAGE + SEP_COMMS_MS), "");
  assert.equal(flightVoice(FLIGHT_RELEASE), "");
  assert.ok(SEP_COMMS_MS < FLIGHT_ORBIT - FLIGHT_STAGE, "the call is shorter than the shot");
  assert.equal(flightLine("release", FLIGHT_RELEASE), "");
  assert.equal(flightLine("space", FLIGHT_SPACE), "");
  assert.equal(/KONI/.test(flightLine("orbit", FLIGHT_ORBIT)), false);
  assert.equal(/KONI/.test(flightLine("orbit", FLIGHT_SECO)), false);
  assert.equal(/KONI/.test(flightLine("release", FLIGHT_RELEASE)), false);
  assert.equal(/KONI/.test(flightLine("space", FLIGHT_SPACE)), false);
  assert.ok(Math.abs(onShip.shipRoll - onShip.boosterRoll) < 1e-9);
  const topX = onShip.boosterX - 11.2 * Math.sin(onShip.shipRoll);
  const topY = onShip.boosterY + 11.2 * Math.cos(onShip.shipRoll);
  assert.ok(Math.abs(onShip.shipX - topX) < 0.35, "on x " + onShip.shipX + " " + topX);
  assert.ok(Math.abs(onShip.shipY - topY) < 0.35, "on y " + onShip.shipY + " " + topY);
  const mateGap = Math.hypot(onShip.shipX - onShip.boosterX, onShip.shipY - onShip.boosterY);
  const leftGap = Math.hypot(later.shipX - later.boosterX, later.shipY - later.boosterY);
  assert.ok(Math.abs(mateGap - 11.2) < 0.2, "mated " + mateGap);
  assert.ok(leftGap > mateGap + 6, "left " + leftGap);
  const still = flightPose(FLIGHT_STAGE + 2500);
  assert.equal(still.boosterZ, 0);
  assert.equal(still.boosterYaw, 0);
  assert.ok(Math.abs(still.shipRoll - still.boosterRoll) < 1e-9);
  const pushed = flightPose(FLIGHT_STAGE + 6200);
  assert.ok(Math.abs(pushed.boosterRoll - pushed.shipRoll) < 1e-9, "axial before the flip");
  assert.ok(pushed.shipX > pushed.boosterX, "ship ahead " + pushed.shipX + " " + pushed.boosterX);
  const clear = flightPose(FLIGHT_STAGE + 7000);
  assert.equal(clear.boosterZ, 0);
  assert.equal(clear.boosterYaw, 0);
  assert.ok(Math.abs(clear.shipRoll - clear.boosterRoll) < 1e-9, "gap opens before the flip");
  assert.ok(clear.shipX > clear.boosterX + 2, "pulled clear " + clear.shipX + " " + clear.boosterX);
  const turning = flightPose(FLIGHT_STAGE + 8000);
  assert.equal(turning.boosterZ, 0);
  assert.equal(turning.boosterYaw, 0);
  assert.ok(Math.abs(turning.boosterRoll - turning.shipRoll) < 0.6, "turn just starting " + turning.boosterRoll);
  const flipped = flightPose(FLIGHT_STAGE + 12500);
  assert.ok(Math.abs(Math.abs(flipped.boosterRoll - flipped.shipRoll) - Math.PI) < 0.05, "half turn " + flipped.boosterRoll);
  assert.ok(flipped.plume > 0.5, "boostback " + flipped.plume);
  assert.equal(flipped.litJets, 31);
  const meco = flightPose(FLIGHT_STAGE + 4200);
  assert.ok(meco.plume > 0.12 && meco.plume < 0.28, "settling " + meco.plume);
  assert.equal(meco.litJets, 3);
  assert.equal(FLIGHT_COAST, 10000);
  assert.equal(FLIGHT_RELEASE - FLIGHT_SECO, FLIGHT_COAST);
  const cutoff = flightPose(FLIGHT_SECO);
  const floating = flightPose(FLIGHT_SECO + 5000);
  assert.equal(cutoff.carX, 0);
  assert.equal(floating.carX, 0);
  assert.ok(floating.shipPlume < 0.02, "coasting engines " + floating.shipPlume);
  assert.equal(floating.plume, 0);
  const floatDy = floating.shipY - cutoff.shipY;
  assert.ok(floatDy > 1 && floatDy < 8, "float " + floatDy);
  assert.ok(later.boosterZ > 2, "peel " + later.boosterZ);
  assert.ok(Math.abs(later.boosterYaw) > 0.2, "yaw " + later.boosterYaw);
  assert.ok(later.plume > 0.2, "boostback " + later.plume);
  const pair0 = padPair([PAD_LEAD, "random/r01.mp4", "1984/cinema/harvard.mp4"], 0);
  const pairHi = padPair([PAD_LEAD, "random/r01.mp4", "1984/cinema/harvard.mp4"], 0.99);
  assert.equal(PAD_LEFT, "1984/pad-left.mp4?v=3");
  assert.equal(PAD_RIGHT, "1984/before.mp4");
  assert.notEqual(PAD_LEFT, PAD_RIGHT);
  assert.equal(filmLaunchFill("left", 0, 0, PAD_LEFT_SECONDS, PAD_RIGHT_SECONDS), 0);
  const filmTotal = PAD_LEFT_SECONDS + PAD_RIGHT_SECONDS;
  assert.ok(Math.abs(filmLaunchFill("left", PAD_LEFT_SECONDS / 2, 0, PAD_LEFT_SECONDS, PAD_RIGHT_SECONDS) - (PAD_LEFT_SECONDS / 2) / filmTotal) < 1e-9);
  assert.ok(Math.abs(filmLaunchFill("right", 0, 0, PAD_LEFT_SECONDS, PAD_RIGHT_SECONDS) - PAD_LEFT_SECONDS / filmTotal) < 1e-9);
  assert.equal(filmLaunchFill("right", 0, PAD_RIGHT_SECONDS, PAD_LEFT_SECONDS, PAD_RIGHT_SECONDS), 1);
  assert.equal(pair0.left, PAD_LEAD);
  assert.equal(pair0.right, "random/r01.mp4");
  assert.equal(pairHi.left, PAD_LEAD);
  assert.equal(pairHi.right, "1984/cinema/harvard.mp4");
  assert.notEqual(pair0.left, pair0.right);
  const home = cruisePose(0, "abyss", FLIGHT_SPACE);
  const released = flightPose(FLIGHT_SPACE);
  assert.ok(Math.abs(home.carX - released.carX) < 1e-6, "start x " + home.carX);
  assert.ok(Math.abs(home.carY - released.carY) < 1e-6, "start y " + home.carY);
  assert.ok(Math.abs(home.carZ - released.carZ) < 1e-6, "start z " + home.carZ);
  assert.equal(home.carYaw, headingYaw(1, 0));
  assert.ok(Math.abs(home.carRoll) < 1e-9, "bank " + home.carRoll);
  const away = (p) => Math.hypot(p.carX - p.worldX, p.carY - p.worldY, p.carZ - p.worldZ);
  const early = cruisePose(8000, "abyss", FLIGHT_SPACE);
  const inside = cruisePose(20000, "abyss", FLIGHT_SPACE);
  const mid = cruisePose(40000, "abyss", FLIGHT_SPACE);
  const beyond = cruisePose(70000, "abyss", FLIGHT_SPACE);
  const far = cruisePose(80000, "abyss", FLIGHT_SPACE);
  assert.ok(home.pathS < 0.001, "start " + home.pathS);
  assert.ok(away(early) > HANG_RADIUS + 40, "left earth " + away(early));
  assert.ok(away(inside) > away(early) + 150, "still leaving " + away(inside));
  assert.ok(Math.abs(inside.pathS - inside.galaxyS) < inside.galaxyR, "in the milky way " + inside.pathS);
  assert.ok(beyond.pathS > beyond.galaxyS + beyond.galaxyR, "past the milky way " + beyond.pathS);
  const span = (p) => Math.hypot(p.carX - home.carX, p.carY - home.carY, p.carZ - home.carZ);
  assert.ok(span(far) > span(mid) + 50, "still going " + span(far));
  const wildEarly = cruisePose(1000, "abyss", FLIGHT_SPACE);
  const wild = cruisePose(8000, "abyss", FLIGHT_SPACE);
  assert.equal(wildEarly.guestOn, false);
  assert.equal(wild.guestOn, true);
  assert.equal(wild.dest, "abyss");
  assert.equal(wild.destName, "Go into the abyss");
  assert.ok(wildEarly.thrust > 0.5 && wildEarly.thrust < 1.4, "glow " + wildEarly.thrust);
  assert.ok(wild.thrust < 0.05, "coast " + wild.thrust);
  const gap = Math.hypot(wild.guestX - wild.carX, wild.guestY - wild.carY, wild.guestZ - wild.carZ);
  assert.ok(gap > 4 && gap < 30, "formation " + gap);
  const lead = (wild.guestX - wild.carX) * Math.cos(wild.theta) + (wild.guestZ - wild.carZ) * (-Math.sin(wild.theta));
  assert.ok(lead > 4, "guest leads " + lead);
  assert.ok(Math.abs(wild.carRoll) < 0.3 && Math.abs(wild.carRoll) > 0.2, "bank " + wild.carRoll);
  const step = cruisePose(7000, "abyss", FLIGHT_SPACE);
  const nose = Math.abs(wild.carYaw - headingYaw(wild.carX - step.carX, wild.carZ - step.carZ));
  assert.ok(nose < 0.08, "nose " + nose);
  assert.ok(away(wild) > HANG_RADIUS + 40, "not a hang orbit " + away(wild));
  assert.match(cruiseLine(0.1, "Go into the abyss"), /Milky Way/);
  assert.match(cruiseLine(0.1, "Go into the abyss"), /Leaving Earth/);
  assert.match(cruiseLine(0.1, "Go into the abyss"), /old roadster/);
  assert.match(cruiseLine(0.6, "Go into the abyss"), /abyss/);
  assert.match(cruiseLine(1, "Go into the abyss"), /Beyond the Milky Way/);
  assert.doesNotMatch(cruiseLine(0.1, "Go into the abyss"), /Gulf of America/);
  assert.match(spaceJoke(APPROACH_MS, "abyss").text, /Milky Way/);
  assert.match(spaceJoke(APPROACH_MS, "abyss").text, /old roadster/);
  const hop = cruisePose(0, "mars", FLIGHT_SPACE);
  assert.equal(hop.carYaw, headingYaw(1, 0));
  assert.equal(hop.carRoll, 0);
  assert.equal(hop.jokes.length, 0);
  const arrived = cruisePose(APPROACH_MS, "mars", FLIGHT_SPACE);
  assert.ok(arrived.carX > hop.carX + 20, "approach " + arrived.carX);
  assert.equal(arrived.carRoll, 0);
  assert.ok(Math.abs(Math.hypot(arrived.carX - arrived.worldX, arrived.carZ - arrived.worldZ) - arrived.orbitRadius) < 0.02);
  const banked = cruisePose(APPROACH_MS + 3000, "mars", FLIGHT_SPACE);
  assert.ok(Math.abs(banked.carRoll) > 0.2 && Math.abs(banked.carRoll) < 0.3, "bank " + banked.carRoll);
  assert.ok(cruisePose(APPROACH_MS + 400, "mars", FLIGHT_SPACE).thrust > 0.5);
  assert.ok(cruisePose(APPROACH_MS + 6000, "mars", FLIGHT_SPACE).thrust < 0.05);
  const back = cruisePose(APPROACH_MS + orbitPeriod("mars"), "mars", FLIGHT_SPACE);
  assert.ok(Math.hypot(back.carX - arrived.carX, back.carZ - arrived.carZ) < 0.05, "lap " + back.carX);
  const earthOrbit = flightCamera(FLIGHT_SPACE);
  const earthOut = outwardness(earthOrbit, space, { x: 0, y: earthCenter(), z: 0 });
  assert.ok(earthOut > 0.7 && earthOut < 0.95, "earth limb " + earthOut);
  for (const sku of ["moon", "mars", "jupiter", "saturn"]) {
    for (const ms of [APPROACH_MS, APPROACH_MS + orbitPeriod(sku) / 4, APPROACH_MS + orbitPeriod(sku) / 2]) {
      const pose = cruisePose(ms, sku, FLIGHT_SPACE);
      const radial = Math.hypot(pose.carX - pose.worldX, pose.carZ - pose.worldZ);
      assert.ok(Math.abs(radial - pose.orbitRadius) < 0.02, sku + " r " + radial);
      assert.ok(pose.orbitRadius > orbitRadius(sku) - 0.001);
      const hang = Math.hypot(pose.carX - pose.worldX, pose.carY - pose.worldY, pose.carZ - pose.worldZ);
      assert.ok(hang > WORLD_RADIUS[sku] + 20, sku + " clearance " + hang);
      assert.ok(Math.abs(pose.carY - cruisePose(APPROACH_MS, sku, FLIGHT_SPACE).carY) < 0.05, sku + " altitude");
      const shot = limbShot(pose.carX, pose.carY, pose.carZ, 11, 0, { x: pose.worldX, y: pose.worldY, z: pose.worldZ });
      const away = Math.hypot(shot.x - pose.carX, shot.y - pose.carY, shot.z - pose.carZ);
      assert.ok(Math.abs(away - 11) < 0.02, sku + " camera " + away);
      assert.equal(shot.lx, pose.carX);
      assert.equal(shot.ly, pose.carY);
      const lean = outwardness(shot, pose, { x: pose.worldX, y: pose.worldY, z: pose.worldZ });
      assert.ok(Math.abs(lean - earthOut) < 0.02, sku + " limb " + lean + " earth " + earthOut);
    }
  }
  const quarter = cruisePose(APPROACH_MS + orbitPeriod("mars") / 4, "mars", FLIGHT_SPACE);
  assert.ok(Math.abs(quarter.carZ - arrived.carZ) > 4, "sideways " + quarter.carZ);
  const outside = cruiseWatch(arrived, 0, Math.PI / 2);
  assert.equal(outside.lx, arrived.carX);
  assert.ok(outside.z > arrived.carZ);
  const camR = Math.hypot(outside.x - arrived.worldX, outside.z - arrived.worldZ);
  const carR = Math.hypot(arrived.carX - arrived.worldX, arrived.carZ - arrived.worldZ);
  assert.ok(camR > carR + 3, "camera " + camR + " car " + carR);
  const beforeJoke = spaceJoke(APPROACH_MS - 1, "moon");
  const first = spaceJoke(APPROACH_MS, "moon");
  const next = spaceJoke(APPROACH_MS + JOKE_MS, "moon");
  assert.equal(beforeJoke.index, -1);
  assert.equal(beforeJoke.text, "");
  assert.equal(first.index, 0);
  assert.equal(next.index, 1);
  assert.match(first.text, /Moon/);
  assert.notEqual(first.text, next.text);
  const heldJoke = cruisePose(APPROACH_MS + 2000, "moon", FLIGHT_SPACE);
  assert.equal(heldJoke.jokes.length, 1);
  assert.equal(heldJoke.jokes[0].fade, 1);
  const jokeNear = Math.hypot(heldJoke.jokes[0].x - heldJoke.carX, heldJoke.jokes[0].z - heldJoke.carZ);
  assert.ok(jokeNear < 2, "joke stays " + jokeNear);
  assert.equal(cruisePose(APPROACH_MS + JOKE_MS, "moon", FLIGHT_SPACE).jokes[0].index, 1);
  const watch = flightWatch(hop, 0, Math.PI / 2, 9);
  assert.equal(watch.lx, hop.carX);
  assert.equal(watch.ly, hop.carY);
  assert.ok(Math.hypot(watch.x - hop.carX, watch.z - hop.carZ) > 4);
  assert.ok(earthCenter(high) < high.shipY);
  const lift = flightCamera(FLIGHT_LIFTOFF);
  assert.ok(Math.hypot(lift.x, lift.z) > 8);
  assert.ok(lift.z > 20);
  assert.ok(lift.ly > lift.y);
  const cam = flightCamera(FLIGHT_SPACE);
  const dist = Math.hypot(cam.x - space.carX, cam.y - space.carY, cam.z - space.carZ);
  assert.ok(dist > 4 && dist < 16);
  assert.equal(cam.lx, space.carX);
  assert.equal(cam.ly, space.carY);
  assert.equal(cam.lz, space.carZ);
  assert.ok(cam.y > space.carY, "deploy looks down");
  assert.ok(space.carY < space.shipY - 4, "car left toward Earth");
  const gapAt = FLIGHT_STAGE + 10000;
  const sepPose = flightPose(gapAt);
  const sep = flightCamera(gapAt);
  assert.equal(flightBeat(gapAt), "stage");
  assert.ok(sep.z > sepPose.boosterZ + 8, "camera clears the booster");
  assert.ok(sep.lx < sepPose.shipX && sep.lx > sepPose.boosterX, "looks at the gap");
  const plume = new THREE.Vector3(0, 1, 0).applyAxisAngle(new THREE.Vector3(1, 0, 0), FLIGHT_PLUME_PITCH);
  assert.ok(plume.y < -0.99);
  const leadOf = (p) => (p.guestX - p.carX) * Math.cos(p.theta) + (p.guestZ - p.carZ) * (-Math.sin(p.theta));
  const laterLead = cruisePose(8000 + 5500, "abyss", FLIGHT_SPACE);
  assert.ok(Math.abs(leadOf(laterLead) - leadOf(wild)) > 2, "the lead changes " + leadOf(laterLead));
  const pair = abyssWatch(wild, 0, Math.PI / 2);
  const offLook = (cam, x, y, z) => {
    const toL = [cam.lx - cam.x, cam.ly - cam.y, cam.lz - cam.z];
    const toP = [x - cam.x, y - cam.y, z - cam.z];
    const nl = Math.hypot(...toL);
    const np = Math.hypot(...toP);
    const dot = (toL[0] * toP[0] + toL[1] * toP[1] + toL[2] * toP[2]) / (nl * np);
    return Math.acos(Math.min(1, Math.max(-1, dot))) * 180 / Math.PI;
  };
  assert.ok(offLook(pair, wild.carX, wild.carY, wild.carZ) < 22, "player in the race window");
  assert.ok(offLook(pair, wild.guestX, wild.guestY, wild.guestZ) < 22, "old roadster in the race window");
  const disk = (cam, ex, ey, ez, radius) => {
    const toL = [cam.lx - cam.x, cam.ly - cam.y, cam.lz - cam.z];
    const toE = [ex - cam.x, ey - cam.y, ez - cam.z];
    const nl = Math.hypot(...toL);
    const ne = Math.hypot(...toE);
    const dot = (toL[0] * toE[0] + toL[1] * toE[1] + toL[2] * toE[2]) / (nl * ne);
    const beta = Math.acos(Math.min(1, Math.max(-1, dot)));
    const alpha = Math.asin(Math.min(1, radius / ne));
    return (alpha - beta) * 180 / Math.PI;
  };
  const lookDir = [pair.lx - pair.x, pair.ly - pair.y, pair.lz - pair.z];
  const earthDir = [wild.worldX - pair.x, wild.worldY - pair.y, wild.worldZ - pair.z];
  const abyssLookLen = Math.hypot(...lookDir);
  const abyssEarthLen = Math.hypot(...earthDir);
  const intoSpace = (lookDir[0] * earthDir[0] + lookDir[1] * earthDir[1] + lookDir[2] * earthDir[2]) / (abyssLookLen * abyssEarthLen);
  assert.ok(intoSpace < 0.2, "the window looks onward, Earth is behind " + intoSpace);
  for (const ms of [FLIGHT_ORBIT, FLIGHT_SECO, FLIGHT_RELEASE, FLIGHT_SPACE]) {
    const shot = flightCamera(ms);
    const limb = disk(shot, 0, earthCenter(), 0, EARTH_RADIUS);
    assert.ok(limb > 12 && limb < 26, ms + " limb " + limb);
  }
  assert.equal(flightFog(flightPose(FLIGHT_ORBIT)).near, 400);
  assert.equal(flightFog(flightPose(FLIGHT_RELEASE)).near, 400);
  assert.equal(flightFog(flightPose(FLIGHT_SPACE)).near, 400);
  assert.equal(flightFog(cruisePose(9000, "abyss", FLIGHT_SPACE)).near, 400);
  assert.equal(flightFog(flightPose(FLIGHT_STAGE)).near, 90);
  assert.equal(flightFog(flightPose(0)).near, 40);
  assert.equal(raceWatch(wild, 0).ly, (wild.carY + wild.guestY) / 2);
  for (const pose of [
    flightPose(FLIGHT_ORBIT),
    flightPose(FLIGHT_RELEASE),
    flightPose(FLIGHT_SPACE),
    cruisePose(9000, "abyss", FLIGHT_SPACE),
    cruisePose(9000, "moon", FLIGHT_SPACE),
  ]) {
    const sky = spaceBackdrop(pose);
    assert.equal(sky.stars, true, pose.beat + " stars");
    assert.equal(sky.film, false, pose.beat + " film");
  }
  const climbing = spaceBackdrop(flightPose(FLIGHT_CLIMB));
  assert.equal(climbing.film, false);
  assert.equal(spaceBackdrop(flightPose(0)).stars, false);
  const upperClimb = spaceBackdrop({ beat: "climb", sky: 0.8 });
  assert.equal(upperClimb.film, false);
  assert.equal(upperClimb.stars, true);
  const climbShot = flightCamera(FLIGHT_LIFTOFF + 12000);
  const climbLimb = disk(climbShot, 0, earthCenter(), 0, EARTH_RADIUS);
  const climbPose = flightPose(FLIGHT_LIFTOFF + 12000);
  const toLook = [climbShot.lx - climbShot.x, climbShot.ly - climbShot.y, climbShot.lz - climbShot.z];
  const toShip = [climbPose.shipX - climbShot.x, climbPose.shipY - climbShot.y, -climbShot.z];
  const lookLen = Math.hypot(...toLook);
  const shipLen = Math.hypot(...toShip);
  const shipDot = (toLook[0] * toShip[0] + toLook[1] * toShip[1] + toLook[2] * toShip[2]) / (lookLen * shipLen);
  const shipDeg = Math.acos(Math.min(1, Math.max(-1, shipDot))) * 180 / Math.PI;
  assert.ok(climbLimb > 0 && climbLimb < 12, "climb limb " + climbLimb);
  assert.ok(climbShot.ly < climbPose.shipY, "climb looks below the stack");
  assert.ok(shipDeg > 8 && shipDeg < 29, "stack stays in the upper window " + shipDeg);
  assert.equal(spaceSkyMode(flightPose(34000)), "stars");
  assert.equal(spaceSkyMode(flightPose(0)), "off");
});

test("after ejection the roadster names the Gulf, then the IRGC, and keeps both going", () => {
  const gulfAt = FLIGHT_SPACE + EARTH_JOKE_DELAY;
  const iranAt = gulfAt + JOKE_MS;
  const againAt = iranAt + JOKE_MS;
  const laterAt = gulfAt + JOKE_MS * 20;
  assert.equal(earthJoke(FLIGHT_SPACE).index, -1);
  assert.equal(earthJoke(FLIGHT_SPACE).text, "");
  assert.equal(earthJoke(gulfAt - 1).text, "");
  assert.equal(earthJoke(gulfAt).index, 0);
  assert.match(earthJoke(gulfAt).text, /Gulf of America/);
  assert.match(earthJoke(gulfAt).text, /outer space/);
  assert.equal(earthJoke(iranAt).index, 1);
  assert.match(earthJoke(iranAt).text, /Islamic Revolutionary Guard Corps \(IRGC\)/);
  assert.match(earthJoke(iranAt).text, /Shia clerics/);
  assert.match(earthJoke(iranAt).text, /civilians/);
  assert.match(earthJoke(iranAt).text, /silence/);
  assert.equal(earthJoke(againAt).index, 2);
  assert.match(earthJoke(againAt).text, /Gulf of America/);
  assert.equal(earthJoke(againAt + JOKE_MS).index, 3);
  assert.match(earthJoke(againAt + JOKE_MS).text, /IRGC/);
  assert.equal(earthJoke(laterAt).index, 20);
  assert.match(earthJoke(laterAt).text, /Gulf of America/);
  assert.match(earthJoke(laterAt + JOKE_MS).text, /IRGC/);
  assert.equal(flightLine("space", gulfAt), "");
  assert.equal(flightPose(FLIGHT_SPACE).jokes.length, 0);
  assert.equal(flightPose(FLIGHT_RELEASE).jokes.length, 0);
  const gulf = flightPose(gulfAt);
  assert.equal(gulf.jokes.length, 1);
  assert.equal(gulf.jokes[0].index, 0);
  assert.equal(gulf.jokes[0].fade, 1);
  assert.equal(gulf.jokes[0].y, gulf.carY + 1.45);
  assert.match(gulf.jokes[0].text, /Gulf of America/);
  const iran = flightPose(iranAt);
  assert.equal(iran.jokes.length, 1);
  assert.equal(iran.jokes[0].index, 1);
  assert.match(iran.jokes[0].text, /IRGC/);
  const again = flightPose(againAt);
  assert.equal(again.jokes.length, 1);
  assert.equal(again.jokes[0].index, 2);
  assert.match(again.jokes[0].text, /Gulf of America/);
  const later = flightPose(laterAt + JOKE_MS);
  assert.equal(later.jokes.length, 1);
  assert.match(later.jokes[0].text, /IRGC/);
  assert.doesNotMatch(cruiseLine(0.1, "Go into the abyss"), /Gulf of America/);
  assert.doesNotMatch(cruiseLine(0.1, "Go into the abyss"), /IRGC/);
  assert.doesNotMatch(spaceJoke(APPROACH_MS, "abyss").text, /Gulf of America/);
  assert.doesNotMatch(spaceJoke(APPROACH_MS, "abyss").text, /IRGC/);
  const rows = jokeRows(earthJoke(iranAt).text, (value) => ({ width: value.length * 12 }), 672);
  assert.ok(rows.length >= 2 && rows.length <= 4, rows.join(" | "));
  assert.equal(rows.join(" "), earthJoke(iranAt).text);
  assert.equal(jokeRows(earthJoke(gulfAt).text, (value) => ({ width: value.length * 12 }), 672).length, 1);
  assert.equal(jokeRows(earthJoke(iranAt).text, () => ({}), 672).length, 1);
});

test("one bench strolls the square and the garden, slower than a walk", () => {
  const map = world();
  const home = benchWalk(0);
  assert.equal(Math.round(home.x), 20);
  assert.equal(Math.round(home.y), 20);
  const early = benchWalk(WALK_MS);
  assert.ok(Math.hypot(early.x - home.x, early.y - home.y) < 0.2, "slower than a walk");
  let moved = false;
  let jokeChanged = false;
  let sawGarden = false;
  const seen = new Set();
  for (let ms = 0; ms <= 240000; ms += 200) {
    const pose = benchWalk(ms);
    const x = Math.round(pose.x);
    const y = Math.round(pose.y);
    const tile = map.grid[y][x];
    assert.ok(tile === "c" || tile === "f", x + "," + y + " " + tile);
    assert.ok(x >= 13 && x <= 27 && y >= 11 && y <= 21, x + "," + y);
    seen.add(x + "," + y);
    if (Math.hypot(pose.x - home.x, pose.y - home.y) > 8) moved = true;
    if (pose.joke !== home.joke) jokeChanged = true;
    if (x === 13 && y === 16) sawGarden = true;
    assert.ok(BENCH_JOKES.includes(pose.joke));
    assert.match(pose.joke, /lunatic left|massacre|climate|argument|encampment|syllabus|donor|power/);
  }
  assert.ok(moved, "crossed the square");
  assert.ok(jokeChanged, "new line");
  assert.ok(sawGarden, "garden bed");
  assert.ok(seen.has("15,12") && seen.has("26,12") && seen.has("26,20") && seen.has("15,20"));
  for (const line of BENCH_JOKES) {
    assert.ok(line.length > 50);
    const rows = jokeRows(line, (value) => ({ width: value.length * 12 }), 672);
    assert.equal(rows.join(" "), line);
    for (const row of rows) assert.ok(row.length * 12 <= 672);
  }
});

test("the bench line stays on the square and off the cinema", () => {
  const outdoor = benchLinePose(false, 148, 16 / 9);
  assert.equal(outdoor.parent, "bench");
  assert.ok(outdoor.y > 2.2, "above heads and the fountain");
  assert.equal(outdoor.z, 0);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial());
  assert.equal(sprite.material.fog, true);
  dressBenchLine(sprite);
  assert.equal(sprite.material.depthTest, false);
  assert.equal(sprite.material.depthWrite, false);
  assert.equal(sprite.material.fog, false);
  assert.ok(sprite.renderOrder > 12);
  for (const aspect of [9 / 16, 1, 16 / 9]) {
    assert.equal(benchLinePose(true, 148, aspect), null);
  }
});

test("the earth holds through the air, then turns one ISS orbit", () => {
  const exit = stratosphereExitMs();
  assert.ok(exit > FLIGHT_LIFTOFF && exit < FLIGHT_STAGE, "exit " + exit);
  assert.ok(Math.abs(flightPose(exit).stackY - stratopauseAlt()) < 0.02, "stratopause " + flightPose(exit).stackY);
  assert.ok(Math.abs(earthTurn(exit) - earthTurn(0)) < 1e-9, "held through the air");
  assert.ok(Math.abs(earthTurn(FLIGHT_LIFTOFF) - earthTurn(0)) < 1e-9, "held on the pad");
  const lap = earthTurn(exit + EARTH_TURN_MS) - earthTurn(exit);
  assert.ok(Math.abs(lap - Math.PI * 2) < 1e-6, "full turn " + lap);
  const later = earthTurn(exit + EARTH_TURN_MS + 250) - earthTurn(exit + 250);
  assert.ok(Math.abs(later - Math.PI * 2) < 1e-6, "closed " + later);
  assert.ok(EARTH_TURN_MS > 90 * 60 * 1000 && EARTH_TURN_MS < 100 * 60 * 1000, "ISS orbit " + EARTH_TURN_MS);
  const step = earthTurn(exit + 1000) - earthTurn(exit);
  assert.ok(step > 0 && step < (1000 / 10042) * Math.PI * 2 * 0.5, "slower step " + step);
  const q0 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, earthTurn(exit), 0));
  const q1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, earthTurn(exit + 60000), 0));
  const p0 = new THREE.Vector3(0, 0, 1).applyQuaternion(q0);
  const p1 = new THREE.Vector3(0, 0, 1).applyQuaternion(q1);
  const east = new THREE.Vector3(1, 0, 0).applyQuaternion(q0);
  assert.ok(p1.clone().sub(p0).dot(east) > 0, "west to east");
  const pose = flightPose(FLIGHT_LIFTOFF + 12000);
  const cam = flightCamera(pose.ms);
  const frame = earthFilmFrame(pose, cam);
  const limb = Math.hypot(frame.hx, frame.hy - earthCenter(), frame.hz);
  assert.ok(Math.abs(limb - EARTH_RADIUS) < 1e-4, "horizon on the sphere " + limb);
  assert.ok(Math.abs(frame.width * 16 - frame.height * 9) < 0.02, "portrait");
  assert.ok(frame.uy > 0.5, "plate up " + frame.uy);
  const toCam = new THREE.Vector3(cam.x - frame.x, cam.y - frame.y, cam.z - frame.z).normalize();
  const facing = new THREE.Vector3(frame.fx, frame.fy, frame.fz);
  assert.ok(toCam.dot(facing) > 0.9, "faces the camera " + toCam.dot(facing));
  const plate = new THREE.Object3D();
  aimUpright(plate, frame.fx, frame.fy, frame.fz);
  const up = new THREE.Vector3(0, 1, 0).applyQuaternion(plate.quaternion);
  assert.ok(up.dot(new THREE.Vector3(frame.ux, frame.uy, frame.uz)) > 0.9, "up " + up.y);
  assert.equal(spaceBackdrop(pose).film, false);
  const ctx = new Proxy({}, {
    get(_target, key) {
      if (key === "canvas") return { width: 128, height: 128 };
      if (key === "createLinearGradient" || key === "createRadialGradient") return () => ({ addColorStop() {} });
      return () => {};
    },
    set() {
      return true;
    },
  });
  const previous = globalThis.document;
  globalThis.document = {
    createElement() {
      return { width: 128, height: 128, getContext: () => ctx };
    },
  };
  let flight;
  try {
    flight = buildFlight();
  } finally {
    globalThis.document = previous;
  }
  const onEarth = (node) => {
    flight.root.updateMatrixWorld(true);
    return node.getWorldPosition(new THREE.Vector3()).applyMatrix4(flight.earth.matrixWorld.clone().invert());
  };
  placeFlight(flight, flightPose(0));
  flight.root.updateMatrixWorld(true);
  const padWorld0 = flight.pad.getWorldPosition(new THREE.Vector3());
  const padHome = onEarth(flight.pad);
  const column = flight.tower.getObjectByName("launch-tower");
  const columnHome = onEarth(column);
  const yawHome = flight.earth.rotation.y;
  assert.equal(flight.pad.parent, flight.ground);
  assert.equal(flight.mount.parent, flight.ground);
  assert.equal(flight.tower.parent, flight.ground);
  assert.equal(flight.booster.parent, flight.root);
  assert.equal(flight.ship.parent, flight.root);
  assert.ok(flight.ground.position.length() < 1e-4, "pad face stays built");
  const air = flightPose(FLIGHT_LIFTOFF + 4000);
  assert.ok(air.stackY > 5 && air.stackY < stratopauseAlt(), "still in the air " + air.stackY);
  placeFlight(flight, air);
  flight.root.updateMatrixWorld(true);
  assert.ok(flight.pad.getWorldPosition(new THREE.Vector3()).distanceTo(padWorld0) < 1e-3, "pad stays put in the air");
  assert.ok(Math.abs(flight.earth.rotation.y - yawHome) < 1e-9, "earth waits");
  const lateMs = exit + 60000;
  placeFlight(flight, flightPose(lateMs));
  assert.ok(onEarth(flight.pad).distanceTo(padHome) < 1e-3, "base stays on its patch");
  assert.ok(onEarth(column).distanceTo(columnHome) < 1e-3, "tower stays on its patch");
  assert.ok(flight.earth.rotation.y - yawHome > 0.05, "orbit yaw " + (flight.earth.rotation.y - yawHome));
  flight.root.updateMatrixWorld(true);
  const padLateWorld = flight.pad.getWorldPosition(new THREE.Vector3());
  const boostWorld = flight.booster.getWorldPosition(new THREE.Vector3());
  const shipWorld = flight.ship.getWorldPosition(new THREE.Vector3());
  assert.ok(boostWorld.distanceTo(padLateWorld) > 15, "rocket leaves the base " + boostWorld.distanceTo(padLateWorld));
  assert.ok(shipWorld.distanceTo(padLateWorld) > 15, "ship leaves the base " + shipWorld.distanceTo(padLateWorld));
  assert.ok(Math.abs(boostWorld.x - flightPose(lateMs).boosterX) < 2, "rocket keeps the flight path");
  placeFlight(flight, pose);
  assert.ok(Math.abs(flight.earth.rotation.y - earthTurn(pose.ms)) < 1e-6, "yaw " + flight.earth.rotation.y);
  assert.equal(flight.earthFilm.visible, false);
  flight.earthFilm.userData.still = true;
  placeFlight(flight, pose);
  assert.equal(flight.earthFilm.visible, false, "a still photo does not cover the turning sphere");
  flight.earthVideo = {
    readyState: 2,
    duration: 10,
    currentTime: 0,
    paused: true,
    playbackRate: 1,
    play() { this.paused = false; },
  };
  flight.earthFilm.userData.videoMap = { needsUpdate: false };
  placeFlight(flight, pose);
  assert.equal(flight.earthFilm.visible, false, "the limb plate stays down on launch");
  const separated = flightPose(FLIGHT_STAGE + 8000);
  assert.equal(separated.beat, "stage");
  placeFlight(flight, separated);
  assert.equal(flight.earthFilm.visible, false, "the limb plate stays down on separation");
  assert.equal(flight.earthClouds.visible, false);
  placeFlight(flight, cruisePose(0, "mars", FLIGHT_SPACE));
  assert.equal(flight.earth.visible, false);
  assert.equal(flight.earthFilm.visible, false);
  assert.ok(EARTH_LIMB_V > 0.5 && EARTH_LIMB_V < 0.75);
});

test("the saturn film sits behind the car on the cruise radial", () => {
  const pose = cruisePose(APPROACH_MS, "saturn", FLIGHT_SPACE);
  const frame = saturnFilmFrame(pose);
  const ox = pose.carX - pose.worldX;
  const oz = pose.carZ - pose.worldZ;
  const rho = Math.hypot(ox, oz);
  const plate = Math.hypot(frame.x - pose.worldX, frame.z - pose.worldZ);
  assert.ok(plate < rho - 20, plate + " " + rho);
  assert.ok(Math.abs(frame.y - pose.carY) < 1e-6);
  assert.ok((ox * frame.fx + oz * frame.fz) / rho > 0.99);
  assert.equal(frame.fy, 0);
  assert.ok(SATURN_WATCH > 14);
  const watch = cruiseWatch(pose, 0, Math.PI / 2, SATURN_WATCH);
  const aimed = saturnFilmFrame(pose, watch);
  const gap = Math.hypot(watch.x - aimed.x, watch.y - aimed.y, watch.z - aimed.z);
  const toward = (watch.x - aimed.x) * aimed.fx + (watch.y - aimed.y) * aimed.fy + (watch.z - aimed.z) * aimed.fz;
  assert.ok(toward / gap > 0.99, toward / gap);
  const quarter = cruisePose(APPROACH_MS + orbitPeriod("saturn") / 4, "saturn", FLIGHT_SPACE);
  const turned = saturnFilmFrame(quarter);
  assert.ok(turned.fx > 0.99, turned.fx);
  assert.ok(Math.abs(turned.fz) < 0.02);
  assert.equal(spaceBackdrop(pose).film, false);
});

test("the roadster leaves the ship nose-first on +X", () => {
  const ctx = new Proxy({}, {
    get(_target, key) {
      if (key === "canvas") return { width: 128, height: 128 };
      if (key === "createLinearGradient" || key === "createRadialGradient") return () => ({ addColorStop() {} });
      return () => {};
    },
    set() {
      return true;
    },
  });
  const previous = globalThis.document;
  globalThis.document = {
    createElement() {
      return { width: 128, height: 128, getContext: () => ctx };
    },
  };
  let flight;
  try {
    flight = buildFlight();
  } finally {
    globalThis.document = previous;
  }
  assert.equal(flight.engines, 33);
  let bells = 0;
  flight.booster.traverse((node) => {
    if (node.name === "raptor") bells += 1;
  });
  assert.equal(bells, 33);
  let jets = 0;
  flight.booster.traverse((node) => {
    if (node.name === "bell-jet") jets += 1;
  });
  assert.equal(jets, 33);
  assert.equal(flight.shipJets.length, 3);
  flight.plume.geometry.computeBoundingBox();
  const box = flight.plume.geometry.boundingBox;
  assert.ok(box.max.y <= 0.02, "plume tip " + box.max.y);
  assert.ok(box.min.y < -0.8, "plume down " + box.min.y);
  const plumePos = flight.plume.geometry.attributes.position;
  let wide = 0;
  for (let i = 0; i < plumePos.count; i++) {
    if (plumePos.getY(i) < box.min.y + 0.15) wide = Math.max(wide, Math.hypot(plumePos.getX(i), plumePos.getZ(i)));
  }
  assert.ok(wide > 1, "downstream " + wide);
  assert.ok(Math.abs(flight.plume.rotation.x) < 1e-6);
  const matedPose = flightPose(FLIGHT_LIFTOFF + 15000);
  placeFlight(flight, matedPose);
  assert.ok(Math.abs(flight.booster.position.x - matedPose.boosterX) < 1e-6);
  assert.ok(Math.abs(flight.booster.position.y - matedPose.boosterY) < 1e-6);
  assert.ok(Math.abs(flight.ship.rotation.z - flight.booster.rotation.z) < 1e-6);
  const expectX = matedPose.boosterX - 11.2 * Math.sin(flight.booster.rotation.z);
  const expectY = matedPose.boosterY + 11.2 * Math.cos(flight.booster.rotation.z);
  assert.ok(Math.abs(flight.ship.position.x - expectX) < 0.35, "mesh x " + flight.ship.position.x);
  assert.ok(Math.abs(flight.ship.position.y - expectY) < 0.35, "mesh y " + flight.ship.position.y);
  assert.equal(flight.hullLine.visible, true);
  assert.equal(flight.hullLine.userData.label, "Booster on the ship.");
  placeFlight(flight, flightPose(FLIGHT_STAGE + SEP_COMMS_MS));
  assert.equal(flight.hullLine.visible, false);
  placeFlight(flight, flightPose(FLIGHT_LIFTOFF));
  assert.ok(flight.plume.scale.y > 12, "column " + flight.plume.scale.y);
  assert.equal(flight.plume.visible, true);
  assert.equal(flight.jets.length, 33);
  assert.equal(flight.jets.filter((jet) => jet.visible).length, 33);
  assert.ok(flight.splash.visible);
  placeFlight(flight, flightPose(FLIGHT_LIFTOFF + 12000));
  assert.equal(flight.earthClouds.visible, true);
  placeFlight(flight, flightPose(FLIGHT_STAGE + 4200));
  assert.equal(flight.earthClouds.visible, false);
  assert.equal(flight.jets.filter((jet) => jet.visible).length, 3);
  assert.equal(flight.plumeSkirt.visible, false);
  placeFlight(flight, flightPose(FLIGHT_LIFTOFF + 15000));
  const matedBell = new THREE.Vector3(0, -1, 0).applyQuaternion(flight.booster.getWorldQuaternion(new THREE.Quaternion()));
  assert.ok(matedBell.y < -0.5, "bells down " + matedBell.y);
  assert.ok(matedBell.x < 0, "bells aft " + matedBell.x);
  placeFlight(flight, flightPose(FLIGHT_SPACE));
  assert.equal(flight.ship.position.x, 0);
  assert.ok(flight.car.position.x > 6);
  const hot = flightPose(FLIGHT_ORBIT - 400);
  placeFlight(flight, hot);
  const stageLimb = flight.earth.position.y + EARTH_RADIUS;
  assert.equal(flight.earth.visible, true);
  assert.equal(flight.earthClouds.visible, false);
  assert.equal(spaceSkyMode(hot), "stars");
  assert.equal(flight.stars.visible, true);
  assert.ok(Math.abs(stageLimb - EARTH_SURFACE) < 1e-6, "stage limb " + stageLimb);
  assert.ok(stageLimb < Math.min(hot.shipY, hot.boosterY) - 10, "stage limb " + stageLimb);
  assert.ok(flight.ship.position.x > flight.booster.position.x + 4);
  assert.ok(Math.abs(flight.booster.rotation.z) > 1);
  assert.ok(flight.booster.position.z > 2, "mesh peel " + flight.booster.position.z);
  assert.ok(Math.abs(flight.booster.rotation.y) > 0.2);
  assert.equal(flight.jets.filter((jet) => jet.visible).length, 31);
  const boostBell = new THREE.Vector3(0, -1, 0).applyQuaternion(flight.booster.getWorldQuaternion(new THREE.Quaternion()));
  assert.ok(boostBell.x > 0.25, "bells up-range x " + boostBell.x);
  assert.ok(boostBell.y > 0.5, "bells up-range y " + boostBell.y);
  assert.equal(flight.shipPlume.visible, true);
  assert.ok(flight.shipPlume.scale.y > 4, "ship column " + flight.shipPlume.scale.y);
  assert.equal(flight.shipJets.length, 3);
  const fin = flight.booster.getObjectByName("grid-fin");
  assert.ok(fin && Math.abs(fin.rotation.x) > 0.05, "fin " + (fin && fin.rotation.x));
  placeFlight(flight, flightPose(FLIGHT_SPACE));
  const deployLimb = flight.earth.position.y + EARTH_RADIUS;
  const parked = flightPose(FLIGHT_SPACE);
  assert.ok(Math.abs(flight.earth.position.x) < 1e-6 && Math.abs(flight.earth.position.z) < 1e-6);
  assert.ok(parked.carY - deployLimb > 40, "deploy limb " + (parked.carY - deployLimb));
  flight.root.updateMatrixWorld(true);
  const hood = flight.car.getObjectByName("hood");
  const hoodAt = new THREE.Vector3();
  const mid = new THREE.Vector3();
  hood.getWorldPosition(hoodAt);
  flight.car.getWorldPosition(mid);
  const cue = hoodAt.sub(mid).setY(0).normalize();
  assert.ok(cue.dot(new THREE.Vector3(1, 0, 0)) > 0.9, "hood " + cue.x + "," + cue.z);
  placeFlight(flight, cruisePose(0, "mars", FLIGHT_SPACE));
  flight.root.updateMatrixWorld(true);
  const hopHood = new THREE.Vector3();
  const hopMid = new THREE.Vector3();
  hood.getWorldPosition(hopHood);
  flight.car.getWorldPosition(hopMid);
  const hopCue = hopHood.sub(hopMid).setY(0).normalize();
  assert.ok(hopCue.dot(new THREE.Vector3(1, 0, 0)) > 0.9, "cruise hood " + hopCue.x + "," + hopCue.z);
  placeFlight(flight, cruisePose(APPROACH_MS + 3000, "mars", FLIGHT_SPACE));
  assert.ok(Math.abs(flight.car.rotation.z) > 0.2 && Math.abs(flight.car.rotation.z) < 0.3);
  assert.equal(flight.worlds.mars.visible, true);
  assert.equal(flight.earthClouds.visible, false);
  assert.equal(flight.stars.visible, true);
  assert.equal(flight.earth.visible, false);
  assert.equal(flight.worlds.moon.visible, false);
  assert.equal(flight.ship.visible, false);
  const around = cruisePose(APPROACH_MS + orbitPeriod("mars") / 4, "mars", FLIGHT_SPACE);
  const ahead = cruisePose(APPROACH_MS + orbitPeriod("mars") / 4 + 200, "mars", FLIGHT_SPACE);
  const travelX = ahead.carX - around.carX;
  const travelZ = ahead.carZ - around.carZ;
  const travelLen = Math.hypot(travelX, travelZ);
  placeFlight(flight, around);
  flight.root.updateMatrixWorld(true);
  const turnHood = new THREE.Vector3();
  const turnMid = new THREE.Vector3();
  hood.getWorldPosition(turnHood);
  flight.car.getWorldPosition(turnMid);
  const turnCue = turnHood.sub(turnMid).setY(0).normalize();
  const along = (turnCue.x * travelX + turnCue.z * travelZ) / travelLen;
  assert.ok(along > 0.9, "orbit hood " + along);
  assert.equal(flight.worlds.mars.position.x, around.worldX);
  assert.equal(flight.worlds.mars.position.y, around.worldY);
  assert.equal(flight.worlds.mars.position.z, around.worldZ);
  const marsVisual = flight.worlds.mars.scale.x * flight.worlds.mars.geometry.parameters.radius;
  const marsHang = Math.hypot(around.orbitRadius, around.carY - around.worldY);
  assert.ok(marsHang > marsVisual + 20, "mars clearance " + marsHang);
  const held = flight.worlds.mars.position.x;
  const half = cruisePose(APPROACH_MS + orbitPeriod("mars") / 2, "mars", FLIGHT_SPACE);
  placeFlight(flight, half);
  assert.equal(flight.worlds.mars.position.x, held);
  assert.equal(flight.worlds.mars.position.z, half.worldZ);
  assert.ok(Math.hypot(flight.car.position.x - half.worldX, flight.car.position.z - half.worldZ) > 4);
  const saturnPose = cruisePose(APPROACH_MS + orbitPeriod("saturn") / 4, "saturn", FLIGHT_SPACE);
  placeFlight(flight, saturnPose);
  assert.equal(flight.worlds.saturn.visible, true);
  assert.equal(flight.worlds.mars.visible, false);
  const saturnRing = flight.worlds.saturn.userData.ring;
  const tilt = Math.abs(flight.worlds.saturn.rotation.x);
  const ringPeak = saturnPose.orbitRadius * Math.tan(tilt);
  const saturnAlt = saturnPose.carY - saturnPose.worldY;
  assert.ok(saturnAlt > ringPeak + 30, "above rings " + saturnAlt + " " + ringPeak);
  const saturnBody = saturnRing.geometry.parameters.outerRadius * flight.worlds.saturn.scale.x;
  assert.ok(saturnBody > WORLD_RADIUS.saturn, "ring wider than the body");
  assert.ok(flight.saturnFilm, "saturn film");
  assert.equal(flight.saturnFilm.visible, false);
  assert.equal(flight.saturnFilm.geometry.parameters.height, SATURN_FILM_H);
  assert.ok(Math.abs(flight.saturnFilm.geometry.parameters.width * 16 - SATURN_FILM_H * 9) < 0.02);
  flight.root.updateMatrixWorld(true);
  const filmNormal = new THREE.Vector3(0, 0, 1).applyQuaternion(flight.saturnFilm.getWorldQuaternion(new THREE.Quaternion()));
  const filmOut = new THREE.Vector3(saturnPose.carX - saturnPose.worldX, 0, saturnPose.carZ - saturnPose.worldZ).normalize();
  assert.ok(filmNormal.dot(filmOut) > 0.9, "saturn film " + filmNormal.dot(filmOut));
  const filmUp = new THREE.Vector3(0, 1, 0).applyQuaternion(flight.saturnFilm.getWorldQuaternion(new THREE.Quaternion()));
  assert.ok(filmUp.y > 0.9, "saturn film up " + filmUp.y);
  assert.equal(flight.worlds.saturn.userData.ground.visible, true);
  assert.ok(flight.worlds.saturn.getObjectByName("saturn-limb"));
  assert.equal(spaceBackdrop(saturnPose).film, false);
  const quiet = cruisePose(APPROACH_MS - 1, "mars", FLIGHT_SPACE);
  placeFlight(flight, quiet);
  assert.equal(flight.jokes.filter((sprite) => sprite.visible).length, 0);
  const jokePose = cruisePose(APPROACH_MS + 2000, "mars", FLIGHT_SPACE);
  placeFlight(flight, jokePose);
  const shown = flight.jokes.filter((sprite) => sprite.visible);
  assert.ok(shown.length >= 1);
  const near = Math.hypot(shown[0].position.x - jokePose.carX, shown[0].position.z - jokePose.carZ);
  assert.ok(near < 2, "joke " + near);
  const onOrbit = cruisePose(APPROACH_MS, "mars", FLIGHT_SPACE);
  placeFlight(flight, onOrbit);
  assert.equal(flight.koni.visible, false);
  placeFlight(flight, flightPose(FLIGHT_SPACE));
  assert.equal(flight.koni.visible, false);
  assert.equal(flight.jokes.filter((sprite) => sprite.visible).length, 0);
  const gulfPose = flightPose(FLIGHT_SPACE + EARTH_JOKE_DELAY);
  placeFlight(flight, gulfPose);
  const gulfShown = flight.jokes.filter((sprite) => sprite.visible);
  assert.equal(gulfShown.length, 1);
  assert.match(gulfShown[0].userData.label, /Gulf of America/);
  assert.ok(Math.hypot(gulfShown[0].position.x - gulfPose.carX, gulfShown[0].position.z - gulfPose.carZ) < 2);
  placeFlight(flight, flightPose(FLIGHT_RELEASE));
  assert.equal(flight.koni.visible, false);
  placeFlight(flight, onOrbit);
  flight.root.updateMatrixWorld(true);
  const screen = flight.koni.getObjectByName("koni-screen");
  const screenNormal = new THREE.Vector3(0, 0, 1).applyQuaternion(screen.getWorldQuaternion(new THREE.Quaternion()));
  const outward = new THREE.Vector3(onOrbit.carX - onOrbit.worldX, 0, onOrbit.carZ - onOrbit.worldZ).normalize();
  assert.ok(screenNormal.dot(outward) > 0.9, "koni screen " + screenNormal.dot(outward));
  assert.equal(screen.geometry.parameters.width, 2.4);
  assert.equal(screen.geometry.parameters.height, 1.5);
  assert.ok(screen.position.z > 0.2);
  const bay = koniSpot(flightPose(FLIGHT_RELEASE - 1));
  assert.equal(bay.x, 0.4);
  const beside = koniSpot(onOrbit);
  assert.ok(Math.abs(beside.x - (onOrbit.carX + 0.15)) < 0.001);
  assert.equal(flight.engines, 33);
  const race = cruisePose(9000, "abyss", FLIGHT_SPACE);
  const beforeRace = cruisePose(8000, "abyss", FLIGHT_SPACE);
  placeFlight(flight, race);
  assert.equal(flight.starman.visible, true);
  assert.equal(flight.ship.visible, false);
  assert.equal(flight.worlds.mars.visible, false);
  assert.equal(flight.earth.visible, true);
  assert.equal(flight.galaxy.visible, true);
  assert.ok(flight.galaxy.position.distanceTo(new THREE.Vector3(race.galaxyX, race.galaxyY, race.galaxyZ)) < 1e-4);
  assert.ok(Math.abs(flight.earth.scale.x - EARTH_RADIUS) < 1e-6);
  assert.ok(flight.car.userData.flames.every((flame) => flame.scale.y < 2));
  flight.root.updateMatrixWorld(true);
  const earthHood = new THREE.Vector3();
  const earthMid = new THREE.Vector3();
  hood.getWorldPosition(earthHood);
  flight.car.getWorldPosition(earthMid);
  const earthCue = earthHood.sub(earthMid).setY(0).normalize();
  const vx = race.carX - beforeRace.carX;
  const vz = race.carZ - beforeRace.carZ;
  const earthAlong = (earthCue.x * vx + earthCue.z * vz) / Math.hypot(vx, vz);
  assert.ok(earthAlong > 0.9, "earth hood " + earthAlong);
  placeFlight(flight, cruisePose(1000, "abyss", FLIGHT_SPACE));
  assert.equal(flight.starman.visible, false);
  placeFlight(flight, cruisePose(APPROACH_MS, "mars", FLIGHT_SPACE));
  assert.equal(flight.galaxy.visible, false);
  const padLeft = flight.tower.getObjectByName("pad-left");
  const padRight = flight.tower.getObjectByName("pad-right");
  assert.ok(padLeft && padRight);
  assert.equal(padLeft.geometry.parameters.width, 18);
  assert.equal(padRight.geometry.parameters.width, 24);
  assert.ok(padLeft.position.z > 12, "films sit closer to the pad camera");
  assert.ok(padRight.position.z > 12, "films sit closer to the pad camera");
  assert.ok(padLeft.position.x < -8, "left film left of the rocket");
  assert.ok(padRight.position.x > 8, "right film right of the rocket");
  const column = flight.tower.getObjectByName("launch-tower");
  assert.ok(column && column.position.x < -4, "tower mesh stays beside the stack");
  assert.equal(column.visible, true);
  const catchTower = flight.tower.getObjectByName("catch-tower");
  assert.ok(catchTower && catchTower.position.x > 6, "catch tower stands off to the right");
  assert.equal(catchTower.visible, true);
  let towers = 0;
  flight.tower.traverse((node) => {
    if (node.name === "launch-tower") towers += 1;
  });
  assert.equal(towers, 1);
  const deck = flight.mount.getObjectByName("olm-deck");
  assert.ok(deck && deck.geometry.parameters.innerRadius > 1.08, "booster stands in the mount");
  flight.root.updateMatrixWorld(true);
  const clearOfStack = (node, limit) => {
    node.geometry.computeBoundingBox();
    const box = node.geometry.boundingBox;
    const signs = [-1, 1];
    for (const sx of signs) {
      for (const sy of signs) {
        for (const sz of signs) {
          const p = new THREE.Vector3(
            sx < 0 ? box.min.x : box.max.x,
            sy < 0 ? box.min.y : box.max.y,
            sz < 0 ? box.min.z : box.max.z,
          ).applyMatrix4(node.matrixWorld);
          assert.ok(Math.hypot(p.x, p.z) > limit, node.name + " " + Math.hypot(p.x, p.z).toFixed(2));
        }
      }
    }
  };
  const sticks = [];
  flight.tower.traverse((node) => {
    if (node.name === "chopstick") sticks.push(node);
    if (node.name === "launch-tower" || node.name === "pad-left" || node.name === "pad-right") clearOfStack(node, 2.2);
  });
  assert.equal(sticks.length, 2);
  for (const arm of sticks) {
    assert.equal(arm.visible, true);
    arm.geometry.computeBoundingBox();
    const tip = new THREE.Vector3(arm.geometry.boundingBox.max.x, 0, 0).applyMatrix4(arm.matrixWorld);
    assert.ok(tip.x > 0.2 && tip.x < 1.2, "chopstick reaches over the nose " + tip.x);
    assert.ok(arm.position.y > 20, "chopsticks sit by the nose");
  }
  const qd = flight.tower.getObjectByName("qd-arm");
  assert.equal(qd.visible, true);
  qd.geometry.computeBoundingBox();
  const qdTip = new THREE.Vector3(qd.geometry.boundingBox.max.x, 0, 0).applyMatrix4(qd.matrixWorld);
  assert.ok(qdTip.x > -1.6 && qdTip.x < -0.7, "qd reaches the ship " + qdTip.x);
  assert.ok(qd.position.y > 11 && qd.position.y < 16);
  flight.mount.traverse((node) => {
    if (node.name === "hold-down") clearOfStack(node, 1.35);
  });
  placeFlight(flight, flightPose(0));
  assert.equal(flight.mount.visible, true);
  assert.equal(flight.earth.visible, true);
  assert.ok(Math.abs(flight.earth.position.y + EARTH_RADIUS - EARTH_SURFACE) < 1e-6);
  assert.ok(Math.abs(flight.booster.position.x) < 0.05);
  assert.ok(flight.booster.position.y < 0.2);
  assert.ok(padLeft.geometry.parameters.height / padLeft.geometry.parameters.width > 1.2);
  assert.ok(padRight.geometry.parameters.width / padRight.geometry.parameters.height > 1.7);
  assert.equal(flight.padVideos.length, 0);
  flight.root.updateMatrixWorld(true);
  for (const screen of [padLeft, padRight]) {
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(screen.getWorldQuaternion(new THREE.Quaternion()));
    const at = screen.getWorldPosition(new THREE.Vector3());
    const toCam = new THREE.Vector3(0, 4.6, 64).sub(at).normalize();
    assert.ok(fwd.dot(toCam) > 0.9, "pad " + screen.name + " " + fwd.dot(toCam));
  }
  placeFlight(flight, flightPose(0));
  assert.equal(flight.koni.visible, false);
  assert.equal(flight.padFilmsDone, false);
  assert.equal(padLeft.visible, true);
  assert.equal(padRight.visible, true);
  erasePadFilms(flight);
  placeFlight(flight, flightPose(0));
  assert.equal(flight.padFilmsDone, true);
  assert.equal(padLeft.visible, false);
  assert.equal(padRight.visible, false);
  assert.equal(padLeft.material.map, null);
  assert.equal(padRight.material.map, null);
  armPadFilms(flight);
  placeFlight(flight, flightPose(0));
  assert.equal(padLeft.visible, true);
  assert.equal(padRight.visible, true);
  placeFlight(flight, flightPose(FLIGHT_LIFTOFF));
  assert.equal(padLeft.visible, false);
  assert.equal(padRight.visible, false);
  placeFlight(flight, flightPose(FLIGHT_ORBIT));
  const shipNose = flight.ship.getObjectByName("ship-nose");
  assert.ok(shipNose && shipNose.visible);
  assert.equal(shipNose.material.color.getHexString(), "ffffff");
  assert.ok(shipNose.material.map, "the nose carries the tile picture");
  const shield = flight.ship.getObjectByName("heat-shield");
  assert.ok(shield && shield.visible);
  assert.equal(shield.material.map, shipNose.material.map);
  assert.ok(shipNose.position.y > 7, "nose stays on the ship");
  assert.equal(flight.mount.visible, false);
  assert.equal(flight.tower.visible, false);
});

test("both pad films done drop the last frame", () => {
  const film = {
    paused: false,
    src: "1984/before.mp4",
    pause() { this.paused = true; },
    removeAttribute(name) { if (name === "src") this.src = ""; },
    load() { this.loaded = true; },
  };
  const flight = {
    padFilmsDone: false,
    padScreens: [{ visible: true, material: { map: { name: "left" }, needsUpdate: false } }, { visible: true, material: { map: { name: "right" }, needsUpdate: false } }],
    padVideos: [film],
  };
  erasePadFilms(flight);
  assert.equal(flight.padFilmsDone, true);
  assert.equal(flight.padScreens[0].visible, false);
  assert.equal(flight.padScreens[1].visible, false);
  assert.equal(flight.padScreens[0].material.map, null);
  assert.equal(film.paused, true);
  assert.equal(film.src, "");
  assert.equal(film.loaded, true);
  armPadFilms(flight);
  assert.equal(flight.padFilmsDone, false);
});

test("the next cinema film is decoded before the click", () => {
  const view = readFileSync(new URL("./view3d.mjs", import.meta.url), "utf8");
  const client = readFileSync(new URL("./client.mjs", import.meta.url), "utf8");
  assert.match(view, /const slots = \[0, 1, 2\]/);
  assert.match(view, /warmCinema\(src, keep\)/);
  assert.match(view, /fitScreen\(cinema\.picture, cinema\.hintW, cinema\.hintH\);\r?\n\s*markMode\(venue\);\r?\n\s*renderer\.render\(scene, camera\);\r?\n\s*return;/);
  const renderFn = view.slice(view.indexOf("function render(now)"), view.indexOf("function ndc(ev)"));
  assert.ok(renderFn.indexOf("paintPadFilms()") > renderFn.indexOf("if (flightMs !== 0)"));
  const play = client.slice(client.indexOf("function playReelAt"), client.indexOf("function primeReel"));
  assert.ok(play.indexOf("cueCinema") < play.indexOf("paintShow"));
  const startBody = play.slice(play.indexOf("const start"), play.indexOf("const opening"));
  assert.match(startBody, /warmAhead\(index\)/);
  assert.doesNotMatch(play.slice(play.indexOf("const opening")), /warmAhead\(index\)/);
  const opening = ["random/r02.mp4", "random/r10.mp4", ""];
  const keep = new Set(["random/r03.mp4", "random/r04.mp4"]);
  assert.equal(spareReelSlot(0, opening, keep, "random/r10.mp4"), 2);
  assert.equal(spareReelSlot(0, ["random/r02.mp4", "random/r10.mp4", "random/r03.mp4"], keep, "random/r10.mp4"), -1);
  assert.equal(spareReelSlot(0, ["random/r02.mp4", "", ""], keep, ""), 1);
  assert.match(client, /view3d\.mjs\?v=87/);
  assert.match(client, /function armShuffledReel/);
  assert.match(client, /beginShow\(false\)/);
});
