/* ═══════════════════════════════════════════════════════
   ЛАПА ДОПОМОГИ — Shared Auth & API Utilities
   ═══════════════════════════════════════════════════════ */

const API_BASE = '/api';

// ─── Token Management ─────────────────────────────────────
const Auth = {
    getAccess: () => localStorage.getItem('lapa_access'),
    getRefresh: () => localStorage.getItem('lapa_refresh'),
    getUser: () => { try { return JSON.parse(localStorage.getItem('lapa_user')); } catch { return null; } },
    setTokens: (access, refresh) => {
        localStorage.setItem('lapa_access', access);
        if (refresh) localStorage.setItem('lapa_refresh', refresh);
    },
    setUser: (user) => localStorage.setItem('lapa_user', JSON.stringify(user)),
    clear: () => { localStorage.removeItem('lapa_access'); localStorage.removeItem('lapa_refresh'); localStorage.removeItem('lapa_user'); },
    isLoggedIn: () => !!localStorage.getItem('lapa_access'),
    decodeToken: (token) => {
        try { return JSON.parse(atob(token.split('.')[1])); } catch { return null; }
    },
    isTokenExpired: (token) => {
        const d = Auth.decodeToken(token);
        if (!d) return true;
        return d.exp * 1000 < Date.now();
    },
    getRole: () => {
        const u = Auth.getUser();
        if (u) return u.role;
        const t = Auth.getAccess();
        if (t) return Auth.decodeToken(t)?.role;
        return null;
    }
};

// ─── Fetch wrapper with auto-refresh ──────────────────────
async function apiFetch(endpoint, options = {}) {
    let token = Auth.getAccess();

    // Try to refresh if expired
    if (token && Auth.isTokenExpired(token)) {
        const refresh = Auth.getRefresh();
        if (refresh) {
            try {
                const r = await fetch(`${API_BASE}/auth/refresh`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ refresh })
                });
                if (r.ok) {
                    const data = await r.json();
                    Auth.setTokens(data.access, data.refresh);
                    token = data.access;
                } else {
                    Auth.clear();
                    window.location.href = '/login.html';
                    return;
                }
            } catch {
                Auth.clear();
                window.location.href = '/login.html';
                return;
            }
        }
    }

    const headers = { ...options.headers };
    if (!(options.body instanceof FormData)) headers['Content-Type'] = 'application/json';
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const res = await fetch(`${API_BASE}${endpoint}`, { ...options, headers });
    if (res.status === 401) {
        Auth.clear();
        window.location.href = '/login.html';
        return;
    }
    return res;
}

// ─── Role Guard ───────────────────────────────────────────
function requireAuth(allowedRoles = null) {
    if (!Auth.isLoggedIn()) {
        window.location.href = '/login.html';
        return false;
    }
    if (allowedRoles) {
        const role = Auth.getRole();
        if (!allowedRoles.includes(role)) {
            // Redirect to appropriate dashboard
            const dashMap = { admin: '/dashboard-admin.html', volunteer: '/dashboard-volunteer.html', user: '/dashboard-user.html' };
            window.location.href = dashMap[role] || '/login.html';
            return false;
        }
    }
    return true;
}

function redirectIfLoggedIn() {
    if (Auth.isLoggedIn()) {
        const role = Auth.getRole();
        const dashMap = { admin: '/dashboard-admin.html', volunteer: '/dashboard-volunteer.html', user: '/dashboard-user.html' };
        window.location.href = dashMap[role] || '/';
    }
}

// ─── Toast Notifications ──────────────────────────────────
function showToast(message, type = 'info', duration = 4000) {
    let container = document.getElementById('toast-container');
    if (!container) {
        container = document.createElement('div');
        container.id = 'toast-container';
        document.body.appendChild(container);
    }
    const icons = { success: '✅', error: '❌', warning: '⚠️', info: 'ℹ️' };
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `<span>${icons[type] || '💬'}</span><span>${message}</span>`;
    container.appendChild(toast);
    setTimeout(() => {
        toast.classList.add('hide');
        setTimeout(() => toast.remove(), 300);
    }, duration);
}

