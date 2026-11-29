const crypto = require('crypto');
const secret = process.env.HMAC_SECRET || 'change_me_secret';

module.exports = {
  sign: (payload) => {
    const hmac = crypto.createHmac('sha256', secret);
    hmac.update(JSON.stringify(payload));
    return hmac.digest('hex');
  },
  verify: (payload, signature) => {
    if (typeof signature !== 'string') return false;
    const expected = module.exports.sign(payload);
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(signature, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }
};
