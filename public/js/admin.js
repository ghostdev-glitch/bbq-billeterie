/* admin.js – Dashboard organisateur protégé par PIN */

let adminPin = sessionStorage.getItem('bbq_admin_pin') || '';
let countdown = 30;

window.addEventListener('load', () => {
  setTimeout(() => document.getElementById('loader').classList.add('hide'), 500);
  window.addEventListener('scroll', () => {
    document.getElementById('navbar').classList.toggle('scrolled', window.scrollY > 40);
  });

  if (!adminPin) {
    adminPin = prompt('🔐 Entrez le code PIN organisateur :') || '';
    if (adminPin) sessionStorage.setItem('bbq_admin_pin', adminPin);
  }

  loadStats();
  loadOrders();
  setInterval(tick, 1000);
});

async function adminFetch(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      ...(options.headers || {}),
      'x-admin-pin': adminPin,
    },
  });
  if (res.status === 401) {
    sessionStorage.removeItem('bbq_admin_pin');
    alert('🔒 Code PIN incorrect.');
    adminPin = prompt('🔐 Entrez le code PIN organisateur :') || '';
    if (adminPin) {
      sessionStorage.setItem('bbq_admin_pin', adminPin);
      return adminFetch(url, options);
    }
  }
  return res;
}

async function loadStats() {
  try {
    const res = await adminFetch('/api/admin/stats');
    const data = await res.json();
    if (!data.success) return;

    const { totalRevenue, totalTicketsSold, tierStats } = data;
    document.getElementById('kpi-revenue').textContent = totalRevenue.toLocaleString('fr-FR') + ' FCFA';
    document.getElementById('kpi-tickets').textContent = totalTicketsSold;

    document.getElementById('tierTable').innerHTML = `
      <table>
        <thead>
          <tr>
            <th>Catégorie</th>
            <th>Vendu</th>
            <th>Capacité</th>
            <th>Restant</th>
            <th>Avancement</th>
          </tr>
        </thead>
        <tbody>
          ${tierStats.map(t => {
            const pct = t.total > 0 ? Math.round(t.sold / t.total * 100) : 0;
            return `
              <tr>
                <td><strong>${t.name}</strong></td>
                <td>${t.sold}</td>
                <td>${t.total}</td>
                <td>${t.remaining}</td>
                <td>
                  <div style="background:var(--border);border-radius:50px;height:8px;width:140px;overflow:hidden;display:inline-block;vertical-align:middle;">
                    <div style="height:8px;width:${pct}%;background:linear-gradient(90deg,var(--orange),var(--gold));border-radius:50px;transition:width .6s;"></div>
                  </div>
                  <span style="font-size:.78rem;color:var(--muted);margin-left:.4rem">${pct}%</span>
                </td>
              </tr>`;
          }).join('')}
        </tbody>
      </table>
    `;
  } catch (_) {}
}

async function loadOrders() {
  try {
    const res = await adminFetch('/api/admin/orders');
    const data = await res.json();
    if (!data.success) return;

    const orders = data.orders.slice(-30).reverse();
    document.getElementById('kpi-orders').textContent = data.orders.filter(o => o.status === 'PAID').length;

    document.getElementById('ordersTable').innerHTML = `
      <table>
        <thead>
          <tr>
            <th>N° Commande</th>
            <th>Nom</th>
            <th>Téléphone</th>
            <th>Montant</th>
            <th>Méthode</th>
            <th>Statut</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          ${orders.map(o => {
            const statusColor = o.status === 'PAID' ? '#4caf50' : o.status === 'FAILED' ? '#f44336' : '#FFB300';
            const actionsHtml = o.status === 'PENDING'
              ? `
                <button onclick="approveOrder('${o.order_number}')" style="background:#4caf50;color:#fff;border:none;padding:.35rem .7rem;border-radius:6px;cursor:pointer;font-size:.8rem;margin-right:.3rem;">
                  ✅ Valider & Mail
                </button>
                <button onclick="rejectOrder('${o.order_number}')" style="background:#f44336;color:#fff;border:none;padding:.35rem .7rem;border-radius:6px;cursor:pointer;font-size:.8rem;">
                  ❌ Refuser
                </button>
              `
              : o.status === 'PAID'
              ? `
                <button onclick="resendOrder('${o.order_number}')" style="background:var(--orange);color:#fff;border:none;padding:.35rem .7rem;border-radius:6px;cursor:pointer;font-size:.8rem;">
                  📧 Renvoyer mail
                </button>
              `
              : '<span style="color:var(--muted);font-size:.8rem;">—</span>';

            return `
              <tr>
                <td style="font-family:monospace;font-size:.82rem">${o.order_number}</td>
                <td>${o.customer_name}<br/><span style="font-size:.75rem;color:var(--muted)">${o.customer_email}</span></td>
                <td>${o.customer_phone}</td>
                <td>${o.total_amount.toLocaleString('fr-FR')} FCFA</td>
                <td>${o.payment_provider || '—'}</td>
                <td><span style="color:${statusColor};font-weight:600">${o.status}</span></td>
                <td>${actionsHtml}</td>
              </tr>`;
          }).join('')}
        </tbody>
      </table>`;
  } catch (_) {}
}

async function approveOrder(orderNumber) {
  if (!confirm(`Confirmer la réception du paiement et envoyer le billet par mail pour ${orderNumber} ?`)) return;
  const res = await adminFetch(`/api/admin/orders/${encodeURIComponent(orderNumber)}/approve`, { method: 'POST' });
  const data = await res.json();
  if (data.success) {
    alert(data.email_sent
      ? `✅ Commande ${orderNumber} validée et billet envoyé par email !`
      : `✅ Commande ${orderNumber} validée, mais l'email n'a pas pu être envoyé (${data.email_error || 'SMTP non configuré'}).`
    );
    loadStats();
    loadOrders();
  } else {
    alert('❌ Erreur : ' + (data.message || 'Impossible de valider'));
  }
}

async function rejectOrder(orderNumber) {
  if (!confirm(`Refuser la commande ${orderNumber} et libérer les places ?`)) return;
  const res = await adminFetch(`/api/admin/orders/${encodeURIComponent(orderNumber)}/reject`, { method: 'POST' });
  const data = await res.json();
  if (data.success) {
    loadStats();
    loadOrders();
  } else {
    alert('❌ Erreur : ' + (data.message || 'Impossible de refuser'));
  }
}

async function resendOrder(orderNumber) {
  const res = await adminFetch(`/api/admin/orders/${encodeURIComponent(orderNumber)}/resend`, { method: 'POST' });
  const data = await res.json();
  if (data.success) {
    alert(data.email_sent
      ? `✅ Billet renvoyé par email pour ${orderNumber} !`
      : `❌ Échec de l'envoi : ${data.email_error || 'Email non configuré'}`
    );
  } else {
    alert('❌ Erreur : ' + (data.message || 'Impossible de renvoyer'));
  }
}

function tick() {
  countdown--;
  document.getElementById('kpi-refresh').textContent = `${countdown}s`;
  if (countdown <= 0) {
    countdown = 30;
    loadStats();
    loadOrders();
  }
}
