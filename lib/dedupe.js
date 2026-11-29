const url = () => process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const token = () => process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;

export const redisConfigure = () => Boolean(url() && token());

async function commande(args) {
  if (!redisConfigure()) return { ok: false, result: null };
  try {
    const res = await fetch(url(), {
      method: 'POST',
      headers: { Authorization: `Bearer ${token()}`, 'content-type': 'application/json' },
      body: JSON.stringify(args),
    });
    const data = await res.json();
    return { ok: true, result: data.result ?? null };
  } catch {
    return { ok: false, result: null };
  }
}

/**
 * Pose un repère « déjà fait » dans Redis. Renvoie true si c'est la première fois.
 * Sans Redis (ou en cas d'erreur), renvoie true : mieux vaut un doublon qu'une annonce perdue.
 */
export async function marquerUneFois(cle, ttlSecondes) {
  if (!cle) return true;
  const { ok, result } = await commande(['SET', cle, '1', 'NX', 'EX', String(ttlSecondes)]);
  return ok ? result === 'OK' : true;
}

/** true si l'annonce n'a pas encore été vue (mémorisée 30 jours). */
export const isNew = (id) => (id ? marquerUneFois(`lbc:${id}`, 60 * 60 * 24 * 30) : Promise.resolve(true));

export async function redisGet(cle) {
  return (await commande(['GET', cle])).result;
}

/** ttlSecondes = null : pas d'expiration. */
export async function redisSet(cle, valeur, ttlSecondes) {
  await commande(ttlSecondes ? ['SET', cle, valeur, 'EX', String(ttlSecondes)] : ['SET', cle, valeur]);
}

/** Lecture qui distingue « clé absente » de « Redis injoignable » (pour ne jamais écraser des données sur une erreur). */
export async function redisLire(cle) {
  const r = await commande(['GET', cle]);
  if (!r.ok) throw new Error('Mémoire (Redis) injoignable, réessaie dans un instant.');
  return r.result;
}
