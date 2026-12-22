import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useSlices, type Slice } from '../loads';
import { titleFor } from './nav';
import { Empty, Page, PageHead } from './ui';

const list = (names: string[]) => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;

/** A page the viewer's role has no part in (docs/access.md), opened by its address. */
export function NotYours() {
  return <Page><PageHead title={titleFor(useLocation().pathname)} /><div data-testid="not-yours"><Empty title="Only the couple can see this" text="Your invite covers other parts of the wedding. They are in the menu." action={<Link className="btn sm" to="/">Go to Home</Link>} /></div></Page>;
}

/** Shows its children once the slices they read have arrived (#56): until then that they are loading, or that they
 * couldn't be loaded and a way to try again, never an empty state. `page` adds the page's heading, and is for
 * a whole page: it isn't shown to a role that may not read all of it, where a part leaves out what they may not. */
export function Needs({ slices, page, children }: { slices: Slice[]; page?: boolean; children: ReactNode }) {
  const { ready, failed, retry, allowed } = useSlices(slices);
  const { pathname } = useLocation();
  if (page && !allowed) return <NotYours />;
  if (ready) return <>{children}</>;
  const body = failed.length > 0
    ? <div className="hstack" role="alert" data-testid="load-failed"><span className="mute">Couldn't load {list(failed)}.</span><button type="button" className="btn sm" onClick={retry}>Try again</button></div>
    : <p className="mute" role="status" data-testid="loading" style={{ margin: 0 }}>Loading…</p>;
  return page ? <Page><PageHead title={titleFor(pathname)} />{body}</Page> : body;
}
