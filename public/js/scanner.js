/* scanner.js – Contrôle d'accès QR */

const PIN_STORAGE_KEY = 'bbq_admin_pin';
let agentPin = sessionStorage.getItem(PIN_STORAGE_KEY) || '';
let scannerInstance = null;
let isCameraRunning = false;
let isCameraStarting = false;
let scanning = true;
let isProcessingScan = false;
let availableCameras = [];

function hideLoader() {
  const loader = document.getElementById('loader');
  if (loader) loader.classList.add('hide');
}

window.addEventListener('load', () => {
  setTimeout(hideLoader, 300);
});
// Ensure loader never traps the user even if external fonts hang
setTimeout(hideLoader, 2000);

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function beep(success) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = 'sine';
    osc.frequency.value = success ? 880 : 220;
    gain.gain.setValueAtTime(0.4, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.4);
  } catch (_) {}
}

function setReaderMessage(html) {
  const reader = document.getElementById('reader');
  if (!reader) return;
  reader.innerHTML = `<div class="reader-placeholder">${html}</div>`;
}

function updateCameraButton() {
  const btn = document.getElementById('cameraToggleBtn');
  if (!btn) return;
  if (isCameraStarting) {
    btn.disabled = true;
    btn.textContent = '⏳ Démarrage...';
  } else if (isCameraRunning) {
    btn.disabled = false;
    btn.textContent = '⏹️ Arrêter caméra';
  } else {
    btn.disabled = false;
    btn.textContent = '📷 Activer la caméra';
  }
}

async function verifyPinWithServer(pin) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch('/api/tickets/verify-pin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin }),
      signal: controller.signal,
    });
    if (res.ok) return { ok: true };
    if (res.status === 401) return { ok: false, reason: 'invalid' };
    return { ok: false, reason: 'server' };
  } catch (err) {
    if (err && err.name === 'AbortError') {
      return { ok: false, reason: 'timeout' };
    }
    return { ok: false, reason: 'network' };
  } finally {
    clearTimeout(timer);
  }
}

function showPinGate(errorMessage = '') {
  document.getElementById('pinGateCard').style.display = 'block';
  document.getElementById('scannerApp').style.display = 'none';
  const errEl = document.getElementById('pinError');
  if (errorMessage) {
    errEl.textContent = errorMessage;
    errEl.style.display = 'block';
  } else {
    errEl.style.display = 'none';
  }
  const input = document.getElementById('pinInput');
  if (input) setTimeout(() => input.focus(), 50);
}

function unlockScanner(autoStart = true) {
  document.getElementById('pinGateCard').style.display = 'none';
  document.getElementById('scannerApp').style.display = 'flex';
  if (autoStart) {
    startCamera();
  }
}

function pickPreferredCamera(cameras) {
  if (!Array.isArray(cameras) || cameras.length === 0) return null;
  const rearKeywords = /back|rear|environment|arrière|arriere|traseira|world|facing back/i;
  const nonPrimaryRear = /ultra|wide|macro|tele|depth|0\.5x/i;

  const primaryRear = cameras.find(c => rearKeywords.test(c.label || '') && !nonPrimaryRear.test(c.label || ''));
  if (primaryRear) return primaryRear.id;

  const anyRear = cameras.find(c => rearKeywords.test(c.label || ''));
  if (anyRear) return anyRear.id;

  return cameras[cameras.length - 1].id;
}

function populateCameraSelector(cameras, selectedId) {
  const select = document.getElementById('cameraSelect');
  if (!select) return;
  if (!cameras || cameras.length <= 1) {
    select.style.display = 'none';
    return;
  }
  select.innerHTML = cameras
    .map((cam, idx) => {
      const label = escapeHtml(cam.label || `Caméra ${idx + 1}`);
      const selected = cam.id === selectedId ? 'selected' : '';
      return `<option value="${escapeHtml(cam.id)}" ${selected}>📷 ${label}</option>`;
    })
    .join('');
  select.style.display = 'block';
}

