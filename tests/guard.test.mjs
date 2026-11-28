// Kiểm thử chống gian lận mức hành vi bắn (đạn, aimbot) và hình phạt tăng dần.   npm test
import assert from "node:assert/strict";
import test from "node:test";

import { config } from "../js/config.js";
import { viewBasis } from "../js/core/ballistics.js";
import { buildLayout } from "../js/core/layout.js";
import { MAP_INFO } from "../js/core/map.js";
import { Simulation } from "../js/core/sim.js";
import { LOADOUT } from "../js/core/weapons.js";
import { Accounts } from "../server/accounts.mjs";
import { Guard, LIMITS } from "../server/guard.mjs";
import { Hub, PROTOCOL } from "../server/rooms.mjs";
import { trustedIp } from "../server/server.mjs";

const W = Object.fromEntries(LOADOUT.map((w) => [w.key, w]));
const layout = buildLayout(null, MAP_INFO[0].id);

/** Một người bắn và một mục tiêu cách 12 m, thông thoáng, để thử trực tiếp Guard.hit. */
function arena() {
  const sim = new Simulation("coop", layout);
  sim.addPlayer(1, "t"); sim.start();
  const eye = config.EYE_HEIGHT;
  for (let a = 0; a < 360; a += 15) {
    const sx = layout.spawn[0], sz = layout.spawn[1], tx = sx + Math.sin(a * Math.PI / 180) * 12, tz = sz + Math.cos(a * Math.PI / 180) * 12;
    const y = sim.col.ground(sx, sz, 0);
    if (sim.col.ground(tx, tz, y) !== y || sim.col.blockedAt(tx, tz, 1) || sim.col.blockedAt(sx, sz, 1)) continue;
    if (sim.col.sightBlocked([sx, y + eye, sz], [tx, y + 1, tz])) continue;
    const shooter = { x: sx, y, z: sz, yaw: 0, pitch: 0 }, target = { x: tx, y, z: tz, shape: null };
    return { shooter, target, aim: (at) => aimAt(shooter, at) };
  }
  throw new Error("không có chỗ thoáng");
}
function aimAt(s, at) {
  const dx = at[0] - s.x, dy = at[1] - (s.y + config.EYE_HEIGHT), dz = at[2] - s.z, len = Math.hypot(dx, dy, dz);
  s.yaw = (Math.atan2(dx, dz) * 180) / Math.PI;
  let best = 0, bd = -2;
  for (let p = -89; p <= 89; p += 0.25) { const f = viewBasis(s.yaw, p).forward, d = (f[0] * dx + f[1] * dy + f[2] * dz) / len; if (d > bd) { bd = d; best = p; } }
  s.pitch = best;
}
const headPoint = (t) => [t.x, t.y + 1.86, t.z];
const bodyPoint = (t) => [t.x, t.y + 1.0, t.z];

test("người chơi thật không bị báo oan: bắn đúng nhịp từng súng, nạp đạn khi hết, trúng đầu 25%", () => {
  for (const key of ["pistol", "rifle", "smg", "lmg", "shotgun", "sniper"]) {
    const spec = W[key], { shooter, target } = arena(), g = new Guard(layout, 0);
    let now = 1, mag = spec.magSize, hits = 0, shots = 0;
    while (now < 90) {
      if (mag === 0) { now += spec.reloadTime; mag = spec.magSize; }
      const head = shots % 4 === 3;
      shooter.yaw += (Math.random() - 0.5) * 2;                                       // tay run nhẹ
      aimAt(shooter, head ? headPoint(target) : bodyPoint(target));
      g.pose({ col: layout.col }, { x: shooter.x, y: shooter.y, z: shooter.z }, shooter.x, shooter.y, shooter.z, now, shooter.yaw, shooter.pitch);
      assert.ok(g.shoot(key, now), `${key}: phát bắn đúng nhịp không được bị bác (phát ${shots})`);
      const r = g.hit(shooter, target, key, spec.damage, now);
      assert.ok(r, `${key}: phát trúng đúng nhịp không được bị bác`);
      hits++; shots++; mag--;
      now += spec.fireInterval * 1.02;
    }
    assert.deepEqual(g.log, [], `${key}: không có lời cảnh báo nào (có: ${g.log.join("; ")})`);
    assert.ok(g.sus < 1 && !g.kicked, `${key}: điểm nghi ngờ thấp (${g.sus.toFixed(2)})`);
    assert.ok(hits > 3);
  }
});

