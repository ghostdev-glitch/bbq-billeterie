const fs = require('fs');
const path = require('path');
const axios = require('axios');
const nodemailer = require('nodemailer');
require('dotenv').config();

function getFromAddress() {
  const from = process.env.SMTP_FROM;
  if (from && from.includes('@')) return from;
  return process.env.SMTP_USER || process.env.ADMIN_EMAIL || 'diagnebarrisco@gmail.com';
}

function getTransporter() {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) {
    return null;
  }

  return nodemailer.createTransport({
    host: SMTP_HOST,
    port: Number(SMTP_PORT) || 587,
    secure: Number(SMTP_PORT) === 465,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    auth: {
      user: SMTP_USER,
      pass: SMTP_PASS,
    },
  });
}

/**
 * Send email via Brevo HTTPS API (works on Render Free Tier where SMTP ports are blocked).
 */
async function sendViaBrevo({ to, subject, html, attachmentPath, attachmentName, extraAttachments = [] }) {
  const apiKey = process.env.BREVO_API_KEY;
  if (!apiKey) return null;

  const senderEmail = process.env.ADMIN_EMAIL || process.env.SMTP_USER || 'diagnebarrisco@gmail.com';
  const payload = {
    sender: { name: 'Barbecue Party', email: senderEmail },
    to: [{ email: to }],
    subject,
    htmlContent: html,
  };

  const attachments = [];
  if (attachmentPath && fs.existsSync(attachmentPath)) {
    const content = fs.readFileSync(attachmentPath).toString('base64');
    attachments.push({ name: attachmentName || path.basename(attachmentPath), content });
  }
  for (const att of extraAttachments) {
    if (att && att.name && att.contentBase64) {
      attachments.push({ name: att.name, content: att.contentBase64 });
    }
  }
  if (attachments.length > 0) {
    payload.attachment = attachments;
  }

  await axios.post('https://api.brevo.com/v3/smtp/email', payload, {
    headers: {
      'api-key': apiKey,
      'Content-Type': 'application/json',
    },
    timeout: 15000,
  });

  return { sent: true, provider: 'brevo' };
}

/**
 * Notify the organizer by email when a customer submits an order (PENDING).
 * Includes a signed 1-click approval link to validate payment & send the ticket.
 */
async function notifyAdminNewOrder({ order, itemsSummary, approveUrl }) {
  const adminEmail = process.env.ADMIN_EMAIL || 'diagnebarrisco@gmail.com';
  const subject = `🔥 Nouvelle commande ${order.order_number} (${order.total_amount} FCFA) – ${order.customer_name}`;
  const html = `
    <div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;background:#121212;color:#fff;padding:24px;border-radius:12px;">
      <h2 style="color:#FF5722;margin-top:0;">🔥 Nouvelle commande – Barbecue Party</h2>
      <p>Un client vient de passer une commande. Vérifiez la réception du paiement avant de valider.</p>
      <table style="width:100%;border-collapse:collapse;margin:16px 0;color:#fff;">
        <tr><td style="padding:8px;border-bottom:1px solid #333;"><strong>Commande</strong></td><td style="padding:8px;border-bottom:1px solid #333;">${order.order_number}</td></tr>
        <tr><td style="padding:8px;border-bottom:1px solid #333;"><strong>Client</strong></td><td style="padding:8px;border-bottom:1px solid #333;">${order.customer_name}</td></tr>
        <tr><td style="padding:8px;border-bottom:1px solid #333;"><strong>Téléphone</strong></td><td style="padding:8px;border-bottom:1px solid #333;">${order.customer_phone}</td></tr>
        <tr><td style="padding:8px;border-bottom:1px solid #333;"><strong>Email</strong></td><td style="padding:8px;border-bottom:1px solid #333;">${order.customer_email}</td></tr>
        <tr><td style="padding:8px;border-bottom:1px solid #333;"><strong>Billets</strong></td><td style="padding:8px;border-bottom:1px solid #333;">${itemsSummary}</td></tr>
        <tr><td style="padding:8px;border-bottom:1px solid #333;"><strong>Montant</strong></td><td style="padding:8px;border-bottom:1px solid #333;color:#FFB300;"><strong>${order.total_amount.toLocaleString('fr-FR')} FCFA</strong></td></tr>
        <tr><td style="padding:8px;border-bottom:1px solid #333;"><strong>Méthode</strong></td><td style="padding:8px;border-bottom:1px solid #333;">${order.payment_provider}</td></tr>
      </table>
      <p style="margin-top:24px;text-align:center;">
        <a href="${approveUrl}" style="background:#FF5722;color:#fff;text-decoration:none;padding:14px 24px;border-radius:8px;font-weight:bold;display:inline-block;">
          ✅ Valider le paiement & Envoyer le billet au client
        </a>
      </p>
      <p style="font-size:12px;color:#999;margin-top:20px;">
        Ne cliquez sur ce bouton que si vous avez bien reçu les ${order.total_amount.toLocaleString('fr-FR')} FCFA sur votre compte ${order.payment_provider}.
      </p>
    </div>
  `;

  if (process.env.BREVO_API_KEY) {
    try {
      return await sendViaBrevo({ to: adminEmail, subject, html });
    } catch (err) {
      console.error('[emailService] Erreur Brevo notification admin:', err.response?.data || err.message);
      return { sent: false, reason: err.response?.data?.message || err.message };
    }
  }

  const transporter = getTransporter();
  if (!transporter || !adminEmail) {
    console.warn('[emailService] Email non configuré — notification admin ignorée.');
    return { sent: false, reason: 'email_not_configured' };
  }

  try {
    await transporter.sendMail({
      from: getFromAddress(),
      to: adminEmail,
      subject,
      html,
    });
    return { sent: true };
  } catch (err) {
    console.error('[emailService] Erreur SMTP notification admin:', err.message);
    return { sent: false, reason: err.message };
  }
}

