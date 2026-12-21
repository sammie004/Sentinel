import { useEffect, useRef, useState } from 'react';
import { api, setToken } from './lib/api.js';
import Landing from './pages/Landing.jsx';
import AuthScreen from './pages/AuthScreen.jsx';
import Dashboard from './pages/Dashboard.jsx';

function readParam(name) {
  return new URLSearchParams(window.location.search).get(name);
}

function clearParams(names) {
  const url = new URL(window.location.href);
  names.forEach((n) => url.searchParams.delete(n));
  window.history.replaceState({}, '', url.pathname + url.search);
}

export default function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [inviteToken] = useState(() => readParam('invite'));
  const [invite, setInvite] = useState(null);
  const [inviteError, setInviteError] = useState('');
  const [authError, setAuthError] = useState(() => readParam('auth_error') || '');
  const [acceptedOrg, setAcceptedOrg] = useState(null);
  const handledInvite = useRef(false);
  const [showAuth, setShowAuth] = useState(() => !!(readParam('invite') || readParam('oauth_token') || readParam('auth_error')));
  const [authIntent, setAuthIntent] = useState({ accountType: 'personal', mode: 'register' });

  useEffect(() => {
    const oauthToken = readParam('oauth_token');
    if (oauthToken) setToken(oauthToken);
    if (oauthToken || authError) clearParams(['oauth_token', 'auth_error']);

    const token = oauthToken || localStorage.getItem('sv_token');
    const authPromise = token
      ? api('/auth/me').then((d) => setUser(d.user)).catch(() => { setToken(null); })
      : Promise.resolve();

    const invitePromise = inviteToken
      ? api(`/invites/${inviteToken}`)
          .then((d) => setInvite(d.invite))
          .catch(() => setInviteError('This invitation link is invalid or no longer available.'))
      : Promise.resolve();

    Promise.all([authPromise, invitePromise]).finally(() => setLoading(false));
  }, [inviteToken, authError]);

  useEffect(() => {
    if (!user || !inviteToken || handledInvite.current) return;
    handledInvite.current = true;
    api(`/invites/${inviteToken}/accept`, { method: 'POST' })
      .then((d) => {
        setAcceptedOrg(d.organization);
        clearParams(['invite']);
      })
      .catch((err) => {
        setInviteError(err.message);
        clearParams(['invite']);
      });
  }, [user, inviteToken]);

  function handleAuthed({ token, user: authedUser }) {
    setToken(token);
    setUser(authedUser);
  }

  function handleLogout() {
    setToken(null);
    setUser(null);
    setShowAuth(false);
  }

  if (loading) {
    return (
      <div className="app-loading">
        <div className="loading-mark">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M12 2 4 6v5c0 5.25 3.4 8.9 8 10 4.6-1.1 8-4.75 8-10V6l-8-4Z"/>
            <path d="M9 12l2 2 4-5"/>
          </svg>
        </div>
        <p className="serif" style={{color:'var(--ink-muted)', fontSize: '18px'}}>Sentinel</p>
      </div>
    );
  }

  if (user) {
    return (
      <Dashboard
        user={user}
        onLogout={handleLogout}
        onUserUpdate={setUser}
        acceptedOrg={acceptedOrg}
        inviteError={inviteError}
      />
    );
  }

  if (!showAuth) {
    return <Landing onGetStarted={(accountType) => { setAuthIntent({ accountType, mode: 'register' }); setShowAuth(true); }} onSignIn={() => { setAuthIntent({ accountType: 'personal', mode: 'login' }); setShowAuth(true); }} />;
  }

  return (
    <AuthScreen
      onAuthed={handleAuthed}
      invite={invite}
      inviteError={inviteError}
      authError={authError}
      intent={authIntent}
      onBack={() => setShowAuth(false)}
    />
  );
}