test("hack đạn vô hạn: bắn liên tục không nạp đạn thì bị bác rồi bị đuổi", () => {
  const spec = W.rifle, g = new Guard(layout, 0);
  let accepted = 0, now = 1;
  const total = 600, rate = spec.magSize / (spec.magSize * spec.fireInterval + spec.reloadTime);
  for (let i = 0; i < total; i++, now += spec.fireInterval) if (g.shoot("rifle", now)) accepted++;
  assert.ok(accepted <= spec.magSize + 1 + Math.ceil(total * spec.fireInterval * rate * LIMITS.ammoSlack), `chỉ được ${accepted} phát trong ${(total * spec.fireInterval).toFixed(0)} giây`);
  assert.ok(accepted < total * 0.9, `đạn không vô hạn (nhận ${accepted}/${total})`);
  assert.ok(g.kicked, "bị đuổi vì bắn mãi không nạp");
  assert.ok(g.log.some((l) => l.includes("không nạp đạn")));
});

test("báo trúng mà không bắn: bị bác sau vài phát (dư vài phát cho gói tin đến lệch thứ tự)", () => {
  const { shooter, target } = arena(), g = new Guard(layout, 0);
  aimAt(shooter, bodyPoint(target));
  let ok = 0, now = 1;
  for (let i = 0; i < 20; i++, now += 0.2) if (g.hit(shooter, target, "rifle", 25, now)) ok++;
  assert.ok(ok <= LIMITS.hitSlack + 1, `chỉ ${ok} phát trúng không có tiếng bắn được nhận`);
  assert.ok(g.log.some((l) => l.includes("không bắn")));
  g.shoot("rifle", now); g.shoot("rifle", now + 0.01);
  assert.ok(g.hit(shooter, target, "rifle", 25, now + 0.2), "bắn rồi mới báo trúng thì nhận");
});

test("aimbot: tâm ngắm bật 150° rồi trúng đầu ngay, lặp lại -> bị đuổi; quay chậm cùng góc thì không sao", () => {
  const { shooter, target } = arena();
  const run = (turnSeconds) => {
    const g = new Guard(layout, 0), t0 = shooter.yaw;
    let now = 1;
    for (let i = 0; i < 12 && !g.kicked; i++) {
      aimAt(shooter, [shooter.x - 10, shooter.y + 1.5, shooter.z]);                  // đang nhìn hướng khác
      const away = { yaw: shooter.yaw, pitch: shooter.pitch };
      aimAt(shooter, headPoint(target));
      for (let k = 0; k <= 10; k++) {                                                // quay tới mục tiêu trong turnSeconds
        const f = k / 10, tt = now + f * turnSeconds;
        g.pose({ col: layout.col }, { x: shooter.x, y: shooter.y, z: shooter.z }, shooter.x, shooter.y, shooter.z, tt, away.yaw + (shooter.yaw - away.yaw) * f, away.pitch + (shooter.pitch - away.pitch) * f);
      }
      now += turnSeconds + 0.02;
      g.shoot("pistol", now);
      g.hit(shooter, target, "pistol", 34, now);
      now += 0.6;
    }
    return g;
  };
  const fast = run(0.1);
  assert.ok(fast.kicked, `bật ngắm tức thời bị đuổi (nghi ngờ ${fast.sus.toFixed(1)})`);
  assert.ok(fast.log.some((l) => l.includes("bật")));
  const slow = run(1.2);
  assert.ok(!slow.log.some((l) => l.includes("bật")), "quay chậm một giây không bị coi là bật ngắm");
});

