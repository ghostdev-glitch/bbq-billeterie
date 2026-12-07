const crypto = require('crypto');
const QRCode = require('qrcode');
const hmac = require('../utils/hmac');

const QR_OPTIONS = {
  width: 520,
  margin: 2,
  errorCorrectionLevel: 'M',
};

/**
 * Generate a high-resolution QR code PNG data URL for a given token.
 */
async function generateQrDataUrl(token) {
  return QRCode.toDataURL(token, QR_OPTIONS);
}

/**
 * Generate a signed QR token for a ticket.
 * Payload: {orderId, tierId, ticketId, ts, nonce}
 * Returns the token string and a base64 PNG data URL.
 */
async function generateTokenAndQr({orderId, tierId, ticketId}) {
  const payload = {
    orderId,
    tierId,
    ticketId,
    ts: Date.now(),
    nonce: crypto.randomBytes(12).toString('hex'),
  };
  const token = hmac.sign(payload);
  const qrDataUrl = await generateQrDataUrl(token);
  return {token, qrDataUrl};
}

module.exports = { generateTokenAndQr, generateQrDataUrl };
