import type { ServeurIce } from 'ludo-senegal-moteur';

/** Fournit les serveurs relais du chat vocal. Liste vide si aucun n'est configuré ou en cas d'erreur. */
export type FournisseurIce = () => Promise<ServeurIce[]>;

/** Durée de validité demandée à Cloudflare : une journée. */
const DUREE_IDENTIFIANTS = 24 * 60 * 60;
/** On en redemande quand il reste moins que la durée de vie d'un salon commencé (2 h), avec de la marge. */
const MARGE_RENOUVELLEMENT = 12 * 60 * 60 * 1000;
const DELAI_REQUETE = 5000;

export const sansRelais: FournisseurIce = async () => [];

/**
 * Identifiants temporaires du serveur TURN de Cloudflare. La clé reste sur le serveur : l'app ne reçoit
 * que des identifiants valables une journée, partagés par tous les joueurs et renouvelés à l'avance.
 */
export function relaisCloudflare(cleId: string, jetonApi: string, requete: typeof fetch = fetch): FournisseurIce {
  let enCache: { serveurs: ServeurIce[]; expiration: number } | null = null;
  let enCours: Promise<ServeurIce[]> | null = null;

  const demander = async (): Promise<ServeurIce[]> => {
    try {
      const reponse = await requete(`https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(cleId)}/credentials/generate-ice-servers`, {
        method: 'POST',
        headers: { authorization: `Bearer ${jetonApi}`, 'content-type': 'application/json' },
        body: JSON.stringify({ ttl: DUREE_IDENTIFIANTS }),
        signal: AbortSignal.timeout(DELAI_REQUETE),
      });
      if (!reponse.ok) throw new Error(`Cloudflare a répondu ${reponse.status}`);
      const serveurs = nettoyer(((await reponse.json()) as { iceServers?: unknown }).iceServers);
      if (serveurs.length === 0) throw new Error('Réponse de Cloudflare sans serveur');
      enCache = { serveurs, expiration: Date.now() + DUREE_IDENTIFIANTS * 1000 };
      return serveurs;
    } catch (erreur) {
      console.warn('Relais TURN indisponible :', erreur instanceof Error ? erreur.message : erreur);
      return enCache?.serveurs ?? [];
    } finally {
      enCours = null;
    }
  };

  return async () => {
    if (enCache && enCache.expiration - Date.now() > MARGE_RENOUVELLEMENT) return enCache.serveurs;
    enCours ??= demander();
    return enCours;
  };
}

/** Garde les entrées bien formées et retire le port 53, que les navigateurs bloquent (attente inutile). */
function nettoyer(liste: unknown): ServeurIce[] {
  if (!Array.isArray(liste)) return [];
  const serveurs: ServeurIce[] = [];
  for (const entree of liste) {
    if (!entree || typeof entree !== 'object') continue;
    const { urls, username, credential } = entree as Record<string, unknown>;
    const adresses = (Array.isArray(urls) ? urls : [urls]).filter((u): u is string => typeof u === 'string' && !/:53(\?|$)/.test(u));
    if (adresses.length === 0) continue;
    serveurs.push({
      urls: adresses,
      ...(typeof username === 'string' ? { username } : {}),
      ...(typeof credential === 'string' ? { credential } : {}),
    });
  }
  return serveurs;
}
