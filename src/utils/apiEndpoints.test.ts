import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  createSessionToken,
  verifySessionToken,
  getVerifiedSession,
} from './authSession.ts';

if (fs.existsSync('.env') && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile('.env');
}

test('authSession creates and verifies valid admin, kepsek, waka, guru, and siswa tokens', () => {
  const adminToken = createSessionToken({ id: 'ADM-001', role: 'admin', tag: 'admin' });
  const admin = verifySessionToken(adminToken);
  assert.ok(admin);
  assert.equal(admin.id, 'ADM-001');
  assert.equal(admin.isAdmin, true);
  assert.equal(admin.isPureAdmin, true);
  assert.equal(admin.isStaff, true);

  const kepsekToken = createSessionToken({ id: 'GUR-001', role: 'admin', tag: 'kepsek' });
  const kepsek = verifySessionToken(kepsekToken);
  assert.ok(kepsek);
  assert.equal(kepsek.isAdmin, true);
  assert.equal(kepsek.isKepsek, true);
  assert.equal(kepsek.isPureAdmin, false);

  const guruToken = createSessionToken({ id: 'GUR-002', role: 'guru', tag: '' });
  const guru = verifySessionToken(guruToken);
  assert.ok(guru);
  assert.equal(guru.isAdmin, false);
  assert.equal(guru.isStaff, true);

  const siswaToken = createSessionToken({ id: 'STD-001', role: 'siswa', tag: '' });
  const siswa = verifySessionToken(siswaToken);
  assert.ok(siswa);
  assert.equal(siswa.isAdmin, false);
  assert.equal(siswa.isStaff, false);
});

test('authSession rejects tampered, malformed, or forged cookies', () => {
  const validToken = createSessionToken({ id: 'STD-001', role: 'siswa', tag: '' });
  const [payloadB64, sig] = validToken.split('.');
  const forgedPayload = Buffer.from(
    JSON.stringify({ id: 'ADM-001', role: 'admin', tag: 'admin', exp: Math.floor(Date.now() / 1000) + 3600 }),
    'utf8'
  ).toString('base64url');

  assert.equal(verifySessionToken(`${forgedPayload}.${sig}`), null);
  assert.equal(verifySessionToken(`${payloadB64}.invalid_signature`), null);
  assert.equal(verifySessionToken('not-a-token'), null);
  assert.equal(verifySessionToken(null), null);

  const reqWithFakeSessionOnly = new Request('http://localhost:4321/api/points', {
    headers: { cookie: 'auth_session=admin; auth_tag=admin' },
  });
  assert.equal(getVerifiedSession(reqWithFakeSessionOnly), null);

  const reqWithValidToken = new Request('http://localhost:4321/api/points', {
    headers: { cookie: `auth_token=${encodeURIComponent(validToken)}` },
  });
  const parsed = getVerifiedSession(reqWithValidToken);
  assert.ok(parsed);
  assert.equal(parsed.id, 'STD-001');
  assert.equal(parsed.isAdmin, false);
});

async function isServerRunning(baseUrl: string): Promise<boolean> {
  try {
    const res = await fetch(`${baseUrl}/api/settings`, { signal: AbortSignal.timeout(4000) });
    return res.ok;
  } catch {
    return false;
  }
}

