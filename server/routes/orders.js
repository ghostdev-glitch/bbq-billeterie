const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const db = require('../utils/db');
const Order = require('../models/Order');
const Tier = require('../models/Tier');
const { createPayment } = require('../services/paymentService');
const { notifyAdminNewOrder } = require('../services/emailService');
const hmac = require('../utils/hmac');

// Helper to generate a unique order number
function generateOrderNumber() {
  const rnd = crypto.randomInt(1000, 9999);
  return `BBQ-${Date.now()}-${rnd}`;
}

function normalizeOrderItems(items) {
  const merged = new Map();
  for (const raw of items) {
    const tierId = Number(raw?.tier_id);
    const quantity = Number(raw?.quantity);
    if (!Number.isInteger(tierId) || tierId <= 0 || !Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
      return null;
    }
    merged.set(tierId, (merged.get(tierId) || 0) + quantity);
  }
  return Array.from(merged.entries()).map(([tier_id, quantity]) => ({ tier_id, quantity }));
}

// POST /api/orders – create pending order & reserve tickets atomically
router.post('/', async (req, res) => {
  try {
    const { customer_name, customer_phone, customer_email, items, provider } = req.body;
    const normalizedItems = Array.isArray(items) && items.length > 0 ? normalizeOrderItems(items) : null;

    if (
      !customer_name ||
      !customer_phone ||
      !customer_email ||
      !normalizedItems ||
      normalizedItems.length === 0 ||
      !['WAVE', 'ORANGE_MONEY'].includes(provider)
    ) {
      return res.status(400).json({ success: false, message: 'Invalid payload' });
    }

    const orderNumber = generateOrderNumber();

    const { order, totalAmount, summaryParts } = await db.transaction(async (tx) => {
      let computedTotal = 0;
      const parts = [];

      for (const { tier_id, quantity } of normalizedItems) {
        const tier = await Tier.findById(tier_id, tx);
        if (!tier) {
          const err = new Error('Invalid tier_id');
          err.statusCode = 400;
          throw err;
        }
        const available = tier.total_quantity - tier.sold_quantity - tier.reserved_quantity;
        if (available < quantity) {
          const err = new Error(`Not enough seats for ${tier.name}`);
          err.statusCode = 400;
          throw err;
        }
        const reserved = await Tier.reserve(tier_id, quantity, tx);
        if (!reserved) {
          const err = new Error(`Not enough seats for ${tier.name}`);
          err.statusCode = 400;
          throw err;
        }
        computedTotal += tier.price_fcfa * quantity;
        parts.push(`${quantity}x ${tier.name}`);
      }

      const createdOrder = await Order.create(
        {
          orderNumber,
          customerName: String(customer_name).trim(),
          customerPhone: String(customer_phone).trim(),
          customerEmail: String(customer_email).trim(),
          totalAmount: computedTotal,
          paymentProvider: provider,
          items: normalizedItems,
        },
        tx
      );

      return { order: createdOrder, totalAmount: computedTotal, summaryParts: parts };
    });

    // Notify organizer by email with a signed 1-click validation link
    const itemsSummary = summaryParts.join(', ');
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
    if (e.statusCode) {
      return res.status(e.statusCode).json({ success: false, message: e.message });
    }
    console.error(e);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

// GET /api/orders/:orderNumber – fetch order status only (tickets are sent exclusively by email)
router.get('/:orderNumber', async (req, res) => {
  try {
    const { orderNumber } = req.params;
    const order = await Order.findByOrderNumber(orderNumber);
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
  } catch (e) {
    console.error(e);
    res.status(500).json({ success: false, message: 'Server error' });
  }
});

module.exports = router;
