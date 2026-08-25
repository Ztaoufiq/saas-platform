import { parseDurationToMs } from './duration';

describe('parseDurationToMs', () => {
  it('convertit les secondes en millisecondes', () => {
    expect(parseDurationToMs('30s')).toBe(30_000);
  });

  it('convertit les minutes en millisecondes', () => {
    expect(parseDurationToMs('15m')).toBe(900_000);
  });

  it('convertit les heures en millisecondes', () => {
    expect(parseDurationToMs('12h')).toBe(43_200_000);
  });

  it('convertit les jours en millisecondes', () => {
    expect(parseDurationToMs('7d')).toBe(604_800_000);
  });

  it('accepte les espaces autour de la valeur', () => {
    expect(parseDurationToMs(' 5m ')).toBe(300_000);
  });

  it('rejette un format inconnu', () => {
    expect(() => parseDurationToMs('abc')).toThrow(/Invalid duration format/);
  });

  it('rejette une valeur négative', () => {
    expect(() => parseDurationToMs('-5m')).toThrow(/Invalid duration format/);
  });

  it('rejette une chaîne vide', () => {
    expect(() => parseDurationToMs('')).toThrow(/Invalid duration format/);
  });
});
