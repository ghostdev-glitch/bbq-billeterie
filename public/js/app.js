/* ============================================
   app.js – Page d'accueil Barbecue Party
   ============================================ */

/* ── Loader ── */
window.addEventListener('load', () => {
  setTimeout(() => document.getElementById('loader').classList.add('hide'), 600);
});

/* ── Nav scroll effect ── */
window.addEventListener('scroll', () => {
  document.getElementById('navbar').classList.toggle('scrolled', window.scrollY > 60);
});

/* ── Animated particles in hero ── */
(function spawnParticles() {
  const container = document.getElementById('particles');
  if (!container) return;
  for (let i = 0; i < 22; i++) {
    const p = document.createElement('div');
    p.className = 'particle';
    const size = Math.random() * 10 + 4;
    p.style.cssText = `
      width:${size}px; height:${size}px;
      left:${Math.random() * 100}%;
      bottom:${Math.random() * -20}%;
      animation-duration:${Math.random() * 10 + 8}s;
      animation-delay:${Math.random() * 6}s;
    `;
    container.appendChild(p);
  }
})();

/* ── Countdown ── */
(function countdown() {
  const target = new Date('2026-12-30T16:00:00Z').getTime();
  function pad(n) { return String(n).padStart(2, '0'); }
  function update() {
    const diff = target - Date.now();
    if (diff <= 0) {
      ['cd-d','cd-h','cd-m','cd-s'].forEach(id => document.getElementById(id).textContent = '00');
      const label = document.querySelector('.countdown-label');
      if (label) label.textContent = "🔥 L'événement a commencé !";
      return;
    }
    document.getElementById('cd-d').textContent = pad(Math.floor(diff / 86400000));
    document.getElementById('cd-h').textContent = pad(Math.floor((diff % 86400000) / 3600000));
    document.getElementById('cd-m').textContent = pad(Math.floor((diff % 3600000) / 60000));
    document.getElementById('cd-s').textContent = pad(Math.floor((diff % 60000) / 1000));
  }
  update();
  setInterval(update, 1000);
})();

/* ── Scroll reveal ── */
const observer = new IntersectionObserver(entries => {
  entries.forEach(e => { if (e.isIntersecting) e.target.classList.add('visible'); });
}, { threshold: 0.12 });
document.querySelectorAll('.reveal').forEach(el => observer.observe(el));

/* ══════════════════════════════════
   TICKET TIERS
══════════════════════════════════ */

// In‑memory fallback tiers (used if the API is down)
const FALLBACK_TIERS = [
  { id: 1, name: 'Pass Simple (PV)', description: 'Prévente · Accès général à la soirée BBQ – Grillades + DJ Set.', price_fcfa: 3500, available: 200, emoji: '🎟️', featured: false },
  { id: 2, name: 'Pass Jour J (JJ)', description: 'Même formule que le PV — tarif appliqué le jour de l’événement.', price_fcfa: 4000, available: 100, emoji: '🔥', featured: true  },
];

let tiers = [];
let selected = {}; // { tierId: quantity }

async function fetchTiers() {
  try {
    const res  = await fetch('/api/tiers');
    const data = await res.json();
    if (data.success && data.tiers.length > 0) {
      return data.tiers.map((t, i) => ({
        ...t,
        emoji: i === 0 ? '🎟️' : '🔥',
        featured: i === 1,
      }));
    }
  } catch (_) {}
  return FALLBACK_TIERS;
}

function renderTierCard(tier) {
  const card = document.createElement('div');
  card.className = `tier-card${tier.featured ? ' featured' : ''} reveal`;
  card.innerHTML = `
    ${tier.featured ? '<div class="tier-featured-badge">📅 Tarif Jour J</div>' : ''}
    <div class="tier-emoji">${tier.emoji}</div>
    <div class="tier-name">${tier.name}</div>
    <div class="tier-desc">${tier.description || ''}</div>
    <div class="tier-price">${tier.price_fcfa.toLocaleString('fr-FR')} <span>FCFA / pers.</span></div>
    <div class="tier-counter">
      <button class="counter-btn decr" data-id="${tier.id}">−</button>
      <span class="counter-qty" id="qty-${tier.id}">0</span>
      <button class="counter-btn incr" data-id="${tier.id}">+</button>
    </div>
  `;
  return card;
}

function getSubtotal() {
  let total = 0;
  for (const [id, qty] of Object.entries(selected)) {
    const t = tiers.find(t => t.id == id);
    if (t) total += t.price_fcfa * qty;
  }
  return total;
}

