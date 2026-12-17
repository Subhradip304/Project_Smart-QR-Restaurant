const https = require('https');

async function sendMessage(text) {
  const token = process.env.WHATSAPP_API_TOKEN;
  const phone = process.env.WHATSAPP_OWNER_PHONE;
  if (!token || !phone) return { simulated: true, text };
  return new Promise((resolve, reject) => {
    const body = JSON.stringify({ messaging_product: 'whatsapp', to: phone, type: 'text', text: { body: text } });
    const req = https.request('https://graph.facebook.com/v21.0/me/messages', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) }
    }, res => { res.resume(); res.on('end', () => resolve({ status: res.statusCode })); });
    req.on('error', reject); req.write(body); req.end();
  });
}

module.exports = {
  sendNewOrderAlert: order => sendMessage(`New order ${order.orderNumber} from ${order.tableNumber}: ${order.totalAmount.toFixed(2)} INR`),
  sendEndOfDaySalesSummary: summary => sendMessage(`End-of-day sales: ${summary.orders} orders, ${summary.revenue.toFixed(2)} INR`)
};
