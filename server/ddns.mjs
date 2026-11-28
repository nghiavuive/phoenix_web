// Giữ địa chỉ chơi cố định dù IP WiFi nhà đổi: tự báo IP công khai hiện tại cho DuckDNS (dịch vụ DNS động, miễn phí).
// Bạn bè chỉ cần nhớ một địa chỉ duy nhất (ví dụ ten-ban.duckdns.org), không phải xin lại link mỗi khi mạng đổi IP.
const DUCKDNS_URL = "https://www.duckdns.org/update";

/**
 * Bắt đầu tự báo IP cho DuckDNS, lặp lại đều đặn (DuckDNS chỉ thật sự đổi bản ghi khi IP thay đổi, báo lại IP cũ không hại gì).
 * domain: tên miền con đã đăng ký trên duckdns.org (không kèm ".duckdns.org"); token: mã riêng của tài khoản, lấy ở trang duckdns.org.
 */
export function startDdns({ domain, token, intervalSec = 300, fetchImpl = fetch } = {}) {
  if (!domain || !token) return { close() {} };
  const url = `${DUCKDNS_URL}?domains=${encodeURIComponent(domain)}&token=${encodeURIComponent(token)}&ip=`;
  const tick = async () => {
    try {
      const res = await fetchImpl(url);
      const body = (await res.text()).trim();
      if (body.startsWith("OK")) console.log(`[ddns] ${domain}.duckdns.org vẫn trỏ đúng địa chỉ chơi hiện tại.`);
      else console.warn(`[ddns] DuckDNS từ chối cập nhật (kiểm tra lại domain/token): ${body}`);
    } catch (error) {
      console.warn(`[ddns] không báo được IP cho DuckDNS, thử lại sau: ${error.message}`);
    }
  };
  tick();
  const timer = setInterval(tick, intervalSec * 1000);
  return { close: () => clearInterval(timer) };
}
