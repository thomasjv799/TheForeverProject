import { useLocation } from 'react-router-dom';
import { Page, PageHead, Empty } from '../components/ui';
import { comingSoon, titleFor } from '../components/nav';
import { NotYours } from '../components/Needs';
import { mayRead } from '../store';

/** The placeholder for a Coming-soon module in API mode: what it will do, and no data at all. */
export default function ComingSoon() {
  const { pathname } = useLocation();
  if (!mayRead('journey')) return <NotYours />;  // the couple's own pages, like Our Journey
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
