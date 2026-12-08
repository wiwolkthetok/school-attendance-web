import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createSessionToken } from './authSession.ts';
import {
  findCivitasByRef,
  formatBirthDateIndo,
  getMissingStudentFields,
  getStudentProfileCompletionStatus,
  needsStudentProfileCompletion,
  parseBirthDateToIso,
  resolveDefaultAvatar,
  validateWhatsAppNumber,
} from './studentProfile.ts';

function loadEnvIfNeeded(): void {
  if (process.env.TURSO_AUTH_TOKEN || process.env.SESSION_SECRET) return;
  try {
    const envPath = path.resolve(process.cwd(), '.env');
    if (!fs.existsSync(envPath)) return;
    const raw = fs.readFileSync(envPath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (!m) continue;
      let val = m[2].trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!process.env[m[1]]) process.env[m[1]] = val;
    }
  } catch {}
}

loadEnvIfNeeded();

test('studentProfile helpers detect missing mandatory vs optional fields accurately', () => {
  const quickRegistered = {
    id: 'STD-QUICK-1',
    name: 'Siswa Baru',
    role: 'siswa',
    rfidUid: '912345678',
    identifier: '',
    category: '',
    className: '',
    address: '',
    email: '',
    phone: '',
    birthDate: '',
    gender: '',
  };

  assert.deepEqual(getMissingStudentFields(quickRegistered), [
    'className',
    'identifier',
    'phone',
    'gender',
    'birthDate',
    'address',
  ]);
  const quickStatus = getStudentProfileCompletionStatus(quickRegistered);
  assert.equal(quickStatus.needsCompletion, true);
  assert.equal(quickStatus.missingMandatory.length, 6);
  assert.deepEqual(quickStatus.missingFields, [
    'className',
    'identifier',
    'phone',
    'gender',
    'birthDate',
    'address',
    'email',
  ]);
  assert.equal(needsStudentProfileCompletion(quickRegistered), true);

  const placeholderStudent = {
    ...quickRegistered,
    className: 'Belum Diisi',
    identifier: '0000000000',
    phone: '',
    gender: 'L',
    birthDate: '12 Mei 2007',
    address: 'Padang Ratu',
  };
  const placeholderStatus = getStudentProfileCompletionStatus(placeholderStudent);
  assert.equal(placeholderStatus.needsCompletion, true);
  assert.deepEqual(placeholderStatus.missingMandatory, ['className', 'identifier', 'phone']);

  const completedMandatoryOnly = {
    ...quickRegistered,
    category: 'rpl',
    className: 'XI RPL',
    identifier: '0068472999',
    phone: '081234567890',
    gender: 'P',
    birthDate: '15 Agustus 2008',
    address: 'Kampung Karang Jawa, Padang Ratu',
    email: '',
  };
  const mandatoryDoneStatus = getStudentProfileCompletionStatus(completedMandatoryOnly);
  assert.equal(mandatoryDoneStatus.needsCompletion, false);
  assert.deepEqual(mandatoryDoneStatus.missingMandatory, []);
  assert.deepEqual(mandatoryDoneStatus.missingFields, []);
  assert.equal(needsStudentProfileCompletion(completedMandatoryOnly), false);

  assert.equal(needsStudentProfileCompletion({ ...quickRegistered, category: 'alumni', className: 'Alumni 2024' }), false);
  assert.equal(needsStudentProfileCompletion({ ...quickRegistered, role: 'guru' }), false);
  assert.equal(needsStudentProfileCompletion({ ...quickRegistered, role: 'admin' }), false);
});