test("tỉ lệ trúng đầu bất thường: 20 phát toàn đầu bị nghi, 3 khối liền thì bị đuổi; bắn tỉa thì không tính", () => {
  const { shooter, target } = arena();
  aimAt(shooter, headPoint(target));
  const g = new Guard(layout, 0);
  let now = 1;
  for (let i = 0; i < 60 && !g.kicked; i++, now += 0.12) { g.shoot("smg", now); g.hit(shooter, target, "smg", 15, now); }
  assert.ok(g.log.some((l) => l.includes("trúng đầu")), "ghi nhận tỉ lệ đầu bất thường");
  assert.ok(g.kicked, `bị đuổi sau vài khối toàn đầu (nghi ngờ ${g.sus.toFixed(1)})`);
  const s = new Guard(layout, 0);
  now = 1;
  for (let i = 0; i < 60; i++, now += 1.4 + (i % 5 === 0 ? W.sniper.reloadTime : 0)) { s.shoot("sniper", now); s.hit(shooter, target, "sniper", 150, now); }
  assert.deepEqual(s.log, [], "bắn tỉa trúng đầu liên tục là bình thường");
});

test("cấm tăng dần: 2 phút -> 30 phút -> 24 giờ, theo tài khoản, lưu vào hồ sơ; hết hạn thì vào lại được", async () => {
  let t = 1_800_000;                                                                   // giây
  const accounts = new Accounts({ now: () => t * 1000 }), hub = new Hub({ accounts, clock: () => t });
  const reg = await accounts.register("ke_gian", "matkhau123", "9.9.9.9");
  const acct = accounts.auth(reg.token), sent = [];
  const conn = { send: (m) => sent.push(m), close() {}, banIp: null, ip: "9.9.9.9" };
  const tryJoin = () => { sent.length = 0; hub.drop(conn); hub.receive(conn, { v: PROTOCOL, t: "create", mode: "coop", token: reg.token }); return sent.find((m) => m.t === "refuse"); };
  assert.equal(tryJoin(), undefined, "chưa vi phạm thì vào được");
  assert.equal(hub.strike(conn, acct), 120);
  assert.match(tryJoin().why, /cấm/);
  t += 121;
  assert.equal(tryJoin(), undefined, "hết 2 phút thì vào lại được");
  assert.equal(hub.strike(conn, acct), 1800, "vi phạm lần 2");
  t += 1000;
  assert.match(tryJoin().why, /cấm/, "còn bị cấm sau 1000 giây");
  t += 801;
  assert.equal(hub.strike(conn, acct), 86400, "vi phạm lần 3");
  assert.equal(acct.flags, 3);
  assert.ok(hub.banLeft(conn, acct) > 80000);
  const after = new Accounts({ now: () => t * 1000 });
  after.users.set(acct.key, JSON.parse(JSON.stringify(acct)));
  assert.ok(after.banLeft(after.users.get(acct.key)) > 80000, "án cấm nằm trong hồ sơ tài khoản (còn nguyên khi máy chủ khởi động lại)");
  t += 86400 + 10;
  assert.equal(tryJoin(), undefined, "hết án");
  assert.equal(hub.strike(conn, acct), 120, "sau hơn 24 giờ sạch sẽ thì tính lại từ đầu");
});

test("cấm theo IP chỉ khi địa chỉ đáng tin: không áp cho localhost, không tin X-Forwarded-For tự khai, tối đa 30 phút", () => {
  let t = 5000;
  const hub = new Hub({ clock: () => t }), sent = [];
  const mk = (banIp) => ({ send: (m) => sent.push(m), close() {}, banIp, ip: banIp || "?" });
  const bad = mk("203.0.113.9");
  hub.strike(bad, null); hub.strike(bad, null); const secs = hub.strike(bad, null);
  assert.equal(secs, 86400);
  assert.equal(hub.banLeft(mk("203.0.113.9"), null), 1800, "IP chỉ bị cấm tối đa 30 phút");
  assert.equal(hub.banLeft(mk("203.0.113.10"), null), 0, "IP khác không sao");
  assert.equal(hub.banLeft(mk(null), null), 0, "không rõ IP thì không cấm theo IP");
  const local = mk("127.0.0.1");
  hub.strike(local, null);
  assert.equal(hub.banLeft(local, null), 0, "máy chạy máy chủ (localhost) không bị cấm theo IP");
  assert.equal(hub.banLeft(mk("::ffff:127.0.0.1"), null), 0);
  sent.length = 0;
  hub.receive(mk("203.0.113.9"), { v: PROTOCOL, t: "join", code: "1234" });
  assert.match(sent[0].why, /cấm/);
  t += 1801;
  assert.equal(hub.banLeft(mk("203.0.113.9"), null), 0, "hết 30 phút thì vào lại");
});

