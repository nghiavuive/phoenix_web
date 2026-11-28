// Nét sơn của admin trên bản đồ: mỗi nét là một tấm dán phẳng (decal) áp sát bề mặt, vẽ bằng canvas nên không cần ảnh.
// Mọi máy dựng cùng một nét từ cùng số liệu (nét ngẫu nhiên lấy từ vị trí nét) nên ai cũng thấy y hệt nhau.
const T = window.THREE;

export const PAINT_COLORS = ["#c8101a", "#f6f1e9", "#0d0d10", "#ff7a1a", "#3df06b", "#a23bff", "#ffe14d", "#2fb7ff"];
export const PAINT_KINDS = [["splat", "Vệt máu"], ["hand", "Dấu tay"], ["eye", "Con mắt"], ["text", "Chữ"], ["scratch", "Vết cào"]];
export const PHRASES = ["TÔI ĐANG NHÌN BẠN", "ĐỪNG QUAY LẠI", "CHẠY ĐI", "NÓ Ở SAU LƯNG BẠN", "KHÔNG AI THOÁT ĐƯỢC"];
const MAX = 500;
const SIZE = 256;

function seeded(x, y, z) {                                // số ngẫu nhiên lặp lại được từ vị trí nét
  let h = Math.floor(x * 131 + y * 197 + z * 241) | 0;
  return () => { h = (h * 1664525 + 1013904223) | 0; return ((h >>> 8) & 0xffff) / 0xffff; };
}

function draw(stroke) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const g = canvas.getContext("2d"), rnd = seeded(stroke.x, stroke.y, stroke.z), color = PAINT_COLORS[stroke.c % PAINT_COLORS.length], mid = SIZE / 2;
  g.fillStyle = color; g.strokeStyle = color; g.lineCap = "round"; g.lineJoin = "round";
  if (stroke.k === "splat") {
    g.beginPath(); g.arc(mid, mid, 46 + rnd() * 14, 0, Math.PI * 2); g.fill();
    for (let i = 0; i < 16; i++) {                         // tia bắn ra và giọt rơi
      const a = rnd() * Math.PI * 2, d = 50 + rnd() * 60, r = 4 + rnd() * 14;
      g.beginPath(); g.arc(mid + Math.cos(a) * d, mid + Math.sin(a) * d, r, 0, Math.PI * 2); g.fill();
      g.lineWidth = r * 0.8; g.beginPath(); g.moveTo(mid, mid); g.lineTo(mid + Math.cos(a) * d * 0.9, mid + Math.sin(a) * d * 0.9); g.stroke();
    }
    g.lineWidth = 12;                                      // vệt chảy xuống
    for (let i = 0; i < 3; i++) { const x = mid - 30 + rnd() * 60; g.beginPath(); g.moveTo(x, mid + 20); g.lineTo(x + (rnd() - 0.5) * 8, mid + 90 + rnd() * 50); g.stroke(); }
  } else if (stroke.k === "hand") {
    g.beginPath(); g.ellipse(mid, mid + 34, 44, 52, 0, 0, Math.PI * 2); g.fill();
    g.lineWidth = 17;
    for (let i = 0; i < 5; i++) {
      const a = (-80 + i * 40) * Math.PI / 180 - Math.PI / 2 + (i === 0 ? -0.4 : 0), len = i === 0 ? 62 : 84 - Math.abs(i - 2) * 6;
      g.beginPath(); g.moveTo(mid + Math.cos(a) * 30, mid + 20 + Math.sin(a) * 30); g.lineTo(mid + Math.cos(a) * (30 + len), mid + 20 + Math.sin(a) * (30 + len)); g.stroke();
    }
    g.lineWidth = 7; g.beginPath(); g.moveTo(mid - 14, mid + 80); g.lineTo(mid - 20, mid + 118); g.moveTo(mid + 18, mid + 84); g.lineTo(mid + 20, mid + 120); g.stroke();
  } else if (stroke.k === "eye") {
    g.fillStyle = "#f6f1e9"; g.beginPath(); g.moveTo(14, mid); g.quadraticCurveTo(mid, 22, SIZE - 14, mid); g.quadraticCurveTo(mid, SIZE - 22, 14, mid); g.fill();
    g.strokeStyle = "#7a0a10"; g.lineWidth = 2;
    for (let i = 0; i < 14; i++) { const a = rnd() * Math.PI * 2; g.beginPath(); g.moveTo(mid + Math.cos(a) * 40, mid + Math.sin(a) * 28); g.lineTo(mid + Math.cos(a) * 112, mid + Math.sin(a) * 50); g.stroke(); }
    g.fillStyle = color; g.beginPath(); g.arc(mid, mid, 40, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#050506"; g.beginPath(); g.ellipse(mid, mid, 11, 30, 0, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#fff"; g.beginPath(); g.arc(mid - 14, mid - 14, 6, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "#0d0d10"; g.lineWidth = 8; g.beginPath(); g.moveTo(14, mid); g.quadraticCurveTo(mid, 22, SIZE - 14, mid); g.quadraticCurveTo(mid, SIZE - 22, 14, mid); g.stroke();
  } else if (stroke.k === "scratch") {
    g.lineWidth = 14;
    for (let i = 0; i < 4; i++) { const x = 52 + i * 46 + rnd() * 10; g.beginPath(); g.moveTo(x, 18); g.bezierCurveTo(x + 14, 90, x - 16, 150, x + 10, SIZE - 18); g.stroke(); }
  } else {                                                 // chữ: chiếm bề ngang tấm dán, tấm dán được kéo dài theo số chữ
    const text = stroke.text || "...";
    canvas.width = Math.min(2048, Math.max(256, text.length * 56)); canvas.height = 128;
    const t = canvas.getContext("2d");
    t.font = "900 92px Impact, 'Arial Black', sans-serif"; t.textAlign = "center"; t.textBaseline = "middle";
    t.lineJoin = "round"; t.lineWidth = 14; t.strokeStyle = "rgba(0,0,0,0.85)"; t.strokeText(text, canvas.width / 2, 64);
    t.fillStyle = color; t.fillText(text, canvas.width / 2, 64);
  }
  const texture = new T.CanvasTexture(canvas);
  texture.anisotropy = 4;
  return { texture, aspect: canvas.width / canvas.height };
}

