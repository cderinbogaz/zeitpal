import { redirect } from 'next/navigation';

import { getCloudflareContext } from '@opennextjs/cloudflare';
import { CalendarDays, MonitorCheck, Users } from 'lucide-react';

import { DesktopDownloads } from '~/components/desktop-downloads';
import { JoinShell } from '~/components/join-shell';
import { auth } from '~/lib/auth/auth';
import { memberContext, welcomePath } from '~/lib/services/join';

import { Choose } from './choose';
import { Finish } from './finish';

export const metadata = {
  title: 'Get started · ZeitPal',
  robots: { index: false, follow: false },
};
export default async function Welcome({
  params,
  searchParams,
}: {
  searchParams: Promise<{ choose?: string }>;
  params: Promise<{ org: string }>;
}) {
  const { org } = await params;
  const session = await auth();
  if (!session?.user?.id)
    redirect(
      '/auth/sign-in?callbackUrl=' + encodeURIComponent(welcomePath(org)),
    );
  const member = await memberContext(
    getCloudflareContext().env.DB,
    session.user.id,
    org,
  );
  if (!member || member.status !== 'active') redirect('/home');
  const admin = member.role === 'admin';
  const activityOnly = member.mode === 'activity';
  const showWork = member.mode !== 'leave';
  const change = welcomePath(org) + '?choose=1';
  if (!member.preference || (await searchParams).choose === '1') {
    return (
      <JoinShell step={3}>
        <p className="text-sm font-medium break-words text-violet-700 dark:text-violet-300">
          {member.pending ? 'Welcome to ' : ''}
          {member.name}
        </p>
        <Choose
          org={org}
          selected={member.preference}
          workspace={member.workspace}
          admin={admin}
          assigned={!!member.assigned}
        />
      </JoinShell>
    );
  }
  return (
    <JoinShell step={3}>
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight break-words sm:text-3xl">
          {member.pending ? 'Welcome to ' + member.name : 'Your tracking guide'}
        </h1>
        <p className="text-muted-foreground text-sm break-words">
          Use {session.user.email} every time you sign in to {member.name}.
        </p>
      </div>
      {admin && (
        <section className="space-y-2 text-sm">
          <h2 className="flex items-center gap-2 font-semibold">
            <Users className="size-5" />
            Manage your team
          </h2>
          <p>
            Open Admin → Members to invite people, copy your organization link
            and manage roles.
          </p>
        </section>
      )}
      {!activityOnly && (
        <section className="space-y-2 text-sm">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <CalendarDays className="size-5 text-violet-600" />
            Plan your time off
          </h2>
          <p>
            Check your leave balance on the dashboard. Open{' '}
            <strong>View Calendar</strong> to see holidays and who’s away.
          </p>
          <p>
            To request leave, select <strong>New Leave Request</strong>, choose
            your dates and leave type, then submit. Check{' '}
            <strong>View History</strong> for the decision.
          </p>
        </section>
      )}
      {showWork && !!member.assigned && (
        <section className="space-y-3 border-t pt-4 text-sm">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <MonitorCheck className="size-5 text-violet-600" />
            {member.connected
              ? 'Your desktop is connected'
              : 'Connect your work computer'}
          </h2>
          {!member.connected && (
            <>
              <DesktopDownloads />
              <ol className="list-decimal space-y-2 pl-5">
                <li>
                  On your work computer, open the Windows installer or unzip the
                  Mac download and move ZeitPal to Applications.
                </li>
                <li>
                  Open ZeitPal and select{' '}
                  <strong>Sign in &amp; start tracking</strong>. Choose this
                  work account in the browser and confirm your organization.
                </li>
              </ol>
            </>
          )}
          <p>
            Recording starts when you connect. Use the clock in the Windows
            system tray or Mac menu bar to pause, resume or stop.{' '}
            <strong>Hide window</strong> keeps the timer running.
          </p>
          <p className="text-muted-foreground">
            Admins see app names, time and idle periods.{' '}
            {member.files
              ? 'Design filename tracking is enabled. On Mac, enable ZeitPal in Privacy & Security → Accessibility to share design filenames.'
              : 'If project tracking is enabled later, admins can also see active design filenames.'}{' '}
            Your personal report shows total tracked time.
          </p>
        </section>
      )}
      {!showWork && (
        <p className="bg-muted/60 rounded-xl p-4 text-sm">
          Use ZeitPal in your browser for holidays and leave.{' '}
          {!!member.assigned &&
            'Your desktop tracking assignment is unchanged.'}
        </p>
      )}
      {showWork && !member.assigned && !admin && (
        <section className="bg-muted/60 space-y-2 rounded-xl p-4 text-sm">
          <h2 className="text-lg font-semibold">Set up work time tracking</h2>
          <p>
            Ask your admin to assign tracking to{' '}
            <strong className="break-all">{session.user.email}</strong> in App
            activity. You’ll get an installation email with the Windows and Mac
            downloads.
          </p>
          <p>
            Once assigned, open the app on your work computer and sign in with
            this account. Recording starts when you connect. Use the tray or
            menu bar clock to pause or stop.
          </p>
        </section>
      )}
      {admin && showWork && (
        <p className="text-sm">
          In App activity, assign tracking to the people who need the desktop
          app.
        </p>
      )}
      <a
        href={change}
        className="block text-sm font-medium underline underline-offset-4"
      >
        Change my choices
      </a>
      <Finish org={org} activityOnly={activityOnly} />
    </JoinShell>
  );
}