function createScannerInstance() {
  const config = { verbose: false };
  if (typeof Html5QrcodeSupportedFormats !== 'undefined') {
    config.formatsToSupport = [Html5QrcodeSupportedFormats.QR_CODE];
  }
  config.experimentalFeatures = { useBarCodeDetectorIfSupported: true };
  return new Html5Qrcode('reader', config);
}

function buildScanConfig() {
  return {
    fps: 10,
    qrbox: (viewfinderWidth, viewfinderHeight) => {
      const minEdge = Math.min(viewfinderWidth, viewfinderHeight);
      const size = Math.max(140, Math.min(250, Math.floor(minEdge * 0.72)));
      return { width: size, height: size };
    },
    aspectRatio: 1.0,
  };
}

async function stopCamera() {
  if (scannerInstance && isCameraRunning) {
    try {
      await scannerInstance.stop();
    } catch (_) {}
  }
  isCameraRunning = false;
  updateCameraButton();
}

function formatCameraError(err) {
  const msg = String(err?.message || err || '');
  if (!window.isSecureContext && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
    return `
      <div style="font-size:2rem;margin-bottom:.5rem;">🔒</div>
      <strong>Connexion HTTPS requise pour la caméra en direct</strong>
      <p style="margin-top:.5rem;font-size:.84rem;opacity:.85;">
        Les navigateurs bloquent la caméra vidéo sur <code>http://</code> (hors localhost).
        Ouvrez le site en <strong>HTTPS</strong>, ou utilisez <strong>« 📸 Scanner une photo »</strong> ou le code écrit ci-dessous.
      </p>`;
  }
  if (/NotAllowedError|Permission denied|PermissionDismissed/i.test(msg)) {
    return `
      <div style="font-size:2rem;margin-bottom:.5rem;">🚫</div>
      <strong>Accès à la caméra refusé</strong>
      <p style="margin-top:.5rem;font-size:.84rem;opacity:.85;">
        Autorisez la caméra dans les paramètres du navigateur puis cliquez sur <strong>« 📷 Activer la caméra »</strong>.
      </p>`;
  }
  if (/NotFoundError|Requested device not found|no camera/i.test(msg)) {
    return `
      <div style="font-size:2rem;margin-bottom:.5rem;">📷</div>
      <strong>Aucune caméra détectée</strong>
      <p style="margin-top:.5rem;font-size:.84rem;opacity:.85;">
        Utilisez <strong>« 📸 Scanner une photo »</strong> ou saisissez le code du ticket ci-dessous.
      </p>`;
  }
  return `
    <div style="font-size:2rem;margin-bottom:.5rem;">⚠️</div>
    <strong>Impossible de démarrer la caméra</strong>
    <p style="margin-top:.45rem;font-size:.82rem;opacity:.85;">${escapeHtml(msg || 'Erreur inconnue')}</p>
    <p style="margin-top:.45rem;font-size:.82rem;opacity:.85;">
      Cliquez sur <strong>« 📷 Activer la caméra »</strong> pour réessayer, ou scannez une photo ci-dessus.
    </p>`;
}

