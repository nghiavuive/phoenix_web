import { Rng } from "../rng.js";
import { finish, kit } from "./kit.js";

// =====================================================================================================
//  PHỐ ĐÊM: phố cổ Á Đông sau cơn mưa, mái ngói cong, đèn lồng đỏ, hẻm chợ, cầu đá qua kênh
// =====================================================================================================
export function phoDem() {
  const k = kit(), rng = new Rng(5120);
  const { box, ramp, house, wall, crate, stepRoof, barrier, post, lamp, stairs } = k;

  // ----- Đường chính lát đá: trục bắc-nam rộng, trục đông-tây hẹp hơn (phố Hàng) -----
  k.roads.push({ x0: -3.6, z0: -51, x1: 3.6, z1: 51, color: "#3b3e46", dash: false });
  k.roads.push({ x0: -51, z0: -2.6, x1: 51, z1: 2.6, color: "#44474f", dash: false });
  k.dirt.push(k.rect(-10, -34, 10, 34), k.rect(-34, -8, 34, 8));

  // ----- Kênh nước giữa phố (chạy theo trục đông-tây ở phía nam): mặt nước phản chiếu đèn lồng -----
  k.patches.push({ x0: -40, z0: -22, x1: -6, z1: -18, color: "#1b3344", y: 0.03, water: true });
  k.patches.push({ x0: -40, z0: -22.5, x1: -6, z1: -17.5, color: "#2a4a60", y: 0.015 });
  k.patches.push({ x0: 6, z0: -22, x1: 40, z1: -18, color: "#1b3344", y: 0.03, water: true });
  k.patches.push({ x0: 6, z0: -22.5, x1: 40, z1: -17.5, color: "#2a4a60", y: 0.015 });

  // bờ kênh viền gỗ (bậc thấp hơn STEP nên đi qua được, chỉ là trang trí)
  for (const [a, b] of [[-40, -6], [6, 40]]) {
    box("plank", a, -22.6, b, -22, 0, 0.45, { tint: "#5a4a36" });
    box("plank", a, -18, b, -17.4, 0, 0.45, { tint: "#5a4a36" });
  }

  // cầu đá qua kênh ở hai bên trục chính (đi qua được, có lan can)
  for (const cx of [-6, 6]) {
    const sign = cx < 0 ? -1 : 1;
    box("slab", cx - 1.8 * sign, -22.6, cx + 1.8 * sign, -17.4, 0.5, 0.8, { tint: "#8a847a" });   // mặt cầu
    box("rail", cx - 1.8 * sign, -22.6, cx + 1.8 * sign, -22.3, 0.8, 1.55, { tint: "#5c5247" });
    box("rail", cx - 1.8 * sign, -17.7, cx + 1.8 * sign, -17.4, 0.8, 1.55, { tint: "#5c5247" });
    post(cx - 1.6 * sign, -22.45, 1.55, 2.45, 0.22, "#3a3328");                                     // trụ đèn lồng ở hai đầu cầu
    post(cx + 1.6 * sign, -17.55, 1.55, 2.45, 0.22, "#3a3328");
    k.lights.push([cx - 1.6 * sign, 2.45, -22.45, 2.2, 0.8], [cx + 1.6 * sign, 2.45, -17.55, 2.2, 0.8]);
  }

  // ----- Phố chợ (tây bắc): dãy quán nhỏ sát nhau, mái cong, bàn gỗ -----
  for (const [cz, door] of [[10.5, "s"], [17, "s"], [23.5, "s"]]) {
    const x0 = -32, x1 = -24;
    house(x0, cz - 2.4, x1, cz + 2.4, { door, h: 2.6, tint: rng.random() < 0.5 ? "#c7a76a" : "#b89a60", roof: "#7a2a1c", windows: true });
    box("plank", x0 - 2.6, cz - 1.4, x0, cz + 1.4, 0, 0.78, { tint: "#6a4a2c" });                   // sạp bày hàng trước cửa
    for (const [bx, bz] of [[x0 - 2.0, cz - 0.9], [x0 - 2.0, cz + 0.9]]) k.circles.push([bx, bz, 0.25, 0.78]);
    k.lights.push([x0 - 2.4, 2.3, cz, 1.8, 0]);
  }
  // dãy đối diện: nhà hai tầng có ban công (sàn cao đi lên được)
  const B = { x0: -17, x1: -9, z0: 10, z1: 25, h: 2.9 };
  wall("wall", B.x0, B.z0, B.x1, B.z0 + 0.3, B.h, [{ at: -13, w: 2.4, y0: 0, y1: 2.3 }], { tint: "#d1b58a" });
  wall("wall", B.x0, B.z1 - 0.3, B.x1, B.z1, B.h, [{ at: -14, w: 1.2, y0: 0.9, y1: 2.0 }, { at: -11, w: 1.2, y0: 0.9, y1: 2.0 }], { tint: "#d1b58a" });
  wall("wall", B.x0, B.z0 + 0.3, B.x0 + 0.3, B.z1 - 0.3, B.h, [{ at: 17, w: 1.2, y0: 0.9, y1: 2.0 }], { tint: "#d1b58a" });
  wall("wall", B.x1 - 0.3, B.z0 + 0.3, B.x1, B.z1 - 0.3, B.h, [{ at: 17, w: 1.2, y0: 0.9, y1: 2.0 }], { tint: "#d1b58a" });
  box("slab", B.x0, B.z0, B.x1 + 2.4, B.z1, B.h, B.h + 0.25, { tint: "#8a4a30" });                   // ban công thò ra
  box("rail", B.x0, B.z1 - 0.2, B.x1 + 2.4, B.z1, B.h + 0.25, B.h + 1.2, { tint: "#5a3a24" });
  box("rail", B.x0, B.z0, B.x1 + 2.4, B.z0 + 0.2, B.h + 0.25, B.h + 1.2, { tint: "#5a3a24" });
  box("rail", B.x1 + 2.2, B.z0, B.x1 + 2.4, B.z1, B.h + 0.25, B.h + 1.2, { tint: "#5a3a24" });
  stairs(-9, 24.6, -5, 25.6, "x", 1, 3, B.h + 0.25, "#8a7a60");
  k.decks.push({ id: "balcony", name: "ban công phố cổ", top: B.h + 0.25, areas: [[B.x1, B.z0, B.x1 + 2.4, B.z1]], path: [[-4.4, 25.1], [B.x1 + 1.2, 25.1], [B.x1 + 1.2, 17.5]] });
  stepRoof(B.x0, B.z0, B.x1, B.z1, B.h, "#7a2a1c", 0.6);                                             // mái ngói đỏ trên tầng 2 (phía trong)
  for (const [x, z] of [[B.x0 - 1, B.z0 + 2.5], [B.x0 - 1, B.z1 - 2.5], [B.x1 + 2.4, B.z0 + 2.5], [B.x1 + 2.4, B.z1 - 2.5]]) {
    post(x, z, 0, B.h + 0.25, 0.3, "#7a3a24"); k.lights.push([x, B.h + 0.1, z, 1.4, 0]);
  }
  k.zone("PHỐ CHỢ", -34, 8, -8, 26);

  // ----- Chùa nhỏ (đông bắc): sân lát đá, bậc thang lên gian chính, mái cong ba lớp -----
  stairs(10, 10, 20, 12, "z", 1, 2, 0.6, "#a8a090");
  box("slab", 10, 12, 32, 24, 0, 0.6, { tint: "#a8a090" });                                          // nền sân
  for (const [x, z] of [[13, 15], [29, 15], [13, 21], [29, 21]]) post(x, z, 0.6, 3.6, 0.5, "#7a2a1c");
  box("slab", 11, 13, 31, 23, 3.6, 3.9, { tint: "#8a4a30" });                                        // trần gian chính
  stepRoof(11, 13, 31, 23, 3.9, "#5a1810", 1.0);                                                     // mái cong ba lớp
  box("crate", 20, 17, 22, 20, 0.6, 1.8, { tint: "#c4932a" });                                       // bàn thờ vàng
  // hai đèn lồng lớn treo trước cửa
  for (const [x, z] of [[14.5, 12.8], [27.5, 12.8]]) { post(x, z, 0, 4.2, 0.18, "#3a3328"); k.lights.push([x, 3.4, z, 2.6, 0]); }
  k.zone("CHÙA PHỐ", 8, 9, 33, 25);

  // ----- Xóm trọ (tây nam, dưới kênh): dãy nhà tôn thấp, hẻm hẹp -----
  house(-32, -32, -24, -24, { door: "n", tint: "#9fa1a4", roof: "#3f2b20", h: 2.4, windows: true });
  house(-23, -32, -15, -24, { door: "n", tint: "#a8a9ab", roof: "#3f2b20", h: 2.4, windows: true });
  house(-14, -32, -6, -24, { door: "n", tint: "#9b9d9f", roof: "#3f2b20", h: 2.4, windows: true });
  for (const [x, z] of [[-31.4, -22.8], [-24.4, -22.8], [-15.4, -22.8], [-6.6, -22.8]]) { crate(x, z, 1, "#5f554a"); k.lights.push([x + 0.5, 2.2, z, 1.3, 0]); }   // thùng kê bên cạnh cửa, không chắn lối ra vào
  k.zone("XÓM TRỌ", -34, -33, -4, -22);

  // ----- Nhà hàng mì (đông nam): quán rộng, mái che, bàn ghế, bếp -----
  for (const [x, z] of [[12, -16], [28, -16], [12, -8], [28, -8]]) post(x, z, 0, 3.0, 0.3, "#7a4a2a");
  box("slab", 11, -16.3, 29, -7.7, 3.0, 3.25, { tint: "#7a2a1c" });                                   // mái hiên
  stepRoof(11, -16.3, 29, -7.7, 3.25, "#5a1810", 0.6);
  for (const [x, z] of [[15, -14], [21, -14], [25, -14], [15, -10], [21, -10], [25, -10]]) {
    box("plank", x - 0.9, z - 0.9, x + 0.9, z + 0.9, 0, 0.78, { tint: "#8a5a2a" });                   // bàn tròn (dạng vuông để va chạm đơn giản)
    for (const [bx, bz] of [[x - 0.75, z - 0.75], [x + 0.75, z + 0.75], [x - 0.75, z + 0.75], [x + 0.75, z - 0.75]]) k.circles.push([bx, bz, 0.18, 0.78]);
  }
  box("plank", 11, -16.2, 14, -11, 0, 1.0, { tint: "#6a4a2a" });                                      // bếp dài
  for (const [x, z] of [[12.5, -15.4], [12.5, -14], [12.5, -12.6]]) k.lights.push([x, 1.2, z, 0.9, 0]);
  k.zone("QUÁN MÌ", 10, -17, 30, -7);

  // ----- Vườn tre (đông, giữa chùa và quán mì): hàng tre dày làm chỗ nấp -----
  for (let i = 0; i < 14; i++) {
    const x = 34 + rng.uniform(-1.5, 1.5), z = -3 + i * 1.6 + rng.uniform(-0.3, 0.3);
    if (Math.abs(z) < 2) continue;
    k.circles.push([x, z, 0.22, 4.5]);
    k.props.push({ kind: "tree", x, z, scale: rng.uniform(0.6, 0.9), rotation: rng.uniform(0, 360), look: Math.floor(rng.uniform(0, 2 ** 31)) });
  }
  k.zone("VƯỜN TRE", 32, -14, 37, 10);

  // ----- Ngã tư trung tâm: bốn cột đèn lồng góc, giữa ngã tư để trống cho mục tiêu "giữ ngã tư" -----
  for (const [x, z] of [[-5.5, 5.5], [5.5, 5.5], [-5.5, -5.5], [5.5, -5.5]]) { post(x, z, 0, 3.6, 0.22, "#3a3328"); k.lights.push([x, 3.5, z, 1.9, 0]); }
  for (const [x, z, a] of [[-5.2, 7, "x"], [5.2, 7, "x"]]) k.barrier(x, z, a, "#5a4a36");

  // ----- Đèn lồng đỏ dọc hai bên trục chính: dãy đèn trên không -----
  for (let i = -40; i <= 40; i += 6) {
    if (Math.abs(i) < 10) continue;
    for (const x of [-4.2, 4.2]) k.lights.push([x, 2.6, i, 1.4, 0]);
  }
  for (let i = -40; i <= 40; i += 6) {
    if (Math.abs(i) < 10) continue;
    for (const z of [-4.2, 4.2]) k.lights.push([i, 2.6, z, 1.4, 0]);
  }

  // ----- Vũng nước mưa: những đốm phản chiếu lác đác trên đường -----
  for (let i = 0; i < 18; i++) {
    const x = rng.uniform(-45, 45), z = rng.uniform(-45, 45);
    if (Math.hypot(x, z) < 8) continue;
    k.patches.push({ disc: [x, z, rng.uniform(0.6, 1.4)], color: "#2a3240", y: 0.014, water: true });
  }

  const avoid = [...k.zones, k.rect(-5, -52, 5, 52), k.rect(-52, -4, 52, 4), k.rect(-10, -10, 10, 10),
    k.rect(-42, -24, 42, -16)];                                                                       // tránh thả cây vào kênh
  k.scatter(rng, { count: 10, kind: "tree", avoid, scale: [0.7, 1.1], radius: 0.4, inner: 16, outer: 42 });
  k.scatter(rng, { count: 4, kind: "rock", avoid, gap: 4, scale: [0.5, 0.9], radius: 0.7, height: 1, inner: 16, outer: 40 });

  return finish(k, "pho_dem", "Phố đêm mưa", {
    seed: 5120, spawn: [0, 4], crosswalk: false,
    theme: {
      sky: { top: "#0b1222", mid: "#1a2238", horizon: "#3a2436" }, fog: ["#1a1f32", 42, 160],
      sun: [-0.3, 0.7, 0.65], sunWarm: [0.48, 0.4, 0.55], shadeCool: [0.18, 0.22, 0.34],
      grass: "#2a3140", gravel: "#3a3e46", asphalt: "#44474f",
      mountains: ["#2a2a3a", "#36364a", "#242436"], snowCaps: false, treeStyle: "round",
      treeColors: ["#2e5a3a", "#3f7a48", "#265030", "#508a5a"],
      clouds: 10, stars: true,
      sunColor: ["rgba(255,180,120,1)", "rgba(255,110,70,0.5)"],
      grassBlades: ["#2f4a3a", "#3a5848", "#263c30"], lampBoost: 2.0,
    },
  });
}
