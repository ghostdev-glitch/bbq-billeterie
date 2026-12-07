const express = require('express');
const router = express.Router();
const Order = require('../models/Order');
const { fulfillOrder, rejectOrder } = require('../services/orderFulfillmentService');
const hmac = require('../utils/hmac');

/**
 * POST /api/webhooks/payment – receives payment aggregator callback
 */
router.post('/payment', async (req, res) => {
  try {
    const payload = { ...req.body };
    const receivedSig = payload.signature;
    delete payload.signature;

    if (!hmac.verify(payload, receivedSig)) {
      return res.status(400).json({ success: false, message: 'Invalid signature' });
    }

    const { order_number, status } = payload;
    const order = await Order.findByOrderNumber(order_number);
    if (!order) return res.status(404).json({ success: false, message: 'Order not found' });

    if (status !== 'PAID') {
      if (order.status === 'PENDING') await rejectOrder(order_number);
      return res.json({ success: true, message: 'Payment not completed' });
    }

    const result = await fulfillOrder(order_number);
    res.json({ success: true, email_sent: result.emailSent });
  } catch (e) {
    console.error(e);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

module.exports = router;
