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

async function resolveUser(provider, profile, email, verified) {
  const providerId = String(profile.id || '');
  if (!providerId) throw new Error('Provider did not return a user ID');

  const linked = db.prepare('SELECT user_id FROM oauth_accounts WHERE provider = ? AND provider_account_id = ?')
    .get(provider, providerId);
  if (linked) return linked.user_id;

  if (!email) throw new Error('No email was returned by the provider');
  if (!verified) throw new Error('Please verify your email with the provider first');

  const normalized = email.toLowerCase().trim();
  let user = db.prepare('SELECT id FROM users WHERE email = ?').get(normalized);
  if (!user) {
    const id = uuid();
    const randomHash = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 12);
    const name = profile.displayName || profile.name?.givenName || normalized.split('@')[0];
    db.prepare('INSERT INTO users (id, name, email, password_hash) VALUES (?, ?, ?, ?)')
      .run(id, name, normalized, randomHash);
    user = { id };
  }

  db.prepare(`INSERT INTO oauth_accounts (id, user_id, provider, provider_account_id, email)
    VALUES (?, ?, ?, ?, ?)`)
    .run(uuid(), user.id, provider, providerId, normalized);
  return user.id;
}

function makeVerify(provider, emailResolver) {
  return async (accessToken, refreshToken, profile, done) => {
    try {
      const { email, verified } = await emailResolver(profile, accessToken);
      const userId = await resolveUser(provider, profile, email, verified);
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
    scope: ['profile', 'email'],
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
    scope: ['openid', 'email', 'profile'],
    userInfoURL: 'https://graph.microsoft.com/oidc/userinfo',
  }, makeVerify('microsoft', async (profile) => ({
    email: profile._json?.email || profile._json?.preferred_username || profile.emails?.[0]?.value || null,
    verified: profile._json?.email_verified === true || !!profile._json?.email,
  }))));
}

passport.serializeUser((user, done) => done(null, user));
passport.deserializeUser((user, done) => done(null, user));

export default passport;
