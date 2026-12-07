import { useEffect, useState } from 'react';
import { api, getToken, setToken } from './api';

const NEXT_STATUS = { todo: 'doing', doing: 'done', done: 'todo' };

function VersionFooter() {
  const [info, setInfo] = useState(null);

  useEffect(() => {
    api.version().then(setInfo).catch(() => setInfo({ commit: 'unreachable', environment: '?' }));
  }, []);

  if (!info) return null;
  return (
    <footer>
      env: <b>{info.environment}</b>
      {info.prNumber ? ` (PR #${info.prNumber})` : ''} · commit: <code>{String(info.commit).slice(0, 7)}</code>
    </footer>
  );
}

function AuthForm({ onAuth }) {
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault();
    setError('');
    try {
      const call = mode === 'login' ? api.login : api.register;
      const { accessToken } = await call(email, password);
      setToken(accessToken);
      onAuth();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <form className="card" onSubmit={submit}>
      <h2>{mode === 'login' ? 'Log in' : 'Create account'}</h2>
      <input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      <input
        type="password"
        placeholder="Password (min 8 characters)"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        required
      />
      {error && <div className="error">{error}</div>}
      <div className="row">
        <button className="primary" type="submit">
          {mode === 'login' ? 'Log in' : 'Register'}
        </button>
        <button className="link" type="button" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>
          {mode === 'login' ? 'Need an account?' : 'Have an account?'}
        </button>
      </div>
    </form>
  );
}

function Tasks({ onLogout }) {
  const [tasks, setTasks] = useState([]);
  const [title, setTitle] = useState('');
  const [error, setError] = useState('');

  async function load() {
    try {
      setTasks(await api.listTasks());
    } catch (err) {
      if (err.message === 'Unauthorized') onLogout();
      else setError(err.message);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function add(e) {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      await api.createTask(title.trim());
      setTitle('');
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function advance(task) {
    await api.updateTask(task.id, { status: NEXT_STATUS[task.status] });
    load();
  }

  async function remove(task) {
    await api.deleteTask(task.id);
    load();
  }

  return (
    <>
      <form className="card row" onSubmit={add}>
        <input
          className="grow"
          style={{ marginBottom: 0 }}
          placeholder="New task"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <button className="primary" type="submit">Add</button>
      </form>
      {error && <div className="error">{error}</div>}
      <div className="card">
        {tasks.length === 0 && <div>No tasks yet.</div>}
        {tasks.map((t) => (
          <div key={t.id} className={`task ${t.status}`}>
            <span className="title">{t.title}</span>
            <button onClick={() => advance(t)}>{t.status}</button>
            <button onClick={() => remove(t)}>Delete</button>
          </div>
        ))}
      </div>
      <button className="link" onClick={onLogout}>Log out</button>
    </>
  );
}

export default function App() {
  const [authed, setAuthed] = useState(Boolean(getToken()));

  function logout() {
    setToken(null);
    setAuthed(false);
  }

  return (
    <main>
      <h1>TaskBoard</h1>
      {authed ? <Tasks onLogout={logout} /> : <AuthForm onAuth={() => setAuthed(true)} />}
      <VersionFooter />
    </main>
  );
}