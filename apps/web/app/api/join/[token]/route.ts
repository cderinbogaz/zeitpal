import { accept } from '~/lib/server/accept-invitation';

export function POST(
  _req: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  return accept('join', params);
}
