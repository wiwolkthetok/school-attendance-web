import { defineMiddleware } from 'astro:middleware';
import { initCronWorker } from './utils/cronWorker';
import { initDatabase } from './utils/tursoClient';
import { getVerifiedSession } from './utils/authSession';

// Inisialisasi background cron worker & koneksi database Turso lebih awal (warmup)
initCronWorker();
initDatabase().catch(() => {});

export const onRequest = defineMiddleware(async (context, next) => {
  const url = new URL(context.request.url);
  const pathname = url.pathname;

  // 1. Izinkan akses bebas ke API, aset statis / PWA, dan route internal login
  if (
    pathname.startsWith('/api') ||
    pathname.startsWith('/_astro') ||
    pathname.startsWith('/assets') ||
    pathname.startsWith('/favicon') ||
    pathname.startsWith('/icons') ||
    pathname.startsWith('/.well-known') ||
    pathname === '/sw.js' ||
    pathname === '/offline.html' ||
    pathname === '/manifest.webmanifest' ||
    pathname === '/manifest.json' ||
    pathname === '/pwa-init.js' ||
    pathname === '/login' ||
    pathname === '/daftar'
  ) {
    return next();
  }

  // 2. Cek sesi autentikasi terverifikasi dari HttpOnly signed cookie (auth_token)
  const session = getVerifiedSession(context.request, context.cookies);
  if (!session) {
    return context.redirect('/login');
  }

  // 3. Jika role siswa atau guru biasa membuka root (/), arahkan ke profil siswa
  if (pathname === '/' && (session.role === 'siswa' || session.role === 'guru')) {
    return context.redirect('/profil-siswa');
  }

  return next();
});
