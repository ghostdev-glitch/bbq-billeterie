/* =========================================
   ticket.js — E-Ticket Generation & PDF Download
   Dépend de : js/tickets-db.js (chargé via ticket.html)
   ========================================= */

// ★ Configurez ici votre domaine (ex: https://barbecueparty.sn)
// Pour les tests locaux, laisser tel quel — en production, remplacer par votre vrai domaine
const SITE_BASE_URL = window.location.origin;

// ---- Particle Background ----
function initParticles() {
  const container = document.getElementById('particles-bg');
  if (!container) return;
  const colors = ['#D4A843', '#E8703A', '#F0C85A'];
  for (let i = 0; i < 20; i++) {
    const p = document.createElement('div');
    p.className = 'particle';
    const size = Math.random() * 4 + 2;
    p.style.cssText = `
      width:${size}px; height:${size}px;
      left:${Math.random() * 100}%;
      background:${colors[Math.floor(Math.random() * colors.length)]};
      animation-duration:${Math.random() * 15 + 10}s;
      animation-delay:${Math.random() * -20}s;
    `;
    container.appendChild(p);
  }
}

// ---- Format price ----
function formatPrice(n) {
  return n.toLocaleString('fr-FR');
}

// ---- Load ticket from sessionStorage ----
function loadTicket() {
  const raw = sessionStorage.getItem('ticket');
  if (!raw) {
    showToast('Billet introuvable. Redirection...', '⚠️');
    setTimeout(() => window.location.href = 'index.html', 2500);
    return null;
  }
  return JSON.parse(raw);
}

// ---- Build QR Code URL (lien vers la page de vérification) ----
function buildQRData(ticket) {
  // Le QR code pointe vers : tonsite.com/verifier/?code=<code>
  return SITE_BASE_URL + '/verifier.html?code=' + encodeURIComponent(ticket.ticketNumber);
}

// ---- Generate QR Code ----
function generateQRCode(data) {
  const container = document.getElementById('qr-code');
  if (!container) return;
  container.innerHTML = '';
  new QRCode(container, {
    text: data,
    width: 140,
    height: 140,
    colorDark: '#000000',
    colorLight: '#ffffff',
    correctLevel: QRCode.CorrectLevel.H
  });
}

// ---- Populate ticket page ----
function populateTicket(ticket) {
  // Header badge
  const badge = document.getElementById('tk-badge');
  badge.textContent = ticket.typeName.toUpperCase();
  if (ticket.type === 'vip') {
    badge.style.background = 'linear-gradient(135deg, #FFD700, #FFA500)';
  }

  // Fields
  document.getElementById('tk-name').textContent = ticket.prenom + ' ' + ticket.nom;
  document.getElementById('tk-type').textContent = ticket.typeName + (ticket.qty > 1 ? ' × ' + ticket.qty : '');
  document.getElementById('tk-amount').textContent = formatPrice(ticket.total) + ' FCFA';
  document.getElementById('tk-number').textContent = ticket.ticketNumber;
}

