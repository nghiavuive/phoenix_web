// Kiểm thử phòng riêng qua mạng: máy chủ thật + các kết nối WebSocket thật trên localhost.   npm test
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import WebSocket from "ws";

import { config } from "../js/config.js";
import { buildSolids, castRay } from "../js/core/ballistics.js";
import { NetSession, socketUrl } from "../js/net/session.js";
import { startServer } from "../server/server.mjs";

globalThis.WebSocket = WebSocket;              // NetSession dùng WebSocket của trình duyệt; trong Node mượn của gói ws
let server, base;
before(async () => { server = await startServer(0); base = `http://127.0.0.1:${server.port}`; });
after(() => server.close());

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (check, what, ms = 5000) => { const t = Date.now(); while (!check()) { if (Date.now() - t > ms) assert.fail(`chờ mãi không thấy: ${what}`); await sleep(15); } };
const create = (mode, name) => NetSession.connect(base, { t: "create", mode, name }, 3000);
const join = (code, name) => NetSession.connect(base, { t: "join", code, name }, 3000);
const drain = (s, bag) => { for (const e of s.update(1 / 30)) bag.push(e); };
const room = (s) => server.hub.rooms.get(s.code);
/** Đặt người chơi `id` ở (x, z) và quay mặt về phía điểm (tx, ty, tz), như thể họ đứng đó ngắm bắn (làm thẳng trong mô phỏng của máy chủ). */
function stand(s, id, x, z, tx, ty, tz) {
  const dx = tx - x, dz = tz - z, eyeY = config.EYE_HEIGHT, flat = Math.hypot(dx, dz) || 1e-6;
  room(s).sim.setPose(id, x, 0, z, Math.atan2(dx, dz) * 180 / Math.PI, -Math.atan2(ty - eyeY, flat) * 180 / Math.PI);
}

test("địa chỉ máy chủ: gõ kiểu nào cũng ra đúng địa chỉ WebSocket", () => {
  assert.equal(socketUrl("https://phoenix.onrender.com"), "wss://phoenix.onrender.com/ws");
  assert.equal(socketUrl("phoenix.onrender.com/"), "wss://phoenix.onrender.com/ws");
  assert.equal(socketUrl("http://localhost:8080/index.html?x=1"), "ws://localhost:8080/ws");
});

test("máy chủ phát trang game, báo /health, không phát file ngoài phạm vi", async () => {
  const health = await (await fetch(`${base}/health`)).json();
  assert.equal(health.phoenix, true);
  const page = await fetch(`${base}/`);
  assert.equal(page.status, 200); assert.match(await page.text(), /Project Phoenix/);
  assert.equal((await fetch(`${base}/js/core/sim.js`)).status, 200);
  for (const bad of ["/package.json", "/server/server.mjs", "/js/../package.json", "/js/%2e%2e/package.json", "/tests/core.test.mjs", "/node_modules/ws/package.json"]) {
    assert.equal((await fetch(`${base}${bad}`)).status, 404, bad);
  }
});

test("tạo phòng, vào bằng mã, sai mã bị từ chối, tên trùng được đánh số", async () => {
  const host = await create("coop", "Thầy Quỳnh");
  assert.match(host.code, /^\d{4}$/); assert.equal(host.mode, "coop");
  await assert.rejects(join("0000", "Kẻ lạ"), /Không có phòng nào mang mã này/);
  const a = await join(host.code, "Minh"), b = await join(host.code, "Minh");
  await until(() => host.roster.length === 3, "danh sách 3 người");
  assert.deepEqual(host.roster.map(([, n]) => n), ["Thầy Quỳnh", "Minh", "Minh 2"]);
  assert.ok(host.isOwner && !a.isOwner);
  a.start();                                    // không phải chủ phòng thì bấm bắt đầu không có tác dụng
  await sleep(150); assert.equal(host.started, false);
  b.close();
  await until(() => host.roster.length === 2, "người rời phòng biến khỏi danh sách");
  host.close(); a.close();
});

