export interface User {username: string}
export interface DocumentInfo {id: string; title: string; updatedAt: string}

export async function api<T>(path: string, body?: object): Promise<T> {
  const response = await fetch('/api/' + path, body && {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(String(response.status));
  if (response.status === 204 || path === 'auth/logout') return undefined as T;
  return response.json();
}

export function errorKey(error: unknown, login = false) {
  switch (error instanceof Error && error.message) {
    case '400': return 'shared.invalid';
    case '401': return login ? 'shared.denied' : 'shared.expired';
    case '404': return 'shared.missing';
    case '409': return 'shared.duplicate';
    default: return 'shared.failure';
  }
}
