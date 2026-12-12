// Phòng chơi: nhận người vào bằng mã, chạy mô phỏng (đúng bộ luật trong js/core mà bản chơi một mình đang dùng),
// phát trạng thái cho mọi máy. File này không biết gì về mạng: mỗi kết nối chỉ là một vật có send(obj) và close().
import { config } from "../js/config.js";
import { buildLayout } from "../js/core/layout.js";
import { DEFAULT_MAP, MAP_INFO } from "../js/core/map.js";
import { Simulation } from "../js/core/sim.js";
import { COIN } from "../js/core/skins.js";
import { createHash, timingSafeEqual } from "node:crypto";
import { Accounts } from "./accounts.mjs";
import { Bucket, Guard } from "./guard.mjs";

export const PROTOCOL = 1;
export const PAINT_KINDS = ["splat", "hand", "eye", "text", "scratch"];
const ADMIN_BOT_MAX = 10;           // số bot admin còn sống tối đa cùng lúc
const BAN_STEPS = [120, 1800, 86400];                                  // giây bị cấm: lần vi phạm thứ 1, 2, 3+
const LOOPBACK = /^(::1|127\.|::ffff:127\.)/;
const fmtWait = (s) => (s >= 3600 ? `${Math.ceil(s / 3600)} giờ` : s >= 60 ? `${Math.ceil(s / 60)} phút` : `${s} giây`);
const PAINT_MAX = 500;               // số nét sơn tối đa mỗi ván (cũ nhất bị bỏ khi đầy)
const MODES = ["coop", "pvp", "team"];
const num = (v, lo, hi) => { const n = Number(v); if (!Number.isFinite(n)) throw new Error("số không hợp lệ"); return Math.max(lo, Math.min(hi, n)); };
const vec3 = (v) => { if (!Array.isArray(v) || v.length < 3) throw new Error("vectơ không hợp lệ"); return [num(v[0], -1, 1), num(v[1], -1, 1), num(v[2], -1, 1)]; };
const vec = (v) => { if (!Array.isArray(v) || v.length < 3) throw new Error("vectơ không hợp lệ"); return [num(v[0], -200, 200), num(v[1], -200, 200), num(v[2], -200, 200)]; };

