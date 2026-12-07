const express = require('express');
const router = express.Router();
const Order = require('../models/Order');
const Ticket = require('../models/Ticket');
const Tier = require('../models/Tier');
const hmac = require('../utils/hmac');
const { fulfillOrder, rejectOrder, resendTicketEmail } = require('../services/orderFulfillmentService');
const { generateQrDataUrl } = require('../services/qrService');
const { generateTicketPdf } = require('../services/pdfService');

function requireAdminPin(req, res, next) {
  const expectedPin = (process.env.ADMIN_PIN || '1234').trim();
  const providedPin = String(req.headers['x-admin-pin'] || req.query.pin || '').trim();
  if (!providedPin || providedPin !== expectedPin) {
    return res.status(401).json({ success: false, message: 'PIN administrateur invalide' });
  }
  next();
}

// GET /api/admin/approve?order=...&sig=... – 1-click signed email approval link
router.get('/approve', async (req, res) => {
  try {
    const { order: orderNumber, sig } = req.query;
    if (!orderNumber || !hmac.verify({ action: 'approve', orderNumber }, sig)) {
      return res.status(403).send('<h2>❌ Lien de validation invalide ou expiré.</h2>');
    }

    const result = await fulfillOrder(orderNumber);
    if (result.alreadyPaid) {
      return res.send(`<h2>ℹ️ La commande ${orderNumber} a déjà été validée.</h2>`);
    }

    const emailNote = result.emailSent
      ? `Le billet PDF a été envoyé par email à <strong>${result.order.customer_email}</strong>.`
      : `Commande validée (configurez SMTP ou BREVO_API_KEY pour l'envoi automatique par email).`;

    res.send(`
      <div style="font-family:sans-serif;max-width:520px;margin:60px auto;padding:24px;background:#121212;color:#fff;border-radius:12px;text-align:center;">
        <h2 style="color:#4caf50;">✅ Paiement validé !</h2>
        <p>Commande : <strong>${orderNumber}</strong></p>
        <p>${emailNote}</p>
      </div>
    `);
  } catch (e) {
    console.error(e);
    res.status(500).send(`<h2>❌ Erreur : ${e.message}</h2>`);
  }
});

// Protect all other admin endpoints with ADMIN_PIN
router.use(requireAdminPin);

// GET /api/admin/stats – real-time metrics for the organizer dashboard
router.get('/stats', async (req, res) => {
  try {
    const [allOrders, allTickets, allTiers] = await Promise.all([
      Order.all(),
      Ticket.all(),
      Tier.all(),
    ]);

    const totalRevenue = allOrders
      .filter(o => o.status === 'PAID')
      .reduce((sum, o) => sum + o.total_amount, 0);

    const totalTicketsSold = allTickets.length;
    const totalTicketsScanned = allTickets.filter(t => t.is_scanned === 1).length;

    const tierStats = allTiers.map(t => ({
      tier_id: t.id,
      name: t.name,
      sold: t.sold_quantity,
      total: t.total_quantity,
      remaining: t.total_quantity - t.sold_quantity - t.reserved_quantity,
    }));

    res.json({
      success: true,
      totalRevenue,
      totalTicketsSold,
      totalTicketsScanned,
      tierStats,
    });
  } catch (e) {
    console.error(e);
    res.status(500).json({ success: false, message: e.message });
  }
});

// GET /api/admin/tickets – list all sold tickets with customer & scan status
router.get('/tickets', async (req, res) => {
  try {
    const rawTickets = await Ticket.allWithDetails();
    const tickets = rawTickets.map(t => ({
      ...t,
      code: t.qr_token.slice(0, 12).toUpperCase(),
    }));
    res.json({ success: true, tickets });
  } catch (e) {
    console.error(e);
    res.status(500).json({ success: false, message: e.message });
  }
});

// GET /api/admin/orders – list all orders for the dashboard
router.get('/orders', async (req, res) => {
  try {
    const orders = await Order.all();
    res.json({ success: true, orders });
  } catch (e) {
    console.error(e);
    res.status(500).json({ success: false, message: e.message });
  }
});

// POST /api/admin/orders/:orderNumber/approve – validate payment and email ticket
router.post('/orders/:orderNumber/approve', async (req, res) => {
  try {
    const result = await fulfillOrder(req.params.orderNumber);
    res.json({
      success: true,
      already_paid: result.alreadyPaid,
      email_sent: result.emailSent,
      email_error: result.emailError,
      order: result.order,
    });
  } catch (e) {
    res.status(e.statusCode || 500).json({ success: false, message: e.message });
  }
});

