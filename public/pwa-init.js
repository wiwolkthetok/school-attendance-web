/**
 * @file public/pwa-init.js
 * @description Inisialisasi PWA Client-side
 * Mendaftarkan Service Worker & menangani instalasi native di Android, iOS, Windows, macOS, & Linux.
 */

(function () {
  'use strict';

  var deferredPrompt = null;
  var isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  window.isPwaStandalone = isStandalone;

  // 1. Registrasi Service Worker & Deteksi Pembaruan
  function showUpdateBanner() {
    if (document.getElementById('pwa-update-banner')) return;
    var bar = document.createElement('div');
    bar.id = 'pwa-update-banner';
    bar.className = 'fixed bottom-20 md:bottom-5 left-1/2 -translate-x-1/2 z-[110] flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-slate-900 text-white text-xs font-medium shadow-lg border border-white/10';
    bar.innerHTML = '<span>Versi baru tersedia</span><button type="button" id="pwa-reload-btn" class="px-3 py-1 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold cursor-pointer transition-transform active:scale-95">Muat Ulang</button>';
    document.body.appendChild(bar);
    var reloadBtn = document.getElementById('pwa-reload-btn');
    if (reloadBtn) {
      reloadBtn.addEventListener('click', function () {
        if (navigator.vibrate) try { navigator.vibrate(12); } catch (e) {}
        window.location.reload();
      });
    }
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .then(function (reg) {
          reg.addEventListener('updatefound', function () {
            var newWorker = reg.installing;
            if (!newWorker) return;
            newWorker.addEventListener('statechange', function () {
              if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                showUpdateBanner();
              }
            });
          });
          reg.update().catch(function () {});
        })
        .catch(function (err) {
          console.warn('PWA Service Worker notice:', err);
        });
    }
  }

  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    registerServiceWorker();
  } else {
    window.addEventListener('load', registerServiceWorker);
  }

  // 2. Fungsi untuk menampilkan tombol instalasi jika belum standalone
  function revealInstallButtons() {
    if (isStandalone) return;
    var installBtn = document.getElementById('btn-pwa-install');
    if (installBtn) installBtn.classList.remove('hidden');
    var loginPwa = document.getElementById('login-pwa-container');
    if (loginPwa) loginPwa.classList.remove('hidden');
    var navInstall = document.getElementById('navbar-pwa-container');
    if (navInstall) navInstall.classList.remove('hidden');
  }

  // Pastikan tombol muncul di non-standalone browsers
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', revealInstallButtons);
  } else {
    revealInstallButtons();
  }

  // 3. Tangani Prompt Instalasi Native (Android Chrome, Edge, Desktop Chrome)
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferredPrompt = e;
    window.dispatchEvent(new CustomEvent('pwa-installable'));
    revealInstallButtons();
  });

  // 4. Modal Panduan Instalasi Pintar (Android, iOS, Desktop)
  function showInstallGuideModal() {
    var existingModal = document.getElementById('pwa-guide-modal');
    if (existingModal) {
      existingModal.classList.remove('hidden');
      return;
    }

    var isIos = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;

    var guideHtml = '';
    if (isIos) {
      guideHtml = `
        <div class="space-y-3 text-left">
          <div class="flex items-start gap-3 p-3 rounded-2xl bg-blue-50 border border-blue-200/60">
            <span class="w-6 h-6 rounded-full bg-blue-600 text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">1</span>
            <p class="text-xs text-slate-700 leading-relaxed">
              Ketuk tombol <strong>Bagikan (Share)</strong> (ikon kotak dengan panah ke atas) di bilah bawah Safari.
            </p>
          </div>
          <div class="flex items-start gap-3 p-3 rounded-2xl bg-blue-50 border border-blue-200/60">
            <span class="w-6 h-6 rounded-full bg-blue-600 text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">2</span>
            <p class="text-xs text-slate-700 leading-relaxed">
              Gulir ke bawah dan pilih <strong>"Tambahkan ke Layar Utama"</strong> (<em>Add to Home Screen</em>).
            </p>
          </div>
          <div class="flex items-start gap-3 p-3 rounded-2xl bg-blue-50 border border-blue-200/60">
            <span class="w-6 h-6 rounded-full bg-blue-600 text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">3</span>
            <p class="text-xs text-slate-700 leading-relaxed">
              Ketuk <strong>"Tambah"</strong> di pojok kanan atas. Ikon Smart Absen akan langsung muncul di homescreen HP Anda.
            </p>
          </div>
        </div>
      `;
    } else {
      guideHtml = `
        <div class="space-y-3 text-left">
          <div class="flex items-start gap-3 p-3 rounded-2xl bg-blue-50 border border-blue-200/60">
            <span class="w-6 h-6 rounded-full bg-blue-600 text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">1</span>
            <p class="text-xs text-slate-700 leading-relaxed">
              Ketuk ikon <strong>titik tiga (⋮)</strong> di pojok kanan atas browser (Chrome / browser HP Anda).
            </p>
          </div>
          <div class="flex items-start gap-3 p-3 rounded-2xl bg-blue-50 border border-blue-200/60">
            <span class="w-6 h-6 rounded-full bg-blue-600 text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">2</span>
            <p class="text-xs text-slate-700 leading-relaxed">
              Pilih menu <strong>"Instal aplikasi"</strong> atau <strong>"Tambahkan ke Layar Utama"</strong> (<em>Add to Home screen</em>).
            </p>
          </div>
          <div class="flex items-start gap-3 p-3 rounded-2xl bg-blue-50 border border-blue-200/60">
            <span class="w-6 h-6 rounded-full bg-blue-600 text-white font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">3</span>
            <p class="text-xs text-slate-700 leading-relaxed">
              Ketuk <strong>"Instal"</strong>. Aplikasi Smart Absen akan otomatis terpasang di homescreen HP Anda.
            </p>
          </div>
        </div>
      `;
    }

    var modalWrapper = document.createElement('div');
    modalWrapper.id = 'pwa-guide-modal';
    modalWrapper.className = 'fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto animate-in fade-in duration-200';
    modalWrapper.innerHTML = `
      <div class="bg-white rounded-3xl max-w-sm w-full p-5 sm:p-6 shadow-2xl border border-slate-100 text-center space-y-4 relative">
        <div class="w-12 h-12 rounded-2xl bg-blue-600 text-white mx-auto flex items-center justify-center shadow-md shadow-blue-500/25">
          <span class="material-symbols-outlined text-2xl">install_mobile</span>
        </div>
        <div>
          <h3 class="text-base font-black text-slate-900">Pasang ke Layar Utama HP</h3>
          <p class="text-[11px] text-slate-500 mt-0.5">Ikuti langkah mudah berikut agar aplikasi muncul di homescreen:</p>
        </div>
        ${guideHtml}
        <button
          type="button"
          id="btn-close-pwa-guide"
          class="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs shadow-md shadow-blue-500/20 transition-all cursor-pointer active:scale-95"
        >
          Saya Mengerti
        </button>
      </div>
    `;

    document.body.appendChild(modalWrapper);

    document.getElementById('btn-close-pwa-guide')?.addEventListener('click', function () {
      modalWrapper.classList.add('hidden');
    });

    modalWrapper.addEventListener('click', function (e) {
      if (e.target === modalWrapper) {
        modalWrapper.classList.add('hidden');
      }
    });
  }

  // 5. Fungsi Global Pemicu Instalasi PWA
  window.installPwa = function () {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      deferredPrompt.userChoice.then(function (choiceResult) {
        if (choiceResult.outcome === 'accepted') {
          console.log('Pengguna menyetujui instalasi PWA');
        } else {
          showInstallGuideModal();
        }
        deferredPrompt = null;
      }).catch(function () {
        showInstallGuideModal();
      });
    } else {
      showInstallGuideModal();
    }
  };

  // 6. Tangani event saat aplikasi sukses terpasang
  window.addEventListener('appinstalled', function () {
    console.log('Smart Absen PWA berhasil diinstal.');
    deferredPrompt = null;
    var modal = document.getElementById('pwa-guide-modal');
    if (modal) modal.classList.add('hidden');
    var installBtn = document.getElementById('btn-pwa-install');
    if (installBtn) installBtn.classList.add('hidden');
    var loginPwa = document.getElementById('login-pwa-container');
    if (loginPwa) loginPwa.classList.add('hidden');
    var navInstall = document.getElementById('navbar-pwa-container');
    if (navInstall) navInstall.classList.add('hidden');
  });

  // 7. Banner Status Offline Real-time
  function syncOfflineBanner() {
    var existing = document.getElementById('pwa-offline-banner');
    if (!navigator.onLine) {
      if (!existing && document.body) {
        var el = document.createElement('div');
        el.id = 'pwa-offline-banner';
        el.className = 'fixed top-3 left-1/2 -translate-x-1/2 z-[110] px-3.5 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-semibold shadow-md border border-white/10';
        el.textContent = 'Koneksi terputus (Offline)';
        document.body.appendChild(el);
      }
    } else if (existing) {
      existing.remove();
    }
  }

  window.addEventListener('offline', syncOfflineBanner);
  window.addEventListener('online', syncOfflineBanner);
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', syncOfflineBanner);
  } else {
    syncOfflineBanner();
  }
})();
