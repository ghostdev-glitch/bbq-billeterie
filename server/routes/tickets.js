const express = require('express');
const router = express.Router();
const Ticket = require('../models/Ticket');
const Order = require('../models/Order');

// POST /api/tickets/scan – payload { qr_token }
router.post('/scan', (req, res) => {
  const { qr_token } = req.body;
  if (!qr_token) return res.status(400).json({ success: false, authorized: false, reason: 'missing_token', message: 'qr_token missing' });

  const ticket = Ticket.findByToken(qr_token);
  if (!ticket) return res.status(404).json({ success: false, authorized: false, reason: 'not_found', message: 'Ticket not found' });

  const order = Order.findById(ticket.order_id);
  const tier = require('../models/Tier').findById(ticket.tier_id);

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
  const claimed = Ticket.markScannedIfUnused(ticket.id);
  if (!claimed) {
    const fresh = Ticket.findById(ticket.id);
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
});

module.exports = router;