// POST /api/admin/orders/:orderNumber/reject – reject pending order & release stock
router.post('/orders/:orderNumber/reject', async (req, res) => {
  try {
    const order = await rejectOrder(req.params.orderNumber);
    res.json({ success: true, order });
  } catch (e) {
    res.status(e.statusCode || 500).json({ success: false, message: e.message });
  }
});

// POST /api/admin/orders/:orderNumber/resend – resend ticket email for PAID order
router.post('/orders/:orderNumber/resend', async (req, res) => {
  try {
    const result = await resendTicketEmail(req.params.orderNumber);
    res.json({
      success: true,
      email_sent: result.emailSent,
      email_error: result.emailError,
      order: result.order,
    });
  } catch (e) {
    res.status(e.statusCode || 500).json({ success: false, message: e.message });
  }
});

// GET /api/admin/orders/:orderNumber/text-ticket – formatted written ticket + large QR images for WhatsApp/SMS
router.get('/orders/:orderNumber/text-ticket', async (req, res) => {
  try {
    const order = await Order.findByOrderNumber(req.params.orderNumber);
    if (!order) return res.status(404).json({ success: false, message: 'Commande introuvable' });
    if (order.status !== 'PAID') {
      return res.status(400).json({ success: false, message: "Validez d'abord la commande avant d'envoyer le ticket." });
    }

    const tickets = await Ticket.allByOrder(order.id);
    const allTiers = await Tier.all();
    const tierById = Object.fromEntries(allTiers.map(t => [t.id, t]));

    const ticketItems = [];
    const lines = tickets.map((t, idx) => {
      const tier = tierById[t.tier_id];
      const code = t.qr_token.slice(0, 12).toUpperCase();
      ticketItems.push({
        index: idx + 1,
        tier_name: tier ? tier.name : 'Pass',
        code,
        qr_token: t.qr_token,
      });
      return `🎟️ Billet #${idx + 1} : ${tier ? tier.name : 'Pass'}\n🔑 Code d'entrée : ${code}`;
    }).join('\n\n');

    for (const item of ticketItems) {
      item.qr_data_url = await generateQrDataUrl(item.qr_token);
      delete item.qr_token;
    }

    const text = [
      '🔥 *BARBECUE PARTY 2026 — PASS OFFICIEL* 🔥',
      '────────────────────────',
      `👤 *Participant :* ${order.customer_name}`,
      `📱 *Téléphone :* ${order.customer_phone}`,
      `🧾 *Commande :* ${order.order_number}`,
      `💰 *Montant payé :* ${order.total_amount.toLocaleString('fr-FR')} FCFA`,
      '────────────────────────',
      '📅 *Date :* 30 Décembre 2026 à 16h00',
      '🏨 *Lieu :* Hotel Berges Du Sine, Fatick',
      '────────────────────────',
      lines,
      '────────────────────────',
      "⚠️ Présentez ce QR Code à l'entrée (valable pour 1 seule entrée, scannable une seule fois).",
    ].join('\n');

    res.json({ success: true, phone: order.customer_phone, text, tickets: ticketItems });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

// GET /api/admin/orders/:orderNumber/pdf – download official PDF ticket for recovery
router.get('/orders/:orderNumber/pdf', async (req, res) => {
  try {
    const order = await Order.findByOrderNumber(req.params.orderNumber);
    if (!order) return res.status(404).json({ success: false, message: 'Commande introuvable' });
    if (order.status !== 'PAID') {
      return res.status(400).json({ success: false, message: "Validez d'abord la commande avant de télécharger le PDF." });
    }

    const rawTickets = await Ticket.allByOrder(order.id);
    const tickets = await Promise.all(rawTickets.map(async (t) => ({
      ...t,
      qr_image: await generateQrDataUrl(t.qr_token),
    })));

    const tierMap = {};
    const allTiers = await Tier.all();
    allTiers.forEach((tier) => { tierMap[tier.id] = tier; });

    const pdfPath = await generateTicketPdf({ order, tickets, tierMap });
    res.download(pdfPath, `billet-${order.order_number}.pdf`);
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

module.exports = router;
