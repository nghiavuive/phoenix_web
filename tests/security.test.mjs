// Kiểm thử tài khoản, xu, skin và chống gian lận (máy chủ thật, kết nối thật).   npm test
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { after, before, test } from "node:test";
import WebSocket from "ws";

import { config } from "../js/config.js";
import { COIN, SKINS } from "../js/core/skins.js";
import { NetSession } from "../js/net/session.js";
import { Accounts } from "../server/accounts.mjs";
import { LIMITS } from "../server/guard.mjs";
import { Hub, PROTOCOL } from "../server/rooms.mjs";
import { isLocal, startServer } from "../server/server.mjs";

globalThis.WebSocket = WebSocket;
let server, base, clock = 1_800_000_000_000;
before(async () => { server = await startServer(0, { accounts: new Accounts({ now: () => clock }) }); base = `http://127.0.0.1:${server.port}`; });
after(() => server.close());

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (check, what, ms = 5000) => { const t = Date.now(); while (!check()) { if (Date.now() - t > ms) assert.fail(`chờ mãi không thấy: ${what}`); await sleep(15); } };
// mỗi lần gọi API chờ một nhịp để không vướng giới hạn "dồn dập" (kiểm thử riêng ở dưới)
const post = async (path, body, token) => {
  await sleep(520);
  const r = await fetch(`${base}/api/${path}`, { method: "POST", headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  return { status: r.status, ...(await r.json()) };
};
const room = (s) => server.hub.rooms.get(s.code);
let n = 0;
const signup = async () => { const name = `nguoi_${++n}`; const r = await post("register", { name, password: "matkhau123" }); assert.equal(r.status, 200, r.error); return { name, token: r.token, me: r.me }; };

test("đăng ký, đăng nhập, sai mật khẩu, tên trùng, mật khẩu không bị lộ", async () => {
  const a = await signup();
  assert.equal(a.me.coins, COIN.start);
  assert.deepEqual(a.me.skins, ["mac_dinh"]);
  assert.ok(!JSON.stringify(a.me).includes("hash"));
  assert.equal((await post("register", { name: a.name.toUpperCase(), password: "matkhau123" })).status, 400, "tên trùng (không phân biệt hoa thường)");
  assert.equal((await post("register", { name: "a b", password: "matkhau123" })).status, 400);
  assert.equal((await post("register", { name: "ok_ten", password: "123" })).status, 400, "mật khẩu ngắn");
  assert.equal((await post("login", { name: a.name, password: "sai-mat-khau" })).status, 400);
  const ok = await post("login", { name: a.name, password: "matkhau123" });
  assert.equal(ok.status, 200); assert.notEqual(ok.token, a.token);
  await sleep(520);
  assert.equal((await (await fetch(`${base}/api/me`, { headers: { authorization: `Bearer ${ok.token}` } })).json()).me.name, a.name);
  await sleep(520);
  assert.equal((await fetch(`${base}/api/me`, { headers: { authorization: `Bearer ${"0".repeat(48)}` } })).status, 401);
});

test("đăng nhập sai nhiều lần thì bị khoá tạm", async () => {
  const accounts = new Accounts({ now: () => clock });
  await accounts.register("khoa_thu", "matkhau123", "9.9.9.9");
  for (let i = 0; i < 5; i++) await assert.rejects(accounts.login("khoa_thu", "sai", "1.1.1.1"), /Sai tên/);
  await assert.rejects(accounts.login("khoa_thu", "matkhau123", "1.1.1.1"), /thử lại sau/, "đúng mật khẩu cũng bị khoá khi đang bị khoá");
  clock += 6 * 60000;
  assert.ok((await accounts.login("khoa_thu", "matkhau123", "1.1.1.1")).token, "hết thời gian khoá thì vào lại được");
});

test("mua skin: trừ xu đúng giá, không mua trùng, không đủ xu thì bị từ chối, chỉ mặc được skin đã có", async () => {
  const a = await signup(), dear = SKINS.find((s) => s.price > COIN.start);
  assert.equal((await post("buy", { skin: dear.id }, a.token)).status, 400, "không đủ xu");
  assert.equal((await post("buy", { skin: "khong_co" }, a.token)).status, 400);
  assert.equal((await post("equip", { skin: dear.id }, a.token)).status, 400, "chưa sở hữu thì không mặc được");
  assert.equal((await post("buy", { skin: dear.id })).status, 401, "không đăng nhập thì không mua được");
  server.accounts.auth(a.token).coins = 1000;
  const bought = await post("buy", { skin: SKINS[1].id }, a.token);
  assert.equal(bought.me.coins, 1000 - SKINS[1].price);
  assert.equal((await post("buy", { skin: SKINS[1].id }, a.token)).status, 400, "đã có");
  assert.equal((await post("equip", { skin: SKINS[1].id }, a.token)).me.equipped, SKINS[1].id);
});

test("xu từ nhiệm vụ và chơi đơn: trả một lần cho mỗi mốc sao, có trần mỗi ngày", async () => {
  const a = await signup();
  assert.equal((await post("mission", { id: "m1", stars: 2 }, a.token)).gained, COIN.missionFirst[1]);
  assert.equal((await post("mission", { id: "m1", stars: 2 }, a.token)).gained, 0, "làm lại cùng mốc không có thêm");
  assert.equal((await post("mission", { id: "m1", stars: 3 }, a.token)).gained, COIN.missionFirst[2] - COIN.missionFirst[1], "chỉ trả phần chênh khi thêm sao");
  assert.equal((await post("mission", { id: "m_ao", stars: 3 }, a.token)).status, 400);
  assert.equal((await post("mission", { id: "m2", stars: 99 }, a.token)).status, 400);
  assert.ok((await post("solo", { waves: 1e9 }, a.token)).gained <= COIN.soloDayCap, "báo đợt khổng lồ cũng bị chặn bởi trần ngày");
  assert.equal((await post("solo", { waves: 50 }, a.token)).gained, 0, "hết trần ngày");
  clock += 86400000;
  assert.ok((await post("solo", { waves: 5 }, a.token)).gained > 0, "sang ngày mới được kiếm tiếp");
});

test("yêu cầu API quá lớn hoặc quá dồn dập đều bị chặn", async () => {
  await sleep(1500);
  const r = await fetch(`${base}/api/login`, { method: "POST", body: "x".repeat(5000) }).catch(() => ({ status: 0 }));
  assert.ok(r.status === 400 || r.status === 0 || r.status === 429);
  let tooFast = 0;
  for (let i = 0; i < 40; i++) if ((await fetch(`${base}/api/me`)).status === 429) tooFast++;
  assert.ok(tooFast > 0, "gọi dồn dập thì bị 429");
});

// ---------- chống gian lận trong phòng ----------
async function match(mode = "coop", token = null) {
  const host = await NetSession.connect(base, { t: "create", mode, name: "An", token }, 3000);
  const guest = await NetSession.connect(base, { t: "join", code: host.code, name: "Bình" }, 3000);
  host.start();
  await until(() => guest.started, "bắt đầu");
  return { host, guest, sim: room(host).sim };
}

test("chống đi nhanh: vị trí bị kéo lại, nghi ngờ tăng", async () => {
  const { host, guest, sim } = await match("coop");
  const me = sim.players.get(host.me), g = room(host).members.get(host.me).guard;
  const [x0, z0] = [me.x, me.z];
  host.sendPose(x0 + 40, 0, z0, 0, 0);                    // "dịch chuyển" 40 m
  host.update(0.1);                                       // gửi gói vị trí đi
  await sleep(300);
  const moved = Math.hypot(me.x - x0, me.z - z0);
  assert.ok(moved < LIMITS.burst + 1, `bị kéo lại, chỉ dịch ${moved.toFixed(1)} m`);
  assert.ok(g.sus > 0, "bị ghi nghi ngờ");
  host.close(); guest.close();
});

test("chống bắn gian: tự khai sát thương, bắn ngoài tầm, không nhìn vào mục tiêu, bắn quá nhanh, súng lạ", async () => {
  const { host, guest, sim } = await match("coop");
  for (let i = 0; i < 400 && sim.enemies.size === 0; i++) sim.tick(0.1);
  const e = [...sim.enemies.values()][0], me = host.me;
  sim.enemies.forEach((o) => { if (o !== e) sim.enemies.delete(o.id); });
  e.speed = 0;
  const put = (dx, yaw) => { sim.setPose(me, e.x + dx, 0, e.z, yaw, 0); sim.players.get(me).stats.hp = 100; };
  const hit = async (w = "rifle", dmg = 25) => { e.hp = e.maxHp; host.hitEnemy(e.id, dmg, false, "gun", w); await sleep(90); return e.maxHp - e.hp; };
  const stay = () => { e.x = e.x; };

  put(-6, 90); stay();                                     // yaw 90 = nhìn về +x, thẳng vào địch
  assert.ok((await hit()) > 0, "bắn đúng cách thì trúng");
  await sleep(300);
  put(-6, 90);
  assert.ok((await hit("rifle", 99999)) <= 25 * config.HEADSHOT_MULT + 0.01, "khai 99999 sát thương vẫn chỉ ăn của súng trường");
  await sleep(300);
  put(-6, 270);                                            // quay lưng với mục tiêu
  assert.equal(await hit(), 0, "bắn khi không nhìn vào mục tiêu");
  await sleep(300);
  e.x = -45; e.z = 0;                                      // địch ở mép đấu trường bên này, người bắn ở mép bên kia (cách 90 m, súng lục tầm 60)
  sim.setPose(me, 45, 0, 0, 270, 0); sim.players.get(me).stats.hp = 100;
  assert.equal(await hit("pistol"), 0, "bắn ngoài tầm");
  put(-6, 90);
  assert.equal(await hit("khong_co_sung"), 0, "súng không có trong danh sách");
  await sleep(300);
  const g = room(host).members.get(host.me).guard, before = g.sus;
  put(-6, 90);
  e.hp = e.maxHp = 1e6;                                    // địch không chết, để các phát sau không bị bỏ qua vì mục tiêu đã mất
  for (let i = 0; i < 30; i++) host.hitEnemy(e.id, 25, false, "gun", "rifle");     // 30 phát cùng lúc bằng súng trường (tối đa vài phát/giây)
  await sleep(300);
  assert.ok(g.sus > before + 3, `bắn quá nhanh bị ghi nghi ngờ (${before.toFixed(1)} → ${g.sus.toFixed(1)})`);
  host.close(); guest.close();
});

test("tràn gói tin thì bị ngắt kết nối", async () => {
  const { host, guest } = await match("coop");
  for (let i = 0; i < 600; i++) host.socket.send(JSON.stringify({ t: "pose", x: 0, y: 0, z: 0, yaw: 0, pitch: 0 }));
  await until(() => host.lost, "bị ngắt", 3000);
  guest.close();
});

test("phần thưởng xu cuối ván: tên trong phòng là tên tài khoản, ván ngắn không có xu", async () => {
  const a = await signup(), start = server.accounts.auth(a.token).coins;
  const host = await NetSession.connect(base, { t: "create", mode: "coop", name: "gia_mao", token: a.token }, 3000);
  const r = room(host);
  assert.equal(r.members.get(host.me).name, a.name, "không giả được tên bằng cách khai tên khác");
  host.start(); await until(() => host.started, "bắt đầu");
  const got = [];
  host.socket.addEventListener("message", (ev) => { const m = JSON.parse(ev.data); if (m.t === "reward") got.push(m); });
  r.sim._finish();                                         // kết thúc ngay: ván ngắn hơn mức tối thiểu
  r.tick(0.05);
  await until(() => got.length > 0, "báo thưởng");
  assert.equal(got[0].coins, 0);
  assert.equal(server.accounts.auth(a.token).coins, start);
  host.close();
});

// ---------- admin: chỉ từ localhost, vào phòng nào cũng được, sơn và hù ----------
test("nhận ra admin: chỉ kết nối thật từ chính máy, không qua proxy, không từ trang web lạ", () => {
  const req = (addr, headers = {}) => ({ socket: { remoteAddress: addr }, headers });
  assert.equal(isLocal(req("127.0.0.1")), true);
  assert.equal(isLocal(req("::1")), true);
  assert.equal(isLocal(req("::ffff:127.0.0.1", { origin: "http://localhost:8080" })), true);
  assert.equal(isLocal(req("192.168.1.107")), false, "bạn bè trong cùng Wi-Fi không phải admin");
  assert.equal(isLocal(req("203.0.113.9")), false);
  assert.equal(isLocal(req("127.0.0.1", { "x-forwarded-for": "8.8.8.8" })), false, "đi qua proxy đặt cùng máy thì không cấp admin");
  assert.equal(isLocal(req("127.0.0.1", { origin: "https://trang-doc-hai.example" })), false, "trang web lạ trong trình duyệt của admin không mượn được quyền");
});

test("admin vào phòng đang chơi: không chiếm chỗ, sơn được, người chơi thấy; người thường bị bác lệnh", async () => {
  const { host, guest, sim } = await match("coop");
  const admin = await NetSession.connect(base, { t: "join", code: host.code, admin: true }, 3000);
  assert.ok(admin.admin, "welcome báo có quyền admin");
  await until(() => admin.started, "admin thấy trận đang chạy");
  assert.equal(admin.roster.length, 2, "admin không nằm trong danh sách người chơi");
  assert.equal(sim.players.size, 2, "admin không có nhân vật trong trận");
  const seen = [];
  const stroke = { x: 3, y: 0, z: 4, n: [0, 1, 0], k: "hand", c: 0, s: 1.5, r: 0.3 };
  admin.paint(stroke); admin.paint({ ...stroke, k: "khong_co", x: 99999, c: 999, s: 1e9 });
  await until(() => { for (const e of guest.update(0.03)) seen.push(e); return seen.filter((e) => e.t === "paint").length === 2; }, "người chơi thấy nét sơn");
  const [first, second] = seen.filter((e) => e.t === "paint").map((e) => e.p);
  assert.equal(first.k, "hand");
  assert.equal(second.k, "splat", "kiểu lạ về mặc định");
  assert.ok(second.x <= 150 && second.s <= 8 && second.c <= 7, "giá trị bị kẹp vào khoảng cho phép");
  admin.scare("TÔI ĐANG NHÌN BẠN");
  await until(() => { for (const e of guest.update(0.03)) seen.push(e); return seen.some((e) => e.t === "scare"); }, "người chơi bị hù");
  assert.equal(seen.find((e) => e.t === "scare").text, "TÔI ĐANG NHÌN BẠN");
  const late = await NetSession.connect(base, { t: "join", code: host.code, admin: true }, 3000);
  assert.equal(late.queue.filter((e) => e.t === "paint").length, 2, "người vào sau nhận lại các nét đã sơn");
  // người thường mạo danh lệnh admin: không có tác dụng, bị ghi nghi ngờ và đuổi khi lặp lại
  host.paint({ ...stroke, x: 1 });
  await sleep(150);
  assert.equal(room(host).paints.length, 2, "lệnh sơn của người thường bị bỏ");
  for (let i = 0; i < 4; i++) { host.paint(stroke); await sleep(30); }
  await until(() => host.lost, "kẻ mạo danh admin bị đuổi", 3000);
  admin.close(); late.close(); guest.close();
});

test("admin chỉ vào được khi máy chủ xác nhận kết nối từ localhost (mô phỏng kết nối từ xa)", async () => {
  const host = await NetSession.connect(base, { t: "create", mode: "coop", name: "An" }, 3000);
  const fake = { sent: [], send(m) { this.sent.push(m); }, close() {}, admin: false };
  server.hub.receive(fake, { t: "join", code: host.code, admin: true, v: 1 });
  assert.match(fake.sent[0].why, /localhost/);
  assert.equal(room(host).playerCount, 1);
  host.close();
});

test("xoá sơn khi chủ phòng mở ván mới", async () => {
  const host = await NetSession.connect(base, { t: "create", mode: "coop", name: "An" }, 3000);
  const admin = await NetSession.connect(base, { t: "join", code: host.code, admin: true }, 3000);
  admin.paint({ x: 1, y: 0, z: 1, n: [0, 1, 0], k: "eye", c: 1, s: 2, r: 0 });
  await until(() => room(host).paints.length === 1, "đã lưu");
  host.reset();
  await until(() => room(host).paints.length === 0, "ván mới thì sơn sạch");
  host.close(); admin.close();
});

test("danh sách phòng: người thường chỉ thấy phòng công khai, admin thấy cả phòng ẩn, có trạng thái và số người", async () => {
  const open = await NetSession.connect(base, { t: "create", mode: "pvp", name: "Mở" }, 3000);
  const secret = await NetSession.connect(base, { t: "create", mode: "coop", name: "Kín", hidden: true }, 3000);
  const codes = (list) => list.map((r) => r.code);
  assert.ok(codes(server.hub.list(false)).includes(open.code));
  assert.ok(!codes(server.hub.list(false)).includes(secret.code), "phòng ẩn không lộ ra danh sách thường");
  assert.ok(codes(server.hub.list(true)).includes(secret.code), "admin thấy phòng ẩn");
  const row = server.hub.list(false).find((r) => r.code === open.code);
  assert.deepEqual([row.mode, row.players, row.started, row.owner], ["pvp", 1, false, "Mở"]);
  await sleep(600);
  const viaApi = await (await fetch(`${base}/api/rooms`)).json();                    // kết nối từ localhost nên là admin
  assert.ok(codes(viaApi.rooms).includes(secret.code));
  const guest = await NetSession.connect(base, { t: "join", code: secret.code, name: "Khách" }, 3000);   // phòng ẩn vẫn vào được bằng mã
  assert.equal(guest.code, secret.code);
  open.close(); secret.close(); guest.close();
});

test("admin từ xa bằng mã bí mật: đúng mã vào được, sai thì bị từ chối, đoán sai 5 lần thì khoá, mã ngắn bị bỏ qua", () => {
  const hub = new Hub({ adminKey: "mot-ma-bi-mat-dai" });
  const mk = (ip = "5.5.5.5") => ({ sent: [], send(m) { this.sent.push(m); }, close() {}, admin: false, ip });
  const host = mk("1.1.1.1"); hub.receive(host, { t: "create", mode: "coop", name: "An", v: 1 });
  const code = host.sent[0].code;
  const tryJoin = (key, ip) => { const c = mk(ip); hub.receive(c, { t: "join", code, admin: true, key, v: 1 }); return c.sent[0]; };
  assert.match(tryJoin(undefined, "5.5.5.5").why, /quyền admin/);
  assert.match(tryJoin("sai-mat-khau", "5.5.5.5").why, /quyền admin/);
  assert.equal(tryJoin("mot-ma-bi-mat-dai", "6.6.6.6").admin, true, "đúng mã thì vào được dù không phải localhost");
  for (let i = 0; i < 5; i++) tryJoin(`doan-sai-${i}`, "7.7.7.7");
  assert.match(tryJoin("mot-ma-bi-mat-dai", "7.7.7.7").why, /quyền admin/, "đoán sai nhiều lần thì bị khoá, kể cả khi sau đó nhập đúng");
  assert.equal(new Hub({ adminKey: "ngan" }).adminKey, null, "mã ngắn hơn 12 ký tự không có hiệu lực");
});

test("admin đặt bot: bot xuất hiện đuổi người chơi, tối đa 10 con, không cho điểm; người thường gửi lệnh bị bác; PvP cũng có bot", async () => {
  for (const mode of ["coop", "pvp"]) {
    const { host, guest, sim } = await match(mode);
    const admin = await NetSession.connect(base, { t: "join", code: host.code, admin: true }, 3000);
    const me = sim.players.get(host.me);
    const before = sim.enemies.size;
    admin.bot("brute", me.x + 8, me.z); admin.bot("nope", me.x - 8, me.z);
    await until(() => sim.adminEnemyCount === 2, "bot được đặt");
    assert.ok([...sim.enemies.values()].filter((e) => e.byAdmin).every((e) => e.byAdmin && e.spec.kind), "bot có loại hợp lệ, loại lạ về lính");
    assert.ok(sim.enemies.size >= before + 2);
    const brute = [...sim.enemies.values()].find((e) => e.byAdmin && e.kind === "brute");
    const start = [brute.x, brute.z];
    await sleep(800);
    assert.ok(Math.hypot(brute.x - start[0], brute.z - start[1]) > 0.5, `bot di chuyển lao vào người chơi (${mode})`);
    const hp = me.hp; brute.x = me.x + 1; brute.z = me.z;       // bot áp sát: đòn cận chiến của bot admin không gây sát thương
    await sleep(2200);
    assert.ok(me.hp >= hp, `bot admin gây 0 sát thương (${mode}): ${hp} -> ${me.hp}`);
    assert.ok(brute.lunge > 0 || brute.cooldown > 0, "bot vẫn ra đòn để doạ");
    for (let i = 0; i < 30; i++) { admin.bot("grunt", me.x + 5, me.z + 5); await sleep(5); }
    await sleep(500);
    assert.ok(sim.adminEnemyCount <= 10, `giữ trần 10 bot (có ${sim.adminEnemyCount})`);
    // giết bot: không tính hạ gục, không cho điểm
    const kills = me.kills, score = me.score;
    sim.hitEnemy(host.me, brute.id, 1e6, false);
    assert.equal(me.kills, kills); assert.equal(me.score, score);
    host.bot("grunt", 1, 1);                               // người thường: bị bác
    await sleep(150);
    assert.ok(sim.adminEnemyCount <= 10);
    admin.unbot();
    await until(() => sim.adminEnemyCount === 0, "xoá hết bot của admin");
    admin.close(); host.close(); guest.close();
  }
});

test("PvP có bot admin khi mọi người đang chờ hồi sinh: máy chủ không sập; phòng lỗi bị đóng riêng, máy chủ vẫn sống", async () => {
  const { host, guest, sim } = await match("pvp");
  const admin = await NetSession.connect(base, { t: "join", code: host.code, admin: true }, 3000);
  admin.bot("grunt", 5, 5);
  await until(() => sim.adminEnemyCount === 1, "có bot");
  for (const p of sim.players.values()) { p.alive = false; p.respawn = 5; }               // cả hai đang chờ hồi sinh
  for (let i = 0; i < 20; i++) sim.tick(0.05);                                              // trước đây ném TypeError ở đây
  // một phòng gặp lỗi bất ngờ: chỉ phòng đó bị đóng
  const bad = room(host), other = await NetSession.connect(base, { t: "create", mode: "coop", name: "Khác" }, 3000);
  bad.sim.tick = () => { throw new Error("lỗi giả lập"); };
  const logged = console.error; console.error = () => {};
  server.hub.tick(0.05);
  console.error = logged;
  assert.ok(!server.hub.rooms.has(host.code), "phòng lỗi bị đóng");
  assert.ok(server.hub.rooms.has(other.code), "phòng khác vẫn chạy");
  admin.close(); host.close(); guest.close(); other.close();
});

test("dò khoá admin: đổi X-Forwarded-For mỗi lần thử không thoát được giới hạn 5 lần", async () => {
  const key = "mot-ma-bi-mat-dai";
  server.hub.adminKey = createHash("sha256").update(key).digest();
  server.hub.keyTries.clear();
  const attempt = (xff, k) => new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws`, { headers: { "x-forwarded-for": xff } });
    ws.on("open", () => ws.send(JSON.stringify({ v: PROTOCOL, t: "join", admin: true, code: "0000", key: k })));
    ws.on("message", (d) => { const m = JSON.parse(d.toString()); if (m.t === "refuse") { ws.close(); resolve(m.why); } });
    ws.on("error", reject);
  });
  try {
    for (let i = 0; i < 7; i++) assert.match(await attempt(`198.51.100.${i + 1}`, `sai-${i}`), /quyền admin/);
    const right = await attempt("203.0.113.77", key);                                  // đúng mã, địa chỉ khai mới: vẫn bị khoá vì máy chủ không tin địa chỉ tự khai
    assert.match(right, /quyền admin/, "đã khoá: đúng mã cũng không vào được trong 10 phút");
  } finally { server.hub.keyTries.clear(); server.hub.adminKey = null; }
});
