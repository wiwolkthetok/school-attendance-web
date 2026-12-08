export const prerender = false;
import type { APIRoute } from 'astro';
import { getCronStatus, runCronNow, initCronWorker } from '../../../utils/cronWorker';
import { isAuthorizedAdminOrCron, jsonAuthError } from '../../../utils/authSession';

export const GET: APIRoute = async ({ request, cookies }) => {
  if (!isAuthorizedAdminOrCron(request, cookies)) {
    return jsonAuthError('Akses Ditolak: Hanya Administrator atau Cron resmi yang berhak melihat status scheduler.', 403);
  }
  initCronWorker();
  const status = await getCronStatus();
  return new Response(JSON.stringify(status), {
    headers: { 'Content-Type': 'application/json' },
  });
};

export const POST: APIRoute = async ({ request, cookies }) => {
  try {
    if (!isAuthorizedAdminOrCron(request, cookies)) {
      return new Response(
        JSON.stringify({ status: 'error', message: 'Akses Ditolak: Hanya Administrator atau Cron resmi yang berhak menjalankan scheduler manual.' }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      );
    }
    const body = await request.json().catch(() => ({}));
    const result = await runCronNow(body.date);
    return new Response(JSON.stringify({ status: 'success', data: result, cron: await getCronStatus() }), {
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ status: 'error', message: err.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
};
