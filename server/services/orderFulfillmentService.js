const fs = require('fs');
const path = require('path');
const db = require('../utils/db');
const Order = require('../models/Order');
const Ticket = require('../models/Ticket');
const Tier = require('../models/Tier');
const { generateTokenAndQr, generateQrDataUrl } = require('./qrService');
const { generateTicketPdf } = require('./pdfService');
const { sendTicketToCustomer } = require('./emailService');

function readOrderItems(orderNumber) {
  const itemsPath = path.resolve(__dirname, '..', 'orders_items', `${orderNumber}.json`);
  if (!fs.existsSync(itemsPath)) {
    throw new Error('Order items not found');
  }
  return JSON.parse(fs.readFileSync(itemsPath, 'utf8'));
}

/**
 * Mark an order as PAID, convert reserved stock to sold, generate signed QR tickets + PDF,
 * and email the PDF directly to the customer.
 */
async function fulfillOrder(orderNumber) {
  const order = Order.findByOrderNumber(orderNumber);
  if (!order) {
    const err = new Error('Commande introuvable');
    err.statusCode = 404;
    throw err;
  }

  if (order.status === 'PAID') {
    return { alreadyPaid: true, order, emailSent: false };
  }

  const items = readOrderItems(orderNumber);

  // Atomic DB update: mark order PAID and convert reserved -> sold
  const finalizeStockTx = db.transaction(() => {
    Order.setStatus(order.id, 'PAID');
    const updateTier = db.prepare(`
      UPDATE ticket_tiers
      SET sold_quantity = sold_quantity + ?,
          reserved_quantity = MAX(0, reserved_quantity - ?)
      WHERE id = ?
    `);
    for (const { tier_id, quantity } of items) {
      updateTier.run(quantity, quantity, tier_id);
    }
  });
  finalizeStockTx();

  // Generate QR tickets and build tier map
  const generatedTickets = [];
  const tierMap = {};

  for (const { tier_id, quantity } of items) {
    const tier = Tier.findById(tier_id);
    tierMap[tier_id] = tier;

    for (let i = 0; i < quantity; i++) {
      const { token, qrDataUrl } = await generateTokenAndQr({
        orderId: order.id,
        tierId: tier_id,
        ticketId: null,
      });
      const ticket = Ticket.create({ orderId: order.id, tierId: tier_id, qrToken: token });
      ticket.qr_image = qrDataUrl;
      generatedTickets.push(ticket);
    }
  }

  const pdfPath = await generateTicketPdf({ order, tickets: generatedTickets, tierMap });
  const emailResult = await sendTicketToCustomer({ order, tickets: generatedTickets, tierMap, pdfPath });

  return {
    alreadyPaid: false,
    order: Order.findById(order.id),
    tickets: generatedTickets,
    pdfPath,
    emailSent: emailResult.sent,
    emailError: emailResult.reason || null,
  };
}

/**
 * Reject a PENDING order and release its reserved stock.
 */
function rejectOrder(orderNumber) {
  const order = Order.findByOrderNumber(orderNumber);
  if (!order) {
    const err = new Error('Commande introuvable');
    err.statusCode = 404;
    throw err;
  }
  if (order.status !== 'PENDING') {
    const err = new Error(`Impossible de refuser une commande au statut ${order.status}`);
    err.statusCode = 400;
    throw err;
  }

  const items = readOrderItems(orderNumber);
  const rejectTx = db.transaction(() => {
    Order.setStatus(order.id, 'FAILED');
    const releaseTier = db.prepare(`
      UPDATE ticket_tiers
      SET reserved_quantity = MAX(0, reserved_quantity - ?)
      WHERE id = ?
    `);
    for (const { tier_id, quantity } of items) {
      releaseTier.run(quantity, tier_id);
    }
  });
  rejectTx();

  return Order.findById(order.id);
}

/**
 * Resend the PDF ticket email for an already PAID order.
 */
async function resendTicketEmail(orderNumber) {
  const order = Order.findByOrderNumber(orderNumber);
  if (!order) {
    const err = new Error('Commande introuvable');
    err.statusCode = 404;
    throw err;
  }
  if (order.status !== 'PAID') {
    const err = new Error('La commande doit être validée (PAID) avant de renvoyer le billet');
    err.statusCode = 400;
    throw err;
  }

  const tickets = Ticket.allByOrder(order.id);
  const tierMap = {};
  for (const t of tickets) {
    if (!tierMap[t.tier_id]) {
      tierMap[t.tier_id] = Tier.findById(t.tier_id);
    }
    t.qr_image = await generateQrDataUrl(t.qr_token);
  }

  const pdfPath = await generateTicketPdf({ order, tickets, tierMap });
  const emailResult = await sendTicketToCustomer({ order, tickets, tierMap, pdfPath });

  return {
    emailSent: emailResult.sent,
    emailError: emailResult.reason || null,
    order,
  };
}

module.exports = { fulfillOrder, rejectOrder, resendTicketEmail };
