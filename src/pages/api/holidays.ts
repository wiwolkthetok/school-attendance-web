export const prerender = false;
import type { APIRoute } from 'astro';
import { getVerifiedSession } from '../../utils/authSession';
import {
  deleteHoliday,
  getHolidays,
  saveHoliday,
  saveHolidaysBatch,
  updateHoliday,
  type HolidayCategory,
} from '../../utils/holidayStorage';
import { attendanceEmitter } from '../../utils/attendanceEvents';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function emitHolidaysUpdated(extra: Record<string, unknown>) {
  attendanceEmitter.emit('attendance', {
    type: 'holidays_updated',
    ...extra,
    timestamp: Date.now(),
  });
}

function jsonRes(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  });
}

export const GET: APIRoute = async ({ url }) => {
  try {
    const onlyActive = url.searchParams.get('active') === '1';
    const holidays = await getHolidays(onlyActive);
    return jsonRes({ holidays });
  } catch (err) {
    console.error('[GET /api/holidays error]:', err);
    return jsonRes({ error: 'Gagal memuat daftar hari libur' }, 500);
  }
};

export const POST: APIRoute = async ({ request, cookies }) => {
  try {
    const session = getVerifiedSession(request, cookies);
    if (!session?.isAdmin) {
      return jsonRes({ error: 'Akses ditolak: Hanya Admin/Kepsek/Waka yang berhak mengelola hari libur.' }, 403);
    }
    const body = await request.json();

    // Batch import dari pratinjau libur nasional
    if (Array.isArray(body.holidays)) {
      const validItems = body.holidays
        .map((h: any) => ({
          startDate: String(h.startDate || '').trim(),
          endDate: String(h.endDate || h.startDate || '').trim(),
          label: String(h.label || '').trim(),
          category: (h.category as HolidayCategory) || 'nasional',
          isActive: h.isActive !== undefined ? Boolean(h.isActive) : true,
        }))
        .filter((h: any) => DATE_RE.test(h.startDate) && DATE_RE.test(h.endDate) && h.label.length > 0);

      if (validItems.length === 0) {
        return jsonRes({ error: 'Tidak ada data hari libur valid yang dipilih' }, 400);
      }

      const saved = await saveHolidaysBatch(validItems);
      emitHolidaysUpdated({ count: saved.length });
      return jsonRes({ success: true, holidays: saved, count: saved.length });
    }

    const startDate = String(body.startDate || '').trim();
    const endDate = String(body.endDate || startDate).trim();
    const label = String(body.label || '').trim();

    if (!DATE_RE.test(startDate) || !DATE_RE.test(endDate)) {
      return jsonRes({ error: 'Format tanggal tidak valid (YYYY-MM-DD)' }, 400);
    }
    if (endDate < startDate) {
      return jsonRes({ error: 'Tanggal selesai tidak boleh lebih awal dari tanggal mulai' }, 400);
    }
    if (!label) {
      return jsonRes({ error: 'Keterangan libur wajib diisi' }, 400);
    }

    const holiday = await saveHoliday({
      id: body.id ? String(body.id) : undefined,
      startDate,
      endDate,
      label,
      category: body.category as HolidayCategory,
      isActive: body.isActive !== undefined ? Boolean(body.isActive) : true,
    });

    emitHolidaysUpdated({ holiday });
    return jsonRes({ success: true, holiday });
  } catch (err) {
    console.error('[POST /api/holidays error]:', err);
    return jsonRes({ error: 'Gagal menyimpan hari libur' }, 500);
  }
};

export const PATCH: APIRoute = async ({ request, cookies }) => {
  try {
    const session = getVerifiedSession(request, cookies);
    if (!session?.isAdmin) {
      return jsonRes({ error: 'Akses ditolak: Hanya Admin/Kepsek/Waka yang berhak mengubah hari libur.' }, 403);
    }
    const body = await request.json();
    const id = String(body.id || '').trim();
    if (!id) {
      return jsonRes({ error: 'Parameter id wajib diisi' }, 400);
    }

    const updates: {
      startDate?: string;
      endDate?: string;
      label?: string;
      category?: HolidayCategory;
      isActive?: boolean;
    } = {};

    if (body.startDate !== undefined) {
      const s = String(body.startDate).trim();
      if (!DATE_RE.test(s)) return jsonRes({ error: 'Format tanggal mulai tidak valid' }, 400);
      updates.startDate = s;
    }
    if (body.endDate !== undefined) {
      const e = String(body.endDate).trim();
      if (!DATE_RE.test(e)) return jsonRes({ error: 'Format tanggal selesai tidak valid' }, 400);
      updates.endDate = e;
    }
    if (body.label !== undefined) {
      const lbl = String(body.label).trim();
      if (!lbl) return jsonRes({ error: 'Keterangan libur wajib diisi' }, 400);
      updates.label = lbl;
    }
    if (body.category !== undefined) {
      updates.category = body.category as HolidayCategory;
    }
    if (body.isActive !== undefined) {
      updates.isActive = Boolean(body.isActive);
    }

    if (updates.startDate && updates.endDate && updates.endDate < updates.startDate) {
      return jsonRes({ error: 'Tanggal selesai tidak boleh lebih awal dari tanggal mulai' }, 400);
    }

    const updated = await updateHoliday(id, updates);
    if (!updated) {
      return jsonRes({ error: 'Data hari libur tidak ditemukan' }, 404);
    }

    emitHolidaysUpdated({ holiday: updated });
    return jsonRes({ success: true, holiday: updated });
  } catch (err) {
    console.error('[PATCH /api/holidays error]:', err);
    return jsonRes({ error: 'Gagal memperbarui hari libur' }, 500);
  }
};

export const DELETE: APIRoute = async ({ url, request, cookies }) => {
  try {
    const session = getVerifiedSession(request, cookies);
    if (!session?.isAdmin) {
      return jsonRes({ error: 'Akses ditolak: Hanya Admin/Kepsek/Waka yang berhak menghapus hari libur.' }, 403);
    }
    const id = url.searchParams.get('id')?.trim();
    if (!id) {
      return jsonRes({ error: 'Parameter id wajib diisi' }, 400);
    }

    const deleted = await deleteHoliday(id);
    if (!deleted) {
      return jsonRes({ error: 'Data hari libur tidak ditemukan' }, 404);
    }

    emitHolidaysUpdated({ deletedId: id });
    return jsonRes({ success: true, deletedId: id });
  } catch (err) {
    console.error('[DELETE /api/holidays error]:', err);
    return jsonRes({ error: 'Gagal menghapus hari libur' }, 500);
  }
};
