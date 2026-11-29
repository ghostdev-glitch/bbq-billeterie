const PDFDocument = require('pdfkit');
const fs = require('fs');
const path = require('path');

/**
 * Generate a PDF ticket for a given order.
 * @param {Object} opts
 *   - order   : order record (from Order model)
 *   - tickets : array of ticket records belonging to the order
 *   - tierMap : map tierId → tier record (for name/price)
 * @returns {Promise<string>}  Absolute path to the generated PDF file
 */
async function generateTicketPdf({ order, tickets, tierMap }) {
  const outDir = path.resolve(__dirname, '..', 'generated_tickets');
  if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

  const fileName = `ticket-${order.order_number}.pdf`;
  const filePath = path.join(outDir, fileName);

  const doc = new PDFDocument({ size: 'A5', margin: 30 });
  const stream = fs.createWriteStream(filePath);
  doc.pipe(stream);

  // Header
  doc
    .fontSize(24)
    .fillColor('#FF5722')
    .text('BARBECUE PARTY', { align: 'center' })
    .moveDown(0.5);

  doc
    .fontSize(14)
    .fillColor('#121212')
    .text('Date : 15 janvier 2027', { align: 'center' })
    .text('Lieu : Dakar – Plage de Yoff', { align: 'center' })
    .moveDown(1);

  // Customer info
  doc
    .fontSize(12)
    .text(`Nom : ${order.customer_name}`)
    .text(`Téléphone : ${order.customer_phone}`)
    .text(`Email : ${order.customer_email}`)
    .moveDown(0.8);

  // Ticket table header
  const tableTop = doc.y;
  doc
    .fontSize(12)
    .fillColor('#FFFFFF')
    .rect(30, tableTop, doc.page.width - 60, 20)
    .fill('#FF5722')
    .stroke()
    .fill('#FFFFFF')
    .text('Catégorie', 35, tableTop + 5, { width: 150 })
    .text('QR Code', 210, tableTop + 5, { width: 150 });

  // Rows
  let y = tableTop + 25;
  for (const ticket of tickets) {
    const tier = tierMap[ticket.tier_id];
    // Background for row
    doc
      .rect(30, y - 2, doc.page.width - 60, 45)
      .fill('#F5F5F5')
      .stroke();

    // Tier name
    doc
      .fillColor('#121212')
      .fontSize(12)
      .text(tier.name, 35, y);

    // QR code image (data URL stored in ticket.qr_image)
    if (ticket.qr_image) {
      doc.image(ticket.qr_image, 210, y - 5, { width: 30, height: 30 });
    } else {
      doc.text('—', 210, y);
    }

    y += 50;
  }

  // Footer
  doc
    .moveDown(2)
    .fontSize(10)
    .fillColor('#777777')
    .text("Merci d'avoir choisi Barbecue Party ! Présentez ce billet à l'entrée.", { align: 'center' });

  doc.end();

  return new Promise((resolve, reject) => {
    stream.on('finish', () => resolve(filePath));
    stream.on('error', reject);
  });
}

module.exports = { generateTicketPdf };
