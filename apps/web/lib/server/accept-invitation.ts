import { getCloudflareContext } from '@opennextjs/cloudflare';

import { badRequest, success, unauthorized } from '~/lib/api/responses';
import { auth } from '~/lib/auth/auth';
import { joinCookie } from '~/lib/invitation-path';
import { type Kind, acceptInvitation } from '~/lib/services/join';

export async function accept(kind: Kind, params: Promise<{ token: string }>) {
  const session = await auth();
  if (!session?.user?.id || !session.user.email)
    return unauthorized('Sign in with your work email to join.');
  const result = await acceptInvitation(
    getCloudflareContext().env.DB,
    kind,
    (await params).token,
    { id: session.user.id, email: session.user.email },
  );
  if (result.error) return badRequest(result.error);
  const response = success(result);
  response.cookies.delete(joinCookie);
  return response;
}