export class PaintLayer {
  constructor(scene) {
    this.group = new T.Group();
    scene.add(this.group);
    this.items = [];
    this.cache = new Map();
  }

  /** stroke: {x, y, z, n: [nx, ny, nz], k, c, s, r, text} theo toạ độ Three.js (cùng hệ ở mọi máy). */
  add(stroke) {
    const key = stroke.k === "text" ? `t|${stroke.c}|${stroke.text}` : `${stroke.k}|${stroke.c}|${Math.round(stroke.x * 131 + stroke.y * 197 + stroke.z * 241)}`;
    let entry = this.cache.get(key);
    if (!entry) { entry = draw(stroke); this.cache.set(key, entry); if (this.cache.size > 120) { const first = this.cache.keys().next().value; this.cache.get(first).texture.dispose(); this.cache.delete(first); } }
    const material = new T.MeshBasicMaterial({ map: entry.texture, transparent: true, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, fog: true });
    const mesh = new T.Mesh(PLANE, material);
    const n = new T.Vector3(stroke.n[0], stroke.n[1], stroke.n[2]).normalize();
    mesh.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), n);
    mesh.rotateZ(stroke.r || 0);
    mesh.position.set(stroke.x + n.x * 0.04, stroke.y + n.y * 0.04, stroke.z + n.z * 0.04);
    const h = stroke.k === "text" ? stroke.s * 0.4 : stroke.s;          // chữ thấp hơn các hình để dòng dài không tràn cả sân
    mesh.scale.set(h * entry.aspect, h, 1);
    mesh.renderOrder = 5;
    this.group.add(mesh);
    this.items.push(mesh);
    if (this.items.length > MAX) this.remove(this.items[0]);
  }
  remove(mesh) { this.group.remove(mesh); mesh.material.dispose(); this.items.splice(this.items.indexOf(mesh), 1); }
  clear() { for (const m of [...this.items]) this.remove(m); }
}
const PLANE = new T.PlaneGeometry(1, 1);
