import { createPublicKey, verify, timingSafeEqual } from 'node:crypto';

// Préfixe DER d'une clé publique Ed25519 (format SPKI) : on y colle les 32 octets de la clé Discord.
const SPKI_ED25519 = Buffer.from('302a300506032b6570032100', 'hex');

/** Vérifie la signature Ed25519 que Discord joint à chaque interaction. */
export function verifyDiscordSignature({ publicKeyHex, signatureHex, timestamp, rawBody }) {
  try {
    if (!publicKeyHex || !signatureHex || !timestamp) return false;
    const key = createPublicKey({
      key: Buffer.concat([SPKI_ED25519, Buffer.from(publicKeyHex, 'hex')]),
      format: 'der',
      type: 'spki',
    });
    return verify(null, Buffer.from(timestamp + rawBody), key, Buffer.from(signatureHex, 'hex'));
  } catch {
    return false;
  }
}

/** Comparaison de secrets en temps constant. */
export function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}
