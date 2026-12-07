const TOKEN_KEY = 'taskboard_token';

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (token) =>
  token ? localStorage.setItem(TOKEN_KEY, token) : localStorage.removeItem(TOKEN_KEY);

async function request(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`/api${path}`, { ...options, headers });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const message = Array.isArray(body.message) ? body.message.join(', ') : body.message;
    throw new Error(message || res.statusText);
  }
  return res.status === 204 ? null : res.json();
}

const json = (method, body) => ({ method, body: JSON.stringify(body) });

export const api = {
  register: (email, password) => request('/auth/register', json('POST', { email, password })),
  login: (email, password) => request('/auth/login', json('POST', { email, password })),
  listTasks: () => request('/tasks'),
  createTask: (title) => request('/tasks', json('POST', { title })),
  updateTask: (id, patch) => request(`/tasks/${id}`, json('PATCH', patch)),
  deleteTask: (id) => request(`/tasks/${id}`, { method: 'DELETE' }),
  version: () => request('/version'),
};