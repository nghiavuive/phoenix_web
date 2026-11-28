# Project Phoenix - bản web

Game bắn súng góc nhìn thứ nhất phong cách low-poly, chạy thẳng trong trình duyệt trên máy tính và điện thoại.

- **Chơi một máy:** Sinh tồn, Đoàn kết với 2 đồng đội máy, PvP với 3 đối thủ máy, **Nhiệm vụ** có mục tiêu.
- **5 bản đồ:** Khu công nghiệp, Làng quê, Trạm radar sa mạc, Căn cứ băng giá (đêm tuyết), Phố đêm mưa (phố cổ Á Đông, đèn lồng đỏ).
- **9 nhiệm vụ** trên cả 5 bản đồ: thu thập dữ liệu, giữ chốt, hạ trùm, rút lui; xong nhiệm vụ trước mới mở nhiệm vụ sau, tối đa 3 sao mỗi nhiệm vụ.
- **5 loại địch:** Lính, Chạy nhanh, Xạ thủ, Đồ tể (trùm) và Pháp sư (áo choàng xanh, mũ nhọn, đứng xa bắn đạn phép, từ đợt 5).
- **Đồ hoạ cao:** bóng đổ thật (nắng chiếu qua cửa, mái, cây), vân bề mặt, cỏ, mây, bầu trời đêm có sao. Điện thoại tự dùng mức thấp cho nhẹ.
- **Phòng riêng qua mạng:** tạo phòng Đoàn kết hoặc PvP trên bản đồ bạn chọn, đọc mã 4 số cho bạn bè, tối đa 6 người.
- Bản đồ nhiều tầng, 8 vũ khí + lựu đạn + bom khói, ngắm bắn, bắn tỉa có ống ngắm.

## Chạy game

Cần Node.js 18 trở lên.

```
npm install
npm start
```

Mở `http://localhost:8080`. Chương trình này làm hai việc cùng lúc: phát trang game và làm máy chủ phòng.

- **Chơi chung trong cùng wifi:** các máy khác mở `http://<địa chỉ IP của máy đang chạy>:8080` (ví dụ `http://192.168.1.107:8080`), vào **Phòng riêng**. Không cần đưa gì lên mạng.
- **Chỉ chơi một máy, không cần phòng:** có thể đăng riêng `index.html` + thư mục `js/` lên bất kỳ dịch vụ web tĩnh nào.

## Chơi khác mạng ngay từ máy nhà, địa chỉ cố định dù WiFi đổi IP

Nếu không muốn đưa lên Render/Fly (mục dưới) mà vẫn muốn bạn bè ở nhà khác vào chơi được qua máy mình đang chạy, cần hai việc: **mở cổng** (port forward) và **một địa chỉ không đổi** dù nhà mạng cấp lại IP công khai.

