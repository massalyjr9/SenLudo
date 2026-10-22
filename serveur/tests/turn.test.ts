import { describe, expect, it, vi } from 'vitest';
import { relaisCloudflare } from '../src/turn.js';

const REPONSE = {
  iceServers: [
    { urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.cloudflare.com:53'] },
    {
      urls: ['turn:turn.cloudflare.com:3478?transport=udp', 'turn:turn.cloudflare.com:53?transport=udp', 'turns:turn.cloudflare.com:443?transport=tcp'],
      username: 'u',
      credential: 'c',
    },
  ],
};

function faussesRequetes(...reponses: (Response | Error)[]) {
  return vi.fn(async () => {
    const r = reponses.shift();
    if (!r || r instanceof Error) throw r ?? new Error('plus de réponse');
    return r;
  });
}

describe('Relais TURN Cloudflare', () => {
  it('demande des identifiants avec la clé, retire le port 53 et garde le résultat en cache', async () => {
    const requete = faussesRequetes(new Response(JSON.stringify(REPONSE), { status: 201 }));
    const relais = relaisCloudflare('cle', 'jeton', requete as unknown as typeof fetch);
    const [serveurs, encore] = await Promise.all([relais(), relais()]);
    expect(serveurs).toEqual([
      { urls: ['stun:stun.cloudflare.com:3478'] },
      { urls: ['turn:turn.cloudflare.com:3478?transport=udp', 'turns:turn.cloudflare.com:443?transport=tcp'], username: 'u', credential: 'c' },
    ]);
    expect(encore).toBe(serveurs);
    expect(await relais()).toBe(serveurs);
    expect(requete).toHaveBeenCalledTimes(1);
    const [adresse, options] = requete.mock.calls[0] as unknown as [string, RequestInit];
    expect(adresse).toBe('https://rtc.live.cloudflare.com/v1/turn/keys/cle/credentials/generate-ice-servers');
    expect((options.headers as Record<string, string>).authorization).toBe('Bearer jeton');
  });

  it('renvoie une liste vide si Cloudflare refuse ou ne répond pas, et réessaie la fois suivante', async () => {
    const requete = faussesRequetes(new Response('non', { status: 401 }), new Error('réseau'), new Response(JSON.stringify(REPONSE), { status: 201 }));
    const relais = relaisCloudflare('cle', 'jeton', requete as unknown as typeof fetch);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(await relais()).toEqual([]);
    expect(await relais()).toEqual([]);
    expect(await relais()).toHaveLength(2);
  });
});
