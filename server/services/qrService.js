const QRCode = require('qrcode');
const crypto = require('crypto');
const hmac = require('../utils/hmac');

/**
 * Generate a signed QR token for a ticket.
 * Payload: {orderId, tierId, ticketId, createdAt}
 * Returns the token string and a base64 PNG data URL.
 */
async function generateTokenAndQr({orderId, tierId, ticketId}) {
  const payload = {orderId, tierId, ticketId, ts: Date.now()};
  const token = hmac.sign(payload);
  const qrDataUrl = await QRCode.toDataURL(token);
  return {token, qrDataUrl};
}

module.exports = { generateTokenAndQr };
