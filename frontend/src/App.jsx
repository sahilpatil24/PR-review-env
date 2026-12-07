import { useEffect, useState } from 'react';
import { api } from './api';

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

export default function App() {
  return (
    <main>
      <h1>TaskBoard</h1>
      <VersionFooter />
    </main>
  );
}