/** Chữ tự do (câu hù, chữ sơn): bỏ ký tự điều khiển và ký tự HTML, cắt theo độ dài cho phép. */
export function cleanText(raw, max) { return String(raw ?? "").replace(/[\x00-\x1f<>&"]/g, "").trim().slice(0, max); }

export function cleanName(raw, fallback) {
  const name = String(raw ?? "").replace(/[\u0000-\u001f<>&"]/g, "").trim().slice(0, 16);
  return name || fallback;
}

const QUICK_WAIT_SECS = 60;     // phòng Chơi nhanh: chờ tối đa 1 phút cho người khác vào cùng trước khi tự bắt đầu

class Room {
  constructor(code, mode, mapId = DEFAULT_MAP, hub = null, hidden = false, quick = false) {
    this.hub = hub;
    this.hidden = hidden;            // phòng ẩn: không hiện trong danh sách, chỉ vào được bằng mã (admin vẫn thấy)
    this.quick = quick;              // phòng tự tạo bởi Chơi nhanh: một mình thì không tự bấm Bắt đầu ngay được, phải chờ hết giờ hoặc có thêm người
    this.startedAt = 0;              // giờ thật lúc bắt đầu ván (giây), để tính xu
    this.code = code;
    this.mode = mode;
    this.mapId = MAP_INFO.some((m) => m.id === mapId) ? mapId : DEFAULT_MAP;
    this.members = new Map();        // id -> {conn, name, account, guard, admin}; admin chỉ xem và sơn, không có trong mô phỏng
    this.paints = [];                // các nét sơn của admin trong ván này
    this.owner = null;               // người được bấm Bắt đầu
    this.nextId = 1;
    this.snapT = 0;
    this.waitT = 1;                  // đếm ngược tới lần phát lại đếm giờ chờ kế tiếp cho phòng chờ (Chơi nhanh)
    this.waitUntil = 0;              // mốc giờ thật phòng Chơi nhanh tự bắt đầu, nếu còn một mình (0 = không áp dụng)
    this.idle = 0;                   // số giây phòng không có ai
    this._newSim();
  }
  _newSim() {
    this.sim = new Simulation(this.mode, buildLayout(null, this.mapId));
    this.rewarded = false;
    this.paints = [];
    for (const [id, m] of this.members) { if (m.admin) continue; this.sim.addPlayer(id, m.name); m.guard = new Guard(this.sim.layout, this.now()); }
    if (this.quick) this.waitUntil = this.now() + QUICK_WAIT_SECS;
  }

  /** Vào trận: dùng chung cho chủ phòng tự bấm Bắt đầu và cho phòng Chơi nhanh tự bắt đầu khi hết giờ chờ. */
  _startMatch() {
    this.sim.start();
    this.startedAt = this.now();
    this.broadcast({ t: "start" });
    this.roster();
  }

  now() { return this.hub ? this.hub.clock() : Date.now() / 1000; }

  /** Admin vào xem và sơn: không chiếm chỗ, không có nhân vật trong trận, vào được cả khi trận đang chạy. */
  joinAdmin(conn) {
    const id = this.nextId++;
    this.members.set(id, { conn, name: "ADMIN", account: null, admin: true, guard: new Guard(this.sim.layout, this.now()) });
    console.log(`[admin] vào phòng ${this.code} (${this.mode})`);
    conn.send({ t: "welcome", v: PROTOCOL, id, code: this.code, mode: this.mode, map: this.mapId, admin: true, paints: this.paints, account: null });
    this.roster();
    return id;
  }
  get playerCount() { let n = 0; for (const m of this.members.values()) if (!m.admin) n++; return n; }

  join(conn, rawName, account = null) {
    const id = this.nextId++, taken = new Set([...this.members.values()].map((m) => m.name));
    let name = account ? account.name : cleanName(rawName, `Người chơi ${id}`), n = 2;
    const base = name;
    while (taken.has(name)) name = `${base.slice(0, 13)} ${n++}`;
    this.members.set(id, { conn, name, account, guard: new Guard(this.sim.layout, this.now()) });
    this.sim.addPlayer(id, name);
    if (this.owner === null) this.owner = id;
    conn.send({ t: "welcome", v: PROTOCOL, id, code: this.code, mode: this.mode, map: this.mapId, account: account ? this.hub.accounts.view(account) : null });
    this.roster();
    return id;
  }

  leave(id) {
    if (!this.members.delete(id)) return;
    this.sim.removePlayer(id);
    const players = [...this.members].filter(([, m]) => !m.admin).map(([k]) => k);
    if (this.owner === id) this.owner = players.length ? Math.min(...players) : null;
    this.roster();
  }

  broadcast(message, skip = null) {
    for (const [id, m] of this.members) if (id !== skip) m.conn.send(message);
  }
  roster() {
    const wait = this.quick && !this.sim.started ? Math.max(0, Math.round(this.waitUntil - this.now())) : 0;
    this.broadcast({ t: "roster", players: [...this.members].filter(([, m]) => !m.admin)
      .map(([id, m]) => [id, m.name, this.sim.players.get(id)?.team ?? null]), owner: this.owner, mode: this.mode,
      started: this.sim.started, quick: this.quick, wait });
  }

  /** Một gói tin từ người chơi `id`. Gói sai định dạng thì ném lỗi, bên gọi bỏ qua. */
  handle(id, m) {
    const sim = this.sim, member = this.members.get(id), guard = member.guard, now = this.now();
    if (!guard.allow(now)) { this._punish(id); return; }
    if (member.admin) { this._admin(id, m, now); return; }
    const me = sim.players.get(id);
    switch (m.t) {
      case "paint": case "scare": case "unpaint": case "bot": case "unbot": guard.flag(now, 10, "dùng lệnh của admin"); break;       // người thường gửi lệnh admin: chắc chắn là kẻ gian
      case "pose": {
        if (!me) break;
        const yaw = num(m.yaw, -1e6, 1e6), pitch = num(m.pitch, -90, 90);
        const at = guard.pose(sim, me, num(m.x, -99, 99), num(m.y, 0, 30), num(m.z, -99, 99), now, yaw, pitch);
        if (at) sim.setPose(id, at[0], at[1], at[2], yaw, pitch);
        sim.setGuard(id, Boolean(m.g));
        sim.setCrouch(id, Boolean(m.c));
        break;
      }
      case "hit_enemy": {
        const e = sim.enemies.get(Number(m.id));
        if (!me || !e) break;
        const ok = guard.hit(me, { x: e.x, y: e.y, z: e.z, shape: e.spec.shape }, String(m.w), m.dmg, now);
        if (ok) sim.hitEnemy(id, e.id, ok.damage, ok.head, m.cause === "melee" ? "melee" : "gun");
        break;
      }
      case "hit_player": {
        const t = sim.players.get(Number(m.id));
        if (!me || !t) break;
        const ok = guard.hit(me, { x: t.x, y: t.y, z: t.z, shape: null }, String(m.w), m.dmg, now);
        if (ok) sim.hitPlayer(id, t.id, ok.damage, ok.head);
        break;
      }
      case "throw": {
        const o = vec(m.o), d = vec(m.d), len = Math.hypot(...d) || 1;
        if (!me || !guard.throwOk(sim, me, o, now)) break;                                        // phải ném từ tầm tay mình, không xuyên vật cản
        sim.throwItem(id, m.kind === "smoke" ? "smoke" : "grenade", o, d.map((v) => v / len));
        break;
      }
      case "shot":                                                       // chuyển cho máy khác vẽ vệt đạn, nghe tiếng súng
        if (Array.isArray(m.to) && guard.shoot(String(m.w || "rifle"), now)) this.broadcast({ t: "ev", e: [{ t: "shot", p: id, w: String(m.w || "rifle").slice(0, 12), from: vec(m.from), to: m.to.slice(0, 8).map(vec) }] }, id);
        break;
      case "start":
        // phòng Chơi nhanh, đang một mình, chưa hết 1 phút chờ: chưa cho tự bấm vào trận một mình (đợi thêm người hoặc hết giờ tự vào).
        if (id === this.owner && !sim.started && !(this.quick && this.playerCount < 2 && now < this.waitUntil)) this._startMatch();
        break;
      case "reset":                                                      // chủ phòng đưa cả phòng về phòng chờ để chơi ván mới
        if (id === this.owner) { this._newSim(); this.broadcast({ t: "reset" }); this.roster(); }
        break;
      default:
    }
    this._fakeFreeze(id);
    if (guard.kicked) this._punish(id);
  }

  /** Lệnh của admin: sơn lên bản đồ, hù, xoá sơn. Mọi giá trị đều được kiểm tra vì chính máy admin cũng có thể bị can thiệp. */
  _admin(id, m, now) {
    const guard = this.members.get(id).guard;
    if (m.t === "paint") {
      if (!guard.paintBucket) guard.paintBucket = new Bucket(25, 50, now);
      if (!guard.paintBucket.take(now)) return;
      const n = vec3(m.n), len = Math.hypot(...n) || 1;
      const stroke = { x: num(m.x, -150, 150), y: num(m.y, -5, 60), z: num(m.z, -150, 150), n: n.map((v) => +(v / len).toFixed(3)),
        k: PAINT_KINDS.includes(m.k) ? m.k : "splat", c: Math.floor(num(m.c, 0, 7)), s: +num(m.s, 0.3, 8).toFixed(2), r: +num(m.r, -7, 7).toFixed(2),
        text: m.k === "text" ? cleanText(m.text, 24) : "" };
      this.paints.push(stroke);
      if (this.paints.length > PAINT_MAX) this.paints.shift();
      this.broadcast({ t: "paint", p: stroke });
    } else if (m.t === "bot") {
      if (!guard.botBucket) guard.botBucket = new Bucket(3, 6, now);
      if (!guard.botBucket.take(now) || this.sim.adminEnemyCount >= ADMIN_BOT_MAX) return;
      const lim = config.ARENA_RADIUS - 1;
      this.sim.spawnEnemyAt(["grunt", "runner", "shooter", "brute", "mage"].includes(m.kind) ? m.kind : "grunt", num(m.x, -lim, lim), num(m.z, -lim, lim), m.y === undefined ? 0 : num(m.y, 0, 20));
    } else if (m.t === "unbot") {
      this.sim.clearAdminEnemies();
    } else if (m.t === "unpaint") {
      this.paints = [];
      this.broadcast({ t: "unpaint" });
    } else if (m.t === "scare") {
      const text = cleanText(m.text, 40);
      for (const [, o] of this.members) if (!o.admin) o.conn.send({ t: "ev", e: [{ t: "scare", text }] });
    } else if (m.t === "fake_freeze_cmd") {
      // Admin chủ động gửi cảnh báo giả cho một người cụ thể (không kick, không phạt)
      const target = String(m.target || "");
      const text = cleanText(m.text, 60) || "⚠️ Phát hiện thao tác bất thường · Bạn bị đứng im";
      const tgt = target ? this.members.get(target) : null;
      if (tgt && !tgt.admin) {
        console.warn(`[admin] fake_freeze → ${tgt.name} (phòng ${this.code})`);
        tgt.conn.send({ t: "ev", e: [{ t: "fake_freeze", why: text }] });
      }
    }
  }

  /** Điểm nghi ngờ đạt ngưỡng cảnh báo: gửi thông báo giả "bị đóng băng" — cheater thấy hoảng nhưng vẫn đi được, không biết mình đang bị theo dõi tiếp. */
  _fakeFreeze(id) {
    const m = this.members.get(id);
    if (!m || !m.guard.shouldWarn) return;
    const FAKE_MSGS = [
      `⚠️ Phát hiện thao tác bất thường · Bạn bị đứng im 5 giây`,
      `⚠️ Hệ thống phát hiện bất thường · Đang phân tích dữ liệu…`,
      `⚠️ Cảnh báo: tốc độ di chuyển vượt giới hạn · Đứng im`,
    ];
    const why = FAKE_MSGS[Math.floor(Math.random() * FAKE_MSGS.length)];
    console.warn(`[chống gian lận] cảnh báo giả → ${m.name} (phòng ${this.code}): nghi ngờ ${Math.round(m.guard.sus)}`);
    m.conn.send({ t: "ev", e: [{ t: "fake_freeze", why }] });
  }

  /** Người chơi vượt ngưỡng nghi ngờ: ghi nhật ký rồi đuổi. */
  _punish(id) {
    const m = this.members.get(id);
    if (!m || !m.guard.kicked) return;
    const reason = m.guard.log.join("; ");
    const secs = this.hub ? this.hub.strike(m.conn, m.account, reason) : 0;
    console.warn(`[chống gian lận] đuổi ${m.name} (phòng ${this.code}), cấm ${secs}s: ${reason}`);
    m.conn.send({ t: "refuse", why: `Bạn bị đưa ra khỏi phòng vì thao tác bất thường${secs ? ` và bị cấm vào phòng trực tuyến ${fmtWait(secs)}` : ""}.` });
    this.hub?.drop(m.conn);
    m.conn.close();
  }

  /** Ván vừa kết thúc: máy chủ tự tính xu từ số liệu nó tự giữ, rồi báo riêng từng người đã đăng nhập. */
  _reward(result) {
    if (this.rewarded || !this.hub) return;
    this.rewarded = true;
    const secs = this.now() - this.startedAt, rank = result.ranking;
    for (const [id, m] of this.members) {
      if (!m.account) continue;
      const r = rank.find((x) => x.id === id);
      if (!r || secs < COIN.minSeconds) { m.conn.send({ t: "reward", coins: 0, why: secs < COIN.minSeconds ? "Ván quá ngắn nên không tính xu." : "" }); continue; }
      let coins = r.kills * (result.mode === "pvp" ? COIN.pvpKill : COIN.perKill) + r.headshots * COIN.perHeadshot;
      if (result.mode === "coop") coins += Math.max(0, result.wave - 1) * COIN.perWave;
      if (result.mode === "pvp" && rank[0].id === id && r.kills > 0) coins += COIN.pvpWin;
      const gained = this.hub.accounts.award(m.account, coins, { cap: COIN.matchCap });
      m.conn.send({ t: "reward", coins: gained, me: this.hub.accounts.view(m.account) });
    }
  }

  tick(dt) {
    if (!this.members.size) { this.idle += dt; return; }
    this.idle = 0;
    if (this.quick && !this.sim.started) {
      const now = this.now();
      if (now >= this.waitUntil) this._startMatch();                 // hết 1 phút chờ: tự vào trận, kể cả vẫn một mình
      else if ((this.waitT -= dt) <= 0) { this.waitT = 1; this.roster(); }   // báo lại số giây còn lại cho phòng chờ, mỗi giây một lần
    }
    const events = this.sim.tick(dt);
    if (events.length) {
      this.broadcast({ t: "ev", e: events });
      const over = events.find((e) => e.t === "over");
      if (over) this._reward(over.result);
    }
    this.snapT -= dt;
    if (this.snapT <= 0 && this.sim.started) {
      this.snapT = 1 / config.NET_SNAPSHOT;
      this.broadcast(this.sim.snapshot());
    }
  }
}

/** Trung tâm quản lý mọi phòng. */
export class Hub {
  /** adminKey: mã bí mật cho quyền admin từ xa (đặt bằng biến môi trường PHOENIX_ADMIN_KEY, tối thiểu 12 ký tự); trống = chỉ admin từ localhost. */
  constructor({ maxRooms = 40, rng = Math.random, accounts = null, clock = () => Date.now() / 1000, adminKey = process.env.PHOENIX_ADMIN_KEY || "" } = {}) {
    this.adminKey = adminKey.length >= 12 ? createHash("sha256").update(adminKey).digest() : null;
    if (adminKey && !this.adminKey) console.warn("[admin] PHOENIX_ADMIN_KEY ngắn hơn 12 ký tự nên bị bỏ qua.");
    this.keyTries = new Map();       // ip -> {n, from}: giới hạn số lần đoán mã
    this.accounts = accounts || new Accounts();
    this.clock = clock;
    this.rooms = new Map();
    this.where = new Map();          // kết nối -> {room, id}
    this.maxRooms = maxRooms;
    this.rng = rng;
    this.bans = new Map();           // khoá ("acc:tên" hoặc "ip:địa chỉ") -> {strikes, until, last}: người bị đuổi vì gian lận không vào lại được ngay
  }

  /** Các khoá để cấm: tài khoản (nếu có) và địa chỉ IP thật (chỉ khi tin được, và không phải localhost: máy chạy máy chủ cũng là máy thử). */
  _banKeys(conn, account) {
    const keys = [];
    if (account) keys.push(`acc:${account.key}`);
    if (conn.banIp && !LOOPBACK.test(conn.banIp)) keys.push(`ip:${conn.banIp}`);
    return keys;
  }

  /** Ghi một lần vi phạm và trả về số giây bị cấm. Lần 1: 2 phút, lần 2: 30 phút, lần 3 trở đi: 24 giờ (trong vòng 24 giờ kể từ lần trước). IP chỉ bị cấm tối đa 30 phút vì có thể là mạng dùng chung. */
  strike(conn, account, reason = "") {
    const now = this.clock(), keys = this._banKeys(conn, account);
    let strikes = 1;
    for (const k of keys) { const b = this.bans.get(k); if (b && now - b.last < 86400) strikes = Math.max(strikes, b.strikes + 1); }
    const secs = BAN_STEPS[Math.min(strikes, BAN_STEPS.length) - 1];
    for (const k of keys) {
      const ip = k.startsWith("ip:");
      this.bans.set(k, { strikes, until: now + (ip ? Math.min(secs, 1800) : secs), last: now });
    }
    if (this.bans.size > 5000) for (const [k, b] of this.bans) if (b.until < now) this.bans.delete(k);
    if (account) this.accounts.ban(account, secs, conn.ip || "?", reason);
    return secs;
  }

  /** Còn bị cấm bao nhiêu giây (0 = không bị cấm). */
  banLeft(conn, account) {
    const now = this.clock();
    let left = account ? this.accounts.banLeft(account) : 0;
    for (const k of this._banKeys(conn, account)) { const b = this.bans.get(k); if (b) left = Math.max(left, b.until - now); }
    return Math.max(0, Math.ceil(left));
  }

  /** Một gói tin vừa tới từ kết nối `conn`. */
  receive(conn, m) {
    if (!m || typeof m !== "object") return;
    const seat = this.where.get(conn);
    try {
      if (seat) { seat.room.handle(seat.id, m); return; }
      if (m.v !== PROTOCOL) { conn.send({ t: "refuse", why: "Trang game và máy chủ đang khác phiên bản. Tải lại trang rồi thử lại." }); return; }
      if ((m.t === "create" || m.t === "quick" || (m.t === "join" && !m.admin)) && this._refuseBanned(conn, this.accounts.auth(m.token))) return;
      if (m.t === "create") {
        if (this.rooms.size >= this.maxRooms) { conn.send({ t: "refuse", why: "Máy chủ đang đầy phòng, thử lại sau ít phút." }); return; }
        let code;
        do { code = String(Math.floor(this.rng() * 9000) + 1000); } while (this.rooms.has(code));
        const room = new Room(code, MODES.includes(m.mode) ? m.mode : "coop", String(m.map || DEFAULT_MAP), this, Boolean(m.hidden));
        this.rooms.set(code, room);
        this.where.set(conn, { room, id: room.join(conn, m.name, this.accounts.auth(m.token)) });
      } else if (m.t === "quick") {
        // Chơi nhanh: mọi người bấm cùng lúc phải gom vào ĐÚNG MỘT phòng. Việc này chạy trong hàm xử lý gói tin,
        // vốn xử lý từng cái một, không xen vào nhau được — nên chọn/tạo phòng ở đây không bao giờ bị trùng như khi
        // máy khách tự hỏi /api/rooms rồi mới quyết định (hai máy hỏi cùng lúc có thể cùng thấy "chưa có phòng" và mỗi bên tự tạo một phòng riêng).
        const mode = MODES.includes(m.mode) ? m.mode : "coop";
        let room = null;
        for (const r of this.rooms.values()) {
          if (r.hidden || r.mode !== mode || r.sim.started || r.playerCount >= config.MAX_PLAYERS) continue;
          if (!room || r.playerCount > room.playerCount) room = r;         // ưu tiên phòng đã đông người để gom về một chỗ
        }
        if (!room) {
          if (this.rooms.size >= this.maxRooms) { conn.send({ t: "refuse", why: "Máy chủ đang đầy phòng, thử lại sau ít phút." }); return; }
          let code;
          do { code = String(Math.floor(this.rng() * 9000) + 1000); } while (this.rooms.has(code));
          room = new Room(code, mode, String(m.map || DEFAULT_MAP), this, false, true);   // quick = true: tự bắt đầu sau 1 phút nếu còn một mình
          this.rooms.set(code, room);
        }
        this.where.set(conn, { room, id: room.join(conn, m.name, this.accounts.auth(m.token)) });
      } else if (m.t === "join" && m.admin) {
        if (!this.isAdmin(conn, m.key)) { conn.send({ t: "refuse", why: "Không đủ quyền admin: mở game từ localhost trên máy chạy máy chủ, hoặc nhập đúng mã admin." }); return; }
        const room = this.rooms.get(String(m.code ?? "").trim());
        if (!room) { conn.send({ t: "refuse", why: "Không có phòng nào mang mã này." }); return; }
        this.where.set(conn, { room, id: room.joinAdmin(conn) });
      } else if (m.t === "join") {
        const room = this.rooms.get(String(m.code ?? "").trim());
        const why = !room ? "Không có phòng nào mang mã này." : room.playerCount >= config.MAX_PLAYERS ? "Phòng đã đủ người."
          : room.sim.started ? "Trận đang diễn ra, chờ ván sau nhé." : null;
        if (why) { conn.send({ t: "refuse", why }); return; }
        this.where.set(conn, { room, id: room.join(conn, m.name, this.accounts.auth(m.token)) });
      }
    } catch { /* gói tin sai định dạng: bỏ qua */ }
  }

  _refuseBanned(conn, account) {
    const left = this.banLeft(conn, account);
    if (!left) return false;
    conn.send({ t: "refuse", why: `Bạn đang bị cấm vào phòng trực tuyến thêm ${fmtWait(left)} vì thao tác bất thường.` });
    return true;
  }

  /** Kết nối này có quyền admin không: từ localhost, hoặc khai đúng mã bí mật (đoán sai quá 5 lần trong 10 phút thì khoá). */
  isAdmin(conn, key) {
    if (conn.admin) return true;
    if (!this.adminKey || typeof key !== "string") return false;
    const now = this.clock(), id = conn.ip || "?", t = this.keyTries.get(id);
    if (t && now - t.from < 600 && t.n >= 5) return false;
    const got = createHash("sha256").update(key).digest();
    if (timingSafeEqual(got, this.adminKey)) { this.keyTries.delete(id); return true; }
    this.keyTries.set(id, t && now - t.from < 600 ? { n: t.n + 1, from: t.from } : { n: 1, from: now });
    return false;
  }

  /** Danh sách phòng cho màn hình Phòng riêng. Người thường chỉ thấy phòng công khai; admin thấy cả phòng ẩn. */
  list(admin = false) {
    const out = [];
    for (const [code, room] of this.rooms) {
      if (room.hidden && !admin) continue;
      const owner = room.members.get(room.owner);
      out.push({ code, mode: room.mode, map: room.mapId, players: room.playerCount, max: config.MAX_PLAYERS, started: room.sim.started,
        owner: owner ? owner.name : "", hidden: room.hidden });
    }
    return out.sort((a, b) => Number(a.started) - Number(b.started) || b.players - a.players).slice(0, 30);
  }

  _close(room) {
    for (const [, m] of room.members) { this.where.delete(m.conn); m.conn.send({ t: "refuse", why: "Phòng gặp lỗi và đã đóng." }); m.conn.close(); }
  }

  /** Kết nối `conn` vừa đóng. */
  drop(conn) {
    const seat = this.where.get(conn);
    if (!seat) return;
    this.where.delete(conn);
    seat.room.leave(seat.id);
  }

  tick(dt) {
    for (const [code, room] of this.rooms) {
      try { room.tick(dt); }
      catch (error) { console.error(`[lỗi] phòng ${code} gặp lỗi và bị đóng:`, error); this._close(room); this.rooms.delete(code); continue; }   // một phòng hỏng không được kéo sập cả máy chủ
      if (room.idle > 60) this.rooms.delete(code);       // phòng trống quá 1 phút thì đóng
    }
  }
}
