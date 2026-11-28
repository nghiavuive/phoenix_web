// Tài khoản và cửa hàng skin: trang đăng nhập / đăng ký, thanh xu ở menu chính, lưới skin để mua và mặc.
import { SKINS, validName, validPassword } from "../core/skins.js";

const $ = (id) => document.getElementById(id);
const dots = (n) => Math.round(n).toLocaleString("vi-VN");
const hex = (n) => `#${n.toString(16).padStart(6, "0")}`;

export class Shop {
  /** menus: để chuyển trang; game: có account, sfx, save. */
  constructor(menus, game) {
    this.menus = menus;
    this.game = game;
    const click = (id, fn) => $(id).addEventListener("click", () => { game.sfx.unlock(); game.sfx.play("ui"); fn(); });
    click("btn-account", () => this.showAccount());
    click("btn-shop", () => this.showShop());
    click("btn-shop-2", () => this.showShop());
    click("btn-account-back", () => menus.showMain());
    click("btn-shop-back", () => menus.showMain());
    click("btn-register", () => this._submit(true));
    click("btn-logout", async () => { await game.account.logout(); this.showAccount("Đã đăng xuất."); });
    $("account-form").addEventListener("submit", (e) => { e.preventDefault(); this._submit(false); });
    $("room-server-2").value = game.save.server || "";
  }

  get account() { return this.game.account; }

  /** Thanh tên + số xu ở menu chính. */
  refresh() {
    const me = this.account.me;
    $("acc-name").textContent = me ? me.name : "Chơi với tư cách khách";
    $("acc-coins").hidden = !me;
    $("acc-coins").textContent = me ? dots(me.coins) : "";
    $("btn-account").textContent = me ? "Tài khoản" : "Đăng nhập";
    $("btn-shop").hidden = !me;
  }

  showAccount(note = "") {
    const me = this.account.me;
    this.menus._only("account");
    $("account-title").innerHTML = me ? `Xin <em>chào</em>` : `Đăng <em>nhập</em>`;
    $("account-lead").textContent = me ? `${me.name} · ${dots(me.coins)} xu · ${me.skins.length}/${SKINS.length} skin`
      : "Có tài khoản thì xu kiếm được và skin đã mua được giữ lại, dùng được ở mọi máy. Tài khoản nằm ở máy chủ phòng.";
    $("account-form").hidden = Boolean(me);
    $("account-out").hidden = !me;
    $("acc-server-row").hidden = this.game.sameOrigin;
    $("account-note").textContent = note;
  }

  async _submit(create) {
    const name = $("acc-user").value.trim(), password = $("acc-pass").value;
    const note = (text) => { $("account-note").textContent = text; };
    if (!this.game.sameOrigin) this.game.save.server = $("room-server-2").value.trim();
    if (!validName(name)) return note("Tên đăng nhập gồm 3–16 chữ cái không dấu, số hoặc dấu gạch dưới.");
    if (!validPassword(password)) return note("Mật khẩu dài từ 6 đến 64 ký tự.");
    for (const id of ["btn-login", "btn-register"]) $(id).disabled = true;
    note(create ? "Đang tạo tài khoản…" : "Đang đăng nhập…");
    try {
      await (create ? this.account.register(name, password) : this.account.login(name, password));
      this.game.saveSettings();
      $("acc-pass").value = "";
      this.showAccount(create ? "Tạo tài khoản xong. Bạn được tặng xu khởi đầu." : "");
    } catch (error) {
      note(error.message);
    } finally {
      for (const id of ["btn-login", "btn-register"]) $(id).disabled = false;
    }
  }

  // ---------- cửa hàng ----------
  showShop(note = "") {
    const me = this.account.me;
    if (!me) return this.showAccount("Hãy đăng nhập để mua skin.");
    this.menus._only("shop");
    $("shop-lead").textContent = `${dots(me.coins)} xu · skin chỉ đổi màu súng, không đổi sức mạnh. Kiếm xu bằng cách hạ địch, thắng PvP, vượt đợt và hoàn thành nhiệm vụ.`;
    $("shop-note").textContent = note;
    const list = $("skin-list");
    list.textContent = "";
    for (const skin of SKINS) {
      const owned = me.skins.includes(skin.id), on = me.equipped === skin.id;
      const card = document.createElement("button");
      card.type = "button";
      card.className = "skin";
      card.dataset.rarity = skin.rarity;
      card.setAttribute("aria-pressed", String(on));
      const colors = skin.colors ? [skin.colors.metal, skin.colors.accent, skin.colors.wood] : [0x363a44, 0xff7a1a, 0x7a4e2a];
      card.innerHTML = '<span class="swatch"></span><strong></strong><small></small><span class="price"></span>';
      for (const c of colors) { const i = document.createElement("i"); i.style.background = hex(c); card.firstChild.appendChild(i); }
      card.children[1].textContent = skin.name;
      card.children[2].textContent = skin.rarity;
      card.children[3].textContent = on ? "ĐANG DÙNG" : owned ? "ĐÃ CÓ · MẶC" : me.coins >= skin.price ? `${dots(skin.price)} XU` : `${dots(skin.price)} XU · chưa đủ`;
      card.addEventListener("click", () => this._pick(skin, owned, on));
      list.appendChild(card);
    }
  }

  async _pick(skin, owned, on) {
    this.game.sfx.unlock();
    if (on) return;
    try {
      if (owned) await this.account.equip(skin.id);
      else await this.account.buy(skin.id);
      if (!owned) await this.account.equip(skin.id);
      this.game.sfx.play("pickup");
      this.showShop(owned ? `Đã mặc skin ${skin.name}.` : `Đã mua và mặc skin ${skin.name}.`);
    } catch (error) {
      this.showShop(error.message);
    }
  }
}
