const express = require('express');
const router = express.Router();
const Ticket = require('../models/Ticket');
const Order = require('../models/Order');

// POST /api/tickets/scan – payload { qr_token }
router.post('/scan', (req, res) => {
  const { qr_token } = req.body;
  if (!qr_token) return res.status(400).json({ success: false, message: 'qr_token missing' });

  const ticket = Ticket.findByToken(qr_token);
  if (!ticket) return res.status(404).json({ success: false, message: 'Ticket not found' });

  if (ticket.is_scanned) {
    return res.json({ success: false, authorized: false, reason: 'already_scanned' });
  }

  // Mark as scanned
  Ticket.markScanned(ticket.id);

  // Optionally return order and tier info for UI display
  const order = Order.findById(ticket.order_id);
  const tier = require('../models/Tier').findById(ticket.tier_id);

  res.json({
    success: true,
    authorized: true,
    order_number: order.order_number,
    customer_name: order.customer_name,
    tier_name: tier.name,
  });
});

module.exports = router;
