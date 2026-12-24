export type Realm = {
  id: string;
  name: string;
  minXp: number;
  color: string;
  glowColor: string;
  backgroundColor: string;
  borderColor: string;
  symbol: string;
};

export const REALMS: Realm[] = [
  {
    id: 'body-tempering',
    name: 'Body Tempering',
    minXp: 0,
    color: '#A7B0BC',
    glowColor: 'rgba(70, 85, 105, 0.42)',
    backgroundColor: 'rgba(70, 85, 105, 0.12)',
    borderColor: 'rgba(167, 176, 188, 0.65)',
    symbol: '\u25C8',
  },
  {
    id: 'qi-gathering',
    name: 'Qi Gathering',
    minXp: 500,
    color: '#42D9D0',
    glowColor: 'rgba(18, 110, 120, 0.48)',
    backgroundColor: 'rgba(18, 110, 120, 0.13)',
    borderColor: 'rgba(66, 217, 208, 0.72)',
    symbol: '\u2727',
  },
  {
    id: 'foundation-establishment',
    name: 'Foundation Establishment',
    minXp: 1500,
    color: '#70DDA5',
    glowColor: 'rgba(23, 107, 80, 0.5)',
    backgroundColor: 'rgba(23, 107, 80, 0.14)',
    borderColor: 'rgba(112, 221, 165, 0.75)',
    symbol: '\u2756',
  },
  {
    id: 'core-formation',
    name: 'Core Formation',
    minXp: 3500,
    color: '#C49AFF',
    glowColor: 'rgba(101, 64, 181, 0.52)',
    backgroundColor: 'rgba(101, 64, 181, 0.14)',
    borderColor: 'rgba(196, 154, 255, 0.78)',
    symbol: '\u2725',
  },
  {
    id: 'nascent-soul',
    name: 'Nascent Soul',
    minXp: 7000,
    color: '#79BFFF',
    glowColor: 'rgba(49, 86, 165, 0.55)',
    backgroundColor: 'rgba(49, 86, 165, 0.15)',
    borderColor: 'rgba(121, 191, 255, 0.8)',
    symbol: '\u2600',
  },
  {
    id: 'heavenly-realm',
    name: 'Heavenly Realm',
    minXp: 12000,
    color: '#B42318',
    glowColor: 'rgba(180, 35, 24, 0.48)',
    backgroundColor: 'rgba(180, 35, 24, 0.12)',
    borderColor: 'rgba(180, 35, 24, 0.65)',
    symbol: '\u273A',
  },
];

// Darker, high-contrast text variants for light backgrounds only.
// Original pastel/gold realm colors remain untouched for dark mode and effects.
const LIGHT_TEXT_COLORS: Record<string, string> = {
  'body-tempering': '#5D6673',
  'qi-gathering': '#0C7B78',
  'foundation-establishment': '#237A54',
  'core-formation': '#6B3EB5',
  'nascent-soul': '#2561A8',
  'heavenly-realm': '#B42318',
};

export function getRealmTextColor(
  xp: number,
  scheme: 'light' | 'dark'
): string {
  const realm = getRealmForXp(xp);
  if (scheme === 'light') {
    return LIGHT_TEXT_COLORS[realm.id] ?? realm.color;
  }
  return realm.id === 'heavenly-realm' ? '#F87171' : realm.color;
}

export type RealmProgress = {
  realm: Realm;
  nextRealm: Realm | null;
  xp: number;
  progress: number;
  xpIntoRealm: number;
  xpForNextRealm: number | null;
  xpRemaining: number;
  isMaxRealm: boolean;
};

function normalizeXp(xp: number): number {
  if (!Number.isFinite(xp)) return 0;
  return Math.max(0, xp);
}

export function getRealmForXp(xp: number): Realm {
  const safeXp = normalizeXp(xp);

  for (let i = REALMS.length - 1; i >= 0; i -= 1) {
    if (safeXp >= REALMS[i].minXp) {
      return REALMS[i];
    }
  }

  return REALMS[0];
}

export function getRealmProgress(xp: number): RealmProgress {
  const safeXp = normalizeXp(xp);
  const realmIndex = REALMS.findIndex(
    (realm) => realm.id === getRealmForXp(safeXp).id
  );

  const realm = REALMS[realmIndex];
  const nextRealm = REALMS[realmIndex + 1] ?? null;

  if (!nextRealm) {
    return {
      realm,
      nextRealm: null,
      xp: safeXp,
      progress: 1,
      xpIntoRealm: safeXp - realm.minXp,
      xpForNextRealm: null,
      xpRemaining: 0,
      isMaxRealm: true,
    };
  }

  const xpForNextRealm = nextRealm.minXp - realm.minXp;
  const xpIntoRealm = safeXp - realm.minXp;

  return {
    realm,
    nextRealm,
    xp: safeXp,
    progress: Math.min(1, Math.max(0, xpIntoRealm / xpForNextRealm)),
    xpIntoRealm,
    xpForNextRealm,
    xpRemaining: Math.max(0, nextRealm.minXp - safeXp),
    isMaxRealm: false,
  };
}

export function getRealmColor(xp: number): string {
  return getRealmForXp(xp).color;
}

export function getRealmGlow(xp: number): string {
  return getRealmForXp(xp).glowColor;
}