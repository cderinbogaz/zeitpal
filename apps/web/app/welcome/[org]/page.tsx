import { redirect } from 'next/navigation';

import { getCloudflareContext } from '@opennextjs/cloudflare';
import { CalendarDays, MonitorCheck, Users } from 'lucide-react';

import { DesktopDownloads } from '~/components/desktop-downloads';
import { JoinShell } from '~/components/join-shell';
import { auth } from '~/lib/auth/auth';
import { memberContext, welcomePath } from '~/lib/services/join';

import { Finish } from './finish';

export const metadata = {
  title: 'Get started · ZeitPal',
  robots: { index: false, follow: false },
};
export default async function Welcome({
  params,
}: {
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
  return (
    <JoinShell step={3}>
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight break-words sm:text-3xl">
          Welcome to {member.name}
        </h1>
        <p className="text-muted-foreground text-sm break-words">
          You’ve joined with {session.user.email}. Use this account every time
          you sign in.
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
      {!!member.assigned && (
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
      {!member.assigned && !admin && (
        <p className="bg-muted/60 rounded-xl p-4 text-sm">
          You don’t need the desktop app right now.{' '}
          {activityOnly
            ? 'Ask your admin to assign tracking before you connect a computer.'
            : 'You can use ZeitPal in your browser.'}
        </p>
      )}
      {admin && activityOnly && (
        <p>
          In App activity, assign tracking to the people who need the desktop
          app.
        </p>
      )}
      <Finish org={org} activityOnly={activityOnly} />
    </JoinShell>
  );
}
