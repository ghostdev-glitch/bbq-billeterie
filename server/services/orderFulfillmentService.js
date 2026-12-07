const fs = require('fs');
const path = require('path');
const db = require('../utils/db');
const Order = require('../models/Order');
const Ticket = require('../models/Ticket');
const Tier = require('../models/Tier');
const { generateSignedToken, generateQrDataUrl } = require('./qrService');
const { generateTicketPdf } = require('./pdfService');
const { sendTicketToCustomer } = require('./emailService');

function readOrderItems(order) {
  if (order && order.items_json) {
    try {
      const parsed = JSON.parse(order.items_json);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    } catch (_) {}
  }

  const itemsPath = path.resolve(__dirname, '..', 'orders_items', `${order.order_number}.json`);
  if (fs.existsSync(itemsPath)) {
    return JSON.parse(fs.readFileSync(itemsPath, 'utf8'));
  }

  throw new Error('Order items not found');
}

/**
 * Mark an order as PAID, convert reserved stock to sold, generate signed QR tickets + PDF,
 * and email the PDF directly to the customer.
 */
async function fulfillOrder(orderNumber) {
  const order = await Order.findByOrderNumber(orderNumber);
  if (!order) {
    const err = new Error('Commande introuvable');
    err.statusCode = 404;
    throw err;
  }

  if (order.status === 'PAID') {
    return { alreadyPaid: true, order, emailSent: false };
  }

  const items = readOrderItems(order);

  // Atomic DB update: claim PENDING -> PAID, convert reserved -> sold, and insert ticket rows
  const txResult = await db.transaction(async (tx) => {
    const claimed = await Order.claimPendingStatus(order.id, 'PAID', tx);
    if (!claimed) {
      const freshOrder = await Order.findById(order.id, tx);
      if (freshOrder && freshOrder.status === 'PAID') {
        return { alreadyPaid: true, order: freshOrder, tickets: [], tierMap: {} };
      }
      const err = new Error(`Impossible de valider une commande au statut ${freshOrder ? freshOrder.status : 'inconnu'}`);
      err.statusCode = 400;
      throw err;
    }

    const tierMap = {};
    const createdTickets = [];

    for (const { tier_id, quantity } of items) {
      await Tier.finalizeReserved(tier_id, quantity, tx);
      if (!tierMap[tier_id]) {
        tierMap[tier_id] = await Tier.findById(tier_id, tx);
      }

      for (let i = 0; i < quantity; i++) {
        const token = generateSignedToken({
          orderId: order.id,
          tierId: tier_id,
          ticketId: null,
        });
        const ticket = await Ticket.create({ orderId: order.id, tierId: tier_id, qrToken: token }, tx);
        createdTickets.push(ticket);
      }
    }

    const updatedOrder = await Order.findById(order.id, tx);
    return { alreadyPaid: false, order: updatedOrder, tickets: createdTickets, tierMap };
  });

  if (txResult.alreadyPaid) {
    return { alreadyPaid: true, order: txResult.order, emailSent: false };
  }

  for (const ticket of txResult.tickets) {
    ticket.qr_image = await generateQrDataUrl(ticket.qr_token);
  }

  const pdfPath = await generateTicketPdf({
    order: txResult.order,
    tickets: txResult.tickets,
    tierMap: txResult.tierMap,
  });
  const emailResult = await sendTicketToCustomer({
    order: txResult.order,
    tickets: txResult.tickets,
    tierMap: txResult.tierMap,
    pdfPath,
  });

  return {
    alreadyPaid: false,
    order: txResult.order,
    tickets: txResult.tickets,
    pdfPath,
    emailSent: emailResult.sent,
    emailError: emailResult.reason || null,
  };
}

/**
 * Reject a PENDING order and release its reserved stock.
 */
async function rejectOrder(orderNumber) {
  const order = await Order.findByOrderNumber(orderNumber);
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

  const items = readOrderItems(order);

  return db.transaction(async (tx) => {
    const claimed = await Order.claimPendingStatus(order.id, 'FAILED', tx);
    if (!claimed) {
      const fresh = await Order.findById(order.id, tx);
      const err = new Error(`Impossible de refuser une commande au statut ${fresh ? fresh.status : 'inconnu'}`);
      err.statusCode = 400;
      throw err;
    }

    for (const { tier_id, quantity } of items) {
      await Tier.releaseReserved(tier_id, quantity, tx);
    }

    return Order.findById(order.id, tx);
  });
}

/**
 * Resend the PDF ticket email for an already PAID order.
 */
async function resendTicketEmail(orderNumber) {
  const order = await Order.findByOrderNumber(orderNumber);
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

  const tickets = await Ticket.allByOrder(order.id);
  const tierMap = {};
  for (const t of tickets) {
    if (!tierMap[t.tier_id]) {
      tierMap[t.tier_id] = await Tier.findById(t.tier_id);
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
