import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Church, LogOut } from 'lucide-react';
import { signInHref } from '@data/sessionApi';
import { usesApi } from '../data/source';
import { useSession } from '../session';
import { KasavuRule } from '../components/ui';

/** Signed out (#30): what The Forever Project is, and the way in. Also the home page Google's consent screen links to. */
export default function SignIn() {
  const loc = useLocation();
  const mockSignIn = useSession(s => s.mockSignIn);
  const returnTo = loc.pathname + loc.search + loc.hash;
  return (
    <div className="onb" data-testid="sign-in">
      <Art />
      <main className="onb-main" style={{ justifyContent: 'center' }}>
        <div className="stack l">
          <span className="brand-mark" aria-hidden><Church size={18} /></span>
          <h1 className="display" style={{ fontSize: 'clamp(34px, 4.4vw, 54px)' }}>The Forever Project</h1>
          <p className="mute" style={{ fontSize: 17, maxWidth: 520 }}>A wedding-planning space for the two of you: plan the day together in Our space, and prepare yourselves in My space.</p>
          <div>
            <a className="btn primary" href={usesApi ? signInHref(returnTo) : returnTo} onClick={usesApi ? undefined : e => { e.preventDefault(); mockSignIn(); }}>Continue with Google</a>
          </div>
          <p className="small mute">What happens to your data: <a href="/privacy" style={{ textDecoration: 'underline' }}>Privacy policy</a></p>
        </div>
      </main>
    </div>
  );
}

function Art() {
  return <div className="onb-art"><div style={{ position: 'absolute', bottom: 40, left: 48, right: 48 }}><KasavuRule style={{ marginBottom: 20, width: 200 }} /><p className="verse" style={{ fontSize: 26 }}>Plan together. Prepare individually. Grow together.</p></div></div>;
}

/** Signed in, but the API gave no workspace (#31): not invited, and not allowed to start one. Signing out (and back in once invited) is the way on. */
export function InviteOnly() {
  const nav = useNavigate();
  const signOut = useSession(s => s.signOut);
  const [failed, setFailed] = useState(false);
  const leave = () => signOut().then(() => nav('/', { replace: true }), () => setFailed(true));
  return (
    <div className="onb" data-testid="invite-only">
      <Art />
      <main className="onb-main" style={{ justifyContent: 'center' }}>
        <div className="stack l">
          <span className="brand-mark" aria-hidden><Church size={18} /></span>
          <h1 className="display" style={{ fontSize: 'clamp(34px, 4.4vw, 54px)' }}>This is invite-only</h1>
          <p className="mute" style={{ fontSize: 17, maxWidth: 520 }}>Ask your partner to invite you. Once they have, sign out and continue with Google again, using the email they invited.</p>
          <div>
            <button type="button" className="btn primary" onClick={() => void leave()}><LogOut size={15} />Sign out</button>
          </div>
          {failed && <p className="small" role="alert">Couldn't sign out. Try again.</p>}
        </div>
      </main>
    </div>
  );
}
