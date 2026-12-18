import { estNuit } from './theme.service';

describe('estNuit', () => {
  it('passe en sombre à 19 h et revient en clair à 7 h', () => {
    expect([18, 19, 23, 0, 6, 7, 12].map(estNuit)).toEqual([false, true, true, true, true, false, false]);
  });
});
