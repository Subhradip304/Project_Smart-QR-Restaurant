const STATUS_MESSAGES = {
  pending: {
    status: 'Order Placed',
    text: (order) => `Order Confirmed: ${order.orderNumber} for ${order.tableNumber} has been placed.`
  },
  preparing: {
    status: 'Preparing in Kitchen',
    text: (order) => `Chef Started Preparing: ${order.orderNumber} for ${order.tableNumber} is being prepared.`
  },
  ready: {
    status: 'Ready to Serve',
    text: (order) => `Food is Ready! Order ${order.orderNumber} for ${order.tableNumber} is ready to serve.`
  },
  served: {
    status: 'Served',
    text: (order) => `Served: Order ${order.orderNumber} for ${order.tableNumber} has been served.`
  }
};

function cleanPhone(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  return digits;
}

async function sendOrderStatus(io, order, orderStatus) {
  const phone = cleanPhone(order?.customerPhone);
  if (!phone) return null;
  const requestedStatus = String(orderStatus || 'Updated');
  const update = STATUS_MESSAGES[requestedStatus.toLowerCase()] || {
    status: requestedStatus,
    text: (updatedOrder) => `Order ${updatedOrder.orderNumber} for ${updatedOrder.tableNumber} is now ${requestedStatus}.`
  };

  const text = update.text(order);
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const apiToken = process.env.WHATSAPP_API_TOKEN;
  const canSend = Boolean(phoneNumberId && apiToken)
    && phone.length >= 8
    && phone.length <= 15;
  const message = {
    tableNumber: order.tableNumber,
    orderNumber: order.orderNumber,
    phone,
    status: update.status,
    text,
    timestamp: new Date().toISOString(),
    mode: canSend ? 'live' : 'sandbox'
  };
  io.to(`table:${order.tableNumber}`).emit('whatsapp:message', message);

  if (!canSend) return message;

  const sendToMeta = async (payload) => {
    const response = await fetch(
      `https://graph.facebook.com/v24.0/${encodeURIComponent(phoneNumberId)}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(payload)
      }
    );
    const responseText = await response.text();
    let responseBody;
    try {
      responseBody = responseText ? JSON.parse(responseText) : {};
    } catch {
      responseBody = { raw: responseText };
    }
    console.log('[WhatsApp Meta Response]', { httpStatus: response.status, body: responseBody });
    return responseBody;
  };

  try {
    const responseBody = await sendToMeta({
      messaging_product: 'whatsapp',
      to: phone,
      type: 'text',
      text: { body: text }
    });
    if (String(responseBody?.error?.code) === '131047') {
      await sendToMeta({
        messaging_product: 'whatsapp',
        to: phone,
        type: 'template',
        template: {
          name: 'hello_world',
          language: { code: 'en_US' }
        }
      });
    }
  } catch (error) {
    console.error('[WhatsApp] Unable to send order update:', error.message);
  }
  return message;
}

module.exports = { cleanPhone, sendOrderStatus };