function updateUI() {
  const total = getSubtotal();
  const bar   = document.getElementById('subtotalBar');
  document.getElementById('totalAmount').textContent = total.toLocaleString('fr-FR') + ' FCFA';

  // Show/hide sticky bar
  const hasItems = Object.values(selected).some(q => q > 0);
  bar.classList.toggle('visible', hasItems);

  // Update summary inside form
  const summaryDiv = document.getElementById('orderSummary');
  const rowsDiv    = document.getElementById('summaryRows');
  const totalSpan  = document.getElementById('summaryTotal');
  if (hasItems) {
    summaryDiv.style.display = 'block';
    rowsDiv.innerHTML = Object.entries(selected)
      .filter(([,q]) => q > 0)
      .map(([id, qty]) => {
        const t = tiers.find(t => t.id == id);
        return `<div class="summary-row"><span>${qty}× ${t.name}</span><span>${(t.price_fcfa*qty).toLocaleString('fr-FR')} FCFA</span></div>`;
      }).join('');
    totalSpan.textContent = total.toLocaleString('fr-FR') + ' FCFA';
  } else {
    summaryDiv.style.display = 'none';
  }
}

let tiersClickBound = false;

async function initTiers() {
  tiers = await fetchTiers();
  const container = document.getElementById('tiersContainer');
  container.innerHTML = '';
  tiers.forEach(tier => {
    selected[tier.id] = 0;
    const card = renderTierCard(tier);
    container.appendChild(card);
  });

  // Re‑observe new cards
  container.querySelectorAll('.reveal').forEach(el => observer.observe(el));

  // Counter buttons (bind once so re-initializing after an order never duplicates clicks)
  if (!tiersClickBound) {
    tiersClickBound = true;
    container.addEventListener('click', e => {
      const btn = e.target.closest('.counter-btn');
      if (!btn) return;
      const tierId = btn.dataset.id;
      const tier   = tiers.find(t => t.id == tierId);
      let qty = selected[tierId] || 0;
      if (btn.classList.contains('incr')) {
        if (qty < (tier?.available || 99)) qty++;
      } else {
        if (qty > 0) qty--;
      }
      selected[tierId] = qty;
      const qtyEl = document.getElementById(`qty-${tierId}`);
      if (qtyEl) qtyEl.textContent = qty;
      updateUI();
    });
  }
}
initTiers();

/* ══════════════════════════════════
   PAYMENT METHOD DETAILS
══════════════════════════════════ */
document.querySelectorAll('input[name="provider"]').forEach(radio => {
  radio.addEventListener('change', () => {
    const detailsEl = document.getElementById('paymentDetails');
    if (!detailsEl) return;
    detailsEl.style.display = 'block';
    if (radio.value === 'WAVE') {
      detailsEl.innerHTML = `
        <div class="order-summary-title" style="color:var(--wave-blue)">🌊 Paiement Wave</div>
        <p style="font-size:.88rem;color:var(--muted);line-height:1.5;">
          Vous allez être redirigé vers la page sécurisée <strong>Wave</strong> pour régler votre commande.
        </p>
      `;
    } else if (radio.value === 'ORANGE_MONEY') {
      detailsEl.innerHTML = `
        <div class="order-summary-title" style="color:var(--om-orange)">🟠 Paiement Orange Money</div>
        <p style="font-size:.88rem;color:var(--muted);line-height:1.5;">
          Effectuez votre transfert Orange Money vers le numéro :
          <strong style="color:var(--white);font-size:1rem;">+221 77 833 24 12</strong>
        </p>
      `;
    }
  });
});

let orderPollTimer = null;