async function startCamera(explicitCameraId = null) {
  if (isCameraStarting) return;
  if (typeof Html5Qrcode === 'undefined') {
    setReaderMessage(`
      <div style="font-size:2rem;margin-bottom:.5rem;">⚠️</div>
      <strong>Module QR non chargé</strong>
      <p style="margin-top:.4rem;font-size:.84rem;opacity:.85;">
        Rechargez la page pour réessayer, ou saisissez le code du ticket ci-dessous.
      </p>`);
    return;
  }

  isCameraStarting = true;
  updateCameraButton();
  await stopCamera();
  setReaderMessage(`<div style="font-size:2rem;margin-bottom:.5rem;">📷</div><p>Activation de la caméra…</p>`);

  try {
    if (!window.isSecureContext && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') {
      throw new Error('InsecureContext');
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('NotFoundError: mediaDevices unavailable');
    }

    const candidates = [];
    if (explicitCameraId) {
      candidates.push(explicitCameraId);
    } else {
      try {
        availableCameras = await Html5Qrcode.getCameras();
        const preferred = pickPreferredCamera(availableCameras);
        populateCameraSelector(availableCameras, preferred);
        if (preferred) candidates.push(preferred);
      } catch (_) {}
      candidates.push({ facingMode: 'environment' });
      candidates.push({ facingMode: 'user' });
    }

    let lastErr = null;
    const scanConfig = buildScanConfig();

    for (const source of candidates) {
      try {
        scannerInstance = createScannerInstance();
        await scannerInstance.start(source, scanConfig, onQrScanned, () => {});
        isCameraRunning = true;
        scanning = true;
        lastErr = null;
        if (typeof source === 'string') {
          const select = document.getElementById('cameraSelect');
          if (select) select.value = source;
        }
        break;
      } catch (err) {
        lastErr = err;
        try { await scannerInstance?.clear(); } catch (_) {}
      }
    }

    if (!isCameraRunning) {
      throw lastErr || new Error('Camera start failed');
    }
  } catch (err) {
    isCameraRunning = false;
    setReaderMessage(formatCameraError(err));
  } finally {
    isCameraStarting = false;
    updateCameraButton();
  }
}

async function onQrScanned(decodedText) {
  if (!scanning || isProcessingScan) return;
  const cleanToken = String(decodedText || '').trim();
  if (!cleanToken) return;

  scanning = false;
  isProcessingScan = true;

  if (scannerInstance && isCameraRunning) {
    try { scannerInstance.pause(true); } catch (_) {}
  }

  const resultEl = document.getElementById('result');
  const iconEl = document.getElementById('resultIcon');
  const textEl = document.getElementById('resultText');
  const resetBtn = document.getElementById('resetBtn');

  try {
    const res = await fetch('/api/tickets/scan', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-admin-pin': agentPin,
      },
      body: JSON.stringify({ qr_token: cleanToken }),
    });

    if (res.status === 401) {
      sessionStorage.removeItem(PIN_STORAGE_KEY);
      agentPin = '';
      await stopCamera();
      showPinGate('Session expirée ou PIN invalide. Veuillez vous reconnecter.');
      return;
    }

    const data = await res.json();

    if (data.success && data.authorized) {
      resultEl.className = 'ok';
      iconEl.textContent = '✅';
      textEl.innerHTML = `
        <strong style="font-size:1.1rem">ACCÈS AUTORISÉ</strong><br/>
        ${escapeHtml(data.tier_name)} · ${escapeHtml(data.customer_name)}<br/>
        <span style="font-size:.85rem;opacity:.8">${escapeHtml(data.order_number)}</span>
      `;
      beep(true);
    } else {
      resultEl.className = 'err';
      iconEl.textContent = '❌';
      if (data.reason === 'already_scanned') {
        const scannedWhen = data.scanned_at
          ? `<br/><span style="font-size:.8rem;opacity:.85">Déjà validé le : ${escapeHtml(data.scanned_at)}</span>`
          : '';
        const holder = data.customer_name
          ? `<br/><span style="font-size:.85rem;opacity:.9">${escapeHtml(data.tier_name || '')} · ${escapeHtml(data.customer_name)}</span>`
          : '';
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
    iconEl.textContent = '⚠️';
    textEl.innerHTML = '<strong>Erreur réseau. Réessayez.</strong>';
    beep(false);
  } finally {
    isProcessingScan = false;
    resetBtn.style.display = 'inline-block';
  }
}

function verifyManualCode() {
  const input = document.getElementById('manualCodeInput');
  const code = (input?.value || '').replace(/\s+/g, '').trim();
  if (!code) return;
  scanning = true;
  onQrScanned(code);
  input.value = '';
}

