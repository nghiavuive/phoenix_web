// Chế độ admin (chỉ máy chủ cấp, xem server/server.mjs isLocal): bay tự do, sơn lên bản đồ cho mọi người trong phòng cùng thấy,
// và hù người chơi bằng dòng chữ lớn giữa màn hình. Điều khiển (bàn phím + chuột):
//   WASD bay · Space lên · C xuống · Shift bay nhanh · chuột trái sơn · 1–5 chọn kiểu · Q đổi màu · R đổi cỡ
//   F kiểu chữ: đổi câu · G hù người chơi bằng câu đang chọn · Delete xoá hết sơn
//   B đặt bot (kẻ địch) ở chỗ tâm ngắm · N đổi loại bot · K xoá bot của admin
import { castRay, viewBasis } from "../core/ballistics.js";
import { PAINT_COLORS, PAINT_KINDS, PHRASES } from "./paint.js";

const T = window.THREE;

const SIZES = [0.8, 1.5, 2.6, 4.2];
const BOTS = [["grunt", "Lính"], ["runner", "Chạy nhanh"], ["shooter", "Xạ thủ"], ["brute", "Đồ tể"], ["mage", "Pháp sư"]];
const $ = (id) => document.getElementById(id);

export class AdminTool {
  constructor(game) {
    this.game = game;
    this.kind = 0; this.color = 0; this.size = 1; this.phrase = 0; this.bot = 0;
    this.cool = 0;
    this.keys = new Set();
    this.bar = $("adminbar");
    this._selected = null;        // { id, name } — player đang được chọn để freeze
    this._outlines = new Map();   // id -> outline mesh

    addEventListener("keydown", (e) => {
      if (!this.active) return;
      this.keys.add(e.code);
      if (e.code === "Delete") this.game.session.unpaint();
      else if (e.code === "KeyB" && !e.repeat) this._placeBot();
      else if (e.code === "KeyN" && !e.repeat) { this.bot = (this.bot + 1) % BOTS.length; this._label(); }
      else if (e.code === "KeyK" && !e.repeat) { this.game.session.unbot(); this.game.hud.toast("Đã xoá bot của admin"); }
      else if (e.code === "KeyH" && !e.repeat) this._fakeFreeze();
    });
    addEventListener("keyup", (e) => this.keys.delete(e.code));

    // Chuột phải: chọn player gần tâm màn hình để freeze
    addEventListener("contextmenu", (e) => {
      if (!this.active) return;
      e.preventDefault();
      this._selectPlayer();
    });
  }
  get active() { return Boolean(this.game.session && this.game.session.admin) && this.game.phase === "playing"; }

  /** Vào chế độ admin (hoặc quay lại từ menu tạm dừng): ẩn HUD và súng. */
  enter() {
    this.game.hud.show(false);
    this.game.arsenal.view.visible = false;
    this.bar.hidden = false;
    this._label();
  }
  leave() { this.bar.hidden = true; this.keys.clear(); this._clearOutlines(); this._selected = null; }

  _label() {
    const [, kind] = PAINT_KINDS[this.kind];
    const phraseTag = this.kind === 3 ? ' "' + PHRASES[this.phrase] + '"' : "";
    const selTag = this._selected ? ` · <span style="color:#ffe066">🎯 ${this._selected.name}</span>` : "";
    this.bar.innerHTML = `<b>ADMIN</b> · ${kind}${phraseTag} · <i style="background:${PAINT_COLORS[this.color]}"></i> · cỡ ${this.size + 1}/${SIZES.length} · bot: ${BOTS[this.bot][1]}${selTag}`
      + `<small>WASD bay · Space/C lên xuống · Shift nhanh · Chuột trái sơn · <b>Chuột phải: chọn player</b> · 1–5 kiểu · Q màu · R cỡ · F câu chữ · G hù · Del xoá sơn · B đặt bot · N đổi loại bot · K xoá bot · <b>H đóng băng giả</b></small>`;
  }

