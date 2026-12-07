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
 * Generate a unique signed token string synchronously (safe inside DB transactions).
 */
function generateSignedToken({ orderId, tierId, ticketId }) {
  const payload = {
    orderId,
    tierId,
    ticketId,
    ts: Date.now(),
    nonce: crypto.randomBytes(12).toString('hex'),
  };
  return hmac.sign(payload);
}

/**
 * Generate a signed QR token for a ticket and render its base64 PNG data URL.
 */
async function generateTokenAndQr({ orderId, tierId, ticketId }) {
  const token = generateSignedToken({ orderId, tierId, ticketId });
  const qrDataUrl = await generateQrDataUrl(token);
  return { token, qrDataUrl };
}

module.exports = { generateSignedToken, generateTokenAndQr, generateQrDataUrl };