1. **Port forward** trên router: trỏ cổng `8080` (TCP) tới IP nội bộ của máy đang chạy `npm start`. Cách làm tuỳ hãng router (tìm "port forwarding" trong trang quản trị router, thường là `192.168.1.1`).
2. **Đăng ký một tên miền con miễn phí** ở [duckdns.org](https://www.duckdns.org) (đăng nhập bằng GitHub/Google), ví dụ chọn tên `ten-ban` → được `ten-ban.duckdns.org`. Trang đó cũng cho một **token** riêng của tài khoản, copy lại.
3. **Chạy máy chủ kèm hai biến môi trường** để nó tự báo IP hiện tại cho DuckDNS mỗi 5 phút:
   ```
   PHOENIX_DDNS_DOMAIN=ten-ban PHOENIX_DDNS_TOKEN=xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx npm start
   ```
   (trên Windows PowerShell: `$env:PHOENIX_DDNS_DOMAIN="ten-ban"; $env:PHOENIX_DDNS_TOKEN="..."; npm start`)
4. **Gửi bạn bè một địa chỉ duy nhất:** `http://ten-ban.duckdns.org:8080`. Địa chỉ này không đổi nữa — mạng nhà đổi IP thì máy chủ tự báo lại cho DuckDNS trong vòng vài phút, bạn bè không cần hỏi lại link.

## Đưa lên Internet để chơi khác mạng

Cần một dịch vụ chạy được Node.js và cho kết nối WebSocket. Dưới đây là các bước với Render (render.com), gói miễn phí; tên nút trên trang của họ có thể khác đôi chút theo thời gian.

1. **Đưa mã lên GitHub.** Tạo tài khoản github.com, tạo một repository mới, rồi tải toàn bộ thư mục này lên (kéo thả vào trang "uploading an existing file" là được). **Không** tải thư mục `node_modules`. **Không** tải thư mục `data/` — đó là nơi lưu tài khoản người chơi thật (salt + hash mật khẩu, mã phiên đăng nhập); đưa lên nơi công khai là lộ dữ liệu tài khoản của chính mình hoặc người khác đã từng chơi thử trên máy này. `.gitignore` đã loại `data/` ra nếu bạn dùng lệnh `git`, nhưng kéo-thả tay vào trang GitHub thì phải tự bỏ tay thư mục này ra trước.
2. **Tạo dịch vụ trên Render.** Đăng nhập render.com bằng tài khoản GitHub, chọn New, Web Service, chọn repository vừa tạo. Điền:
   - Runtime: `Node`
   - Build Command: `npm install`
   - Start Command: `npm start`
   - Instance Type: `Free`
3. **Chờ triển khai xong**, Render cấp một địa chỉ dạng `https://ten-thay-dat.onrender.com`. Đó là địa chỉ game: gửi cho bạn bè, ai cũng mở địa chỉ này.
4. **Chơi:** một người vào Phòng riêng, bấm Tạo phòng, đọc mã 4 số; những người khác vào Phòng riêng, nhập mã, bấm Vào phòng; chủ phòng bấm Bắt đầu.

File `render.yaml` kèm theo đã khai sẵn các thông số trên, Render có thể tự đọc.

**Giới hạn của gói miễn phí Render** (theo tài liệu của họ, xem tại https://render.com/docs/free vào thời điểm viết):
- Không ai dùng trong 15 phút thì dịch vụ ngủ; người đầu tiên mở lại phải chờ khoảng một phút. Đang có người chơi thì không ngủ.
- 750 giờ chạy miễn phí mỗi tháng cho cả tài khoản.

Dịch vụ khác (Railway, Fly.io, máy chủ thuê riêng...) cũng dùng được: chỉ cần chạy `npm install` rồi `npm start`, cổng lấy từ biến môi trường `PORT`.

**Nên biết:**
- Máy mỗi người tự báo "tôi đang đứng đâu" và "tôi bắn trúng ai"; máy chủ giữ máu, điểm, địch. Chơi mượt nhưng không chống gian lận, hợp với nhóm bạn, không hợp mở công khai.
- Ai có địa chỉ game đều tạo được phòng; muốn vào phòng người khác thì phải biết mã. Phòng trống quá một phút tự đóng. Trận đang đánh không nhận thêm người.
- Trang xuất bản trên Claude chặn kết nối ra ngoài, nên ở đó chỉ chơi được với máy.

## Điều khiển

| Việc | Máy tính | Điện thoại |
|---|---|---|
| Di chuyển | W A S D | Ngón trái: cần ảo |
| Nhìn | Chuột | Ngón phải: vuốt (hoặc kéo trên nút BẮN) |
| Bắn / đánh | Chuột trái | Nút BẮN; tự bắn khi tâm ngắm trúng địch |
| Ngắm | Giữ chuột phải (hoặc Ctrl trái, V) | Nút NGẮM (bấm bật, bấm lần nữa tắt) |
| Đổi vũ khí | Phím 1-8, Q, lăn chuột | Chạm vào ô trên thanh vũ khí, hoặc nút ĐỔI |
| Lựu đạn / Bom khói | G / F | Nút LỰU / KHÓI |
| Chạy | Shift | Đẩy cần ảo hết cỡ về trước |
| Nhảy / Nạp đạn | Space / R | Nút NHẢY / NẠP |
| Tạm dừng | Esc hoặc P | Nút II |

Game tự nhận ra màn hình cảm ứng; nút "Điều khiển" trong menu để đổi tay.

## Vũ khí

Có sẵn cả 8 món từ đầu trận; súng lục đạn vô hạn, các súng khác đạn có hạn và được thêm khi nhặt hộp đạn (viên vàng).
Ngắm thì đạn chụm hơn và giật ít hơn nhưng đi chậm; chạy, nhảy hoặc bắn liên tục thì đạn toè ra (tâm ngắm nở theo).

| Phím | Vũ khí | Sát thương | Nhịp | Băng / dự trữ | Dùng khi |
|---|---|---|---|---|---|
| 1 | Súng lục | 34 | 0,22 s | 12 / vô hạn | Hết đạn các súng khác |
| 2 | Súng trường AK | 25 | 0,11 s | 30 / 150 | Đa dụng |
| 3 | Tiểu liên SMG | 15 | 0,065 s | 35 / 140 | Xả đạn tầm gần |
| 4 | Shotgun | 14 x 8 viên | 0,75 s | 6 / 18 | Sát mặt |
| 5 | Bắn tỉa | 150 | 1,3 s | 5 / 10 | Tầm xa, trùm |
| 6 | Súng máy | 22 | 0,085 s | 80 / 80 | Giữ chốt, nạp rất lâu |
| 7 | Chảo | 90, quét góc 100° | 0,55 s | - | Cận chiến; **đỡ được đạn bắn từ phía trước** |
| 8 | Dao | 55, góc 60° | 0,28 s | - | Cận chiến nhanh |

- **Lựu đạn** (đầu trận có 2, tối đa 4): nổ sau 2,2 giây, bán kính 6,5 m, nảy khỏi vật cản. Đứng gần là mình cũng dính.
- **Bom khói** (đầu trận có 1, tối đa 3): toả khói 12 giây. Địch bị khói che sẽ mất dấu, xạ thủ ngừng bắn.
- Địch chết có thể rơi: máu (xanh lá), đạn (vàng), lựu đạn (cam), bom khói (xám).

Muốn chỉnh hay thêm vũ khí: `js/core/weapons.js` (thông số) và `MODELS` trong `js/game/arsenal.js` (hình). Thông số lựu đạn, khói ở cuối `js/config.js`.

## Bản đồ, nhiệm vụ và đồ hoạ

### Bốn bản đồ
| Bản đồ | Mã | Đặc điểm |
|---|---|---|
| Khu công nghiệp | `phuong_hoang` | Giờ vàng. Nhà kho hai tầng, bãi container, tháp canh (mô tả chi tiết ở phần dưới) |
| Làng quê | `lang_que` | Nắng chiều. Đình làng trên nền cao, 7 nhà mái ngói có cửa và cửa sổ (trong nhà tối, ngoài sáng), ao sen, ruộng lúa, tháp nước leo lên được |
| Trạm radar sa mạc | `sa_mac` | Nắng gắt giữa trưa. Trạm radar mái bằng có dốc lên mái, giàn khoan, hẻm núi hẹp, lều trại, bãi xe hỏng, đường ống chừa lối |
| Căn cứ băng giá | `bang_gia` | Đêm tuyết, ánh trăng xanh, đèn đường vàng. Nhà chỉ huy, đài truyền tin cao 5 m, kho nhiên liệu, nhà chứa máy bay, hồ băng |
| Phố đêm mưa    | `pho_dem`  | Phố cổ Á Đông sau mưa: đèn lồng đỏ dọc hai bên, mái ngói cong, kênh nước chảy qua phố có hai cầu đá, chùa phố, quán mì, ban công tầng hai |

Chọn bản đồ ở màn hình chính (cho Sinh tồn, Đoàn kết, PvP và cả phòng riêng). Nhiệm vụ dùng bản đồ riêng của nó.
Bản đồ khai báo trong `js/core/map.js` (bản gốc) và thư mục `js/core/maps/` (mỗi bản đồ mới một file: `lang_que.js`, `sa_mac.js`, `bang_gia.js`; bộ dụng cụ chung ở `kit.js`: tường có cửa, nhà mái bậc, bậc thang, xe tải, rải cây). Mỗi bản đồ có `theme` riêng (màu trời, nắng, sương, cây, núi). Muốn thêm bản đồ: tạo một file trong `maps/` rồi thêm vào `EXTRA_MAPS` và `MAP_INFO` ở `maps/index.js`; `npm test` sẽ tự kiểm tra bản đồ mới đi được, địch không bị nhốt.

> Cửa nhà phải rộng từ khoảng 2 m trở lên, nếu không bộ tìm đường coi là tường và địch sinh ra trong nhà sẽ đứng chết dí.

### Tám nhiệm vụ
Khai báo trong `js/core/missions.js`. Mỗi nhiệm vụ gồm một hoặc nhiều **chặng** làm lần lượt, trong lúc các đợt địch vẫn kéo tới.

| Loại chặng | Việc phải làm |
|---|---|
| `kill` | Hạ một số kẻ địch |
| `survive` | Trụ lại một số giây |
| `collect` | Nhặt hết các hộp dữ liệu (đi sát là nhặt, có cột sáng xanh chỉ đường) |
| `hold` | Đứng trong vòng sáng đủ số giây (ra ngoài thì tiến độ tụt dần) |
| `reach` | Chạy tới điểm rút |
| `boss` | Hạ các Đồ tể vừa xuất hiện |

Sao: ★ hoàn thành · ★★ nhanh hơn thời gian chuẩn · ★★★ và còn từ 60 máu, không gục lần nào. Tiến độ và sao lưu trong trình duyệt.
Trong trận có dòng mục tiêu ở góc trên trái (chữ, tiến độ, khoảng cách), điểm sáng trên radar và cột sáng trong thế giới (mờ dần khi bạn đã tới gần).

### Đồ hoạ
Hai mức, chọn ở Cài đặt (Tự động / Cao / Thấp; đổi sẽ tải lại trang):
- **Cao** (máy tính): vật liệu nhận đèn, nắng có bản đồ bóng 2048 px bám theo máy quay, mép bóng mềm; vân nhiễu trên đất, tường; cỏ bụi, mây trôi. Đo trên Intel UHD 620: khoảng 80 khung/giây ở 1280×720.
- **Thấp** (điện thoại tự dùng): bóng vẽ sẵn vào màu đỉnh như bản gốc, rất nhẹ.

## Tài khoản, xu và skin súng

Cần chạy máy chủ (`npm start`); mở game ở địa chỉ máy chủ đó. Chơi không đăng nhập (khách) vẫn được, chỉ không có xu và skin.

- **Đăng ký / đăng nhập** ở menu chính. Mật khẩu băm bằng scrypt kèm muối riêng, không bao giờ gửi ngược về máy khách. Sai mật khẩu 5 lần thì khoá 5 phút; mỗi máy chỉ đăng ký tối đa 5 tài khoản mỗi giờ. Dữ liệu lưu ở `data/accounts.json` (đổi thư mục bằng biến môi trường `PHOENIX_DATA`; trên Render gói miễn phí ổ đĩa bị xoá mỗi lần khởi động lại, cần gắn Disk hoặc dùng gói có ổ đĩa nếu muốn giữ tài khoản).
- **Xu** chỉ máy chủ được cộng: hạ địch (+2, +1 nếu trúng đầu), vượt đợt Đoàn kết (+10), mạng PvP (+4), thắng PvP (+60). Tối đa 220 xu mỗi ván và 900 xu mỗi giờ; ván dưới 45 giây không tính. Chơi một mình thì máy chủ không kiểm chứng được nên chỉ trả thưởng nhiệm vụ lần đầu theo sao (40/70/110) và tối đa 120 xu mỗi ngày từ Sinh tồn.
- **Skin súng** (8 loại, giá 300–4000 xu): chỉ đổi màu, không đổi sức mạnh. Bảng giá và màu ở `js/core/skins.js`, thêm skin chỉ cần thêm một dòng.

### Chống gian lận
Máy khách chỉ được *báo* việc mình làm; máy chủ tự quyết (`server/guard.mjs`):

| Thủ đoạn | Máy chủ làm gì |
|---|---|
| Sửa sát thương, bắn một phát giết cả bản đồ | Bỏ số sát thương máy khách gửi, tự tính theo loại súng; phát bắn phải đúng tầm, đúng hướng đang nhìn, không xuyên tường |
| Tự khai trúng đầu | Máy chủ tự xét lại tia nhìn có đi qua đầu không (vùng trúng đầu chặt: ngắm vào ngực không được tính là đầu) |
| Bắn nhanh hơn súng cho phép | Mỗi loại súng có xô nhịp bắn riêng |
| Đạn vô hạn, không cần nạp đạn | Tốc độ bắn bền vững bị giới hạn theo cỡ băng đạn + thời gian nạp của từng súng; vượt thì phát bắn bị bác |
| Báo "trúng" mà không bắn | Số lần trúng không được vượt số lần bắn đã báo (dư vài phát cho gói tin đến lệch thứ tự) |
| Aimbot | Tâm ngắm bật >75° trong 0.25 s rồi trúng ngay, hoặc ≥85% phát trúng đầu trong mỗi khối 20 phát (không tính bắn tỉa, shotgun): cộng điểm nghi ngờ |
| Tốc độ, dịch chuyển, bay, chui qua tường | Giới hạn quãng đường theo thời gian, kéo về chỗ cũ, không cho đứng trong vật cản; cả đoạn đường mỗi bước không được cắt qua vật rắn (chặn bước xuyên vách mỏng) |
| Khai số viên shotgun trúng | Số viên tối đa suy ra từ độ tản và cự ly (viên đạn tản theo phân phối chuẩn), không tin số máy khách khai: gần thì đủ 8 viên, xa thì chỉ vài viên |
| Ném lựu đạn/khói từ chỗ lạ | Chỗ thả phải trong tầm tay (≤1.25 m quanh mắt người ném, đúng độ cao) và không nằm bên kia vách |
| Spam gói tin | Giới hạn số gói mỗi giây, vượt thì ngắt kết nối |
| Gửi lệnh admin giả | Bị bác và tính điểm nghi ngờ |
| Tự cộng xu / mua skin giá sai | Mọi việc về xu và skin chạy trên máy chủ, giá lấy từ bảng của máy chủ |

Mỗi lỗi cộng điểm nghi ngờ (tự giảm theo thời gian nên lag thoáng qua không sao); vượt ngưỡng thì bị đuổi khỏi phòng và ghi nhật ký.

**Cấm tăng dần.** Bị đuổi không còn là vào lại ngay: lần 1 cấm vào phòng trực tuyến 2 phút, lần 2 là 30 phút, lần 3 trở đi là 24 giờ (tính trong vòng 24 giờ kể từ lần trước, sạch 24 giờ thì tính lại từ đầu). Án theo tài khoản được lưu trong `data/accounts.json` nên khởi động lại máy chủ cũng không hết. Cấm theo IP chỉ tối đa 30 phút (vì có thể là mạng dùng chung) và chỉ khi địa chỉ đáng tin: không áp cho localhost, và không tin tiêu đề `X-Forwarded-For` tự khai. Chạy sau proxy mình tin thì đặt `PHOENIX_TRUST_PROXY=1` để lấy địa chỉ do proxy ghi; không đặt thì chỉ cấm theo tài khoản. Bộ đếm đoán mã admin cũng dùng địa chỉ này (không tin `X-Forwarded-For` tự khai); sau proxy mà không đặt biến thì mọi người đếm chung theo địa chỉ proxy. Chỉ chơi một mình (không vào phòng trực tuyến) thì không bị ảnh hưởng. Giới hạn thật: game chạy trên trình duyệt của người chơi nên không thể chống hết (ví dụ tự động ngắm chính xác bằng chương trình ngoài vẫn có thể qua mặt vì trông giống người chơi giỏi); các biện pháp trên chặn các cách gian lận phổ biến và dễ làm nhất.

### Admin: vào phòng nào cũng được, sơn bản đồ
Quyền admin chỉ có khi mở game bằng `http://localhost:8080` **trên chính máy chạy máy chủ**: máy chủ nhìn địa chỉ của kết nối thật (không tin gì máy khách tự khai), từ chối nếu có dấu hiệu đi qua proxy hoặc từ một trang web khác. Ở **Phòng riêng** sẽ có thêm nút **Vào làm admin**, nhập mã phòng. Admin không chiếm chỗ, không bị địch tấn công, không tính điểm, vào được cả phòng đang chơi.

**Làm admin trên máy chủ đã đưa lên mạng:** ở đó mọi kết nối đi qua proxy nên localhost không còn tác dụng. Hãy đặt biến môi trường `PHOENIX_ADMIN_KEY` (tối thiểu 12 ký tự, trên Render: Environment → Add) rồi mở mục **Quản trị** ở trang Phòng riêng, nhập mã đó và bấm **Vào làm admin**. Mã chỉ nằm ở biến môi trường của máy chủ, không có trong mã nguồn; đoán sai 5 lần thì bị khoá 10 phút. Không đặt biến này thì chỉ có admin từ localhost.

Điều khiển: WASD bay · Space/C lên xuống · Shift bay nhanh · chuột trái sơn · 1–5 chọn kiểu (vệt máu, dấu tay, con mắt, chữ, vết cào) · Q đổi màu · R đổi cỡ · F đổi câu chữ · G hù người chơi bằng chữ lớn giữa màn hình · Delete xoá hết sơn. **Đặt bot phá người chơi:** B đặt một kẻ địch (lính, chạy nhanh, xạ thủ, đồ tể) ở chỗ tâm ngắm, N đổi loại, K xoá hết bot của admin; bot lao vào đuổi và đánh người chơi (kể cả trong PvP). Tối đa 10 bot cùng lúc; hạ bot của admin không cho điểm, không tính hạ gục và không cho xu, nên không cày xu được. Sơn chỉ tồn tại trong ván đó, tối đa 500 nét. Chỉ dùng trong nhóm bạn đã đồng ý đùa.

## Bản đồ gốc: Khu công nghiệp và địch

Bản đồ khai báo trong `js/core/map.js` bằng các lệnh `box(...)` và `ramp(...)`; mỗi khối vừa là tường vừa là sàn đứng được.

| Khu | Có gì |
|---|---|
| KHO HÀNG (đông bắc) | Nhà 20 x 14 m, cửa lớn phía nam, cửa nhỏ phía tây, cửa sổ bắn được; dốc lên tầng lửng 3,25 m |
| BÃI CONTAINER (tây nam) | 7 container, dốc lên nóc, hai nóc nối bằng sàn thép, một chồng đôi cao 5,2 m |
| THÁP CANH (tây bắc) | Sàn cao 3,6 m có mái và tường chắn, dốc lên từ phía đông |
| BÃI XE (đông nam) | Xe tải, bồn chứa, rào bê tông |
| NGÃ TƯ | Điểm xuất phát, rào bê tông thấp (nhảy lên được, bắn qua đầu được) |

Địch tự tìm đường: vòng qua tường, vào cửa, leo dốc lên chỗ người chơi đang đứng (`js/core/nav.js`, và các mốc `path` của từng sàn cao trong `map.js`).

| Địch | Dáng | Cách đánh |
|---|---|---|
| Lính | Giáp đỏ, mũ sắt kính vàng, dùi cui | Áp sát đánh |
| Chạy nhanh | Lom khom, hai lưỡi dao dài, một mắt xanh, gai lưng | Rất nhanh, máu ít |
| Xạ thủ | Cao gầy, áo choàng tím, súng trường dài | Giữ khoảng cách, bắn đạn bay chậm né được |
| Đồ tể | Vai rộng gấp đôi, giáp vạch vàng đen, nắm đấm khổng lồ | Rất trâu, không bị khựng khi trúng đạn |

Trúng đạn thì địch nháy sáng, giật người và khựng lại một nhịp; chết thì ngã ngửa rồi tan dần.

## Giữ gì, đổi gì so với bản Python

| Phần | Bản web |
|---|---|
| Luật đợt, điểm, chuỗi hạ gục, vật phẩm, 4 loại địch, luật Đoàn kết / PvP | Giữ nguyên |
| Con số cân bằng gốc | Giữ nguyên trong `js/config.js`, thêm các mục mới ở cuối file |
| Rừng thông, đá, thùng gỗ của bản đồ cũ | Giữ những cái không đè lên công trình mới |
| Cách tô bóng low-poly, xử lý cảm ứng, cách chia thư mục core / controls / game / ui | Giữ nguyên |
| Bản đồ | Mới: khu công nghiệp nhiều tầng, va chạm có độ cao, địch biết tìm đường |
| Vũ khí | Mới: 8 món, lựu đạn, bom khói, ngắm bắn, độ tản tăng khi bắn liên tục |
| Hình địch, mô hình súng, HUD, menu, âm thanh | Làm lại |
| Chơi với máy (bot) | Mới |
| Phòng riêng qua mạng | Có: máy chủ Node.js trong `server/`, dùng lại nguyên bộ luật `js/core/` |

## Cấu trúc

```
page.html                Nội dung trang (dùng để xuất bản); build.py tạo ra index.html hoàn chỉnh
index.html               Trang hoàn chỉnh để tự đăng
js/
  main.js                Điểm khởi động
  config.js              TẤT CẢ thông số cân bằng
  core/                  Luật chơi thuần logic - chạy được cả ngoài trình duyệt
    sim.js                 mô phỏng cả trận, 3 chế độ
    map.js                 bản đồ gốc (Khu công nghiệp) + chọn bản đồ theo mã + chủ đề mặc định
    maps/                  mỗi bản đồ mới một file (lang_que, sa_mac, bang_gia) + kit.js (bộ dụng cụ) + index.js
    missions.js            8 nhiệm vụ, các loại chặng, tính sao
    collide.js             va chạm có độ cao (tường, sàn, dốc)
    nav.js                 tìm đường cho địch và bot
    bots.js                người chơi máy
    ballistics.js          đường đạn: trúng thân, trúng đầu, bị che
    skins.js               bảng skin súng và phần thưởng xu (máy chủ và máy khách dùng chung)
    weapons.js  enemies.js  waves.js  state.js  geometry.js  layout.js  layoutData.js  rng.js  storage.js
  controls/              intent.js  desktop.js  touch.js  pointers.js
  game/                  Dựng hình bằng Three.js - không chứa luật chơi
    app.js                 vòng lặp chính, chế độ, chuyển cảnh
    world/                 dựng thế giới theo bản đồ (đọc chủ đề của từng bản đồ): index.js (lớp World, đèn, bóng đổ thật),
                           sky.js (trời, núi, sao, mây), ground.js (đất, đường, cỏ), structures.js (công trình, cây, đèn đường), common.js
    meshes.js              lưới low-poly, vật liệu, hai mức đồ hoạ
    actors.js              bộ khớp và thiết kế 4 loại địch, người chơi khác
    arsenal.js             mô hình súng, giật, nạp đạn, ngắm
    effects.js             vỏ đạn, vệt đạn, vụ nổ, toàn bộ âm thanh tổng hợp
    paint.js  admin.js     nét sơn của admin và công cụ admin
    player.js  session.js
  net/session.js         phiên chơi qua mạng (cùng bộ thuộc tính với game/session.js)
  net/account.js         đăng nhập, ví xu, mua skin (gọi /api của máy chủ)
  ui/                    hud.js  menus.js  shop.js (tài khoản + cửa hàng)  touchOverlay.js
server/
  server.mjs             phát trang game + WebSocket tại /ws
  rooms.mjs              phòng: mã phòng, danh sách, chạy mô phỏng, phát trạng thái, thưởng xu, lệnh admin
  guard.mjs              chống gian lận: giới hạn tốc độ, kiểm tra phát bắn, đạn, aimbot, điểm nghi ngờ
  accounts.mjs           tài khoản, ví xu, kho skin (lưu data/accounts.json)
tests/
  core.test.mjs          21 bài kiểm thử luật chơi  }
  net.test.mjs           7 bài kiểm thử máy chủ phòng }
  maps.test.mjs          kiểm thử từng bản đồ: đi được tới mọi khu và sàn cao, địch không bị nhốt } npm test (65 bài)
  missions.test.mjs      kiểm thử nhiệm vụ: mục tiêu đứng được, người chơi tự động hoàn thành từng nhiệm vụ, sao, mở khoá }
  security.test.mjs      tài khoản, xu, skin, chống gian lận, admin (máy chủ thật)
  guard.test.mjs         chống gian lận hành vi bắn (đạn, aimbot) và cấm tăng dần
  online.test.mjs        máy chủ thật + hai trình duyệt: tạo phòng, vào bằng mã, đánh PvP và Đoàn kết
  browser.test.mjs       tự chơi cả 3 chế độ trong trình duyệt, máy tính + điện thoại đa chạm, chụp ảnh
  probe.mjs              công cụ chụp nhanh một cảnh để gỡ lỗi
```
