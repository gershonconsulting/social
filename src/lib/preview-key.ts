/** True when the Authorization header carries one of the keys. An unset key opens nothing. */
export const keyOk = (header: string | null, keys: Array<string | undefined>): boolean =>
  keys.some((k) => !!k && header === `Bearer ${k}`);