test('WhatsApp & birthDate formatting helpers work properly', () => {
  assert.equal(validateWhatsAppNumber('081234567890').valid, true);
  assert.equal(validateWhatsAppNumber('6281234567890').valid, true);
  assert.equal(validateWhatsAppNumber('+6281234567890').valid, true);
  assert.equal(validateWhatsAppNumber('0215551234').valid, false);
  assert.equal(validateWhatsAppNumber('08123').valid, false);

  const indo = formatBirthDateIndo('2007-05-12');
  assert.equal(indo, '12 Mei 2007');
  assert.equal(parseBirthDateToIso(indo), '2007-05-12');

  assert.equal(resolveDefaultAvatar('P'), '/assets/avatar_female.jpg');
  assert.equal(resolveDefaultAvatar('Perempuan'), '/assets/avatar_female.jpg');
  assert.equal(resolveDefaultAvatar('L'), '/assets/avatar_male.jpg');
  assert.equal(resolveDefaultAvatar(''), '/assets/avatar_male.jpg');

  const sampleList = [
    { id: 'STD-1', rfidUid: '111222333', name: 'Siti Aminah', gender: 'P' },
    { id: 'STD-2', rfidUid: '444555666', name: 'Budi Santoso', gender: 'L' },
  ];
  assert.equal(findCivitasByRef({ rfidUid: '111222333' }, sampleList)?.id, 'STD-1');
  assert.equal(findCivitasByRef({ studentId: 'STD-2' }, sampleList)?.gender, 'L');
  assert.equal(findCivitasByRef({ name: 'siti aminah' }, sampleList)?.gender, 'P');
});

