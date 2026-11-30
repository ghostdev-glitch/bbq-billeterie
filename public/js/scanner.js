/* scanner.js – Contrôle d'accès QR */

window.addEventListener('load', () => {
  setTimeout(() => document.getElementById('loader').classList.add('hide'), 500);
});

// PIN simple (remplacez par une authentification JWT en production)
const CORRECT_PIN = '1234';
let scannerInstance = null;
let scanning = true;

function checkPin() {
  const pin = prompt('🔐 Entrez le code PIN agent pour accéder au scanner :');
  if (pin !== CORRECT_PIN) {
    document.getElementById('reader').innerHTML = `
      <div style="text-align:center;padding:3rem;">
        <div style="font-size:3rem">🔒</div>
        <p style="color:var(--muted);margin-top:1rem;">Accès refusé. Code PIN incorrect.</p>
        <button class="btn-fire" style="margin-top:1rem;" onclick="location.reload()">Réessayer</button>
      </div>`;
    return false;
  }
  return true;
}

function beep(success) {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain); gain.connect(ctx.destination);
    osc.type = 'sine';
    osc.frequency.value = success ? 880 : 220;
    gain.gain.setValueAtTime(.4, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(.001, ctx.currentTime + .4);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + .4);
  } catch (_) {}
}

async function onQrScanned(decodedText) {
  if (!scanning) return;
  scanning = false; // pause until reset

  const resultEl  = document.getElementById('result');
  const iconEl    = document.getElementById('resultIcon');
  const textEl    = document.getElementById('resultText');
  const resetBtn  = document.getElementById('resetBtn');

  try {
    const res  = await fetch('/api/tickets/scan', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ qr_token: decodedText }),
    });
    const data = await res.json();

    if (data.success && data.authorized) {
      resultEl.className = 'ok';
      iconEl.textContent  = '✅';
      textEl.innerHTML = `
        <strong style="font-size:1.1rem">ACCÈS AUTORISÉ</strong><br/>
        ${data.tier_name} · ${data.customer_name}<br/>
        <span style="font-size:.85rem;opacity:.8">${data.order_number}</span>
      `;
      beep(true);
    } else {
      resultEl.className = 'err';
      iconEl.textContent  = '❌';
      if (data.reason === 'already_scanned') {
        const scannedWhen = data.scanned_at ? `<br/><span style="font-size:.8rem;opacity:.85">Déjà validé le : ${data.scanned_at}</span>` : '';
        const holder = data.customer_name ? `<br/><span style="font-size:.85rem;opacity:.9">${data.tier_name || ''} · ${data.customer_name}</span>` : '';
        textEl.innerHTML = `<strong style="font-size:1.1rem">BILLET DÉJÀ SCANNÉ (ACCÈS REFUSÉ)</strong>${holder}${scannedWhen}`;
      } else if (data.reason === 'unpaid') {
        textEl.innerHTML = `<strong style="font-size:1.1rem">PAIEMENT NON VALIDÉ</strong>`;
      } else {
        textEl.innerHTML = `<strong style="font-size:1.1rem">BILLET INVALIDE</strong>`;
      }
      beep(false);
    }
  } catch (_) {
    resultEl.className = 'err';
    iconEl.textContent  = '⚠️';
    textEl.innerHTML    = '<strong>Erreur réseau. Réessayez.</strong>';
    beep(false);
  }

  resetBtn.style.display = 'inline-block';
}

function verifyManualCode() {
  const input = document.getElementById('manualCodeInput');
  const code = (input?.value || '').trim();
  if (!code) return;
  scanning = true;
  onQrScanned(code);
  input.value = '';
}

function resetScanner() {
  scanning = true;
  const resultEl = document.getElementById('result');
  resultEl.className = '';
  document.getElementById('resultIcon').textContent = '';
  document.getElementById('resultText').textContent = '';
  document.getElementById('resetBtn').style.display = 'none';
}

// Start scanner
if (checkPin()) {
  const html5QrCode = new Html5Qrcode('reader');
  scannerInstance = html5QrCode;
  html5QrCode.start(
    { facingMode: 'environment' },
    { fps: 10, qrbox: { width: 240, height: 240 } },
    onQrScanned,
    () => {}
  ).catch(err => {
    document.getElementById('reader').innerHTML = `
      <div style="text-align:center;padding:2rem;color:var(--muted);">
        <p>⚠️ Impossible d'accéder à la caméra.<br/>${err}</p>
      </div>`;
  });
}