function startOrderStatusPolling(orderNumber) {
  if (!orderNumber) return;
  sessionStorage.setItem('bbq_pending_order', orderNumber);
  if (orderPollTimer) clearTimeout(orderPollTimer);

  let attempts = 0;
  const poll = async () => {
    attempts++;
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderNumber)}`);
      const data = await res.json();
      if (!data.success || !data.order) return;

      if (data.order.status === 'PAID') {
        sessionStorage.removeItem('bbq_pending_order');
        showValidatedTicketOnCheckout(data.order);
        return;
      }

      if (data.order.status === 'FAILED') {
        sessionStorage.removeItem('bbq_pending_order');
        const msgEl = document.getElementById('formMsg');
        msgEl.className = 'form-msg error';
        msgEl.innerHTML = `
          ❌ Le paiement de la commande <strong>${orderNumber}</strong> n'a pas été validé.
          <div style="margin-top:.8rem;">
            <button type="button" onclick="resetOrderForNewPurchase()" class="btn-fire" style="padding:.55rem 1.2rem;font-size:.9rem;">
              🔄 Effectuer une nouvelle commande
            </button>
          </div>
        `;
        return;
      }

      if (attempts < 600) {
        orderPollTimer = setTimeout(poll, 3000);
      }
    } catch (_) {
      if (attempts < 600) {
        orderPollTimer = setTimeout(poll, 4000);
      }
    }
  };

  orderPollTimer = setTimeout(poll, 3000);
}

function showSiteNotification(order) {
  let toast = document.getElementById('bbqTicketToast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'bbqTicketToast';
    toast.style.cssText = [
      'position:fixed',
      'top:5.2rem',
      'right:1.2rem',
      'z-index:999',
      'max-width:380px',
      'width:calc(100% - 2.4rem)',
      'padding:1rem 1.2rem',
      'border-radius:18px',
      'background:var(--bg-elevated)',
      'backdrop-filter:var(--glass-blur)',
      '-webkit-backdrop-filter:var(--glass-blur)',
      'border:1px solid var(--border-strong)',
      'box-shadow:var(--shadow)',
      'color:var(--white)',
      'animation:fadeDown .35s ease both',
    ].join(';');
    document.body.appendChild(toast);
  }

  toast.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:.75rem;">
      <div>
        <div style="font-weight:700;font-size:.98rem;margin-bottom:.25rem;">✅ Billet validé et envoyé !</div>
        <div style="font-size:.85rem;color:var(--muted);line-height:1.45;">
          Commande <strong>${order.order_number}</strong> confirmée. Votre billet QR Code a été envoyé à <strong>${order.customer_email}</strong>.
        </div>
        <div style="margin-top:.7rem;display:flex;gap:.5rem;flex-wrap:wrap;">
          <button type="button" onclick="resetOrderForNewPurchase();document.getElementById('bbqTicketToast')?.remove();" class="btn-fire" style="padding:.45rem .95rem;font-size:.82rem;">
            🎟️ Nouvelle commande
          </button>
        </div>
      </div>
      <button type="button" onclick="this.closest('#bbqTicketToast')?.remove()" aria-label="Fermer" style="background:transparent;border:none;color:var(--muted);cursor:pointer;font-size:1.1rem;line-height:1;">✕</button>
    </div>
  `;
}

