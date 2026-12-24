
export const REALMS = [
  { name: 'Body Tempering', xp: 0, color: '#A58A70' },
  { name: 'Qi Gathering', xp: 500, color: '#55A98C' },
  { name: 'Foundation Establishment', xp: 1500, color: '#5794C8' },
  { name: 'Core Formation', xp: 3500, color: '#9273D0' },
  { name: 'Nascent Soul', xp: 7000, color: '#D49B52' },
  { name: 'Heavenly Realm', xp: 12000, color: '#D5B85C' },
] as const;

type Realm = (typeof REALMS)[number];

export function getRealm(xp: number) {
  let current: Realm = REALMS[0];
  let next: Realm | null = REALMS[1];

  for (let index = 0; index < REALMS.length; index += 1) {
    if (xp >= REALMS[index].xp) {
      current = REALMS[index];
      next = REALMS[index + 1] ?? null;
    }
  }

  return {
    ...current,
    next,
    progress: next
      ? Math.max(
          0,
          Math.min(
            100,
            ((xp - current.xp) / (next.xp - current.xp)) * 100
          )
        )
      : 100,
  };
}

export function timeAgo(date: string) {
  const timestamp = new Date(date).getTime();
  if (!Number.isFinite(timestamp)) return '';

  const minutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60000));

  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)}h`;
  if (minutes < 10080) return `${Math.floor(minutes / 1440)}d`;

  return new Date(date).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
  });
}

export function getErrorMessage(error: unknown, fallback: string) {
  if (
    error &&
    typeof error === 'object' &&
    'message' in error &&
    typeof error.message === 'string'
  ) {
    return error.message;
  }

  return fallback;
}