test('Onboarding end-to-end API flow: quick register -> login -> complete-profile -> cleanup', async (t) => {
  const baseUrl = 'http://localhost:4321';
  try {
    const ping = await fetch(`${baseUrl}/login`, { signal: AbortSignal.timeout(2000) });
    if (!ping.ok) {
      t.skip('Local dev server not ready on localhost:4321');
      return;
    }
  } catch {
    t.skip('Local dev server not running on localhost:4321');
    return;
  }

  // 1. Unauthenticated complete-profile & POST /api/students (self-registration closed) -> 401
  const [unauthRes, unauthRegRes, daftarRes] = await Promise.all([
    fetch(`${baseUrl}/api/students/complete-profile`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gender: 'L' }),
    }),
    fetch(`${baseUrl}/api/students`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Hacker Mandiri', rfidUid: '999888777', role: 'siswa' }),
    }),
    fetch(`${baseUrl}/daftar`, { redirect: 'manual' }),
  ]);
  assert.equal(unauthRes.status, 401);
  assert.equal(unauthRegRes.status, 401);
  assert.ok([302, 404].includes(daftarRes.status));

  // 2. Non-admin (siswa) cannot call POST /api/students (403); Admin cannot call complete-profile (403)
  const siswaToken = createSessionToken({ id: 'STD-TEST-BLOCK', role: 'siswa', tag: '' });
  const siswaPostRes = await fetch(`${baseUrl}/api/students`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: `auth_token=${encodeURIComponent(siswaToken)}`,
    },
    body: JSON.stringify({ name: 'Bypass Siswa', rfidUid: '999888776', role: 'siswa' }),
  });
  assert.equal(siswaPostRes.status, 403);

  const adminToken = createSessionToken({ id: 'ADM-TEST-E2E', role: 'admin', tag: 'admin' });
  const adminHeaders = {
    'Content-Type': 'application/json',
    Cookie: `auth_token=${encodeURIComponent(adminToken)}`,
  };
  const adminOnbRes = await fetch(`${baseUrl}/api/students/complete-profile`, {
    method: 'POST',
    headers: adminHeaders,
    body: JSON.stringify({ gender: 'L' }),
  });
  assert.equal(adminOnbRes.status, 403);

  // 3. Admin creates quick-register student with Name + RFID only
  const uniqueSuffix = Date.now().toString().slice(-6);
  const testUid = `987${uniqueSuffix}`.slice(0, 10);
  const testName = `E2E Test Onboarding ${uniqueSuffix}`;
  const testNisn = `0099${uniqueSuffix}`.padEnd(10, '1');
  let createdStudentId = '';

  try {
    const regRes = await fetch(`${baseUrl}/api/students`, {
      method: 'POST',
      headers: adminHeaders,
      body: JSON.stringify({
        name: testName,
        rfidUid: testUid,
        role: 'siswa',
        category: 'akl',
        quickRegister: true,
      }),
    });
    const regJson = await regRes.json();
    assert.equal(regRes.status, 200);
    assert.equal(regJson.status, 'success');
    createdStudentId = regJson.data.id;
    assert.equal(regJson.data.category, 'akl');
    assert.equal(regJson.data.className, '');
    assert.equal(regJson.data.identifier, '');
    assert.equal(regJson.data.phone, '');
    assert.equal(regJson.data.address, '');

    // 4. Student logs in -> receives onboarding redirect + needsProfileCompletion: true
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: testName, rfidUid: testUid }),
    });
    const loginJson = await loginRes.json();
    assert.equal(loginRes.status, 200);
    assert.equal(loginJson.needsProfileCompletion, true);
    assert.ok(loginJson.redirectUrl.includes('onboarding=1'));

    const rawSetCookie = loginRes.headers.getSetCookie?.() || [loginRes.headers.get('set-cookie') || ''];
    const authCookie = rawSetCookie
      .map((c) => c.split(';')[0])
      .filter((c) => c.startsWith('auth_token='))
      .join('; ');
    assert.ok(authCookie.includes('auth_token='));

    const studentHeaders = {
      'Content-Type': 'application/json',
      Cookie: authCookie,
    };

    // 5. Incremental step-by-step completion + validation check + immutable lock
    const badPhoneRes = await fetch(`${baseUrl}/api/students/complete-profile`, {
      method: 'POST',
      headers: studentHeaders,
      body: JSON.stringify({ phone: '12345' }),
    });
    assert.equal(badPhoneRes.status, 400);

    const badDateRes = await fetch(`${baseUrl}/api/students/complete-profile`, {
      method: 'POST',
      headers: studentHeaders,
      body: JSON.stringify({ birthDate: '2008-02-31' }),
    });
    assert.equal(badDateRes.status, 400);

    const invalidDateTextRes = await fetch(`${baseUrl}/api/students/complete-profile`, {
      method: 'POST',
      headers: studentHeaders,
      body: JSON.stringify({ birthDate: 'tanggal acak' }),
    });
    assert.equal(invalidDateTextRes.status, 400);

    const mismatchMajorRes = await fetch(`${baseUrl}/api/students/complete-profile`, {
      method: 'POST',
      headers: studentHeaders,
      body: JSON.stringify({ category: 'rpl', className: 'X RPL' }),
    });
    assert.equal(mismatchMajorRes.status, 400);

    const step1 = await fetch(`${baseUrl}/api/students/complete-profile`, {
      method: 'POST',
      headers: studentHeaders,
      body: JSON.stringify({ category: 'akl', className: 'XI AKL', role: 'admin', rfidUid: '111111111' }),
    });
    const step1Json = await step1.json();
    assert.equal(step1.status, 200);
    assert.equal(step1Json.needsProfileCompletion, true);
    assert.equal(step1Json.civitas.role, 'siswa');
    assert.equal(step1Json.civitas.rfidUid, testUid);
    assert.equal(step1Json.civitas.category, 'akl');
    assert.equal(step1Json.civitas.className, 'XI AKL');

    const finalStep = await fetch(`${baseUrl}/api/students/complete-profile`, {
      method: 'POST',
      headers: studentHeaders,
      body: JSON.stringify({
        identifier: testNisn,
        phone: '081234567899',
        gender: 'L',
        birthDate: '2008-05-12',
        address: 'Kampung Uji Coba, Padang Ratu',
        email: '',
      }),
    });
    const finalJson = await finalStep.json();
    assert.equal(finalStep.status, 200);
    assert.equal(finalJson.needsProfileCompletion, false);
    assert.deepEqual(finalJson.missingFields, []);
    assert.equal(finalJson.civitas.birthDate, '12 Mei 2008');

    // 6. Second login should NOT require onboarding anymore
    const login2Res = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: testName, rfidUid: testUid }),
    });
    const login2Json = await login2Res.json();
    assert.equal(login2Res.status, 200);
    assert.equal(login2Json.needsProfileCompletion, false);
    assert.equal(login2Json.redirectUrl.includes('onboarding=1'), false);
  } finally {
    if (createdStudentId) {
      await fetch(`${baseUrl}/api/students?id=${encodeURIComponent(createdStudentId)}`, {
        method: 'DELETE',
        headers: adminHeaders,
      }).catch(() => {});
    }
  }
});
