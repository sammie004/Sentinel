import crypto from 'crypto';

function key() {
  return crypto.createHash('sha256').update(`vault-token:${process.env.JWT_SECRET}`).digest();
}

export function signVaultToken(payload) {
  const data = JSON.stringify(payload);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([cipher.update(data, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  const packed = Buffer.concat([iv, tag, enc]).toString('base64url');
  const sig = crypto.createHmac('sha256', process.env.JWT_SECRET).update(packed).digest('base64url');
  return packed + '.' + sig;
}

export function verifyVaultToken(token) {
  if (!token || !token.includes('.')) return null;
  const [packed, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', process.env.JWT_SECRET).update(packed).digest('base64url');
  if (!sig || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const buf = Buffer.from(packed, 'base64url');
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(12, 28);
    const enc = buf.subarray(28);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key(), iv);
    decipher.setAuthTag(tag);
    const data = Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
    const payload = JSON.parse(data);
    if (payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}
