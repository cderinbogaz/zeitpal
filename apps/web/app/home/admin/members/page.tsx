import { PageBody, PageHeader } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';

import { OrganizationLink } from '~/components/organization-link';
import { requireOnboardingComplete } from '~/lib/server/check-onboarding';

import { MembersManagement } from './_components/members-management';

export default async function AdminMembersPage() {
  const { role, organizationId, organizationName } =
    await requireOnboardingComplete();
  return (
    <>
      <PageHeader
        title={<Trans i18nKey="admin:members.title" />}
        description={<Trans i18nKey="admin:members.description" />}
      />

      <PageBody>
        {role === 'admin' && (
          <div className="mb-5">
            <OrganizationLink org={organizationId} name={organizationName} />
          </div>
        )}
        <MembersManagement />
      </PageBody>
    </>
  );
}
