import passport from 'passport';
import { Strategy as GoogleStrategy } from 'passport-google-oauth20';
import { Strategy as GitHubStrategy } from 'passport-github2';
import { Strategy as OAuth2Strategy } from 'passport-oauth2';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { v4 as uuid } from 'uuid';
import db from './db.js';

const apiBase = process.env.API_BASE_URL || `http://localhost:${process.env.PORT || 4000}`;

const config = {
  google: {
    id: process.env.GOOGLE_CLIENT_ID,
    secret: process.env.GOOGLE_CLIENT_SECRET,
  },
  github: {
    id: process.env.GITHUB_CLIENT_ID,
    secret: process.env.GITHUB_CLIENT_SECRET,
  },
  microsoft: {
    id: process.env.MICROSOFT_CLIENT_ID,
    secret: process.env.MICROSOFT_CLIENT_SECRET,
    tenant: process.env.MICROSOFT_TENANT || 'common',
  },
};

export function isConfigured(provider) {
  const c = config[provider];
  return !!(c && c.id && c.secret);
}

export function configuredProviders() {
  return Object.keys(config).filter(isConfigured);
}

function callbackURL(provider) {
  return `${apiBase.replace(/\/$/, '')}/api/auth/oauth/${provider}/callback`;
}

async function githubEmail(accessToken) {
  const res = await fetch('https://api.github.com/user/emails', {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'User-Agent': 'sentinel-vault',
      Accept: 'application/vnd.github+json',
    },
  });
  if (!res.ok) return null;
  const list = await res.json();
  if (!Array.isArray(list)) return null;
  const primary = list.find((e) => e.primary && e.verified) || list.find((e) => e.verified);
  return primary?.email || null;
}

function readCookie(header, name) {
  if (!header) return null;
  const found = header.split(';').map((c) => c.trim()).find((c) => c.startsWith(`${name}=`));
  return found ? decodeURIComponent(found.slice(name.length + 1)) : null;
}

function isWorkEmail(email) {
  const m = String(email || '').toLowerCase().trim().match(/@([a-z0-9.-]+)$/);
  if (!m) return false;
  const personal = new Set(['gmail.com','googlemail.com','yahoo.com','outlook.com','hotmail.com','live.com','icloud.com','me.com','aol.com','proton.me','protonmail.com','gmx.com','yandex.com','mail.com']);
  return !personal.has(m[1]);
}