test("trustedIp: kết nối trực tiếp lấy địa chỉ thật; X-Forwarded-For tự khai bị bỏ qua trừ khi tin proxy", () => {
  const req = (headers, remoteAddress = "198.51.100.7") => ({ headers, socket: { remoteAddress } });
  const saved = process.env.PHOENIX_TRUST_PROXY;
  delete process.env.PHOENIX_TRUST_PROXY;
  assert.equal(trustedIp(req({})), "198.51.100.7");
  assert.equal(trustedIp(req({ "x-forwarded-for": "1.1.1.1" })), null, "kẻ gian không giả được địa chỉ để né cấm hay để cấm oan người khác");
  assert.equal(trustedIp(req({ "x-real-ip": "1.1.1.1" })), null);
  process.env.PHOENIX_TRUST_PROXY = "1";
  assert.equal(trustedIp(req({ "x-forwarded-for": "6.6.6.6, 1.1.1.1" })), "1.1.1.1", "tin proxy: lấy địa chỉ do chính proxy ghi thêm ở cuối");
  if (saved === undefined) delete process.env.PHOENIX_TRUST_PROXY; else process.env.PHOENIX_TRUST_PROXY = saved;
});

// ---------------- rà soát bảo mật: số viên shotgun, xuyên vật cản, tầm ném ----------------
import { HUMAN_SHAPE } from "../js/core/enemies.js";

test("shotgun: số viên trúng do máy chủ giới hạn theo cự ly, không tin số máy khách khai; người bắn thật không bị cắt oan", () => {
  const { shooter, target } = arena();                                                  // cách 12 m
  aimAt(shooter, bodyPoint(target));
  const spec = W.shotgun, g = new Guard(layout, 0);
  g.shoot("shotgun", 1);
  const near = { x: shooter.x, y: shooter.y, z: shooter.z + 2 };
  let clock = 5;
  const hit = (t, claimed) => { g.credit = 10; clock += 2; return g.hit({ ...shooter, yaw: 0, pitch: 0 }, t, "shotgun", claimed, clock); };
  const close = hit({ x: shooter.x, y: shooter.y, z: shooter.z + 3, shape: null }, spec.damage * 8);
  assert.equal(close.damage, spec.damage * 8, "ở 3 m cả 8 viên trúng được");
  const far = hit({ x: shooter.x, y: shooter.y, z: shooter.z + 28, shape: null }, spec.damage * 8);
  assert.ok(far && far.damage <= spec.damage * 3, `ở 28 m khai 8 viên chỉ được ${far && far.damage / spec.damage} viên`);
  assert.ok(near.z > 0);
  // mô phỏng viên đạn thật (phân phối chuẩn, như máy khách) rồi đếm: cắt oan phải rất hiếm
  let seed = 12345;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return (seed + 1) / 2 ** 32; };
  const gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(2 * Math.PI * rnd());
  let over = 0, total = 0;
  for (let d = 3; d <= 30; d += 1.5) {
    const cap = g._maxPellets(spec, HUMAN_SHAPE, d), sigma = d * Math.tan(spec.spread * Math.PI / 180);
    for (let t = 0; t < 4000; t++) {
      let n = 0;
      for (let i = 0; i < spec.pellets; i++) if (Math.abs(gauss() * sigma) <= HUMAN_SHAPE.r && Math.abs(gauss() * sigma) <= HUMAN_SHAPE.h / 2) n++;
      if (n > 0) { total++; if (n > cap) over++; }
    }
  }
  assert.ok(over / total < 0.005, `cắt oan ${(100 * over / total).toFixed(3)}% lượt trúng (phải dưới 0.5%)`);
});

