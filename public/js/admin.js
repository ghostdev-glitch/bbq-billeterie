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
                <button onclick="resendOrder('${o.order_number}')" style="background:var(--orange);color:#fff;border:none;padding:.35rem .7rem;border-radius:6px;cursor:pointer;font-size:.8rem;margin-right:.3rem;">
                  📧 Mail
                </button>
                <button onclick="sendPhoneTicket('${o.order_number}')" style="background:#25D366;color:#fff;border:none;padding:.35rem .7rem;border-radius:6px;cursor:pointer;font-size:.8rem;">
                  💬 WhatsApp / SMS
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

async function sendPhoneTicket(orderNumber) {
  const res = await adminFetch(`/api/admin/orders/${encodeURIComponent(orderNumber)}/text-ticket`);
  const data = await res.json();
  if (!data.success) {
    alert('❌ ' + (data.message || 'Impossible de générer le ticket écrit'));
    return;
  }

  const cleanPhone = String(data.phone || '').replace(/[^0-9]/g, '');
  const waUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(data.text)}`;
  const smsUrl = `sms:${data.phone}?body=${encodeURIComponent(data.text)}`;

  const existing = document.getElementById('phoneTicketModal');
  if (existing) existing.remove();

  const qrHtml = (data.tickets || []).map(t => `
    <div style="background:var(--bg-subtle);border:1px solid var(--border);border-radius:12px;padding:1rem;text-align:center;margin-bottom:.8rem;">
      <div style="font-size:.85rem;font-weight:700;color:var(--gold);margin-bottom:.5rem;">
        Billet #${t.index} — ${t.tier_name} (${t.code})
      </div>
      <div style="background:#fff;display:inline-block;padding:10px;border-radius:10px;border:1px solid var(--border);">
        <img src="${t.qr_data_url}" alt="QR Billet #${t.index}" style="width:220px;height:220px;display:block;" />
      </div>
      <div style="display:flex;gap:.5rem;justify-content:center;margin-top:.7rem;">
        <a href="${t.qr_data_url}" download="qr-${orderNumber}-billet-${t.index}.png" style="background:var(--bg-glass);color:var(--white);border:1px solid var(--border-strong);text-decoration:none;padding:.45rem .8rem;border-radius:8px;font-size:.8rem;font-weight:600;">
          ⬇️ Télécharger QR
        </a>
        <button type="button" class="copy-qr-img-btn" data-src="${t.qr_data_url}" style="background:#25D366;color:#fff;border:none;padding:.45rem .8rem;border-radius:8px;font-size:.8rem;font-weight:600;cursor:pointer;">
          📋 Copier l'image QR
        </button>
      </div>
    </div>
  `).join('');

  const modal = document.createElement('div');
  modal.id = 'phoneTicketModal';
  modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.72);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;z-index:999;padding:1rem;overflow-y:auto;';
  modal.innerHTML = `
    <div style="background:var(--bg-elevated);border:1px solid var(--border-strong);border-radius:16px;max-width:520px;width:100%;max-height:90vh;overflow-y:auto;padding:1.5rem;color:var(--white);box-shadow:var(--shadow);">
      <h3 style="margin:0 0 .8rem;font-family:'Montserrat',sans-serif;color:var(--orange);">💬 Billet WhatsApp / SMS (${orderNumber})</h3>
      ${qrHtml}
      <p style="font-size:.78rem;color:var(--muted);margin:.2rem 0 .8rem;">
        Astuce WhatsApp : cliquez sur <strong>Copier l'image QR</strong> puis collez (Ctrl+V) dans la discussion WhatsApp, ou téléchargez le PNG.
      </p>
      <textarea readonly style="width:100%;height:170px;background:var(--bg-input);color:var(--white);border:1px solid var(--border-strong);border-radius:8px;padding:.8rem;font-size:.82rem;line-height:1.4;resize:none;">${data.text}</textarea>
      <div style="display:flex;flex-wrap:wrap;gap:.6rem;margin-top:1rem;">
        <a href="${waUrl}" target="_blank" style="flex:1;text-align:center;background:#25D366;color:#fff;text-decoration:none;padding:.65rem;border-radius:8px;font-weight:700;font-size:.88rem;">💬 Envoyer WhatsApp</a>
        <a href="${smsUrl}" style="flex:1;text-align:center;background:#1DC4FF;color:#111;text-decoration:none;padding:.65rem;border-radius:8px;font-weight:700;font-size:.88rem;">📱 Envoyer SMS</a>
        <button id="copyTxtTicketBtn" style="flex:1;background:var(--bg-glass);color:var(--white);border:1px solid var(--border-strong);padding:.65rem;border-radius:8px;font-weight:600;cursor:pointer;font-size:.88rem;">📋 Copier texte</button>
      </div>
      <button onclick="document.getElementById('phoneTicketModal').remove()" style="width:100%;margin-top:.8rem;background:transparent;border:1px solid var(--border-strong);color:var(--muted);padding:.5rem;border-radius:8px;cursor:pointer;">Fermer</button>
    </div>
  `;
  document.body.appendChild(modal);
  document.getElementById('copyTxtTicketBtn').onclick = () => {
    navigator.clipboard?.writeText(data.text);
    alert('✅ Texte du billet copié !');
  };
  modal.querySelectorAll('.copy-qr-img-btn').forEach(btn => {
    btn.onclick = async () => {
      try {
        const resp = await fetch(btn.dataset.src);
        const blob = await resp.blob();
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        alert('✅ Image QR copiée ! Collez-la directement dans WhatsApp.');
      } catch (_) {
        alert('⚠️ Copie image non supportée sur ce navigateur. Utilisez "Télécharger QR".');
      }
    };
  });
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