async function fetchMicrosoftDirectory(accessToken, profile) {
  const roles = [];
  const groups = [];
  const profileRoles = profile?._json?.roles;
  if (Array.isArray(profileRoles)) roles.push(...profileRoles.map(String));
  if (!accessToken) return { roles, groups };
  try {
    const res = await fetch('https://graph.microsoft.com/v1.0/me/memberOf?$select=displayName,id,@odata.type', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (res.ok) {
      const data = await res.json();
      for (const item of (data.value || [])) {
        if (item.displayName) groups.push(String(item.displayName));
        if (item.id) groups.push(String(item.id));
        // app role assignments show as appRoleAssignment in some cases; memberOf gives groups/roles
      }
    }
  } catch {}
  return { roles: [...new Set(roles)], groups: [...new Set(groups)] };
}

async function fetchGoogleDirectory(accessToken, profile, email) {
  const roles = [];
  const groups = [];
  // Google Workspace group membership requires Cloud Identity or Admin SDK + admin consent.
  // Best-effort: try Cloud Identity searchDirectGroups for the user.
  if (accessToken && email) {
    try {
      const url = `https://cloudidentity.googleapis.com/v1/groups/-/memberships:searchDirectGroups?query=member_key_id=='${encodeURIComponent(email)}'`;
      const res = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
      if (res.ok) {
        const data = await res.json();
        for (const m of (data.memberships || [])) {
          const name = m.groupKey?.id || m.displayName || m.group;
          if (name) groups.push(String(name));
        }
      }
    } catch {}
  }
  // Also capture hosted domain as a signal
  const hd = profile?._json?.hd;
  return { roles, groups: [...new Set(groups)], hd: hd || null };
}

async function resolveUser(provider, profile, email, verified, intent, jobRole, accessToken) {
  const providerId = String(profile.id || '');
  if (!providerId) throw new Error('Provider did not return a user ID');

  const linked = db.prepare('SELECT user_id FROM oauth_accounts WHERE provider = ? AND provider_account_id = ?')
    .get(provider, providerId);

  if (intent === 'organization') {
    if (!email || !verified) throw new Error('Verify your work email with the provider first');
    if (!isWorkEmail(email)) throw new Error('Use your work email (personal email domains are not allowed for organization accounts)');
  }

  if (linked) {
    if (intent === 'organization') {
      db.prepare("UPDATE users SET account_type = 'organization', job_role = ? WHERE id = ?")
        .run(jobRole || 'member', linked.user_id);
    }
    // refresh directory info best-effort
    try {
      const dir = provider === 'microsoft'
        ? await fetchMicrosoftDirectory(accessToken, profile)
        : provider === 'google'
          ? await fetchGoogleDirectory(accessToken, profile, email)
          : { roles: [], groups: [] };
      db.prepare('UPDATE oauth_accounts SET email = ?, provider_roles = ?, provider_groups = ?, profile_data = ? WHERE provider = ? AND provider_account_id = ?')
        .run((email||'').toLowerCase().trim() || null, JSON.stringify(dir.roles || []), JSON.stringify(dir.groups || []), JSON.stringify({ hd: dir.hd || null }), provider, providerId);
    } catch {}
    return linked.user_id;
  }

  if (!email) throw new Error('No email was returned by the provider');
  if (!verified) throw new Error('Please verify your email with the provider first');

  const normalized = email.toLowerCase().trim();
  let user = db.prepare('SELECT id FROM users WHERE email = ?').get(normalized);
  if (!user) {
    const id = uuid();
    const randomHash = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 12);
    const name = profile.displayName || profile.name?.givenName || normalized.split('@')[0];
    db.prepare(`INSERT INTO users (id, name, email, password_hash, account_type, job_role)
      VALUES (?, ?, ?, ?, ?, ?)`)
      .run(id, name, normalized, randomHash, intent === 'organization' ? 'organization' : 'personal', intent === 'organization' ? (jobRole || 'member') : null);
    user = { id };
  } else if (intent === 'organization') {
    db.prepare("UPDATE users SET account_type = 'organization', job_role = ? WHERE id = ?")
      .run(jobRole || 'member', user.id);
  }

  const dir = provider === 'microsoft'
    ? await fetchMicrosoftDirectory(accessToken, profile)
    : provider === 'google'
      ? await fetchGoogleDirectory(accessToken, profile, normalized)
      : { roles: [], groups: [] };

  db.prepare(`INSERT INTO oauth_accounts (id, user_id, provider, provider_account_id, email, provider_roles, provider_groups, profile_data)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(uuid(), user.id, provider, providerId, normalized, JSON.stringify(dir.roles || []), JSON.stringify(dir.groups || []), JSON.stringify({ hd: dir.hd || null }));
  return user.id;
}

function makeVerify(provider, emailResolver) {
  return async (req, accessToken, refreshToken, paramsOrProfile, profileOrDone, maybeDone) => {
    // passport-google/github: (req, accessToken, refreshToken, profile, done)
    // passport-oauth2:        (req, accessToken, refreshToken, params, profile, done)
    const hasParams = typeof maybeDone === 'function';
    const profile = hasParams ? profileOrDone : paramsOrProfile;
    const done = hasParams ? maybeDone : profileOrDone;
    try {
      const { email, verified } = await emailResolver(profile, accessToken);
      const intent = readCookie(req.headers.cookie, 'sv_oauth_intent') === 'organization' ? 'organization' : '';
      const jobRole = readCookie(req.headers.cookie, 'sv_oauth_role') || 'member';
      const userId = await resolveUser(provider, profile, email, verified, intent, jobRole, accessToken);
      return done(null, userId);
    } catch (err) {
      return done(err);
    }
  };
}

if (isConfigured('google')) {
  passport.use('google', new GoogleStrategy({
    clientID: config.google.id,
    clientSecret: config.google.secret,
    callbackURL: callbackURL('google'),
    scope: ['profile', 'email', 'https://www.googleapis.com/auth/cloud-identity.groups.readonly'],
    passReqToCallback: true,
  }, makeVerify('google', async (profile) => ({
    email: profile.emails?.[0]?.value || profile._json?.email || null,
    verified: profile._json?.email_verified === true || profile.emails?.[0]?.verified === true,
  }))));
}

if (isConfigured('github')) {
  passport.use('github', new GitHubStrategy({
    clientID: config.github.id,
    clientSecret: config.github.secret,
    callbackURL: callbackURL('github'),
    scope: ['user:email'],
    passReqToCallback: true,
  }, makeVerify('github', async (profile, accessToken) => {
    const email = profile.emails?.find((e) => e.primary && e.verified)?.value
      || profile.emails?.find((e) => e.verified)?.value
      || await githubEmail(accessToken);
    return { email, verified: !!email };
  })));
}

if (isConfigured('microsoft')) {
  passport.use('microsoft', new OAuth2Strategy({
    authorizationURL: `https://login.microsoftonline.com/${config.microsoft.tenant}/oauth2/v2.0/authorize`,
    tokenURL: `https://login.microsoftonline.com/${config.microsoft.tenant}/oauth2/v2.0/token`,
    clientID: config.microsoft.id,
    clientSecret: config.microsoft.secret,
    callbackURL: callbackURL('microsoft'),
    scope: ['openid', 'email', 'profile', 'User.Read'],
    userInfoURL: 'https://graph.microsoft.com/oidc/userinfo',
    passReqToCallback: true,
  }, makeVerify('microsoft', async (profile) => ({
    email: profile._json?.email || profile._json?.preferred_username || profile.emails?.[0]?.value || null,
    verified: profile._json?.email_verified === true || !!profile._json?.email,
  }))));
}

passport.serializeUser((user, done) => done(null, user));
passport.deserializeUser((user, done) => done(null, user));

export default passport;
