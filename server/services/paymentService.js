require('dotenv').config();

const WAVE_PAYMENT_URL = process.env.WAVE_PAYMENT_URL || 'https://pay.wave.com/m/M_sn_H4Am4eXcmV5A/c/sn/';
const ORANGE_MONEY_NUMBER = process.env.ORANGE_MONEY_NUMBER || '+221778332412';

/**
 * Generate payment URL / instructions for Wave or Orange Money.
 * - Wave: redirects to the official Wave merchant link with the order amount.
 * - Orange Money: provides the recipient number (+221778332412) and order reference.
 */
async function createPayment({ amount, orderNumber, provider }) {
  if (provider === 'WAVE') {
    const separator = WAVE_PAYMENT_URL.includes('?') ? '&' : '?';
    const paymentUrl = `${WAVE_PAYMENT_URL}${separator}amount=${encodeURIComponent(amount)}`;
    return {
      paymentUrl,
      instructions: {
        provider: 'WAVE',
        url: paymentUrl,
        amount,
        orderNumber,
      },
    };
  }

  if (provider === 'ORANGE_MONEY') {
    return {
      paymentUrl: null,
      instructions: {
        provider: 'ORANGE_MONEY',
        phone: ORANGE_MONEY_NUMBER,
        amount,
        orderNumber,
      },
    };
  }

  throw new Error('Méthode de paiement non supportée');
}

module.exports = { createPayment, WAVE_PAYMENT_URL, ORANGE_MONEY_NUMBER };
