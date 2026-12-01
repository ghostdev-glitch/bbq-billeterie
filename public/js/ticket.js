/* ticket.js – Statut de commande (billet envoyé exclusivement par email) */

window.addEventListener('load', () => {
  setTimeout(() => document.getElementById('loader').classList.add('hide'), 500);
});

function getParam(key) {
  return new URLSearchParams(window.location.search).get(key);
}

async function loadTicket() {
  const orderNumber = getParam('order');
  const container = document.getElementById('ticketContainer');

  if (!orderNumber) {
    container.innerHTML = errorCard("Numéro de commande introuvable dans l'URL.");
    return;
  }

  let attempts = 0;
  const poll = async () => {
    attempts++;
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderNumber)}`);
      const data = await res.json();

      if (!data.success) {
        container.innerHTML = errorCard(data.message || 'Commande introuvable.');
        return;
      }

      if (data.order.status === 'PAID') {
        renderPaidConfirmation(container, data.order);
        return;
      }

      if (data.order.status === 'FAILED') {
        container.innerHTML = errorCard("Le paiement n'a pas été validé. Veuillez réessayer depuis la page d'accueil.");
        return;
      }

      container.innerHTML = pendingCard(data.order);
      if (attempts < 600) {
        setTimeout(poll, 3000);
      }
    } catch (_) {
      container.innerHTML = errorCard('Erreur réseau. Veuillez réessayer.');
    }
  };
  poll();
}

function renderPaidConfirmation(container, order) {
  container.innerHTML = `
    <div class="ticket-card" style="animation:fadeUp .7s ease both">
      <div class="ticket-top">
        <h2>✅ Ticket validé !</h2>
        <p>Barbecue Party · 30 Décembre 2026 · 16h00</p>
      </div>
      <div class="ticket-body" style="text-align:center;">
        <div style="font-size:3rem;margin-bottom:.8rem;">🎟️</div>
        <h3 style="font-family:'Montserrat',sans-serif;margin-bottom:.6rem;">Votre billet est prêt</h3>
        <p style="color:var(--muted);line-height:1.6;margin-bottom:1.4rem;">
          Votre billet officiel (avec QR Code unique) a été envoyé par email à :<br/>
          <strong style="color:var(--white)">${order.customer_email}</strong>
        </p>
        <div class="ticket-info-row">
          <span class="info-label">Participant</span>
          <span class="info-value">${order.customer_name}</span>
        </div>
        <div class="ticket-info-row">
          <span class="info-label">Commande</span>
          <span class="info-value" style="font-family:monospace;font-size:.85rem;">${order.order_number}</span>
        </div>
        <div class="ticket-info-row">
          <span class="info-label">Montant</span>
          <span class="info-value">${order.total_amount.toLocaleString('fr-FR')} FCFA</span>
        </div>
        <div style="margin-top:1.5rem;">
          <a href="index.html#tickets" class="btn-fire" style="display:inline-block;text-decoration:none;padding:.75rem 1.5rem;">
            🎟️ Effectuer une autre commande
          </a>
        </div>
        <p style="font-size:.8rem;color:var(--muted);margin-top:1.1rem;">
          Pensez à vérifier vos courriers indésirables (spam) si vous ne voyez pas l'email.
        </p>
      </div>
    </div>
  `;
}

function pendingCard(order) {
  return `
    <div class="ticket-card" style="text-align:center;padding:2.5rem 1.8rem;">
      <div class="loader-ring" style="margin:auto;"></div>
      <h3 style="margin:1.2rem 0 .6rem;font-family:'Montserrat',sans-serif;">⏳ En attente de validation</h3>
      <p style="color:var(--muted);line-height:1.6;">
        Commande : <strong style="color:var(--white)">${order.order_number}</strong><br/>
        Montant : <strong style="color:var(--gold)">${order.total_amount.toLocaleString('fr-FR')} FCFA</strong>
      </p>
      <p style="color:var(--muted);font-size:.88rem;margin-top:.8rem;line-height:1.5;">
        L'organisateur vérifie votre paiement (${order.payment_provider}).<br/>
        Dès confirmation, votre billet PDF sécurisé sera envoyé automatiquement à <strong>${order.customer_email}</strong>.
      </p>
    </div>`;
}

function errorCard(msg) {
  return `
    <div style="text-align:center;max-width:420px;padding:3rem 1rem;">
      <div style="font-size:3rem">❌</div>
      <h3 style="margin:1rem 0 .5rem;font-family:'Montserrat',sans-serif;">Une erreur est survenue</h3>
      <p style="color:var(--muted)">${msg}</p>
      <a href="index.html" class="btn-fire" style="display:inline-block;margin-top:1.4rem;text-decoration:none">← Retour à l'accueil</a>
    </div>`;
}

loadTicket();
