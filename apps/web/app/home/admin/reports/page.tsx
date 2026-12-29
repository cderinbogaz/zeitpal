import { PageBody, PageHeader } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';

import { ReportsDashboard } from './_components/reports-dashboard';


export default function AdminReportsPage() {
  return (
    <>
      <PageHeader
        title={<Trans i18nKey="admin:reports.title" />}
        description={<Trans i18nKey="admin:reports.description" />}
      />

      <PageBody>
        <a className="mb-5 inline-block font-medium underline" href="/home/activity"><Trans i18nKey="common:routes.activity" /> →</a>
        <ReportsDashboard />
      </PageBody>
    </>
  );
}