/**
 * Send the validated PDF ticket directly to the customer's email address.
 */
async function sendTicketToCustomer({ order, tickets, tierMap, pdfPath }) {
  const subject = `🎟️ Votre billet Barbecue Party (${order.order_number})`;
  const ticketLines = tickets
    .map((t, idx) => {
      const tier = tierMap[t.tier_id];
      const shortCode = t.qr_token.slice(0, 12).toUpperCase();
      return `
        <tr>
          <td style="padding:12px 14px;background:#1e1e1e;border-radius:10px;border-left:4px solid #FF5722;">
            <div style="font-size:13px;color:#FFB300;font-weight:700;letter-spacing:0.5px;">BILLET #${idx + 1}</div>
            <div style="font-size:16px;color:#ffffff;font-weight:700;margin-top:2px;">${tier ? tier.name : 'Pass'}</div>
            <div style="font-size:11px;color:#9e9e9e;margin-top:4px;font-family:monospace;">Code de contrôle : ${shortCode}</div>
          </td>
        </tr>
        <tr><td style="height:10px;"></td></tr>
      `;
    })
    .join('');

  const html = `
    <div style="margin:0;padding:24px 12px;background:#0a0a0a;font-family:'Segoe UI',Arial,sans-serif;">
      <div style="max-width:560px;margin:0 auto;background:#141414;border:1px solid #2a2a2a;border-radius:20px;overflow:hidden;box-shadow:0 20px 50px rgba(0,0,0,0.6);">
        
        <!-- Header dégradé flamme -->
        <div style="background:linear-gradient(135deg,#FF5722 0%,#FFB300 100%);padding:30px 24px;text-align:center;">
          <div style="font-size:12px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:#121212;background:rgba(255,255,255,0.28);display:inline-block;padding:4px 14px;border-radius:50px;margin-bottom:10px;">
            PASS OFFICIEL CONFIRMÉ
          </div>
          <h1 style="margin:0;font-size:28px;font-weight:900;color:#ffffff;letter-spacing:1px;">🔥 BARBECUE PARTY</h1>
          <p style="margin:6px 0 0;font-size:14px;color:#fff8e1;font-weight:600;">30 Novembre 2026 • À partir de 20h00</p>
          <p style="margin:2px 0 0;font-size:13px;color:#ffffff;">🏨 Hotel Berges Du Sine, Fatick</p>
        </div>

        <!-- Corps du billet -->
        <div style="padding:24px;">
          <p style="margin:0 0 18px;font-size:15px;color:#e0e0e0;line-height:1.5;">
            Bonjour <strong style="color:#ffffff;">${order.customer_name}</strong>,<br/>
            Votre paiement a été validé avec succès ! Voici votre pass officiel pour la soirée.
          </p>

          <!-- Infos participant -->
          <table style="width:100%;border-collapse:collapse;background:#1a1a1a;border-radius:12px;overflow:hidden;margin-bottom:18px;">
            <tr>
              <td style="padding:10px 14px;font-size:12px;color:#9e9e9e;border-bottom:1px solid #262626;">COMMANDE</td>
              <td style="padding:10px 14px;font-size:13px;color:#ffffff;font-weight:700;text-align:right;font-family:monospace;border-bottom:1px solid #262626;">${order.order_number}</td>
            </tr>
            <tr>
              <td style="padding:10px 14px;font-size:12px;color:#9e9e9e;border-bottom:1px solid #262626;">TÉLÉPHONE</td>
              <td style="padding:10px 14px;font-size:13px;color:#ffffff;font-weight:600;text-align:right;border-bottom:1px solid #262626;">${order.customer_phone}</td>
            </tr>
            <tr>
              <td style="padding:10px 14px;font-size:12px;color:#9e9e9e;">MONTANT PAYÉ</td>
              <td style="padding:10px 14px;font-size:15px;color:#FFB300;font-weight:800;text-align:right;">${order.total_amount.toLocaleString('fr-FR')} FCFA</td>
            </tr>
          </table>

          <!-- Séparateur pointillé style billet -->
          <div style="border-top:2px dashed #333333;margin:20px 0;"></div>

          <!-- Liste des billets -->
          <div style="font-size:12px;color:#9e9e9e;text-transform:uppercase;letter-spacing:1.2px;margin-bottom:10px;">Vos accès</div>
          <table style="width:100%;border-collapse:collapse;">
            ${ticketLines}
          </table>

          <!-- Encadré pièce jointe -->
          <div style="margin-top:16px;padding:14px 16px;background:rgba(255,87,34,0.12);border:1px solid rgba(255,87,34,0.4);border-radius:12px;text-align:center;">
            <div style="font-size:14px;color:#ffffff;font-weight:700;">📎 Billet PDF avec QR Code en pièce jointe</div>
            <div style="font-size:12px;color:#cccccc;margin-top:4px;line-height:1.4;">
              Présentez le QR Code (ou le code de contrôle) à l'entrée de l'<strong>Hotel Berges Du Sine, Fatick</strong>. Valable pour 1 seule entrée.
            </div>
          </div>
        </div>

        <!-- Footer -->
        <div style="padding:16px 24px;background:#0e0e0e;border-top:1px solid #222222;text-align:center;font-size:12px;color:#777777;">
          🔥 Barbecue Party 2026 · Hotel Berges Du Sine, Fatick
        </div>
      </div>
    </div>
  `;

  const qrAttachments = tickets
    .filter(t => typeof t.qr_image === 'string' && t.qr_image.includes(','))
    .map((t, idx) => ({
      name: `qr-billet-${idx + 1}-${order.order_number}.png`,
      contentBase64: t.qr_image.split(',')[1],
    }));

  if (process.env.BREVO_API_KEY) {
    try {
      return await sendViaBrevo({
        to: order.customer_email,
        subject,
        html,
        attachmentPath: pdfPath,
        attachmentName: `billet-${order.order_number}.pdf`,
        extraAttachments: qrAttachments,
      });
    } catch (err) {
      console.error('[emailService] Erreur Brevo billet client:', err.response?.data || err.message);
      return { sent: false, reason: err.response?.data?.message || err.message };
    }
  }

  const transporter = getTransporter();
  if (!transporter) {
    console.warn('[emailService] Email non configuré — envoi du billet au client ignoré.');
    return { sent: false, reason: 'email_not_configured' };
  }

  try {
    const smtpAttachments = [
      {
        filename: `billet-${order.order_number}.pdf`,
        path: pdfPath,
      },
      ...qrAttachments.map(att => ({
        filename: att.name,
        content: Buffer.from(att.contentBase64, 'base64'),
        contentType: 'image/png',
      })),
    ];

    await transporter.sendMail({
      from: getFromAddress(),
      to: order.customer_email,
      subject,
      html,
      attachments: smtpAttachments,
    });
    return { sent: true };
  } catch (err) {
    console.error('[emailService] Erreur SMTP billet client:', err.message);
    return { sent: false, reason: err.message };
  }
}

module.exports = { notifyAdminNewOrder, sendTicketToCustomer };
