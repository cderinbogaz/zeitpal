import { redirect } from 'next/navigation';

import { getCloudflareContext } from '@opennextjs/cloudflare';

import { PageBody, PageHeader } from '@kit/ui/page';

import { createI18nServerInstance } from '~/lib/i18n/i18n.server';
import { requireOnboardingComplete } from '~/lib/server/check-onboarding';
import { destination, memberContext } from '~/lib/services/join';

import { LeaveBalanceOverview } from './_components/leave-balance-overview';
import { QuickActions } from './_components/quick-actions';
import { RecentRequests } from './_components/recent-requests';
import { TeamAbsences } from './_components/team-absences';
import { LatestSession } from './activity/latest-session';

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ welcome?: string }>;
}) {
  const i18n = await createI18nServerInstance();
  const first = (await searchParams).welcome === '1';
  // Ensure user has completed onboarding (has an organization)
  // This will redirect to /onboarding if not
  const { organizationId, role, userId } = await requireOnboardingComplete();
  const prefs = await memberContext(
    getCloudflareContext().env.DB,
    userId,
    organizationId,
  );
  if (prefs?.mode === 'activity')
    redirect(destination(organizationId, prefs.mode));

  return (
    <>
      <PageHeader
        title={i18n.t('leave:dashboard.title')}
        description={i18n.t('leave:dashboard.description')}
      >
        <QuickActions variant="header" />
      </PageHeader>

      <PageBody>
        <div className="grid min-w-0 grid-cols-1 gap-6">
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
          {prefs?.workspace === 'both' &&
            (prefs.mode === 'both' || !!prefs.assigned) &&
            (prefs.assigned ? (
              <LatestSession
                org={organizationId}
                member={prefs.id}
                admin={role === 'admin'}
                home
              />
            ) : (
              <a
                className="hover:bg-muted rounded-xl border p-4 font-medium"
                href={
                  '/home/activity?org=' + encodeURIComponent(organizationId)
                }
              >
                Download ZeitPal or connect your computer →
              </a>
            ))}
          {/* Leave Balance Cards */}
          <section>
            <h2 className="mb-4 text-lg font-semibold">
              {i18n.t('leave:dashboard.yourBalance')}
            </h2>
            <LeaveBalanceOverview />
          </section>

          {/* Recent Requests */}
          <section>
            <h2 className="mb-4 text-lg font-semibold">
              {i18n.t('leave:dashboard.recentRequests')}
            </h2>
            <RecentRequests />
          </section>

          {/* Team Absences */}
          <section>
            <h2 className="mb-4 text-lg font-semibold">
              {i18n.t('leave:dashboard.teamAbsences')}
            </h2>
            <TeamAbsences />
          </section>
        </div>
      </PageBody>
    </>
  );
}
