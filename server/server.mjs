// Máy chủ Project Phoenix: vừa phát trang game (index.html + js/), vừa làm máy chủ phòng qua WebSocket tại /ws.
// Chỉ cần đưa cả thư mục này lên một dịch vụ chạy Node.js là có địa chỉ để cả nhóm vào chơi.
//
//     npm install
//     npm start            (mặc định cổng 8080; dịch vụ đám mây tự đặt biến PORT)
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { createGzip } from "node:zlib";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";

import { config } from "../js/config.js";
import { Accounts } from "./accounts.mjs";
import { startDdns } from "./ddns.mjs";
import { Bucket } from "./guard.mjs";
import { Hub } from "./rooms.mjs";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".mp3": "audio/mpeg" };

const DATA = process.env.PHOENIX_DATA || path.join(ROOT, "data");

/**
 * Yêu cầu này đến từ chính máy chạy máy chủ không? Chỉ nhìn địa chỉ của kết nối thật (không tin tiêu đề do máy khách tự gửi),
 * và từ chối nếu có dấu hiệu đi qua proxy (khi đó mọi người đều "đến từ localhost") hoặc từ một trang web khác trong trình duyệt của admin.
 */
/**
 * Địa chỉ IP dùng để cấm người gian lận, hoặc null nếu không tin được. Không tin tiêu đề X-Forwarded-For tự khai (ai cũng giả được và né cấm);
 * chỉ khi chạy sau một proxy mình tin (đặt PHOENIX_TRUST_PROXY=1) mới lấy địa chỉ cuối chuỗi do chính proxy đó ghi thêm.
 * Sau proxy mà không đặt biến này thì mọi người cùng một địa chỉ, nên không cấm theo IP (vẫn cấm theo tài khoản).
 */
export function trustedIp(req) {
  const fwd = req.headers["x-forwarded-for"];
  if (!fwd) return req.headers["forwarded"] || req.headers["x-real-ip"] ? null : req.socket.remoteAddress || null;
  return process.env.PHOENIX_TRUST_PROXY === "1" ? String(fwd).split(",").pop().trim() || null : null;
}