  /** Mỗi khung hình khi đang bay. */
  update(intent, dt) {
    const game = this.game, player = game.player, s = game.session;
    if (intent.select !== null && intent.select < PAINT_KINDS.length) { this.kind = intent.select; this._label(); }
    if (intent.switch) { this.color = (this.color + 1) % PAINT_COLORS.length; this._label(); }
    if (intent.reload) { this.size = (this.size + 1) % SIZES.length; this._label(); }
    if (intent.smoke) { this.phrase = (this.phrase + 1) % PHRASES.length; this._label(); }
    if (intent.grenade) { s.scare(PHRASES[this.phrase]); game.hud.toast("Đã hù người chơi"); }
    player.fly(intent, dt, (this.keys.has("Space") ? 1 : 0) - (this.keys.has("KeyC") ? 1 : 0), intent.sprint);
    s.sendPose(player.x, player.y, player.z, player.yaw, player.pitch);
    this.cool -= dt;
    if (intent.fire && this.cool <= 0) { this.cool = 0.14; this._paint(); }
    // Làm outline nhấp nháy + xóa nếu player rời phòng
    if (this._selected) {
      const p = game.session.players.get(this._selected.id);
      if (!p) { this._clearOutlines(); this._selected = null; this._label(); }
      else {
        for (const { mesh } of this._outlines.values())
          mesh.material.opacity = 0.3 + 0.25 * Math.abs(Math.sin(performance.now() / 300));
      }
    }
  }

  /** Đặt một bot (kẻ địch) ở chỗ tâm ngắm chạm; bot sẽ lao vào người chơi. */
  _placeBot() {
    const game = this.game, player = game.player;
    const hit = castRay(player.eye, viewBasis(player.yaw, player.pitch).forward, 80, game.solids, []);
    if (!hit.hitSomething) return;
    game.session.bot(BOTS[this.bot][0], hit.point[0], hit.point[2], hit.point[1]);
    game.hud.toast(`Đã đặt bot: ${BOTS[this.bot][1]}`);
  }