test("Đoàn kết qua mạng: thấy nhau, địch kéo tới, bắn hạ được tính điểm, ném lựu đạn, về phòng chờ", async () => {
  const host = await create("coop", "An"), guest = await join(host.code, "Bình"), seenHost = [], seenGuest = [];
  host.start();
  await until(() => guest.started, "khách nhận lệnh bắt đầu");
  await assert.rejects(join(host.code, "Đến muộn"), /Trận đang diễn ra/);
  await until(() => { drain(host, seenHost); drain(guest, seenGuest); return host.enemies.size > 0 && guest.enemies.size > 0; }, "địch xuất hiện ở cả hai máy", 8000);
  assert.equal(host.players.size, 2);
  room(host).sim.setPose(guest.me, 20, 0, 5, 90, 0);
  await until(() => Math.abs((host.players.get(guest.me) || {}).x - 20) < 0.5, "chủ phòng thấy đúng vị trí của khách");
  assert.equal(host.players.get(guest.me).name, "Bình");
  assert.ok(seenGuest.some((e) => e.t === "wave_start" && e.count === 9), "2 người thì đợt 1 có 9 địch");

  // khách bắn địch gần nhất: máy chủ tự tính sát thương, khách gửi 250 cũng chỉ ăn 25 của súng trường
  const sim = room(host).sim;
  const target = await (async () => {
    for (let i = 0; i < 200 && sim.enemies.size; i++) {
      const e = [...sim.enemies.values()].sort((a, b) => Math.hypot(a.x - 20, a.z - 5) - Math.hypot(b.x - 20, b.z - 5))[0];
      stand(host, guest.me, 20, 5, e.x, e.y + e.spec.shape.h / 2, e.z);
      sim.players.get(guest.me).stats.hp = 100;                                  // khách đứng giữa bầy địch: giữ cho còn sống
      const hp = e.hp;
      guest.hitEnemy(e.id, 250, false, "gun", "rifle");
      await sleep(120); drain(host, seenHost); drain(guest, seenGuest);
      if (e.hp < hp) { assert.ok(hp - e.hp <= 25 * config.HEADSHOT_MULT + 0.01, `sát thương do máy chủ tính (${hp - e.hp})`); return e.id; }
    }
    assert.fail("không bắn trúng được địch nào");
  })();
  for (let i = 0; i < 60 && sim.enemies.has(target); i++) {
    const e = sim.enemies.get(target);
    stand(host, guest.me, 20, 5, e.x, e.y + e.spec.shape.h / 2, e.z);
    guest.hitEnemy(target, 25, false, "gun", "rifle");
    await sleep(110); drain(host, seenHost); drain(guest, seenGuest);
  }
  await until(() => { drain(host, seenHost); drain(guest, seenGuest); return seenHost.some((e) => e.t === "enemy_kill" && e.id === target); }, "cả hai máy biết con địch đã bị hạ");
  assert.ok(seenGuest.some((e) => e.t === "enemy_kill" && e.by === guest.me && e.gained > 0));
  await until(() => guest.players.get(guest.me).kills === 1, "điểm hạ gục của khách");

  guest.shot([20, 1.5, 5], [[25, 1, 5]], "sniper");                     // vệt đạn tới máy kia, không dội lại máy mình
  await until(() => { drain(host, seenHost); drain(guest, seenGuest); return seenHost.some((e) => e.t === "shot" && e.w === "sniper"); }, "chủ phòng thấy phát bắn của khách");
  assert.ok(!seenGuest.some((e) => e.t === "shot" && e.p === guest.me));

  assert.ok(guest.throwItem("grenade", [20, 1.5, 5], [1, 0, 0]));
  await until(() => { drain(host, seenHost); drain(guest, seenGuest); return seenHost.some((e) => e.t === "explode"); }, "lựu đạn nổ", 6000);
  assert.equal(guest.players.get(guest.me).grenades, config.START_GRENADES - 1);

  host.reset();
  await until(() => { drain(guest, seenGuest); return seenGuest.some((e) => e.t === "reset") && !guest.started; }, "cả phòng về phòng chờ");
  assert.equal(guest.enemies.size, 0);
  host.close(); guest.close();
});

