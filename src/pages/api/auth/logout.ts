import type { APIRoute } from 'astro';
import { clearAuthTokenCookieHeader } from '../../../utils/authSession';

export const ALL: APIRoute = async ({ cookies }) => {
  cookies.delete('auth_token', { path: '/' });
  cookies.delete('auth_session', { path: '/' });
  cookies.delete('auth_tag', { path: '/' });
  const headers = new Headers([
    ['Content-Type', 'application/json'],
    ['Set-Cookie', clearAuthTokenCookieHeader()],
    ['Set-Cookie', 'auth_session=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax'],
    ['Set-Cookie', 'auth_tag=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax'],
  ]);
  return new Response(JSON.stringify({ success: true, message: 'Logged out' }), {
    status: 200,
    headers,
  });
};
