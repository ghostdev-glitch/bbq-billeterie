const express = require('express');
const router = express.Router();
const Ticket = require('../models/Ticket');
const Order = require('../models/Order');
const Tier = require('../models/Tier');

function isValidAgentPin(pin) {
  const expectedPin = (process.env.SCANNER_PIN || process.env.ADMIN_PIN || '1234').trim();
  return typeof pin === 'string' && pin.trim() === expectedPin;
}

// POST /api/tickets/verify-pin – validate agent/admin PIN against server config
router.post('/verify-pin', (req, res) => {
  const pin = req.body?.pin ?? req.headers['x-admin-pin'];
  if (!isValidAgentPin(pin)) {
    return res.status(401).json({ success: false, message: 'Code PIN agent incorrect.' });
  }
  res.json({ success: true });
});

// POST /api/tickets/scan – payload { qr_token }
router.post('/scan', async (req, res) => {
  try {
    const providedPin = req.headers['x-admin-pin'];
    if (!isValidAgentPin(providedPin)) {
      return res.status(401).json({
        success: false,
        authorized: false,
        reason: 'unauthorized',
        message: 'PIN agent invalide ou expiré.',
      });
    }

    const { qr_token } = req.body;
    if (!qr_token) {
      return res.status(400).json({ success: false, authorized: false, reason: 'missing_token', message: 'qr_token missing' });
    }

    const ticket = await Ticket.findByToken(qr_token);
    if (!ticket) {
      return res.status(404).json({ success: false, authorized: false, reason: 'not_found', message: 'Ticket not found' });
    }

    const order = await Order.findById(ticket.order_id);
    const tier = await Tier.findById(ticket.tier_id);

    if (!order || order.status !== 'PAID') {
      return res.status(403).json({
        success: false,
        authorized: false,
        reason: 'unpaid',
        message: 'Commande non validée',
      });
    }

    if (ticket.is_scanned) {
      return res.json({
        success: false,
        authorized: false,
        reason: 'already_scanned',
        scanned_at: ticket.scanned_at,
        order_number: order.order_number,
        customer_name: order.customer_name,
        tier_name: tier ? tier.name : 'Pass',
      });
    }

    // Atomically mark as scanned only if is_scanned = 0 (strictly 1 scan max)
    const claimed = await Ticket.markScannedIfUnused(ticket.id);
    if (!claimed) {
      const fresh = await Ticket.findById(ticket.id);
      return res.json({
        success: false,
        authorized: false,
        reason: 'already_scanned',
        scanned_at: fresh ? fresh.scanned_at : null,
        order_number: order.order_number,
        customer_name: order.customer_name,
        tier_name: tier ? tier.name : 'Pass',
      });
    }

    res.json({
      success: true,
      authorized: true,
      order_number: order.order_number,
      customer_name: order.customer_name,
      tier_name: tier ? tier.name : 'Pass',
    });
  } catch (e) {
    console.error('[tickets/scan] Error:', e);
    res.status(500).json({ success: false, authorized: false, reason: 'server_error', message: 'Server error' });
  }
});

module.exports = router;