/** Một vách mỏng cao hơn đầu người, hai bên đều thoáng: [điểm bên này, điểm bên kia, vector pháp tuyến hướng sang bên kia]. */
function thinWall() {
  const col = layout.col;
  for (const b of col.blocks) {
    if (b.ramp || b.y0 > 0.1 || b.y1 < 2.2) continue;
    const tx = b.x1 - b.x0, tz = b.z1 - b.z0;
    if (Math.min(tx, tz) > 0.5 || Math.max(tx, tz) < 3) continue;
    const alongX = tx > tz, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, half = (alongX ? tz : tx) / 2;
    for (let s = -1.5; s <= 1.5; s += 0.5) {
      const n = alongX ? [0, 1] : [1, 0], off = alongX ? [s, 0] : [0, s];
      const a = [cx + off[0] - n[0] * (half + 0.45), cz + off[1] - n[1] * (half + 0.45)], c = [cx + off[0] + n[0] * (half + 0.45), cz + off[1] + n[1] * (half + 0.45)];
      if ([a, c].every(([x, z]) => !col.blockedAt(x, z, 0.4) && !col.inside(x, 0.9, z) && col.ground(x, z, 0) === 0)) return { a, c, n, half };
    }
  }
  return null;
}

test("đi xuyên vách mỏng bằng một bước bị chặn, đi dọc theo vách thì không sao", () => {
  const wall = thinWall();
  assert.ok(wall, "bản đồ có vách mỏng để thử");
  const sim = { col: layout.col }, g = new Guard(layout, 0), me = { x: wall.a[0], y: 0, z: wall.a[1] };
  assert.ok(g.pose(sim, me, wall.a[0], 0, wall.a[1], 1));
  const through = g.pose(sim, me, wall.c[0], 0, wall.c[1], 1.1);                   // ~1 m trong 0.1 s: không vượt tốc độ, nhưng cắt qua vách
  assert.ok(g.log.some((l) => l.includes("xuyên vật cản")), `bước xuyên vách bị bác (nhật ký: ${g.log.join("; ")})`);
  assert.ok(Math.hypot(through[0] - wall.a[0], through[2] - wall.a[1]) < 0.01, "bị kéo về chỗ cũ");
  const g2 = new Guard(layout, 0), me2 = { x: wall.a[0], y: 0, z: wall.a[1] };
  g2.pose(sim, me2, wall.a[0], 0, wall.a[1], 1);
  const along = g2.pose(sim, me2, wall.a[0] - wall.n[1] * 0.5, 0, wall.a[1] + wall.n[0] * 0.5, 1.1);   // bước ngang song song với vách
  assert.deepEqual(g2.log, [], "đi dọc vách không bị phạt");
  assert.ok(Math.hypot(along[0] - wall.a[0], along[2] - wall.a[1]) > 0.4, "được đi tiếp");
});

test("ném vật: chỉ từ tầm tay (như máy khách thật), không từ xa, không sai độ cao, không từ bên kia vách", () => {
  const wall = thinWall();
  const sim = { col: layout.col }, g = new Guard(layout, 0), me = { x: wall.a[0], y: 0, z: wall.a[1] };
  const eye = [me.x, 1.7, me.z];
  const clientOrigin = [eye[0] + wall.n[0] * -0.6, eye[1] - 0.1, eye[2] + wall.n[1] * -0.6];     // máy khách: trước mắt 0.6 m, thấp 0.1 m (hướng ra xa vách)
  let t = 1;
  assert.ok(g.throwOk(sim, me, clientOrigin, t += 1), "ném đúng như máy khách thật");
  assert.ok(g.throwOk(sim, me, [eye[0] + wall.n[0] * 0.6, eye[1] - 0.1, eye[2] + wall.n[1] * 0.6], t += 1), "đứng sát vách ném vào vách: vẫn được (chỗ thả chạm vào vách)");
  assert.equal(g.throwOk(sim, me, [eye[0], eye[1], eye[2] + 3.5], t += 1), false, "xa tầm tay");
  assert.equal(g.throwOk(sim, me, [eye[0], eye[1] + 3, eye[2]], t += 1), false, "sai độ cao");
  assert.equal(g.throwOk(sim, me, [eye[0] + wall.n[0] * (wall.half * 2 + 0.85), eye[1], eye[2] + wall.n[1] * (wall.half * 2 + 0.85)], t += 1), false, "thả ở bên kia vách");
  assert.ok(g.log.some((l) => l.includes("xuyên vật cản")) && g.log.some((l) => l.includes("xa tầm tay")));
});
