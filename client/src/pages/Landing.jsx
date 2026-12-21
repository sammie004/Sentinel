import { useEffect, useState } from 'react';
import { getStoredTheme, toggleTheme } from '../lib/theme.js';

export default function Landing({ onGetStarted, onSignIn }) {
  const [theme, setTheme] = useState('light');
  useEffect(() => { setTheme(getStoredTheme()); }, []);
  return (
    <div className="landing">
      <header className="landing-nav">
        <div className="brand-mark">
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.2">
            <path d="M12 2 4 6v5c0 5.25 3.4 8.9 8 10 4.6-1.1 8-4.75 8-10V6l-8-4Z"/>
            <path d="M9 12l2 2 4-5" />
          </svg>
          <span className="brand-name">Sentinel</span>
        </div>
        <div className="landing-nav-actions">
          <button className="btn btn-ghost theme-toggle" onClick={() => setTheme(toggleTheme())} aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'} title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}>
            {theme === 'dark' ? (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                <circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.2M12 19.3v2.2M4.9 4.9l1.55 1.55M17.55 17.55l1.55 1.55M2.5 12h2.2M19.3 12h2.2M4.9 19.1l1.55-1.55M17.55 6.45l1.55-1.55"/>
              </svg>
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 1 0 9.8 9.8Z"/>
              </svg>
            )}
          </button>
          <button className="btn btn-ghost" onClick={onSignIn}>Sign in</button>
          <button className="btn btn-primary" onClick={() => onGetStarted('personal')}>Get started</button>
        </div>
      </header>

      <main className="landing-hero">
        <div className="landing-copy">
          <p className="eyebrow">A calmer password vault</p>
          <h1 className="landing-title">
            Secrets your team<br /><span className="hero-italic">can actually trust.</span>
          </h1>
          <p className="landing-lead">
            Sentinel keeps personal and organization passwords encrypted, organized, and easy to share with the right people.
            Pick the space that fits you.
          </p>

          <div className="landing-choices">
            <button className="choice-card" onClick={() => onGetStarted('personal')}>
              <div className="choice-icon">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
              </div>
              <div className="choice-body">
                <p className="choice-title">Personal</p>
                <p className="choice-desc">For your own passwords. Use any email and keep your private vault in one place.</p>
              </div>
              <span className="choice-arrow" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="m9 18 6-6-6-6"/></svg>
              </span>
            </button>

            <button className="choice-card" onClick={() => onGetStarted('organization')}>
              <div className="choice-icon choice-icon-moss">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>
              </div>
              <div className="choice-body">
                <p className="choice-title">Organization</p>
                <p className="choice-desc">For teams. Sign in with your work email, set who can access, and assign roles.</p>
              </div>
              <span className="choice-arrow" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="m9 18 6-6-6-6"/></svg>
              </span>
            </button>
          </div>

          <p className="landing-note">Already have an account? <button className="link-btn" onClick={onSignIn}>Sign in</button></p>
        </div>

        <div className="landing-aside" aria-hidden="true">
          <div className="landing-aside-inner">
            <div className="landing-feature-list">
              <div className="landing-feature">
                <span className="landing-feature-mark"></span>
                <div>
                  <p className="feature-title">Encrypted at rest</p>
                  <p className="feature-desc">Every secret is sealed with AES-256-GCM before it touches the database.</p>
                </div>
              </div>
              <div className="landing-feature">
                <span className="landing-feature-mark"></span>
                <div>
                  <p className="feature-title">Role-aware access</p>
                  <p className="feature-desc">Invite teammates by work email and decide who can view, edit, or manage.</p>
                </div>
              </div>
              <div className="landing-feature">
                <span className="landing-feature-mark"></span>
                <div>
                  <p className="feature-title">Unlock your way</p>
                  <p className="feature-desc">Open a vault with a shared password or a time-based authenticator code.</p>
                </div>
              </div>
            </div>
            <div className="landing-art">
              <svg viewBox="0 0 520 420" xmlns="http://www.w3.org/2000/svg">
                <defs>
                  <pattern id="lg" width="48" height="48" patternUnits="userSpaceOnUse">
                    <path d="M 48 0 L 0 0 0 48" fill="none" stroke="rgba(182,139,75,0.16)" strokeWidth="0.8"/>
                  </pattern>
                </defs>
                <rect width="100%" height="100%" fill="url(#lg)" rx="2"/>
                <circle cx="300" cy="210" r="150" fill="none" stroke="rgba(182,139,75,0.2)" strokeWidth="1"/>
                <circle cx="300" cy="210" r="100" fill="none" stroke="rgba(63,90,74,0.18)" strokeWidth="1" strokeDasharray="6 10"/>
                <circle cx="300" cy="210" r="46" fill="rgba(182,139,75,0.07)" stroke="rgba(182,139,75,0.32)" strokeWidth="1"/>
                <path d="M300 60 L300 360 M150 210 L450 210" stroke="rgba(182,139,75,0.12)" strokeWidth="0.8"/>
                <path d="M300 175v-10M300 245v10M265 210h-10M335 210h10" stroke="#b68b4b" strokeWidth="1" strokeLinecap="round"/>
                <circle cx="300" cy="210" r="5" fill="#b68b4b"/>
                <circle cx="415" cy="125" r="3" fill="rgba(63,90,74,0.5)"/>
                <circle cx="185" cy="315" r="3" fill="rgba(182,139,75,0.55)"/>
                <path d="M40 360 C 120 320, 180 380, 260 340 S 400 380, 490 330" fill="none" stroke="rgba(63,90,74,0.22)" strokeWidth="1"/>
              </svg>
            </div>
          </div>
        </div>
      </main>

      <footer className="landing-foot">
        <span className="foot-rule"></span>
        <p>Sentinel Vault &mdash; private by design</p>
      </footer>
    </div>
  );
}