test('API endpoints enforce auth and return valid JSON payloads when dev server is up', async (t) => {
  const baseUrl = process.env.TEST_BASE_URL || 'http://localhost:4321';
  if (!(await isServerRunning(baseUrl))) {
    t.skip(`Dev server tidak berjalan di ${baseUrl}`);
    return;
  }

  // 1a. Unauthenticated GET to sensitive endpoints must be rejected with 401
  const [unauthStd, unauthAtt, unauthPts, unauthArc, unauthPerm, unauthBolos, unauthStream] =
    await Promise.all([
      fetch(`${baseUrl}/api/students`),
      fetch(`${baseUrl}/api/attendance`),
      fetch(`${baseUrl}/api/points`),
      fetch(`${baseUrl}/api/attendance/archive?filter=today`),
      fetch(`${baseUrl}/api/permissions`),
      fetch(`${baseUrl}/api/attendance/bolos`),
      fetch(`${baseUrl}/api/attendance-stream`),
    ]);

  assert.equal(unauthStd.status, 401);
  assert.equal(unauthAtt.status, 401);
  assert.equal(unauthPts.status, 401);
  assert.equal(unauthArc.status, 401);
  assert.equal(unauthPerm.status, 401);
  assert.equal(unauthBolos.status, 401);
  assert.equal(unauthStream.status, 401);

  // 1b. Non-staff (siswa) is blocked from staff-only bolos monitor (403) and gets redacted peer PII
  const siswaToken = createSessionToken({ id: 'STD-TEST-999', role: 'siswa', tag: '' });
  const siswaHeaders = { Cookie: `auth_token=${encodeURIComponent(siswaToken)}` };
  const [siswaBolos, siswaStd] = await Promise.all([
    fetch(`${baseUrl}/api/attendance/bolos`, { headers: siswaHeaders }),
    fetch(`${baseUrl}/api/students`, { headers: siswaHeaders }),
  ]);
  assert.equal(siswaBolos.status, 403);
  assert.equal(siswaStd.status, 200);
  const siswaStdRows = await siswaStd.json();
  assert.ok(Array.isArray(siswaStdRows));
  for (const row of siswaStdRows) {
    if (row.id !== 'STD-TEST-999') {
      assert.equal(row.rfidUid, '');
      assert.equal(row.identifier || '', '');
      assert.equal(row.phone || '', '');
      assert.equal(row.address || '', '');
      assert.equal(row.email || '', '');
      assert.equal(row.birthDate || '', '');
    }
  }

  // 1c. Authenticated Admin GET endpoints return 200 and valid JSON payloads
  const adminToken = createSessionToken({ id: 'ADM-001', role: 'admin', tag: 'admin' });
  const adminHeaders = { Cookie: `auth_token=${encodeURIComponent(adminToken)}` };
  const [stdRes, attRes, ptsRes, arcRes, permRes, bolosRes, streamRes] = await Promise.all([
    fetch(`${baseUrl}/api/students`, { headers: adminHeaders }),
    fetch(`${baseUrl}/api/attendance`, { headers: adminHeaders }),
    fetch(`${baseUrl}/api/points`, { headers: adminHeaders }),
    fetch(`${baseUrl}/api/attendance/archive?filter=today`, { headers: adminHeaders }),
    fetch(`${baseUrl}/api/permissions`, { headers: adminHeaders }),
    fetch(`${baseUrl}/api/attendance/bolos`, { headers: adminHeaders }),
    fetch(`${baseUrl}/api/attendance-stream`, { headers: adminHeaders }),
  ]);

  assert.equal(stdRes.status, 200);
  assert.equal(attRes.status, 200);
  assert.equal(ptsRes.status, 200);
  assert.equal(arcRes.status, 200);
  assert.equal(permRes.status, 200);
  assert.equal(bolosRes.status, 200);
  assert.equal(streamRes.status, 200);
  await streamRes.body?.cancel();

  assert.ok(Array.isArray(await stdRes.json()));
  assert.ok(Array.isArray(await attRes.json()));
  assert.ok(Array.isArray(await ptsRes.json()));
  assert.ok(Array.isArray(await arcRes.json()));
  assert.ok(Array.isArray(await permRes.json()));
  const bolosData = await bolosRes.json();
  assert.equal(typeof bolosData, 'object');
  assert.ok(bolosData !== null);

  // 2. Unauthorized mutations must be rejected with 403 even with fake cookie / x-dev-bypass
  const fakeHeaders = {
    'Content-Type': 'application/json',
    Cookie: 'auth_session=admin; auth_tag=admin',
    'x-dev-bypass': 'true',
  };

  const [delAtt, postPts, postArc, delPerm, postCron, getCron, getNatUnauth, getArcSync, getArcCron, getBolosCron, postSched, delStd] = await Promise.all([
    fetch(`${baseUrl}/api/attendance`, { method: 'DELETE', headers: fakeHeaders }),
    fetch(`${baseUrl}/api/points`, {
      method: 'POST',
      headers: fakeHeaders,
      body: JSON.stringify({ studentId: 'X', rfidUid: 'Y' }),
    }),
    fetch(`${baseUrl}/api/attendance/archive`, {
      method: 'POST',
      headers: fakeHeaders,
      body: JSON.stringify({ action: 'sync' }),
    }),
    fetch(`${baseUrl}/api/permissions?id=NONEXISTENT`, { method: 'DELETE', headers: fakeHeaders }),
    fetch(`${baseUrl}/api/attendance/cron-status`, {
      method: 'POST',
      headers: fakeHeaders,
      body: JSON.stringify({}),
    }),
    fetch(`${baseUrl}/api/attendance/cron-status`, { headers: fakeHeaders }),
    fetch(`${baseUrl}/api/holidays/national?year=2026`, { headers: fakeHeaders }),
    fetch(`${baseUrl}/api/attendance/archive?action=sync`, { headers: fakeHeaders }),
    fetch(`${baseUrl}/api/attendance/archive?action=archive`, { headers: fakeHeaders }),
    fetch(`${baseUrl}/api/attendance/bolos?action=run`, { headers: fakeHeaders }),
    fetch(`${baseUrl}/api/schedules`, {
      method: 'POST',
      headers: fakeHeaders,
      body: JSON.stringify({ title: 'Test' }),
    }),
    fetch(`${baseUrl}/api/students`, {
      method: 'DELETE',
      headers: fakeHeaders,
      body: JSON.stringify({ id: 'NONEXISTENT' }),
    }),
  ]);

  assert.equal(delAtt.status, 403);
  assert.equal(postPts.status, 403);
  assert.equal(postArc.status, 403);
  assert.equal(delPerm.status, 401);
  assert.equal(postCron.status, 403);
  assert.equal(getCron.status, 403);
  assert.equal(getNatUnauth.status, 401);
  assert.equal(getArcSync.status, 403);
  assert.equal(getArcCron.status, 403);
  assert.equal(getBolosCron.status, 403);
  assert.equal(postSched.status, 403);
  assert.equal(delStd.status, 403);

  // 3. Regresi: siswa DELETE izin sendiri vs all=true, anti-spoofing nama izin, stream siswa, arsip admin, dan /jadwal guru vs admin
  const guruToken = createSessionToken({ id: 'GUR-TEST-999', role: 'guru', tag: '' });
  const guruHeaders = { Cookie: `auth_token=${encodeURIComponent(guruToken)}` };
  const [
    siswaDelAll,
    siswaDelMissing,
    siswaPostSpoof,
    siswaStream,
    adminArcAll,
    guruJadwalRes,
    adminJadwalRes,
  ] = await Promise.all([
    fetch(`${baseUrl}/api/permissions?all=true`, { method: 'DELETE', headers: siswaHeaders }),
    fetch(`${baseUrl}/api/permissions?id=NONEXISTENT`, { method: 'DELETE', headers: siswaHeaders }),
    fetch(`${baseUrl}/api/permissions`, {
      method: 'POST',
      headers: { ...siswaHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Palsu', title: 'Sakit' }),
    }),
    fetch(`${baseUrl}/api/attendance-stream`, { headers: siswaHeaders }),
    fetch(`${baseUrl}/api/attendance/archive?filter=all`, { headers: adminHeaders }),
    fetch(`${baseUrl}/jadwal`, { headers: guruHeaders, redirect: 'manual' }),
    fetch(`${baseUrl}/jadwal`, { headers: adminHeaders, redirect: 'manual' }),
  ]);

  assert.equal(siswaDelAll.status, 403);
  assert.equal(siswaDelMissing.status, 404);
  assert.equal(siswaPostSpoof.status, 404);
  assert.equal(siswaStream.status, 200);
  await siswaStream.body?.cancel();

  assert.equal(adminArcAll.status, 200);
  const arcRows = await adminArcAll.json();
  assert.ok(Array.isArray(arcRows));
  for (const row of arcRows) {
    if (row.role === 'admin') {
      assert.equal(row.rfidUid, '');
    }
  }

  assert.equal(guruJadwalRes.status, 200);
  assert.equal(adminJadwalRes.status, 200);
  const guruHtml = await guruJadwalRes.text();
  const adminHtml = await adminJadwalRes.text();
  assert.match(guruHtml, /id="btn-open-import-holidays"[^>]*class="hidden\b/);
  assert.match(adminHtml, /id="btn-open-import-holidays"[^>]*class="flex\b/);

  // 4. Regresi SSR auth_token (tanpa auth_session) dan aksi cleanup izin untuk non-staf
  const [
    siswaCleanupRes,
    guruIzinPageRes,
    adminIzinPageRes,
    siswaProfilRes,
    guruNatRes,
    siswaNatRes,
    adminCronRes,
  ] = await Promise.all([
    fetch(`${baseUrl}/api/permissions`, {
      method: 'POST',
      headers: { ...siswaHeaders, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'cleanup' }),
    }),
    fetch(`${baseUrl}/izin-dispensasi`, { headers: guruHeaders, redirect: 'manual' }),
    fetch(`${baseUrl}/izin-dispensasi`, { headers: adminHeaders, redirect: 'manual' }),
    fetch(`${baseUrl}/profil-siswa`, { headers: siswaHeaders, redirect: 'manual' }),
    fetch(`${baseUrl}/api/holidays/national?year=2026`, { headers: guruHeaders }),
    fetch(`${baseUrl}/api/holidays/national?year=2026`, { headers: siswaHeaders }),
    fetch(`${baseUrl}/api/attendance/cron-status`, { headers: adminHeaders }),
  ]);
  assert.equal(siswaCleanupRes.status, 403);
  assert.equal(guruIzinPageRes.status, 302);
  assert.equal(adminIzinPageRes.status, 200);
  assert.equal(siswaProfilRes.status, 200);
  assert.equal(guruNatRes.status, 403);
  assert.equal(siswaNatRes.status, 403);
  assert.equal(adminCronRes.status, 200);
  const cronJson = await adminCronRes.json();
  assert.equal(typeof cronJson.initialized, 'boolean');
});
