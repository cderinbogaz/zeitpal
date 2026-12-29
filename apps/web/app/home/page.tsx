import { redirect } from 'next/navigation';

import { getCloudflareContext } from '@opennextjs/cloudflare';

import { PageBody, PageHeader } from '@kit/ui/page';

import { createI18nServerInstance } from '~/lib/i18n/i18n.server';
import { requireOnboardingComplete } from '~/lib/server/check-onboarding';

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
  const prefs = await getCloudflareContext()
    .env.DB.prepare(
      `SELECT w.mode,m.id member,s.enabled,a.member IS NOT NULL allowed
    FROM organization_members m LEFT JOIN workspace_preferences w ON w.org=m.organization_id
    LEFT JOIN activity_settings s ON s.org=m.organization_id LEFT JOIN activity_members a ON a.member=m.id
    WHERE m.organization_id=? AND m.user_id=? AND m.status='active'`,
    )
    .bind(organizationId, userId)
    .first();
  if (prefs?.mode === 'activity') redirect('/home/activity');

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
          {!!prefs?.enabled &&
            (prefs.allowed ? (
              <LatestSession
                org={organizationId}
                member={String(prefs.member)}
                home
              />
            ) : (
              <a
                className="hover:bg-muted rounded-xl border p-4 font-medium"
                href={
                  '/home/activity?org=' + encodeURIComponent(organizationId)
                }
              >
                Download ZeitPal, connect your computer or see app reports →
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