async function scanPhotoFile(file) {
  if (!file) return;
  if (typeof Html5Qrcode === 'undefined') {
    alert('Module de scan indisponible.');
    return;
  }
  const resultEl = document.getElementById('result');
  const iconEl = document.getElementById('resultIcon');
  const textEl = document.getElementById('resultText');

  try {
    const fileScanner = new Html5Qrcode('fileScanHelper', { verbose: false });
    const decoded = await fileScanner.scanFile(file, false);
    try { fileScanner.clear(); } catch (_) {}
    scanning = true;
    await onQrScanned(decoded);
  } catch (_) {
    resultEl.className = 'err';
    iconEl.textContent = '❌';
    textEl.innerHTML = '<strong>Aucun QR Code détecté sur cette image.</strong>';
    beep(false);
    document.getElementById('resetBtn').style.display = 'inline-block';
  }
}

function resetScanner() {
  scanning = true;
  const resultEl = document.getElementById('result');
  resultEl.className = '';
  document.getElementById('resultIcon').textContent = '';
  document.getElementById('resultText').textContent = '';
  document.getElementById('resetBtn').style.display = 'none';

  if (scannerInstance && isCameraRunning) {
    try {
      scannerInstance.resume();
    } catch (_) {
      startCamera();
    }
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  const pinForm = document.getElementById('pinForm');
  const pinInput = document.getElementById('pinInput');
  const pinSubmitBtn = document.getElementById('pinSubmitBtn');
  const cameraToggleBtn = document.getElementById('cameraToggleBtn');
  const cameraSelect = document.getElementById('cameraSelect');
  const qrFileInput = document.getElementById('qrFileInput');
  const manualVerifyBtn = document.getElementById('manualVerifyBtn');
  const manualCodeInput = document.getElementById('manualCodeInput');
  const resetBtn = document.getElementById('resetBtn');

  if (pinForm) {
    pinForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const entered = (pinInput?.value || '').trim();
      if (!entered) return;
      pinSubmitBtn.disabled = true;
      pinSubmitBtn.textContent = 'Vérification...';
      try {
        const result = await verifyPinWithServer(entered);
        if (result.ok) {
          agentPin = entered;
          sessionStorage.setItem(PIN_STORAGE_KEY, entered);
          pinInput.value = '';
          unlockScanner(true);
        } else if (result.reason === 'timeout') {
          showPinGate('Le serveur met du temps à répondre (démarrage Render). Réessayez dans quelques secondes.');
        } else if (result.reason === 'network') {
          showPinGate('Erreur réseau. Vérifiez votre connexion et réessayez.');
        } else if (result.reason === 'server') {
          showPinGate('Erreur serveur ou redéploiement en cours. Réessayez dans un instant.');
        } else {
          showPinGate('Code PIN incorrect.');
        }
      } finally {
        pinSubmitBtn.disabled = false;
        pinSubmitBtn.textContent = 'Déverrouiller';
      }
    });
  }

  if (cameraToggleBtn) {
    cameraToggleBtn.addEventListener('click', () => {
      if (isCameraRunning) {
        stopCamera().then(() => {
          setReaderMessage(`
            <div style="font-size:2rem;margin-bottom:.5rem;">📷</div>
            <p>Caméra en pause. Cliquez sur <strong>« 📷 Activer la caméra »</strong> pour reprendre.</p>
          `);
        });
      } else {
        const selected = cameraSelect && cameraSelect.value ? cameraSelect.value : null;
        startCamera(selected);
      }
    });
  }

  if (cameraSelect) {
    cameraSelect.addEventListener('change', () => {
      if (cameraSelect.value) {
        startCamera(cameraSelect.value);
      }
    });
  }

  if (qrFileInput) {
    qrFileInput.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (file) scanPhotoFile(file);
      qrFileInput.value = '';
    });
  }

  if (manualVerifyBtn) {
    manualVerifyBtn.addEventListener('click', verifyManualCode);
  }
  if (manualCodeInput) {
    manualCodeInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        verifyManualCode();
      }
    });
  }

  if (resetBtn) {
    resetBtn.addEventListener('click', resetScanner);
  }

  if (agentPin) {
    showPinGate();
    const result = await verifyPinWithServer(agentPin);
    if (result.ok) {
      unlockScanner(true);
      return;
    }
    if (result.reason === 'invalid') {
      sessionStorage.removeItem(PIN_STORAGE_KEY);
      agentPin = '';
    }
    return;
  }

  showPinGate();
});