test("PvP qua mạng: bắn trúng nhau trừ máu, hạ gục được tính mạng, có hồi sinh", async () => {
  const a = await create("pvp", "An"), b = await join(a.code, "Bình"), seen = [];
  a.start();
  await until(() => { drain(a, seen); return b.started && a.players.get(b.me) && seen.some((e) => e.t === "spawn"); }, "bắt đầu trận");
  await sleep(200);
  const sim = room(a).sim, at = sim.players.get(a.me), here = [at.x, at.z];
  const solids = buildSolids(sim.layout), free = ([dx, dz]) => !sim.col.inside(here[0] + dx, 0.9, here[1] + dz) && castRay([here[0] + dx, config.EYE_HEIGHT, here[1] + dz], [-dx / 5, 0, -dz / 5], 5, solids, []).dist >= 4.9;
  const side = [[5, 0], [-5, 0], [0, 5], [0, -5]].find(free) || [5, 0];     // điểm xuất hiện ngẫu nhiên: chọn hướng đứng thông thoáng, khỏi bị tường chắn
  const aim = () => { sim.setPose(a.me, here[0], 0, here[1], 0, 0); stand(a, b.me, here[0] + side[0], here[1] + side[1], here[0], config.EYE_HEIGHT - 0.2, here[1]); };
  aim();
  b.hitPlayer(a.me, 25, true, "pistol");               // phát thẳng vào đầu: máy chủ tự xét là trúng đầu nên gấp đôi
  await until(() => { const hp = a.players.get(a.me).hp; return hp < config.PLAYER_HP; }, "trúng đạn trừ máu");
  assert.ok(sim.players.get(a.me).hp <= config.PLAYER_HP - 34, "sát thương theo súng lục của máy chủ, không theo số máy khách gửi");
  for (let i = 0; i < 12 && sim.players.get(a.me).alive; i++) { aim(); b.hitPlayer(a.me, 250, true, "sniper"); await sleep(700); }
  await until(() => { drain(a, seen); return seen.some((e) => e.t === "player_kill" && e.victim === a.me && e.by === b.me); }, "bị hạ");
  await until(() => b.players.get(b.me).kills === 1 && !a.players.get(a.me).alive, "tính mạng");
  await until(() => a.players.get(a.me).alive, "hồi sinh", (config.PVP_RESPAWN + 2) * 1000);
  a.close(); b.close();
});

test("máy chủ không sập vì gói tin rác; phòng trống tự đóng", async () => {
  const raw = new WebSocket(`${base.replace("http", "ws")}/ws`);
  await new Promise((r) => raw.on("open", r));
  raw.send("khong phai json");
  await new Promise((r) => raw.on("close", r));
  const s = await create("coop", "<b>An</b>");
  await until(() => s.roster.length === 1, "vào phòng");
  assert.equal(s.roster[0][1], "bAn/b", "tên bị lọc ký tự lạ");
  for (const junk of [{ t: "pose", x: "abc" }, { t: "hit_enemy" }, { t: "throw", o: 5 }, { t: "shot", to: [[1]] }, { t: "hit_player", id: {}, dmg: 1e99 }, 42, null]) s._send(junk);
  s.start();
  await until(() => s.started, "máy chủ vẫn sống sau gói rác");
  const code = s.code;
  assert.ok(server.hub.rooms.has(code));
  s.close();
  await sleep(100);
  server.hub.tick(61);                          // hơn một phút không còn ai
  assert.ok(!server.hub.rooms.has(code));
});

test("phòng chọn bản đồ: máy chủ chạy bản đồ đã chọn, người vào sau nhận đúng bản đồ, mã lạ về bản đồ gốc", async () => {
  const village = await NetSession.connect(base, { t: "create", mode: "coop", name: "An", map: "lang_que" }, 3000);
  assert.equal(village.map, "lang_que");
  const guest = await join(village.code, "Bình");
  assert.equal(guest.map, "lang_que", "người vào sau thấy cùng bản đồ với phòng");
  const plain = await create("coop", "Cường");
  assert.equal(plain.map, "phuong_hoang", "không chọn thì là bản đồ gốc");
  const odd = await NetSession.connect(base, { t: "create", mode: "coop", name: "Dũng", map: "../../etc/passwd" }, 3000);
  assert.equal(odd.map, "phuong_hoang", "mã bản đồ lạ không làm hỏng máy chủ");
  // trận chạy thật trên bản đồ làng quê: địch kéo tới
  village.start();
  await until(() => village.started && guest.started, "bắt đầu trận");
  const seen = [];
  await until(() => { drain(village, seen); return seen.some((e) => e.t === "wave_start"); }, "đợt địch đầu tiên", 8000);
  for (const s of [village, guest, plain, odd]) s.close();
});
