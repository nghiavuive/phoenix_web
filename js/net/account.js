// Tài khoản người chơi phía máy khách: nói chuyện với /api của máy chủ và nhớ mã phiên đăng nhập.
// Xu, skin và quyền sở hữu nằm ở máy chủ; ở đây chỉ giữ bản sao để hiển thị. Không có máy chủ thì chơi như khách.
const TOKEN_KEY = "project-phoenix-token";

const read = () => { try { return localStorage.getItem(TOKEN_KEY) || ""; } catch { return ""; } };
const write = (token) => { try { token ? localStorage.setItem(TOKEN_KEY, token) : localStorage.removeItem(TOKEN_KEY); } catch { /* trình duyệt chặn lưu: đăng nhập chỉ có hiệu lực tới khi tải lại trang */ } };

export class Account {
  /** base: hàm trả về địa chỉ trang của máy chủ (https://...), hoặc "" nếu chưa biết. */
  constructor(base) {
    this.base = base;
    this.token = read();
    this.me = null;                       // {name, coins, skins, equipped, missions} khi đã đăng nhập
    this.listeners = new Set();
  }
  get loggedIn() { return Boolean(this.me); }
  onChange(fn) { this.listeners.add(fn); }
  _set(me) { this.me = me; for (const fn of this.listeners) fn(me); }

  async _call(method, path, body) {
    const base = this.base();
    if (!base) throw new Error("Chưa có địa chỉ máy chủ. Nhập địa chỉ ở mục Phòng riêng trước.");
    let response;
    try {
      response = await fetch(`${base.replace(/\/+$/, "")}/api/${path}`, { method, headers: { "content-type": "application/json", ...(this.token ? { authorization: `Bearer ${this.token}` } : {}) },
        body: body ? JSON.stringify(body) : undefined });
    } catch { throw new Error("Không kết nối được tới máy chủ."); }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) { const error = new Error(data.error || "Máy chủ báo lỗi."); error.status = response.status; throw error; }
    return data;
  }

  /** Lúc mở game: có mã phiên cũ thì hỏi máy chủ xem còn dùng được không. Lỗi mạng thì im lặng (chơi như khách). */
  async restore() {
    if (!this.token || !this.base()) return;
    try { this._set((await this._call("GET", "me")).me); }
    catch (error) { if (error.status === 401) { this.token = ""; write(""); } }
  }
  async register(name, password) { return this._enter(await this._call("POST", "register", { name, password })); }
  async login(name, password) { return this._enter(await this._call("POST", "login", { name, password })); }
  _enter(data) { this.token = data.token; write(data.token); this._set(data.me); return data.me; }
  async logout() {
    try { await this._call("POST", "logout", {}); } catch { /* máy chủ không tới được: vẫn đăng xuất ở máy này */ }
    this.token = ""; write(""); this._set(null);
  }
  async buy(skin) { const d = await this._call("POST", "buy", { skin }); this._set(d.me); return d.me; }
  async equip(skin) { const d = await this._call("POST", "equip", { skin }); this._set(d.me); return d.me; }
  /** Báo kết quả nhiệm vụ / chơi đơn; trả về số xu nhận được (0 nếu chưa đăng nhập hoặc lỗi). */
  async reportMission(id, stars) { return this._report("mission", { id, stars }); }
  async reportSolo(waves) { return this._report("solo", { waves }); }
  async _report(path, body) {
    if (!this.loggedIn) return 0;
    try { const d = await this._call("POST", path, body); this._set(d.me); return d.gained; } catch { return 0; }
  }
  /** Máy chủ phòng báo thưởng cuối ván qua WebSocket: cập nhật bản sao hiển thị. */
  applyReward(m) { if (m && m.me) this._set(m.me); }
}