  /** Chuột phải: chọn player gần tâm màn hình nhất, thêm viền vàng sáng. */
  _selectPlayer() {
    const game = this.game, player = game.player, s = game.session;
    const fwd = viewBasis(player.yaw, player.pitch).forward;
    let best = null, bestDot = 0.90;    // cos(~26°): thoải hơn, dễ click
    for (const [id, p] of s.players) {
      if (id === s.me || !p.alive) continue;
      const dx = p.x - player.x, dy = (p.y + 0.9) - player.y, dz = p.z - player.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > 80) continue;
      const dot = (dx * fwd[0] + dy * fwd[1] + dz * fwd[2]) / dist;
      if (dot > bestDot) { bestDot = dot; best = { id, name: s.names.get(id) || id }; }
    }
    this._clearOutlines();
    if (!best) { this._selected = null; this._label(); game.hud.toast("Không có ai trong tầm nhìn"); return; }
    this._selected = best;
    // Thêm viền sáng vàng lên avatar
    const avatarView = game.views.avatars.get(best.id);
    if (avatarView) this._addOutline(best.id, avatarView.group);
    this._label();
    game.hud.toast(`Đã chọn: ${best.name} · Nhấn H để đóng băng giả`);
  }

  /** Thêm mesh viền sáng (outline) lên group của player được chọn. */
  _addOutline(id, group) {
    // Tạo một sphere lớn hơn một chút bao quanh player, render mặt trong để làm viền
    const geo = new T.SphereGeometry(0.6, 8, 8);
    const mat = new T.MeshBasicMaterial({ color: 0xffe066, side: T.BackSide, transparent: true, opacity: 0.55, depthWrite: false });
    const outline = new T.Mesh(geo, mat);
    outline.position.set(0, 0.9, 0);   // giữa người
    outline.scale.set(1.5, 1.8, 1.5);  // kéo dài theo chiều dọc
    group.add(outline);
    this._outlines.set(id, { mesh: outline, group });
  }

  /** Xoá tất cả viền đang hiện. */
  _clearOutlines() {
    for (const { mesh, group } of this._outlines.values()) { group.remove(mesh); mesh.geometry.dispose(); mesh.material.dispose(); }
    this._outlines.clear();
  }

  /** Gửi cảnh báo giả "đóng băng" cho player đang được chọn (chuột phải). */
  _fakeFreeze() {
    const game = this.game, s = game.session;
    if (!this._selected) { game.hud.toast("Chưa chọn ai · Chuột phải để chọn player"); return; }
    // Kiểm tra player còn trong phòng không
    const p = s.players.get(this._selected.id);
    if (!p || !p.alive) { game.hud.toast(`${this._selected.name} không còn trong phòng`); this._clearOutlines(); this._selected = null; this._label(); return; }
    s.fakeFreeze(this._selected.id);
    game.hud.toast(`Đã đóng băng giả: ${this._selected.name} ❄️`);
  }

  /** Sơn vào chỗ tâm ngắm chạm bề mặt đầu tiên (mặt đất, tường, mái, thân cây...). Tính bằng cùng bộ khối chắn đạn mà súng dùng. */
  _paint() {
    const game = this.game, player = game.player;
    const dir = viewBasis(player.yaw, player.pitch).forward;
    const hit = castRay(player.eye, dir, 60, game.solids, []);
    if (!hit.hitSomething) return;
    const [x, y, z] = hit.point, n = surfaceNormal(game.solids, hit.point, dir);
    // hệ toạ độ luật chơi (z hướng bắc) -> Three.js (z ngược dấu): đây là hệ mà mọi máy dựng nét sơn
    game.session.paint({ x, y, z: -z, n: [n[0], n[1], -n[2]], k: PAINT_KINDS[this.kind][0], c: this.color, s: SIZES[this.size],
      r: (Math.random() - 0.5) * 1.2, text: this.kind === 3 ? PHRASES[this.phrase] : "" });
  }
}

/** Pháp tuyến của bề mặt tại điểm trúng: mặt đất, hoặc mặt của khối/trụ gần điểm đó nhất; luôn quay về phía người nhìn. */
export function surfaceNormal(solids, p, dir) {
  let best = [0, 1, 0], err = p[1] < 0.03 ? 0 : 0.08;
  for (const c of solids) {
    if (c.type === "cyl") {
      const dx = p[0] - c.x, dz = p[2] - c.z, d = Math.hypot(dx, dz);
      if (p[1] >= c.y0 - 0.05 && p[1] <= c.y1 + 0.05) {
        if (Math.abs(p[1] - c.y1) < err || (err === 0.08 && Math.abs(p[1] - c.y1) < 0.05)) { best = [0, 1, 0]; err = Math.abs(p[1] - c.y1); }
        else if (Math.abs(d - c.r) < err) { best = [dx / (d || 1), 0, dz / (d || 1)]; err = Math.abs(d - c.r); }
      }
      continue;
    }
    const sn = Math.sin(c.rot), cs = Math.cos(c.rot), rx = p[0] - c.x, rz = p[2] - c.z;
    const l = [cs * rx - sn * rz, p[1] - c.y, sn * rx + cs * rz], half = [c.hx, c.hy, c.hz];
    if (l.some((v, i) => Math.abs(v) > half[i] + 0.06)) continue;
    for (let i = 0; i < 3; i++) {
      const e = Math.abs(Math.abs(l[i]) - half[i]);
      if (e < err) {
        err = e;
        const m = [0, 0, 0]; m[i] = Math.sign(l[i]) || 1;                           // pháp tuyến trong hệ của hộp, xoay ngược về hệ thế giới
        best = [cs * m[0] + sn * m[2], m[1], -sn * m[0] + cs * m[2]];
      }
    }
  }
  return best[0] * dir[0] + best[1] * dir[1] + best[2] * dir[2] > 0 ? best.map((v) => -v) : best;
}