// ─── Navbar User Display ──────────────────────────────────
function initNavbar() {
    const user = Auth.getUser();
    const navActions = document.getElementById('nav-actions');
    if (!navActions) return;

    if (user) {
        const roleColors = { admin: '#5352ED', volunteer: '#4ECDC4', user: '#FF6B35' };
        const roleNames = { admin: 'Адмін', volunteer: 'Волонтер', user: 'Користувач' };
        const dashMap = { admin: '/dashboard-admin.html', volunteer: '/dashboard-volunteer.html', user: '/dashboard-user.html' };
        navActions.innerHTML = `
      <a href="${dashMap[user.role]}" class="btn btn-ghost btn-sm">
        <span style="background:${roleColors[user.role]};width:8px;height:8px;border-radius:50%;display:inline-block"></span>
        ${user.name}
      </a>
      <button class="btn btn-outline btn-sm" onclick="logout()">Вийти</button>
    `;
    } else {
        navActions.innerHTML = `
      <a href="/login.html" class="btn btn-ghost btn-sm">Увійти</a>
      <a href="/register.html" class="btn btn-primary btn-sm">Реєстрація</a>
    `;
    }

    // Navbar scroll effect
    window.addEventListener('scroll', () => {
        const nav = document.querySelector('.navbar');
        if (nav) nav.classList.toggle('scrolled', window.scrollY > 20);
    });

    // Mobile hamburger
    const hamburger = document.getElementById('hamburger');
    const mobileMenu = document.getElementById('mobile-menu');
    if (hamburger && mobileMenu) {
        hamburger.addEventListener('click', () => mobileMenu.classList.toggle('open'));
    }
}

async function logout() {
    try { await apiFetch('/auth/logout', { method: 'POST' }); } catch { }
    Auth.clear();
    showToast('Ви вийшли з системи', 'info');
    setTimeout(() => window.location.href = '/', 500);
}

// ─── SOS Modal ────────────────────────────────────────────
function initSOSButton() {
    const btn = document.getElementById('sos-btn');
    if (!btn) return;
    btn.addEventListener('click', () => {
        if (!Auth.isLoggedIn()) {
            showToast('Увійдіть щоб подати SOS запит', 'warning');
            setTimeout(() => window.location.href = '/login.html', 1000);
            return;
        }
        window.location.href = '/sos.html';
    });
}

// ─── AOS (Animate on Scroll) ──────────────────────────────
function initAOS() {
    const observer = new IntersectionObserver((entries) => {
        entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('aos-animate'); observer.unobserve(e.target); } });
    }, { threshold: 0.1 });
    document.querySelectorAll('[data-aos]').forEach(el => observer.observe(el));
}

// ─── Counter Animation ────────────────────────────────────
function animateCounter(el, target, duration = 2000) {
    let start = 0;
    const step = target / (duration / 16);
    const timer = setInterval(() => {
        start += step;
        if (start >= target) { el.textContent = target.toLocaleString(); clearInterval(timer); return; }
        el.textContent = Math.floor(start).toLocaleString();
    }, 16);
}

// ─── Species Icon ─────────────────────────────────────────
function getSpeciesIcon(species) {
    const icons = { cat: '🐱', dog: '🐶', bird: '🐦', rabbit: '🐰', other: '🦎' };
    return icons[species] || '🐾';
}

function getStatusName(status) {
    const names = { found: 'Знайдена', in_care: 'На лікуванні', adopted: 'Усиновлена', lost: 'Загублена', sos: 'SOS!' };
    return names[status] || status;
}

function getStatusBadgeClass(status) {
    const cls = { found: 'badge-yellow', in_care: 'badge-blue', adopted: 'badge-green', lost: 'badge-orange', sos: 'badge-red' };
    return cls[status] || 'badge-orange';
}

// ─── Format Date ──────────────────────────────────────────
function formatDate(dateStr) {
    if (!dateStr) return '—';
    return new Date(dateStr).toLocaleDateString('uk-UA', { day: '2-digit', month: 'short', year: 'numeric' });
}

// ─── Loading ──────────────────────────────────────────────
function showLoading() {
    const el = document.getElementById('loading-overlay');
    if (el) el.classList.remove('hide');
}
function hideLoading() {
    const el = document.getElementById('loading-overlay');
    if (el) el.classList.add('hide');
}

// ─── Modal helpers ────────────────────────────────────────
function openModal(id) {
    document.getElementById(id)?.classList.add('open');
    document.body.style.overflow = 'hidden';
}
function closeModal(id) {
    document.getElementById(id)?.classList.remove('open');
    document.body.style.overflow = '';
}
document.addEventListener('click', (e) => {
    if (e.target.classList.contains('modal-overlay')) {
        e.target.classList.remove('open');
        document.body.style.overflow = '';
    }
});

// Init on DOM ready
document.addEventListener('DOMContentLoaded', () => {
    initNavbar();
    initSOSButton();
    initAOS();
    // Request Push Notification permission and subscribe
    if ('Notification' in window && Notification.permission !== 'granted') {
        Notification.requestPermission().then(p => {
            if (p === 'granted') {
                window.subscribeToPush();
            }
        });
    } else if (Notification.permission === 'granted') {
        window.subscribeToPush();
    }
});
