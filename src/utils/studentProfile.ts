export type StudentOnboardingField =
  | 'className'
  | 'identifier'
  | 'phone'
  | 'gender'
  | 'birthDate'
  | 'address'
  | 'email';

export const STUDENT_CLASS_OPTIONS: Record<'rpl' | 'akl', readonly string[]> = {
  rpl: ['X RPL', 'XI RPL', 'XII RPL'],
  akl: ['X AKL', 'XI AKL', 'XII AKL'],
};

const INDO_MONTHS = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export function validateWhatsAppNumber(raw: string): {
  valid: boolean;
  cleaned: string;
  message: string;
} {
  const cleaned = String(raw || '').trim().replace(/[\s\-\.]/g, '');
  if (!cleaned) {
    return { valid: false, cleaned, message: 'Nomor WhatsApp wajib diisi.' };
  }
  if (!/^\+?[0-9]+$/.test(cleaned)) {
    return { valid: false, cleaned, message: 'Nomor WhatsApp hanya boleh berisi angka.' };
  }
  if (cleaned.startsWith('08')) {
    if (cleaned.length < 10) {
      return {
        valid: false,
        cleaned,
        message: `Nomor WhatsApp kurang (${cleaned.length} digit). Wajib minimal 10 digit (contoh: 0812345678).`,
      };
    }
    if (cleaned.length > 13) {
      return {
        valid: false,
        cleaned,
        message: `Nomor WhatsApp berlebih (${cleaned.length} digit). Maksimal 13 digit (contoh: 082177889900).`,
      };
    }
    return { valid: true, cleaned, message: `Nomor WhatsApp valid (${cleaned.length} digit).` };
  }
  if (cleaned.startsWith('628')) {
    if (cleaned.length < 11) {
      return {
        valid: false,
        cleaned,
        message: `Nomor WhatsApp format 628 kurang (${cleaned.length} digit). Minimal 11 digit.`,
      };
    }
    if (cleaned.length > 14) {
      return {
        valid: false,
        cleaned,
        message: `Nomor WhatsApp format 628 berlebih (${cleaned.length} digit). Maksimal 14 digit.`,
      };
    }
    return { valid: true, cleaned, message: `Nomor WhatsApp valid (${cleaned.length} digit).` };
  }
  if (cleaned.startsWith('+628')) {
    if (cleaned.length < 12) {
      return {
        valid: false,
        cleaned,
        message: `Nomor WhatsApp format +628 kurang (${cleaned.length - 1} digit). Minimal 11 digit.`,
      };
    }
    if (cleaned.length > 15) {
      return {
        valid: false,
        cleaned,
        message: `Nomor WhatsApp format +628 berlebih (${cleaned.length - 1} digit). Maksimal 14 digit.`,
      };
    }
    return { valid: true, cleaned, message: `Nomor WhatsApp valid (${cleaned.length - 1} digit).` };
  }
  return {
    valid: false,
    cleaned,
    message: 'Nomor WhatsApp harus diawali 08 atau 628 (contoh: 082177889900).',
  };
}

export function isAlumniStudent(student: { className?: string; category?: string } | null | undefined): boolean {
  if (!student) return false;
  const cat = String(student.category || '').toLowerCase();
  const cls = String(student.className || '').toLowerCase();
  return cat === 'alumni' || cls.includes('alumni') || cls.includes('lulus');
}

function isBlankFieldValue(raw: unknown): boolean {
  const val = String(raw || '').trim();
  const lower = val.toLowerCase();
  return !val || val === '-' || lower === 'belum diisi' || lower === 'belum lengkap' || lower === 'belum pilih kelas';
}