export function isLocal(req) {
  const addr = req.socket.remoteAddress;
  if (!["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(addr)) return false;
  for (const h of ["x-forwarded-for", "forwarded", "x-real-ip", "x-forwarded-host", "via"]) if (req.headers[h]) return false;
  const origin = req.headers.origin;
  return !origin || /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin);
}

/** Đọc thân yêu cầu JSON nhỏ (tối đa 2 KB). */
function readJson(req) {
  return new Promise((ok, no) => {
    let size = 0; const parts = [];
    req.on("data", (c) => { size += c.length; if (size > 2048) { no(new Error("Yêu cầu quá lớn.")); req.destroy(); } else parts.push(c); });
    req.on("end", () => { try { ok(JSON.parse(Buffer.concat(parts).toString() || "{}")); } catch { no(new Error("Yêu cầu không đọc được.")); } });
    req.on("error", () => no(new Error("Lỗi mạng.")));
  });
}

export function startServer(port = Number(process.env.PORT) || 8080, { dataFile = path.join(DATA, "accounts.json"), accounts = new Accounts({ file: dataFile }) } = {}) {
  const hub = new Hub({ accounts });
  const limits = new Map();                              // ip -> xô giới hạn số yêu cầu API
  const apiOk = (ip) => {
    let b = limits.get(ip);
    if (!b) { if (limits.size > 5000) limits.clear(); b = new Bucket(2, 20, Date.now() / 1000); limits.set(ip, b); }
    return b.take(Date.now() / 1000);
  };

  /** Các đường /api/*: đăng ký, đăng nhập, xem ví, mua và đổi skin, báo kết quả chơi một mình. */
  async function api(req, res, name) {
    const ip = req.socket.remoteAddress || "?";
    const send = (code, body) => { res.writeHead(code, { "content-type": "application/json", "cache-control": "no-store" }); res.end(JSON.stringify(body)); };
    if (!apiOk(ip)) return send(429, { error: "Bạn thao tác quá nhanh, chờ một lát." });
    try {
      const token = String(req.headers.authorization || "").replace(/^Bearer /, "");
      if (req.method === "GET" && name === "rooms") return send(200, { rooms: hub.list(isLocal(req)) });
      if (req.method === "GET" && name === "whoami") return send(200, { admin: isLocal(req) });
      if (req.method === "GET" && name === "me") {
        const u = accounts.auth(token);
        return u ? send(200, { me: accounts.view(u) }) : send(401, { error: "Phiên đăng nhập đã hết hạn." });
      }
      if (req.method !== "POST") return send(405, { error: "Sai phương thức." });
      const body = await readJson(req);
      if (name === "register") return send(200, await accounts.register(String(body.name ?? ""), body.password, ip));
      if (name === "login") return send(200, await accounts.login(String(body.name ?? ""), body.password, ip));
      const u = accounts.auth(token);
      if (!u) return send(401, { error: "Bạn chưa đăng nhập." });
      if (name === "logout") { accounts.logout(token); return send(200, {}); }
      if (name === "buy") return send(200, { me: accounts.buy(u, String(body.skin)) });
      if (name === "equip") return send(200, { me: accounts.equip(u, String(body.skin)) });
      if (name === "mission") return send(200, accounts.reportMission(u, String(body.id), body.stars));
      if (name === "solo") return send(200, accounts.reportSolo(u, body.waves));
      return send(404, { error: "Không có chức năng này." });
    } catch (e) {
      send(400, { error: e.message || "Lỗi." });
    }
  }

  const http = createServer((req, res) => {
    const url = new URL(req.url, "http://x");
    res.setHeader("x-content-type-options", "nosniff");
    res.setHeader("referrer-policy", "no-referrer");
    if (url.pathname.startsWith("/api/")) {              // trang game có thể nằm ở nơi khác (hosting tĩnh): cho gọi API kèm tiêu đề Authorization, không dùng cookie nên không lo bị giả mạo chéo trang
      res.setHeader("access-control-allow-origin", "*");
      res.setHeader("access-control-allow-headers", "authorization, content-type");
      if (req.method === "OPTIONS") { res.writeHead(204); res.end(); return; }
      api(req, res, url.pathname.slice(5));
      return;
    }
    if (url.pathname === "/health") {                    // cho dịch vụ đám mây kiểm tra máy chủ còn sống
      res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
      res.end(JSON.stringify({ phoenix: true, rooms: hub.rooms.size }));
      return;
    }
    // chỉ phát đúng trang game và thư mục js/, không gì khác
    const rel = url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname.slice(1));
    const file = path.normalize(path.join(ROOT, rel));
    const allowed = file === path.join(ROOT, "index.html") || file.startsWith(path.join(ROOT, "js") + path.sep);
    if (!allowed || !TYPES[path.extname(file)] || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
      res.end("Không có trang này");
      return;
    }
    const ext = path.extname(file);
    const canGzip = [".js", ".html", ".css", ".json"].includes(ext) && (req.headers["accept-encoding"] || "").includes("gzip");
    // JS tĩnh: cache 1 giờ; index.html: no-cache (để game nhận build mới ngay)
    const cacheControl = rel === "index.html" ? "no-cache" : "public, max-age=3600";
    const headers = { "content-type": TYPES[ext], "cache-control": cacheControl };
    if (canGzip) headers["content-encoding"] = "gzip";
    res.writeHead(200, headers);
    if (rel === "index.html") {                          // đánh dấu vào trang: "trang này có sẵn máy chủ phòng", để game khỏi hỏi địa chỉ
      const html = readFileSync(file, "utf8").replace("<body>", '<body data-phoenix-server="1">');
      if (canGzip) { const gz = createGzip(); gz.pipe(res); gz.end(html); } else res.end(html);
      return;
    }
    const stream = createReadStream(file);
    if (canGzip) stream.pipe(createGzip()).pipe(res); else stream.pipe(res);
  });

  const wss = new WebSocketServer({ server: http, path: "/ws", maxPayload: 16 * 1024 });
  wss.on("connection", (socket, req) => {
    const bucket = new Bucket(120, 240, Date.now() / 1000);
    const conn = {
      send: (message) => { if (socket.readyState === 1 && socket.bufferedAmount < 1_000_000) socket.send(JSON.stringify(message)); },
      close: () => socket.close(),
      admin: isLocal(req),
      banIp: trustedIp(req),
      ip: trustedIp(req) || req.socket.remoteAddress || "?",     // giới hạn đoán mã admin: không tin X-Forwarded-For tự khai (đổi giá trị mỗi lần là hết giới hạn); sau proxy lạ thì đếm chung theo địa chỉ proxy
    };
    socket.on("message", (data) => {
      if (!bucket.take(Date.now() / 1000)) { socket.close(); return; }          // tràn gói tin: ngắt luôn
      let message;
      try { message = JSON.parse(data.toString()); } catch { socket.close(); return; }
      hub.receive(conn, message);
    });
    socket.on("close", () => hub.drop(conn));
    socket.on("error", () => hub.drop(conn));
  });

  const step = 1 / config.NET_TICK;
  let last = Date.now();
  const timer = setInterval(() => {
    const now = Date.now();
    hub.tick(Math.min((now - last) / 1000, 0.1));
    last = now;
  }, step * 1000);

  // Chơi từ máy nhà qua WiFi, IP mạng hay đổi: đặt PHOENIX_DDNS_DOMAIN + PHOENIX_DDNS_TOKEN (xem README) để có một địa chỉ
  // cố định (ten-ban.duckdns.org) luôn trỏ đúng máy này, bạn bè khỏi phải hỏi lại link mỗi khi mạng đổi IP.
  const ddns = startDdns({ domain: process.env.PHOENIX_DDNS_DOMAIN, token: process.env.PHOENIX_DDNS_TOKEN });

  return new Promise((ready) => {
    http.listen(port, () => ready({ hub, accounts, port: http.address().port,
      close: () => { clearInterval(timer); ddns.close(); accounts.flush(); wss.close(); http.close(); } }));
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { port } = await startServer();
  console.log(`Project Phoenix đang chạy: http://localhost:${port}  (máy chủ phòng tại /ws)`);
}
