/* =========================================
   app.js — Barbecue Party | Main Page Logic
   ========================================= */

// ---- Config ----
const PRICES = { standard: 5000, vip: 10000 };
const quantities = { standard: 1, vip: 1 };

// ---- Particle Background ----
function initParticles() {
  const container = document.getElementById('particles-bg');
  if (!container) return;
  const colors = ['#D4A843', '#E8703A', '#FF4500', '#F0C85A'];
  for (let i = 0; i < 35; i++) {
    const p = document.createElement('div');
    p.className = 'particle';
    const size = Math.random() * 5 + 2;
    p.style.cssText = `
      width: ${size}px;
      height: ${size}px;
      left: ${Math.random() * 100}%;
      background: ${colors[Math.floor(Math.random() * colors.length)]};
      animation-duration: ${Math.random() * 15 + 10}s;
      animation-delay: ${Math.random() * -20}s;
      opacity: ${Math.random() * 0.5 + 0.1};
    `;
    container.appendChild(p);
  }
}

// ---- Countdown Timer ----
function initCountdown() {
  const target = new Date('2024-12-30T19:00:00');

  function update() {
    const now = new Date();
    const diff = target - now;
    if (diff <= 0) {
      document.getElementById('cd-days').textContent = '00';
      document.getElementById('cd-hours').textContent = '00';
      document.getElementById('cd-mins').textContent = '00';
      document.getElementById('cd-secs').textContent = '00';
      return;
    }
    const d = Math.floor(diff / 86400000);
    const h = Math.floor((diff % 86400000) / 3600000);
    const m = Math.floor((diff % 3600000) / 60000);
    const s = Math.floor((diff % 60000) / 1000);

    document.getElementById('cd-days').textContent = String(d).padStart(2, '0');
    document.getElementById('cd-hours').textContent = String(h).padStart(2, '0');
    document.getElementById('cd-mins').textContent = String(m).padStart(2, '0');
    document.getElementById('cd-secs').textContent = String(s).padStart(2, '0');
  }

  update();
  setInterval(update, 1000);
}

// ---- Quantity Selectors ----
function changeQty(type, delta) {
  quantities[type] = Math.max(1, Math.min(10, quantities[type] + delta));
  document.getElementById('qty-' + type).textContent = quantities[type];
  const total = PRICES[type] * quantities[type];
  document.getElementById('total-' + type).textContent = formatPrice(total) + ' FCFA';
}

function formatPrice(n) {
  return n.toLocaleString('fr-FR');
}

// ---- Reserve Button ----
function reserve(type) {
  const qty = quantities[type];
  const price = PRICES[type];
  const total = price * qty;

  // Store order in sessionStorage
  sessionStorage.setItem('order', JSON.stringify({
    type: type,
    typeName: type === 'standard' ? 'Standard' : 'VIP',
    qty: qty,
    unitPrice: price,
    total: total
  }));

  // Navigate to checkout
  window.location.href = 'checkout.html';
}

// ---- Smooth scroll for anchor links ----
function initSmoothScroll() {
  document.querySelectorAll('a[href^="#"]').forEach(a => {
    a.addEventListener('click', e => {
      e.preventDefault();
      const target = document.querySelector(a.getAttribute('href'));
      if (target) target.scrollIntoView({ behavior: 'smooth' });
    });
  });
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

// ---- Navbar scroll effect ----
function initNavbar() {
  const navbar = document.querySelector('.navbar');
  if (!navbar) return;
  window.addEventListener('scroll', () => {
    if (window.scrollY > 60) {
      navbar.style.background = 'rgba(10,10,10,0.97)';
    } else {
      navbar.style.background = 'rgba(10,10,10,0.85)';
    }
  });
}

// ---- Init ----
document.addEventListener('DOMContentLoaded', () => {
  initParticles();
  initCountdown();
  initSmoothScroll();
  initNavbar();
});
