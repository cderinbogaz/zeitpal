import { redirect } from 'next/navigation';

import { getCloudflareContext } from '@opennextjs/cloudflare';

import { auth } from '~/lib/auth/auth';

import { type Assignment, Connect } from './connect';

export const metadata = {
  title: 'ZeitPal desktop sign-in',
  referrer: 'no-referrer' as const,
};
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    port?: string;
    challenge?: string;
    platform?: string;
  }>;
}) {
  const { port, challenge, platform } = await searchParams;
  if (
    !port ||
    !/^\d{4,5}$/.test(port) ||
    Number(port) < 1024 ||
    Number(port) > 65535 ||
    !challenge ||
    !/^[a-f0-9]{64}$/.test(challenge) ||
    !['macos', 'windows'].includes(platform || '')
  )
    return <main className="p-10">Open the ZeitPal app to sign in.</main>;
  const session = await auth();
  if (!session?.user?.id || !session.user.email) {
    const url =
      '/desktop/connect?' +
      new URLSearchParams({ port, challenge, platform: platform! });
    redirect('/auth/sign-in?callbackUrl=' + encodeURIComponent(url));
  }
  const options = await getCloudflareContext()
    .env.DB.prepare(
      `SELECT o.id org,o.name,NULL token FROM organizations o JOIN activity_settings s ON s.org=o.id AND s.enabled=1 JOIN organization_members m ON m.organization_id=o.id AND m.status='active' JOIN activity_members a ON a.member=m.id WHERE m.user_id=?
 UNION ALL SELECT o.id,o.name,i.token FROM activity_invitations a JOIN organization_invites i ON i.id=a.invite JOIN organizations o ON o.id=i.organization_id JOIN activity_settings s ON s.org=o.id AND s.enabled=1 WHERE lower(i.email)=lower(?) AND i.accepted_at IS NULL AND datetime(i.expires_at)>datetime('now')`,
    )
    .bind(session.user.id, session.user.email)
    .all();
  return (
    <Connect
      port={Number(port)}
      platform={platform!}
      challenge={challenge}
      email={session.user.email}
      options={options.results as Assignment[]}
    />
  );
}