// ---- PDF Download ----
async function downloadPDF() {
  const ticket = loadTicket();
  if (!ticket) return;

  const btn = document.getElementById('btn-download');
  btn.disabled = true;
  btn.innerHTML = '⏳ Génération du PDF...';
  showToast('Génération de votre billet PDF...', '🔄', 4000);

  try {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

    const W = 210, H = 297;

    // ---- BACKGROUND ----
    doc.setFillColor(10, 10, 10);
    doc.rect(0, 0, W, H, 'F');

    // ---- TOP DECORATIVE BAND ----
    doc.setFillColor(212, 168, 67);
    doc.rect(0, 0, W, 2, 'F');

    // ---- HEADER SECTION ----
    doc.setFillColor(26, 15, 0);
    doc.rect(0, 2, W, 65, 'F');

    // Gold accent line
    doc.setFillColor(212, 168, 67);
    doc.rect(0, 67, W, 0.5, 'F');

    // "BILLET ÉLECTRONIQUE" label
    doc.setTextColor(212, 168, 67);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    const labelText = 'BILLET ELECTRONIQUE OFFICIEL';
    const labelW = doc.getTextWidth(labelText);
    doc.text(labelText, (W - labelW) / 2, 18);

    // Fire emoji alternative — colored dots decoration
    doc.setFillColor(255, 69, 0);
    doc.circle(W/2 - 25, 32, 2.5, 'F');
    doc.setFillColor(232, 112, 58);
    doc.circle(W/2, 29, 3.5, 'F');
    doc.setFillColor(255, 69, 0);
    doc.circle(W/2 + 25, 32, 2.5, 'F');

    // Event name
    doc.setTextColor(240, 200, 90);
    doc.setFontSize(32);
    doc.setFont('helvetica', 'bold');
    const titleText = 'BARBECUE PARTY';
    const titleW = doc.getTextWidth(titleText);
    doc.text(titleText, (W - titleW) / 2, 48);

    // Ticket type badge
    const badgeText = ' ' + ticket.typeName.toUpperCase() + ' ';
    const badgeW = doc.getTextWidth(badgeText) + 10;
    if (ticket.type === 'vip') {
      doc.setFillColor(212, 168, 67);
    } else {
      doc.setFillColor(232, 112, 58);
    }
    doc.roundedRect((W - badgeW) / 2, 54, badgeW, 10, 5, 5, 'F');
    doc.setTextColor(10, 10, 10);
    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    const badgeTextW = doc.getTextWidth(badgeText);
    doc.text(badgeText, (W - badgeTextW) / 2, 61.5);

    // ---- DASHED SEPARATOR ----
    doc.setDrawColor(212, 168, 67);
    doc.setLineDashPattern([3, 3], 0);
    doc.setLineWidth(0.3);
    doc.line(10, 68, W - 10, 68);
    doc.setLineDashPattern([], 0);

    // Hole circles on separator
    doc.setFillColor(10, 10, 10);
    doc.circle(0, 68, 8, 'F');
    doc.circle(W, 68, 8, 'F');

    // ---- TICKET BODY ----
    // Left column — ticket info
    const colLeft = 20;
    const colRight = 120;
    let yPos = 85;

    // Helper: draw a field
    function drawField(label, value, x, y) {
      doc.setTextColor(212, 168, 67);
      doc.setFontSize(7);
      doc.setFont('helvetica', 'bold');
      doc.text(label.toUpperCase(), x, y);
      doc.setTextColor(245, 245, 240);
      doc.setFontSize(12);
      doc.setFont('helvetica', 'bold');
      doc.text(value, x, y + 7);
    }

    drawField('Titulaire du billet', ticket.prenom + ' ' + ticket.nom, colLeft, yPos);
    yPos += 24;
    drawField('Type de billet', ticket.typeName + (ticket.qty > 1 ? ' × ' + ticket.qty : ''), colLeft, yPos);
    yPos += 24;
    drawField('Date de l\'événement', '30 Décembre 2024', colLeft, yPos);
    yPos += 24;
    drawField('Heure', 'À partir de 19h00', colLeft, yPos);
    yPos += 24;
    drawField('Lieu', 'Hotel Berges du Sine', colLeft, yPos);
    yPos += 24;
    drawField('Montant payé', formatPrice(ticket.total) + ' FCFA', colLeft, yPos);
    yPos += 24;
    drawField('Mode de paiement', ticket.method === 'orange' ? 'Orange Money' : 'Wave', colLeft, yPos);
    yPos += 24;
    drawField('Date d\'achat', ticket.paidAt, colLeft, yPos);

    // ---- QR Code (from canvas on the page) ----
    try {
      const qrCanvas = document.querySelector('#qr-code canvas');
      if (qrCanvas) {
        const qrDataUrl = qrCanvas.toDataURL('image/png');
        // White background for QR
        doc.setFillColor(255, 255, 255);
        doc.roundedRect(colRight, 82, 65, 65, 4, 4, 'F');
        doc.addImage(qrDataUrl, 'PNG', colRight + 2.5, 84.5, 60, 60);

        doc.setTextColor(154, 142, 120);
        doc.setFontSize(7);
        doc.setFont('helvetica', 'normal');
        const scanText = 'SCANNER A L\'ENTREE';
        const scanW = doc.getTextWidth(scanText);
        doc.text(scanText, colRight + (65 - scanW) / 2, 155);
      }
    } catch (e) {
      console.warn('QR code not embedded:', e);
    }

    // ---- HORIZONTAL DIVIDER ----
    doc.setDrawColor(26, 15, 0);
    doc.setFillColor(26, 15, 0);
    doc.rect(0, 165, W, 20, 'F');

    doc.setDrawColor(212, 168, 67);
    doc.setLineDashPattern([3, 3], 0);
    doc.setLineWidth(0.3);
    doc.line(10, 165, W - 10, 165);
    doc.line(10, 185, W - 10, 185);
    doc.setLineDashPattern([], 0);

    // Hole circles
    doc.setFillColor(10, 10, 10);
    doc.circle(0, 165, 8, 'F');
    doc.circle(W, 165, 8, 'F');
    doc.circle(0, 185, 8, 'F');
    doc.circle(W, 185, 8, 'F');

    // Ticket number in band
    doc.setTextColor(154, 142, 120);
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.text('NUMÉRO DE BILLET', colLeft, 175);
    doc.setTextColor(212, 168, 67);
    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.text(ticket.ticketNumber, colLeft, 182);

    // ---- BOTTOM SECTION ----
    doc.setTextColor(154, 142, 120);
    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    const infoLines = [
      'Ce billet est personnel et non remboursable. Présentez-le (imprimé ou sur écran) à l\'entrée de l\'événement.',
      'Pour toute question : 77 833 24 12 | Barbecue Party — 30 Décembre 2024 — Hôtel Berges du Siné'
    ];
    doc.text(infoLines[0], W / 2, 200, { align: 'center' });
    doc.text(infoLines[1], W / 2, 208, { align: 'center' });

    // ---- BOTTOM GOLD LINE ----
    doc.setFillColor(212, 168, 67);
    doc.rect(0, H - 2, W, 2, 'F');

    // Save
    doc.save('Billet-BarbecueParty-' + ticket.ticketNumber + '.pdf');

    btn.disabled = false;
    btn.innerHTML = '✅ Billet téléchargé !';
    showToast('Billet PDF téléchargé avec succès !', '✅', 4000);

    setTimeout(() => {
      btn.innerHTML = '⬇️ Télécharger mon billet (PDF)';
    }, 3000);

  } catch (err) {
    console.error('PDF error:', err);
    btn.disabled = false;
    btn.innerHTML = '⬇️ Télécharger mon billet (PDF)';
    showToast('Erreur lors de la génération. Réessayez.', '❌');
  }
}

// ---- Toast ----
function showToast(msg, icon = 'ℹ️', duration = 3000) {
  const toast = document.getElementById('toast');
  if (!toast) return;
  document.getElementById('toast-msg').textContent = msg;
  document.getElementById('toast-icon').textContent = icon;
  toast.classList.add('visible');
  setTimeout(() => toast.classList.remove('visible'), duration);
}

// ---- Init ----
document.addEventListener('DOMContentLoaded', () => {
  initParticles();

  const ticket = loadTicket();
  if (!ticket) return;

  populateTicket(ticket);

  // Generate QR code
  const qrData = buildQRData(ticket);
  generateQRCode(qrData);

  // Navbar
  const navbar = document.querySelector('.navbar');
  if (navbar) {
    window.addEventListener('scroll', () => {
      navbar.style.background = window.scrollY > 60
        ? 'rgba(10,10,10,0.97)'
        : 'rgba(10,10,10,0.85)';
    });
  }
});
