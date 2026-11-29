/* =========================================
   payment.js — Checkout Page Logic
   Dépend de : js/tickets-db.js (chargé via checkout.html)
   =========================================  */

/* =========================================
   ⚙️ CONFIGURATION WHATSAPP (CallMeBot)
   =========================================
   1. Envoie "I allow callmebot to send me messages" au +34 644 59 21 09
   2. Remplace WHATSAPP_PHONE et WHATSAPP_APIKEY avec tes infos
   ========================================= */
// CallMeBot configuration removed – using EmailJS for notifications only

// ---- Particle Background ----
function initParticles() {
  const container = document.getElementById('particles-bg');
  if (!container) return;
  const colors = ['#D4A843', '#E8703A', '#FF4500', '#F0C85A'];
  for (let i = 0; i < 25; i++) {
    const p = document.createElement('div');
    p.className = 'particle';
    const size = Math.random() * 4 + 2;
    p.style.cssText = `
      width: ${size}px; height: ${size}px;
      left: ${Math.random() * 100}%;
      background: ${colors[Math.floor(Math.random() * colors.length)]};
      animation-duration: ${Math.random() * 15 + 10}s;
      animation-delay: ${Math.random() * -20}s;
    `;
    container.appendChild(p);
  }
}

// ---- Format price ----
function formatPrice(n) {
  return n.toLocaleString('fr-FR');
}

// ---- Load order from sessionStorage ----
function loadOrder() {
  const raw = sessionStorage.getItem('order');
  if (!raw) {
    showToast('Aucune commande trouvée. Redirection...', '⚠️');
    setTimeout(() => window.location.href = 'index.html', 2000);
    return null;
  }
  return JSON.parse(raw);
}

// ---- Populate summary ----
function populateSummary(order) {
  document.getElementById('sum-type').textContent = order.typeName;
  document.getElementById('sum-qty').textContent = order.qty + ' billet' + (order.qty > 1 ? 's' : '');
  document.getElementById('sum-unit').textContent = formatPrice(order.unitPrice) + ' FCFA';
  document.getElementById('sum-total').textContent = formatPrice(order.total) + ' FCFA';

  // Fill amounts in instructions
  const amountStr = formatPrice(order.total);
  const omEl = document.getElementById('om-amount');
  const waveEl = document.getElementById('wave-amount');
  if (omEl) omEl.textContent = amountStr;
  if (waveEl) waveEl.textContent = amountStr;
}

// ---- Payment method selection ----
function initPaymentOptions() {
  document.querySelectorAll('.payment-option').forEach(opt => {
    opt.addEventListener('click', () => {
      // Deselect all
      document.querySelectorAll('.payment-option').forEach(o => o.classList.remove('selected'));
      document.querySelectorAll('.payment-instructions').forEach(i => i.classList.remove('visible'));

      // Select this
      opt.classList.add('selected');
      const radio = opt.querySelector('input[type="radio"]');
      radio.checked = true;

      const method = radio.value;
      const instr = document.getElementById('instr-' + method);
      if (instr) instr.classList.add('visible');

      showToast(`${method === 'orange' ? 'Orange Money' : 'Wave'} sélectionné`, '✅', 2000);
    });
  });
}

// ---- Validate form ----
function validateForm() {
  const prenom = document.getElementById('prenom').value.trim();
  const nom = document.getElementById('nom').value.trim();
  const email = document.getElementById('email').value.trim();
  const phone = document.getElementById('phone').value.trim();

  if (!prenom || !nom) { showToast('Veuillez entrer votre prénom et nom', '⚠️'); return false; }
  if (!email || !/\S+@\S+\.\S+/.test(email)) { showToast('Veuillez entrer un email valide', '⚠️'); return false; }
  if (!phone || phone.length < 8) { showToast('Veuillez entrer un numéro de téléphone valide', '⚠️'); return false; }

  const payRadio = document.querySelector('input[name="payment"]:checked');
  if (!payRadio) { showToast('Veuillez choisir un mode de paiement', '⚠️'); return false; }

  const method = payRadio.value;
  const otp = document.getElementById('otp-' + method).value.trim();
  if (!otp || otp.length < 4) {
    showToast('Veuillez entrer le code de confirmation reçu par SMS', '⚠️');
    return false;
  }

  return { prenom, nom, email, phone, method, otp };
}

