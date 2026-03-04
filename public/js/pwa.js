// ─── PWA — Лапа Допомоги ─────────────────────────────────────────────────────
(function () {
  'use strict';

  let deferredPrompt = null;
  let installBanner = null;

  // ── Service Worker Registration ──────────────────────────────────────────────
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', async () => {
      try {
        const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
        console.log('[PWA] Service Worker зареєстровано:', reg.scope);

        // Check for updates periodically
        setInterval(() => reg.update(), 60 * 60 * 1000); // hourly
      } catch (err) {
        console.warn('[PWA] Service Worker не вдалося зареєструвати:', err);
      }
    });
  }

  // ── Install Banner ───────────────────────────────────────────────────────────
  function createInstallBanner() {
    const banner = document.createElement('div');
    banner.id = 'pwa-install-banner';
    banner.innerHTML = `
      <div class="pwa-banner-inner">
        <div class="pwa-banner-left">
          <div class="pwa-banner-icon">🐾</div>
          <div class="pwa-banner-text">
            <strong>Встановити Лапа Допомоги</strong>
            <span>Додайте на головний екран для зручного доступу</span>
          </div>
        </div>
        <div class="pwa-banner-actions">
          <button id="pwa-install-btn" class="pwa-btn-install">Встановити</button>
          <button id="pwa-dismiss-btn" class="pwa-btn-dismiss" aria-label="Закрити">✕</button>
        </div>
      </div>
    `;

    // Styles
    const style = document.createElement('style');
    style.textContent = `
      #pwa-install-banner {
        position: fixed;
        bottom: 0; left: 0; right: 0;
        background: linear-gradient(135deg, #1a1a2e 0%, #16213e 100%);
        border-top: 1px solid rgba(255,107,53,0.3);
        padding: 12px 20px;
        z-index: 99999;
        transform: translateY(100%);
        transition: transform 0.4s cubic-bezier(0.4, 0, 0.2, 1);
        box-shadow: 0 -8px 32px rgba(0,0,0,0.4);
        backdrop-filter: blur(12px);
      }
      #pwa-install-banner.visible {
        transform: translateY(0);
      }
      .pwa-banner-inner {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        max-width: 900px;
        margin: 0 auto;
      }
      .pwa-banner-left {
        display: flex;
        align-items: center;
        gap: 12px;
        flex: 1;
        min-width: 0;
      }
      .pwa-banner-icon {
        font-size: 2rem;
        flex-shrink: 0;
      }
      .pwa-banner-text {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
      }
      .pwa-banner-text strong {
        color: #fff;
        font-size: 0.95rem;
        font-weight: 700;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .pwa-banner-text span {
        color: rgba(255,255,255,0.6);
        font-size: 0.8rem;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .pwa-banner-actions {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-shrink: 0;
      }
      .pwa-btn-install {
        background: linear-gradient(135deg, #FF6B35, #ff8c5a);
        color: #fff;
        border: none;
        padding: 8px 20px;
        border-radius: 100px;
        font-size: 0.875rem;
        font-weight: 700;
        cursor: pointer;
        transition: transform 0.15s ease, box-shadow 0.15s ease;
        box-shadow: 0 4px 16px rgba(255,107,53,0.35);
        white-space: nowrap;
      }
      .pwa-btn-install:hover {
        transform: translateY(-2px);
        box-shadow: 0 6px 24px rgba(255,107,53,0.5);
      }
      .pwa-btn-install:active { transform: translateY(0); }
      .pwa-btn-dismiss {
        background: transparent;
        border: 1px solid rgba(255,255,255,0.15);
        color: rgba(255,255,255,0.5);
        width: 32px; height: 32px;
        border-radius: 50%;
        font-size: 0.75rem;
        cursor: pointer;
        display: flex; align-items: center; justify-content: center;
        transition: all 0.15s ease;
        flex-shrink: 0;
      }
      .pwa-btn-dismiss:hover {
        background: rgba(255,255,255,0.1);
        color: #fff;
      }
      @media (max-width: 480px) {
        #pwa-install-banner { padding: 10px 14px; }
        .pwa-banner-text span { display: none; }
      }
    `;
    document.head.appendChild(style);
    document.body.appendChild(banner);

    // Install button
    document.getElementById('pwa-install-btn').addEventListener('click', async () => {
      if (!deferredPrompt) return;
      hideBanner(true);
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      console.log('[PWA] Встановлення:', outcome);
      deferredPrompt = null;
    });

    // Dismiss button
    document.getElementById('pwa-dismiss-btn').addEventListener('click', () => {
      hideBanner(true);
      // Remember dismissal for 7 days
      localStorage.setItem('pwa-dismissed', Date.now().toString());
    });

    return banner;
  }

  function showBanner() {
    if (!installBanner) installBanner = createInstallBanner();
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        installBanner.classList.add('visible');
      });
    });
  }

  function hideBanner(permanent) {
    if (!installBanner) return;
    installBanner.classList.remove('visible');
    if (permanent) {
      setTimeout(() => {
        installBanner?.remove();
        installBanner = null;
      }, 400);
    }
  }

  // ── Before Install Prompt ────────────────────────────────────────────────────
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;

    // Check if dismissed recently (within 7 days)
    const dismissed = localStorage.getItem('pwa-dismissed');
    if (dismissed && Date.now() - parseInt(dismissed) < 7 * 24 * 60 * 60 * 1000) return;

    // Show banner after a short delay
    setTimeout(showBanner, 3000);
  });

  // Hide banner when app is installed
  window.addEventListener('appinstalled', () => {
    hideBanner(true);
    deferredPrompt = null;
    console.log('[PWA] Додаток успішно встановлено!');
    localStorage.removeItem('pwa-dismissed');
  });

  // ── Offline / Online status indicator ────────────────────────────────────────
  function createNetworkToast(online) {
    const existing = document.getElementById('network-toast');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.id = 'network-toast';
    toast.style.cssText = `
      position: fixed;
      top: 80px; left: 50%; transform: translateX(-50%);
      background: ${online ? '#27ae60' : '#e74c3c'};
      color: #fff;
      padding: 10px 20px;
      border-radius: 100px;
      font-size: 0.875rem;
      font-weight: 600;
      z-index: 99998;
      box-shadow: 0 4px 20px rgba(0,0,0,0.3);
      animation: toastIn 0.3s ease;
      white-space: nowrap;
    `;
    toast.textContent = online ? '✅ З\'єднання відновлено' : '❌ Відсутнє з\'єднання';

    const keyframes = `@keyframes toastIn { from { transform: translateX(-50%) translateY(-20px); opacity:0; } to { transform: translateX(-50%) translateY(0); opacity:1; } }`;
    if (!document.getElementById('toast-styles')) {
      const s = document.createElement('style');
      s.id = 'toast-styles';
      s.textContent = keyframes;
      document.head.appendChild(s);
    }

    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 3000);
  }

  window.addEventListener('online', () => createNetworkToast(true));
  window.addEventListener('offline', () => createNetworkToast(false));

  // ── Push Subscription ────────────────────────────────────────────────────────
  window.subscribeToPush = async function () {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;

    try {
      const reg = await navigator.serviceWorker.ready;
      const res = await fetch('/api/push/vapid-public-key');
      if (!res.ok) return;
      const vapidPublicKey = await res.text();

      const convertedVapidKey = urlBase64ToUint8Array(vapidPublicKey);
      const subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: convertedVapidKey
      });

      const token = localStorage.getItem('lapa_access');
      if (!token) return;

      await fetch('/api/push/subscribe', {
        method: 'POST',
        body: JSON.stringify(subscription),
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        }
      });
      console.log('[PWA] Включено Push Notifications!');
    } catch (e) {
      console.warn('[PWA] Помилка підписки на Push:', e);
    }
  };

  function urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - base64String.length % 4) % 4);
    const base64 = (base64String + padding).replace(/\-/g, '+').replace(/_/g, '/');
    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) { outputArray[i] = rawData.charCodeAt(i); }
    return outputArray;
  }

  if (localStorage.getItem('lapa_access')) {
    setTimeout(window.subscribeToPush, 2000);
  }
})();
