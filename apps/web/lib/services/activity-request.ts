import { getCloudflareContext } from '@opennextjs/cloudflare';
import { ZodError } from 'zod';

import { auth } from '~/lib/auth/auth';

import { Problem, service } from './activity';
import { enrollment } from './enrollment';

export async function activityRequest(request: Request, action?: string) {
  try {
    const api = service(getCloudflareContext().env.DB);
    const text = await request.text();
    if (text.length > 24000) throw new Problem(413, 'Batch too large');
    const body = JSON.parse(text || '{}');
    if (action) {
      if (request.headers.has('cookie') || request.headers.has('origin'))
        throw new Problem(403, 'Native client required');
      return Response.json(
        await api.desktop(
          action,
          body,
          request.headers.get('authorization')?.match(/^Bearer (.+)$/)?.[1] ??
            '',
          request.headers.get('cf-connecting-ip') ?? 'local',
        ),
        { headers: { 'Cache-Control': 'no-store' } },
      );
    }
    const session = await auth();
    if (!session?.user?.id) throw new Problem(401, 'Sign in first');
    if (body?.action === 'assign' || body?.action === 'cancelInvite')
      return Response.json(
        await enrollment(getCloudflareContext().env, session.user.id, body),
      );
    return Response.json(await api.web(session.user.id, body));
  } catch (e) {
    if (e instanceof Problem)
      return Response.json({ error: e.message }, { status: e.status });
    if (e instanceof SyntaxError || e instanceof ZodError)
      return Response.json({ error: 'Invalid request' }, { status: 400 });
    throw e;
  }
}