// ---- Generate unique ticket number ----
function generateTicketNumber() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let result = 'BBQ-';
  for (let i = 0; i < 8; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
    if (i === 3) result += '-';
  }
  return result;
}

// ---- Process Payment ----
async function processPayment() {
  const data = validateForm();
  if (!data) return;

  const order = loadOrder();
  if (!order) return;

  // Show loading
  const btn = document.getElementById('btn-pay');
  const btnText = document.getElementById('btn-pay-text');
  const spinner = document.getElementById('btn-spinner');
  btn.disabled = true;
  btnText.textContent = 'Vérification en cours...';
  spinner.style.display = 'block';

  showToast('Vérification du paiement...', '🔄', 4000);

  // Simulate payment verification delay (2.5s)
  await new Promise(resolve => setTimeout(resolve, 2500));

  // Build ticket data
  const ticketData = {
    prenom: data.prenom,
    nom: data.nom,
    email: data.email,
    phone: data.phone,
    method: data.method,
    type: order.type,
    typeName: order.typeName,
    qty: order.qty,
    total: order.total,
    ticketNumber: generateTicketNumber(),
    paidAt: new Date().toLocaleString('fr-FR', {
      day: '2-digit', month: 'long', year: 'numeric',
      hour: '2-digit', minute: '2-digit'
    })
  };

  // Store ticket data in sessionStorage (pour affichage ticket.html)
  sessionStorage.setItem('ticket', JSON.stringify(ticketData));

  // Enregistrer dans Firebase + localStorage (via tickets-db.js)
  btnText.textContent = 'Enregistrement du billet...';
  try {
    if (typeof TicketsDB !== 'undefined') {
      await TicketsDB.addTicket(ticketData);
    }
  } catch (err) {
    console.error('Erreur enregistrement billet:', err);
    // On continue quand même — le billet est dans sessionStorage
  }

  // 📱 Envoyer notification WhatsApp à l'organisateur
  // sendWhatsAppNotification(ticketData); // WhatsApp notification disabled
  sendEmailNotification(ticketData);

  // Update step 3 as active
  document.getElementById('step-2').classList.remove('active');
  document.getElementById('step-2').classList.add('done');
  document.getElementById('step-3').classList.add('active');

  showToast('Paiement confirmé ! Génération du billet...', '✅', 2000);

  // Redirect to ticket page after short delay
  setTimeout(() => {
    window.location.href = 'ticket.html';
  }, 1500);
}

// ---- Notification WhatsApp (CallMeBot) ----


// ---- Notification Email ----
function sendEmailNotification(ticketData) {
  const templateParams = {
    to_email: ticketData.email,
    ticket_code: ticketData.ticketNumber,
    qr_url: `https://api.qrserver.com/v1/create-qr-code/?data=${encodeURIComponent('https://tonsite.com/verifier/' + ticketData.ticketNumber)}&size=200x200`,
    prenom: ticketData.prenom,
    nom: ticketData.nom,
    qty: ticketData.qty,
    total: ticketData.total
  };
  // Replace YOUR_TEMPLATE_ID with the ID of your EmailJS template
  emailjs.send('service_t25e02n', 'template_93nnevf', templateParams)
    .then(() => console.log('✅ E‑mail envoyé via EmailJS'))
    .catch(err => console.warn('❌ Erreur EmailJS :', err));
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
  const order = loadOrder();
  if (order) populateSummary(order);
  initPaymentOptions();

  // Navbar scroll
  const navbar = document.querySelector('.navbar');
  if (navbar) {
    window.addEventListener('scroll', () => {
      navbar.style.background = window.scrollY > 60
        ? 'rgba(10,10,10,0.97)'
        : 'rgba(10,10,10,0.85)';
    });
  }
});
