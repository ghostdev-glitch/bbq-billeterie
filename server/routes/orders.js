const express = require('express');
const router = express.Router();
const Order = require('../models/Order');
const Tier = require('../models/Tier');
const { createPayment } = require('../services/paymentService');
const { notifyAdminNewOrder } = require('../services/emailService');
const hmac = require('../utils/hmac');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Helper to generate a unique order number
function generateOrderNumber() {
  const rnd = crypto.randomInt(1000, 9999);
  return `BBQ-${Date.now()}-${rnd}`;
}

// POST /api/orders – create pending order & reserve tickets
router.post('/', async (req, res) => {
  try {
    const { customer_name, customer_phone, customer_email, items, provider } = req.body;
    // items = [{ tier_id, quantity }]
    if (
      !customer_name ||
      !customer_phone ||
      !customer_email ||
      !Array.isArray(items) ||
      items.length === 0 ||
      !['WAVE', 'ORANGE_MONEY'].includes(provider)
    ) {
      return res.status(400).json({ success: false, message: 'Invalid payload' });
    }

    // Reserve stock and compute total amount
    let totalAmount = 0;
    for (const { tier_id, quantity } of items) {
      const tier = Tier.findById(tier_id);
      if (!tier) return res.status(400).json({ success: false, message: 'Invalid tier_id' });
      const available = tier.total_quantity - tier.sold_quantity - tier.reserved_quantity;
      if (available < quantity) {
        return res.status(400).json({ success: false, message: `Not enough seats for ${tier.name}` });
      }
      const reserved = Tier.reserve(tier_id, quantity);
      if (!reserved) return res.status(500).json({ success: false, message: 'Reservation failed' });
      totalAmount += tier.price_fcfa * quantity;
    }

    const orderNumber = generateOrderNumber();
    const order = Order.create({
      orderNumber,
      customerName: customer_name,
      customerPhone: customer_phone,
      customerEmail: customer_email,
      totalAmount,
      paymentProvider: provider,
    });

    // Persist ordered items for later ticket generation
    const itemsDir = path.resolve(__dirname, '..', 'orders_items');
    if (!fs.existsSync(itemsDir)) fs.mkdirSync(itemsDir, { recursive: true });
    const itemsPath = path.join(itemsDir, `${orderNumber}.json`);
    fs.writeFileSync(itemsPath, JSON.stringify(items, null, 2));

    // Notify organizer by email with a signed 1-click validation link
    const itemsSummary = items
      .map(({ tier_id, quantity }) => {
        const tier = Tier.findById(tier_id);
        return `${quantity}x ${tier ? tier.name : 'Billet'}`;
      })
      .join(', ');
    const sig = hmac.sign({ action: 'approve', orderNumber });
    const baseUrl = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
    const approveUrl = `${baseUrl}/api/admin/approve?order=${encodeURIComponent(orderNumber)}&sig=${encodeURIComponent(sig)}`;

    notifyAdminNewOrder({ order, itemsSummary, approveUrl }).catch(err => {
      console.error('Erreur notification admin:', err);
    });

    // Create payment URL / instructions (Wave link or Orange Money number)
    const payment = await createPayment({
      amount: totalAmount,
      orderNumber,
      customerName: customer_name,
      customerEmail: customer_email,
      customerPhone: customer_phone,
      provider,
    });

    res.json({
      success: true,
      order_number: orderNumber,
      total_amount: totalAmount,
      provider,
      payment_url: payment.paymentUrl,
      payment_instructions: payment.instructions,
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// GET /api/orders/:orderNumber – fetch order status only (tickets are sent exclusively by email)
router.get('/:orderNumber', async (req, res) => {
  const { orderNumber } = req.params;
  const order = Order.findByOrderNumber(orderNumber);
  if (!order) return res.status(404).json({ success: false, message: 'Order not found' });

  res.json({
    success: true,
    paid: order.status === 'PAID',
    order: {
      order_number: order.order_number,
      customer_name: order.customer_name,
      customer_email: order.customer_email,
      total_amount: order.total_amount,
      payment_provider: order.payment_provider,
      status: order.status,
    },
  });
});

module.exports = router;
