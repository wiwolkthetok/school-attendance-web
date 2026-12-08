export const prerender = false;
import type { APIRoute } from 'astro';
import { getVerifiedSession, jsonAuthError } from '../../../utils/authSession';

interface NationalHolidayItem {
  date: string;
  label: string;
  category: 'nasional' | 'cuti_bersama';
}

function isCutiBersamaText(label: string): boolean {
  return label.toLowerCase().includes('cuti bersama');
}

function formatIcsDate(raw: string): string {
  const m = raw.trim().match(/^(\d{4})(\d{2})(\d{2})/);
  if (!m) return '';
  return `${m[1]}-${m[2]}-${m[3]}`;
}

function unescapeIcsText(text: string): string {
  return text
    .replace(/\\n/g, ' ')
    .replace(/\\,/g, ',')
    .replace(/\\;/g, ';')
    .replace(/\\\\/g, '\\')
    .trim();
}

async function fetchFromGoogleCalendar(year: number): Promise<NationalHolidayItem[]> {
  const url = 'https://calendar.google.com/calendar/ical/id.indonesian%23holiday%40group.v.calendar.google.com/public/basic.ics';
  const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`Google Calendar ICS HTTP ${res.status}`);
  const rawIcs = await res.text();

  // Unfold ICS wrapped lines (CRLF + space/tab)
  const unfolded = rawIcs.replace(/\r?\n[ \t]/g, '');
  const blocks = unfolded.split('BEGIN:VEVENT');
  const yearPrefix = `${year}-`;
  const seen = new Set<string>();
  const items: NationalHolidayItem[] = [];

  for (let i = 1; i < blocks.length; i++) {
    const block = blocks[i].split('END:VEVENT')[0] || '';
    const dtStartMatch = block.match(/DTSTART[^:]*:([^\r\n]+)/);
    const summaryMatch = block.match(/SUMMARY[^:]*:([^\r\n]+)/);
    const descMatch = block.match(/DESCRIPTION[^:]*:([^\r\n]+)/);

    if (!dtStartMatch || !summaryMatch) continue;
    const date = formatIcsDate(dtStartMatch[1]);
    if (!date.startsWith(yearPrefix)) continue;

    const label = unescapeIcsText(summaryMatch[1]);
    const desc = descMatch ? unescapeIcsText(descMatch[1]).toLowerCase() : '';
    const isCuti = isCutiBersamaText(label);

    // Lewati perayaan non-libur (misal: Malam Tahun Baru, Hari Ibu) kecuali Cuti Bersama
    if (desc.includes('perayaan') && !isCuti) continue;
    if (!label) continue;

    const key = `${date}|${label.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);

    items.push({
      date,
      label,
      category: isCuti ? 'cuti_bersama' : 'nasional',
    });
  }

  return items;
}

async function fetchFromNagerDate(year: number): Promise<NationalHolidayItem[]> {
  const res = await fetch(`https://date.nager.at/api/v3/PublicHolidays/${year}/ID`, {
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Nager.Date HTTP ${res.status}`);
  const data = await res.json();
  if (!Array.isArray(data)) throw new Error('Invalid Nager.Date payload');

  return data
    .map((item: any) => {
      const date = String(item.date || '').trim();
      const label = String(item.localName || item.name || '').trim();
      return {
        date,
        label,
        category: (isCutiBersamaText(label) ? 'cuti_bersama' : 'nasional') as 'nasional' | 'cuti_bersama',
      };
    })
    .filter((i) => i.date.startsWith(String(year)) && i.label.length > 0);
}

export const GET: APIRoute = async ({ request, cookies, url }) => {
  const session = getVerifiedSession(request, cookies);
  if (!session) {
    return jsonAuthError('Sesi login diperlukan untuk mengakses kalender libur nasional.', 401);
  }
  if (!session.isAdmin) {
    return jsonAuthError('Akses Ditolak: Hanya Admin/Kepsek/Waka yang berhak memuat kalender libur nasional.', 403);
  }

  const rawYear = Number(url.searchParams.get('year'));
  const currentYear = new Date().getFullYear();
  const year = Number.isFinite(rawYear) && rawYear >= 2020 && rawYear <= 2035 ? rawYear : currentYear;

  try {
    let items: NationalHolidayItem[] = [];
    let source = 'google-calendar';
    try {
      items = await fetchFromGoogleCalendar(year);
      if (items.length === 0) {
        throw new Error('Google Calendar returned 0 items for year ' + year);
      }
    } catch {
      source = 'nager-date';
      items = await fetchFromNagerDate(year);
    }

    items.sort((a, b) => a.date.localeCompare(b.date));
    return new Response(JSON.stringify({ year, source, holidays: items }), {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  } catch (err) {
    console.error('[GET /api/holidays/national error]:', err);
    return new Response(
      JSON.stringify({
        error: 'Gagal mengambil data libur nasional dari kalender Indonesia. Periksa koneksi internet atau input manual.',
      }),
      { status: 502, headers: { 'Content-Type': 'application/json' } }
    );
  }
};
