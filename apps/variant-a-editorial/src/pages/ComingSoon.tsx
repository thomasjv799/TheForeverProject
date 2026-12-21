import { useLocation } from 'react-router-dom';
import { Page, PageHead, Empty } from '../components/ui';
import { comingSoon, titleFor } from '../components/nav';

/** The placeholder for a Coming-soon module in API mode: what it will do, and no data at all. */
export default function ComingSoon() {
  const { pathname } = useLocation();
  const path = Object.keys(comingSoon).find(p => pathname.startsWith(p)) ?? pathname;
  return (
    <Page>
      <PageHead eyebrow="Coming soon" title={titleFor(path)} />
      <div data-testid="coming-soon">
        <Empty title="This is on its way" text={comingSoon[path] ?? 'This part of the app is not ready yet.'} />
      </div>
    </Page>
  );
}