export function getMissingStudentFields(student: any): StudentOnboardingField[] {
  if (!student || student.role !== 'siswa' || isAlumniStudent(student)) return [];

  const missing: StudentOnboardingField[] = [];
  const clsLower = String(student.className || '').trim().toLowerCase();
  if (isBlankFieldValue(student.className) || clsLower === 'siswa baru') {
    missing.push('className');
  }

  const ident = String(student.identifier || '').trim();
  if (isBlankFieldValue(ident) || ident === '0000000000' || ident === '0') {
    missing.push('identifier');
  }

  if (isBlankFieldValue(student.phone)) {
    missing.push('phone');
  }

  const gender = String(student.gender || '').trim().toUpperCase();
  if (gender !== 'L' && gender !== 'P') {
    missing.push('gender');
  }

  if (isBlankFieldValue(student.birthDate)) {
    missing.push('birthDate');
  }

  if (isBlankFieldValue(student.address)) {
    missing.push('address');
  }

  return missing;
}

export function getStudentProfileCompletionStatus(student: any): {
  needsCompletion: boolean;
  missingMandatory: StudentOnboardingField[];
  missingFields: StudentOnboardingField[];
} {
  const missingMandatory = getMissingStudentFields(student);
  const needsCompletion = missingMandatory.length > 0;
  const email = String(student?.email || '').trim();
  const missingFields: StudentOnboardingField[] =
    needsCompletion && !email ? [...missingMandatory, 'email'] : [...missingMandatory];
  return { needsCompletion, missingMandatory, missingFields };
}

export function needsStudentProfileCompletion(student: any): boolean {
  return getMissingStudentFields(student).length > 0;
}

export function formatBirthDateIndo(raw: string): string {
  const val = String(raw || '').trim();
  if (!val) return '';
  const m = val.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return val;
  const year = m[1];
  const monthIdx = parseInt(m[2], 10) - 1;
  const day = parseInt(m[3], 10);
  const monthName = INDO_MONTHS[monthIdx];
  if (!monthName || Number.isNaN(day)) return val;
  return `${day} ${monthName} ${year}`;
}

export function parseBirthDateToIso(raw: string): string {
  const val = String(raw || '').trim();
  if (!val) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(val)) return val;
  const parts = val.split(/\s+/);
  if (parts.length !== 3) return '';
  const day = parseInt(parts[0], 10);
  const monthIdx = INDO_MONTHS.findIndex((m) => m.toLowerCase() === parts[1].toLowerCase());
  const year = parseInt(parts[2], 10);
  if (Number.isNaN(day) || monthIdx < 0 || Number.isNaN(year)) return '';
  return `${String(year).padStart(4, '0')}-${String(monthIdx + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Resolves the built-in male/female portrait path based on civitas gender.
 */
export function resolveDefaultAvatar(gender?: string | null): string {
  const norm = String(gender || '').trim().toLowerCase();
  return norm === 'p' || norm === 'perempuan'
    ? '/assets/avatar_female.jpg'
    : '/assets/avatar_male.jpg';
}

/**
 * Matches a log or permission entry against loaded civitas records by RFID, ID, or name.
 */
export function findCivitasByRef(
  ref: { id?: string; studentId?: string; rfidUid?: string; name?: string } | null | undefined,
  civitasList: any[],
): any {
  if (!ref || !Array.isArray(civitasList) || civitasList.length === 0) return null;
  const uid = String(ref.rfidUid || '').trim().toUpperCase();
  const id = String(ref.studentId || ref.id || '').trim();
  const name = String(ref.name || '').trim().toLowerCase();
  return (
    civitasList.find((c: any) => {
      if (uid && String(c?.rfidUid || '').trim().toUpperCase() === uid) return true;
      if (id && String(c?.id || '').trim() === id) return true;
      return Boolean(name && String(c?.name || '').trim().toLowerCase() === name);
    }) || null
  );
}

/**
 * Renders a crisp default avatar image element for lists, history tables, and cards.
 */
export function renderDefaultAvatarHtml(
  name?: string | null,
  gender?: string | null,
  sizeClass = 'w-8 h-8 rounded-lg',
): string {
  const rawName = String(name || 'Civitas').trim();
  const safeAlt = rawName
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
  const src = resolveDefaultAvatar(gender);
  return `<img src="${src}" alt="Foto ${safeAlt}" loading="lazy" decoding="async" class="${sizeClass} object-cover border border-slate-200/80 shrink-0 bg-slate-100" />`;
}
