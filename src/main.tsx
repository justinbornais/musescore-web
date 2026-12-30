import React from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

function App() {
  return (
    <main className="app-shell">
      <header className="topbar"><strong>MuseScore Web</strong><span>Local score editor</span></header>
      <section className="welcome" aria-labelledby="welcome-title">
        <div className="music-mark" aria-hidden="true">♫</div>
        <h1 id="welcome-title">Open a MuseScore file</h1>
        <p>Choose an .mscz or .mscx file from your device to get started.</p>
        <button type="button" disabled>Choose file</button>
        <p className="status" role="status">Score editing is unavailable while the MuseScore 4 browser engine is being built.</p>
        <p className="privacy">Your score files are intended to stay in this browser.</p>
      </section>
      <footer>Editor engine setup is in progress</footer>
    </main>
  );
}

const root = document.getElementById('root');
if (!root) throw new Error('Application root is missing');
createRoot(root).render(<React.StrictMode><App /></React.StrictMode>);
