const PDFDocument = require('pdfkit');
const fs = require('fs');
const path = require('path');

/**
 * Generate a premium PDF ticket for a given order.
 */
async function generateTicketPdf({ order, tickets, tierMap }) {
  const outDir = path.resolve(__dirname, '..', 'generated_tickets');
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

  const fileName = `ticket-${order.order_number}.pdf`;
  const filePath = path.join(outDir, fileName);

  const doc = new PDFDocument({ size: 'A5', margin: 24 });
  const stream = fs.createWriteStream(filePath);
  doc.pipe(stream);

  const pageW = doc.page.width;

  // Dark header banner
  doc.rect(0, 0, pageW, 105).fill('#121212');
  doc.rect(0, 102, pageW, 4).fill('#FF5722');

  doc
    .fontSize(22)
    .fillColor('#FF5722')
    .text('BARBECUE PARTY 2026', 24, 24, { align: 'center' });

  doc
    .fontSize(11)
    .fillColor('#FFB300')
    .text('PASS OFFICIEL D\'ENTREE', { align: 'center' })
    .moveDown(0.3);

  doc
    .fontSize(10)
    .fillColor('#FFFFFF')
    .text('30 Décembre 2026 • 16h00  |  Hotel Berges Du Sine, Fatick', { align: 'center' });

  // Customer info card
  doc.y = 122;
  doc
    .roundedRect(24, 118, pageW - 48, 72, 8)
    .fill('#F7F7F7');

  doc
    .fillColor('#121212')
    .fontSize(10)
    .text(`Participant : ${order.customer_name}`, 36, 128)
    .text(`Telephone   : ${order.customer_phone}`, 36, 144)
    .text(`Commande    : ${order.order_number}`, 36, 160)
    .text(`Montant     : ${order.total_amount.toLocaleString('fr-FR')} FCFA (${order.payment_provider || 'PAYE'})`, 36, 174);

  // Tickets section
  let y = 205;
  const cardHeight = 154;
  const qrSize = 130;

  for (let i = 0; i < tickets.length; i++) {
    const ticket = tickets[i];
    const tier = tierMap[ticket.tier_id];

    if (y + cardHeight + 10 > doc.page.height - 50) {
      doc.addPage();
      y = 30;
    }

    doc
      .roundedRect(24, y, pageW - 48, cardHeight, 8)
      .lineWidth(1)
      .fillAndStroke('#FFFFFF', '#E0E0E0');

    // Left orange accent bar
    doc.rect(24, y, 6, cardHeight).fill('#FF5722');

    doc
      .fillColor('#FF5722')
      .fontSize(13)
      .text(`BILLET #${i + 1} — ${tier ? tier.name : 'Pass'}`, 40, y + 20, { width: 195 });

    doc
      .fillColor('#555555')
      .fontSize(10)
      .text('Valable pour 1 entree unique', 40, y + 54, { width: 195 });

    doc
      .fillColor('#888888')
      .fontSize(8)
      .text('Presentez ce QR Code a l\'entree.', 40, y + 76, { width: 195 });

    doc
      .fillColor('#121212')
      .fontSize(8.5)
      .text(`Code : ${ticket.qr_token.slice(0, 16).toUpperCase()}`, 40, y + 108, { width: 195 });

    if (ticket.qr_image) {
      doc.image(ticket.qr_image, pageW - 24 - qrSize - 12, y + 12, { width: qrSize, height: qrSize });
    }

    y += cardHeight + 10;
  }

  // Footer
  doc
    .fontSize(9)
    .fillColor('#777777')
    .text(
      'Presentez ce QR Code a l\'entree de l\'Hotel Berges Du Sine, Fatick. Tout billet deja scanne sera refuse.',
      24,
      doc.page.height - 42,
      { align: 'center', width: pageW - 48 }
    );

  doc.end();

  return new Promise((resolve, reject) => {
    stream.on('finish', () => resolve(filePath));
    stream.on('error', reject);
  });
}

module.exports = { generateTicketPdf };
