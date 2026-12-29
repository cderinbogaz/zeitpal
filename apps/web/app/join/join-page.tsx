import { redirect } from 'next/navigation';

import { getCloudflareContext } from '@opennextjs/cloudflare';
import { Building2 } from 'lucide-react';

import { JoinShell } from '~/components/join-shell';
import { auth } from '~/lib/auth/auth';
import {
  type Kind,
  destination,
  inactiveMessage,
  invitation,
  memberContext,
  otherMessage,
  otherWorkspace,
  welcomePath,
} from '~/lib/services/join';

import { SignInForm } from '../auth/sign-in/_components/sign-in-form';
import { JoinActions } from './actions';

export async function JoinPage({ kind, token }: { kind: Kind; token: string }) {
  const db = getCloudflareContext().env.DB;
  const [link, session] = await Promise.all([
    invitation(db, kind, token),
    auth(),
  ]);
  const user = session?.user;
  const member =
    link && user?.id ? await memberContext(db, user.id, link.org) : null;
  if (member?.status === 'active' && link)
    redirect(
      member.pending
        ? welcomePath(link.org)
        : destination(link.org, member.mode),
    );
  if (!link || (kind === 'invite' && (!link.enabled || link.accepted)))
    return (
      <JoinShell>
        <h1 className="text-2xl font-semibold">
          This invitation is unavailable
        </h1>
        <p>
          It may have expired or already been used. Ask your admin for the
          organization link.
        </p>
        <a className="block font-medium underline" href="/home">
          Already a member? Open ZeitPal
        </a>
      </JoinShell>
    );
  const path = '/' + kind + '/' + encodeURIComponent(token);
  const paused = !link.enabled;
  const problem = member
    ? inactiveMessage
    : paused
      ? 'New joins are paused. If you already belong to this team, switch to your work account. Otherwise contact your admin.'
      : link.email && link.email.toLowerCase() !== user?.email?.toLowerCase()
        ? 'This invitation is for another email address. Switch to the account that received the invitation.'
        : user?.id && (await otherWorkspace(db, user.id, link.org))
          ? otherMessage
          : '';
  const signedIn = !!user?.id && !!user.email;
  return (
    <JoinShell step={signedIn ? 2 : 1}>
      <div className="space-y-2">
        <div className="flex items-center gap-2 text-sm font-medium text-violet-700 dark:text-violet-300">
          <Building2 className="size-4" />{' '}
          {kind === 'invite' ? 'Personal invitation' : 'Organization link'}
        </div>
        <h1 className="text-2xl font-semibold tracking-tight break-words sm:text-3xl">
          {paused ? 'Sign in to' : 'Join'} {link.name}
        </h1>
        {!signedIn && (
          <p className="text-muted-foreground text-sm leading-relaxed">
            {paused
              ? 'New joins are paused. Existing members can still sign in.'
              : kind === 'invite'
                ? 'Use the work email that received this invitation.'
                : 'Choose the work email you use at this organization.'}{' '}
            {!paused &&
              'New to ZeitPal? Signing in creates your account. You’ll return here to confirm your organization.'}
          </p>
        )}
      </div>
      {!signedIn ? (
        <SignInForm returnTo={path} />
      ) : (
        <>
          <div className="bg-muted/60 space-y-1 rounded-xl p-4 text-sm">
            <p className="text-muted-foreground">Signed in as</p>
            <p className="font-semibold break-all">{user.email}</p>
          </div>
          {problem ? (
            <p role="alert" className="text-sm leading-relaxed">
              {problem}
            </p>
          ) : (
            <p className="text-sm leading-relaxed">
              Check that this is your work email. After you join, we’ll show you
              how to get started with your team.
              {link.role &&
                ['admin', 'manager', 'hr'].includes(link.role) &&
                ' Your assigned role is ' + link.role + '.'}
            </p>
          )}
          <JoinActions canJoin={!problem} path={path} />
        </>
      )}
    </JoinShell>
  );
}
