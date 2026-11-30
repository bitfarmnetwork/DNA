const KEY = 'fxk-order-tokens';

export function saveOrderToken(id: string, token: string) {
  try {
    const raw = localStorage.getItem(KEY);
    const map = raw ? JSON.parse(raw) : {};
    map[id] = token;
    localStorage.setItem(KEY, JSON.stringify(map));
  } catch {
    /* private mode */
  }
}

export function getOrderToken(id: string): string | null {
  try {
    const raw = localStorage.getItem(KEY);
    const map = raw ? JSON.parse(raw) : {};
    return typeof map[id] === 'string' ? map[id] : null;
  } catch {
    return null;
  }
}
