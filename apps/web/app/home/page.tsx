import { redirect } from 'next/navigation';

import { getCloudflareContext } from '@opennextjs/cloudflare';

import { PageBody, PageHeader } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';

import { requireOnboardingComplete } from '~/lib/server/check-onboarding';

import { LeaveBalanceOverview } from './_components/leave-balance-overview';
import { QuickActions } from './_components/quick-actions';
import { RecentRequests } from './_components/recent-requests';
import { TeamAbsences } from './_components/team-absences';

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ welcome?: string }>;
}) {
  const first = (await searchParams).welcome === '1';
  // Ensure user has completed onboarding (has an organization)
  // This will redirect to /onboarding if not
  const { organizationId, role } = await requireOnboardingComplete();
  const prefs = await getCloudflareContext()
    .env.DB.prepare('SELECT mode FROM workspace_preferences WHERE org=?')
    .bind(organizationId)
    .first();
  if (prefs?.mode === 'activity') redirect('/home/activity');

  return (
    <>
      <PageHeader
        title={<Trans i18nKey="leave:dashboard.title" />}
        description={<Trans i18nKey="leave:dashboard.description" />}
      >
        <QuickActions variant="header" />
      </PageHeader>

      <PageBody>
        <div className="grid gap-6">
          {first && role === 'admin' && (
            <section className="space-y-3 rounded-2xl bg-teal-500/10 p-5">
              <h2 className="text-lg font-semibold">
                Your leave calendar is ready
              </h2>
              <p>
                Review regional holidays and leave rules, then invite employees
                to request time off.
              </p>
              <div className="flex flex-wrap gap-4 text-sm font-medium underline">
                <a href="/home/admin/holidays">Check holidays</a>
                <a href="/home/admin/policies">Set leave rules</a>
                <a href="/home/admin/members">Invite employees</a>
              </div>
            </section>
          )}
          {prefs?.mode === 'both' && (
            <a
              className="hover:bg-muted rounded-xl border p-4 font-medium"
              href="/home/activity"
            >
              Download ZeitPal, connect your computer or see app reports →
            </a>
          )}
          {/* Leave Balance Cards */}
          <section>
            <h2 className="mb-4 text-lg font-semibold">
              <Trans i18nKey="leave:dashboard.yourBalance" />
            </h2>
            <LeaveBalanceOverview />
          </section>

          {/* Recent Requests */}
          <section>
            <h2 className="mb-4 text-lg font-semibold">
              <Trans i18nKey="leave:dashboard.recentRequests" />
            </h2>
            <RecentRequests />
          </section>

          {/* Team Absences */}
          <section>
            <h2 className="mb-4 text-lg font-semibold">
              <Trans i18nKey="leave:dashboard.teamAbsences" />
            </h2>
            <TeamAbsences />
          </section>
        </div>
      </PageBody>
    </>
  );
}