function showValidatedTicketOnCheckout(order) {
  const msgEl = document.getElementById('formMsg');
  const submitBtn = document.querySelector('#orderForm button[type="submit"]');
  if (submitBtn) {
    submitBtn.textContent = '🔥 Payer et obtenir mon billet';
    submitBtn.disabled = false;
  }

  // Refresh available ticket quantities and reset cart cleanly without page reload
  selected = {};
  updateUI();
  initTiers();

  showSiteNotification(order);

  msgEl.className = 'form-msg success';
  msgEl.innerHTML = `
    <div style="text-align:center;padding:.4rem 0;">
      <div style="font-size:1.35rem;font-weight:800;margin-bottom:.35rem;">✅ Ticket validé et envoyé !</div>
      <div style="font-size:.92rem;line-height:1.5;">
        Commande <strong>${order.order_number}</strong> confirmée pour <strong>${order.customer_name}</strong>.<br/>
        Votre billet avec QR Code a été envoyé par email à <strong>${order.customer_email}</strong>.
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:.6rem;justify-content:center;margin-top:1rem;">
        <button type="button" onclick="resetOrderForNewPurchase()" class="btn-fire" style="padding:.65rem 1.3rem;font-size:.92rem;">
          🎟️ Faire une autre commande
        </button>
        <a href="ticket.html?order=${encodeURIComponent(order.order_number)}" class="btn-outline" style="padding:.6rem 1.1rem;font-size:.88rem;text-decoration:none;">
          📄 Voir le récapitulatif
        </a>
      </div>
    </div>
  `;
  msgEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function resetOrderForNewPurchase() {
  if (orderPollTimer) clearTimeout(orderPollTimer);
  sessionStorage.removeItem('bbq_pending_order');
  selected = {};
  document.getElementById('orderForm')?.reset();
  const detailsEl = document.getElementById('paymentDetails');
  if (detailsEl) {
    detailsEl.style.display = 'none';
    detailsEl.innerHTML = '';
  }
  const msgEl = document.getElementById('formMsg');
  if (msgEl) {
    msgEl.className = 'form-msg';
    msgEl.innerHTML = '';
  }
  const toast = document.getElementById('bbqTicketToast');
  if (toast) toast.remove();
  updateUI();
  initTiers();
  document.getElementById('billets')?.scrollIntoView({ behavior: 'smooth' });
}

// Resume polling if customer returns to the purchase page with a pending order
window.addEventListener('load', () => {
  const pendingOrder = sessionStorage.getItem('bbq_pending_order');
  if (pendingOrder) {
    startOrderStatusPolling(pendingOrder);
  }
});

/* ══════════════════════════════════
   ORDER FORM SUBMISSION
══════════════════════════════════ */
document.getElementById('orderForm').addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.target;
  const msgEl = document.getElementById('formMsg');
  msgEl.className = 'form-msg';
  msgEl.textContent = '';

  const items = Object.entries(selected)
    .filter(([,qty]) => qty > 0)
    .map(([tier_id, quantity]) => ({ tier_id: parseInt(tier_id), quantity }));

  if (items.length === 0) {
    msgEl.className = 'form-msg error';
    msgEl.textContent = '⚠️ Veuillez sélectionner au moins un billet avant de continuer.';
    return;
  }

  const selectedProvider = form.querySelector('input[name="provider"]:checked');
  if (!selectedProvider) {
    msgEl.className = 'form-msg error';
    msgEl.textContent = '⚠️ Veuillez choisir une méthode de paiement (Wave ou Orange Money).';
    return;
  }

  const submitBtn = form.querySelector('button[type=submit]');
  submitBtn.textContent = '⏳ Traitement en cours…';
  submitBtn.disabled = true;

  const payload = {
    customer_name:  form.customer_name.value.trim(),
    customer_phone: form.customer_phone.value.trim(),
    customer_email: form.customer_email.value.trim(),
    provider:       selectedProvider.value,
    items,
  };

  try {
    const res  = await fetch('/api/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();

    if (data.success) {
      msgEl.className = 'form-msg success';
      startOrderStatusPolling(data.order_number);

      if (data.payment_url) {
        const payLabel = payload.provider === 'ORANGE_MONEY'
          ? '🟠 Payer avec Orange Money maintenant'
          : '🌊 Ouvrir Wave maintenant';
        msgEl.innerHTML = `
          ✅ Commande <strong>${data.order_number}</strong> créée !<br/>
          <span style="font-size:.88rem;opacity:.9;">⏳ Cette page affichera automatiquement <strong>« Ticket validé »</strong> dès que votre paiement sera confirmé.</span>
          <div style="margin-top:.7rem;display:flex;flex-wrap:wrap;gap:.5rem;">
            <a href="${data.payment_url}" target="_blank" rel="noopener" class="btn-fire" style="display:inline-block;padding:.5rem 1.1rem;font-size:.88rem;text-decoration:none;">
              ${payLabel}
            </a>
          </div>
        `;
        submitBtn.textContent = '🔥 Payer et obtenir mon billet';
        submitBtn.disabled = false;
      } else {
        const omPhone = data.payment_instructions?.phone || '+221778332412';
        const amountFmt = (data.total_amount || getSubtotal()).toLocaleString('fr-FR');
        msgEl.innerHTML = `
          ✅ Commande <strong>${data.order_number}</strong> enregistrée !<br/>
          <div style="margin-top:.6rem;line-height:1.6;">
            Envoyez <strong>${amountFmt} FCFA</strong> via <strong>Orange Money</strong> au numéro :<br/>
            <strong style="font-size:1.1rem;color:var(--white);">${omPhone}</strong>
            <button type="button" onclick="navigator.clipboard?.writeText('${omPhone}')" style="margin-left:.5rem;padding:.2rem .6rem;border-radius:6px;border:1px solid var(--border-strong);background:transparent;color:var(--white);cursor:pointer;">
              📋 Copier
            </button>
          </div>
          <div style="margin-top:.6rem;font-size:.86rem;opacity:.9;">
            ⏳ En attente de validation… Cette page affichera automatiquement <strong>« Ticket validé »</strong> dès confirmation.
          </div>
          <div style="margin-top:.8rem;">
            <a href="ticket.html?order=${encodeURIComponent(data.order_number)}" class="btn-outline" style="display:inline-block;padding:.5rem 1.1rem;font-size:.86rem;text-decoration:none;">
              🎟️ Suivre mon billet sur une page dédiée
            </a>
          </div>
        `;
        submitBtn.textContent = '🔥 Payer et obtenir mon billet';
        submitBtn.disabled = false;
      }
    } else {
      throw new Error(data.message || 'Erreur serveur');
    }
  } catch (err) {
    msgEl.className = 'form-msg error';
    msgEl.textContent = '❌ ' + (err.message || 'Une erreur est survenue. Réessayez.');
    submitBtn.textContent = '🔥 Payer et obtenir mon billet';
    submitBtn.disabled = false;
  }
});
