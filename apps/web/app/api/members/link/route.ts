import { getCloudflareContext } from '@opennextjs/cloudflare';
import { z } from 'zod';

import { badRequest, forbidden, unauthorized } from '~/lib/api/responses';
import { auth } from '~/lib/auth/auth';
import { manageLink } from '~/lib/services/join';

export async function POST(request: Request) {
  const session = await auth();
  if (!session?.user?.id) return unauthorized();
  const input = z
    .object({
      org: z.string().min(1),
      action: z.enum(['read', 'create', 'pause', 'resume']),
    })
    .strict()
    .safeParse(await request.json().catch(() => null));
  if (!input.success) return badRequest('Invalid link action.');
  const result = await manageLink(
    getCloudflareContext().env.DB,
    session.user.id,
    input.data.org,
    input.data.action,
  );
  if (!result)
    return forbidden('Only organization admins can manage this link.');
  return Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
}
