import { useEffect, useRef, useState } from 'react';
import { useEditor } from './app/useEditor';
import { Inspector } from './app/Inspector';
import { ScorePage } from './app/ScorePage';
import { RecoveryPanel } from './app/RecoveryPanel';
import { useScoreUrl } from './app/useScoreUrl';
import './styles.css';

export function App() {
  const editor = useEditor();
  const linked = useScoreUrl(editor.ready, editor.open);
  const [draftDirty, setDraftDirty] = useState(false);
  const discardDraft = () =>
    !draftDirty || window.confirm('Discard inspector changes that have not been applied?');
  const picker = useRef<HTMLInputElement>(null);
  const [zoom, setZoom] = useState(100);
  const { snapshot, measure, layout, page } = editor;
  const busy = editor.busy || linked.loading;
  const pageSize = layout?.pages[page];
  const selectionBounds = measure?.events
    .flatMap((event) => [event, ...event.notes, ...event.harmonies, ...event.lyrics])
    .find((item) => item.id === editor.selected)?.bounds;
  const editable = !editor.crashed && Boolean(snapshot?.capabilities.setPitch.allowed);
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (
        event.isComposing ||
        !(event.ctrlKey || event.metaKey) ||
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement ||
        event.target instanceof HTMLSelectElement
      )
        return;
      if (event.key.toLowerCase() === 's') {
        event.preventDefault();
        void editor.download('mscz');
      } else if (event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (discardDraft()) void editor.history(event.shiftKey ? 'redo' : 'undo');
      } else if (event.key.toLowerCase() === 'y') {
        event.preventDefault();
        if (discardDraft()) void editor.history('redo');
      }
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [editor]);
  const choose = (files: FileList | null) => {
    if (!files?.length) return;
    if (!discardDraft()) return;
    if (files.length !== 1) {
      editor.setError('Choose one score at a time.');
      return;
    }
    const file = files[0];
    if (file) {
      linked.cancel();
      if (linked.status === 'opening') editor.cancelOpen();
      void editor.open(file);
    }
  };
  return (
    <main
      className="app-shell"
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault();
        choose(event.dataTransfer.files);
      }}
    >
      <header className="topbar">
        <strong>MuseScore Web</strong>
        <span>
          {editor.workspace.document.status === 'ready'
            ? `${editor.workspace.document.filename}${editor.dirty ? ' • Unsaved edits' : ''}`
            : 'Local score editor'}
        </span>
        <button disabled={!editor.ready || busy} onClick={() => picker.current?.click()}>
          Open
        </button>
        {snapshot && (
          <>
            <button
              disabled={busy || editor.crashed || !snapshot.canUndo}
              onClick={() => {
                if (discardDraft()) void editor.history('undo');
              }}
            >
              Undo
            </button>
            <button
              disabled={busy || editor.crashed || !snapshot.canRedo}
              onClick={() => {
                if (discardDraft()) void editor.history('redo');
              }}
            >
              Redo
            </button>
            <button disabled={busy || editor.crashed} onClick={() => void editor.download('mscz')}>
              Download MSCZ
            </button>
            <button disabled={busy || editor.crashed} onClick={() => void editor.download('mscx')}>
              Download MSCX
            </button>
            <button disabled={busy} onClick={editor.downloadOriginal}>
              Download original
            </button>
            <button
              disabled={busy}
              onClick={() => {
                if (discardDraft()) editor.close();
              }}
            >
              Close
            </button>
          </>
        )}
      </header>
      <input
        ref={picker}
        className="visually-hidden"
        type="file"
        accept=".mscz,.mscx"
        aria-label="Open local MuseScore file"
        onChange={(event) => {
          choose(event.target.files);
          event.target.value = '';
        }}
      />
      <div className="status-bar" role="status">
        {linked.status === 'downloading'
          ? 'Downloading linked score…'
          : busy
            ? 'Working on score…'
            : editor.initializing
              ? 'Starting score engine…'
              : snapshot
                ? `${snapshot.score.staves.length} staves · ${snapshot.score.measureIds.length} measures · ${editor.dirty ? 'Edits not downloaded' : 'Ready'}`
                : editor.ready
                  ? 'Ready to open a local MuseScore file.'
                  : 'Starting score engine…'}
      </div>
      {linked.source && linked.status !== 'done' && linked.status !== 'canceled' && (
        <section className="url-notice" aria-label="Linked score" aria-live="polite">
          {linked.source.kind === 'invalid' ? (
            <p>{linked.source.message}</p>
          ) : linked.source.kind === 'local' ? (
            <>
              <p>
                Browsers cannot automatically read file:// paths. Choose or drop{' '}
                {linked.source.filename} from your device.
              </p>
              <button disabled={!editor.ready || busy} onClick={() => picker.current?.click()}>
                Choose linked local file
              </button>
            </>
          ) : (
            <>
              <p>
                {linked.status === 'error'
                  ? linked.message
                  : `${linked.source.filename}: ${linked.status === 'waiting' ? 'Waiting for the score engine…' : linked.status === 'opening' ? 'Opening linked score…' : 'Downloading linked score…'}`}
              </p>
              {linked.loading && (
                <button
                  onClick={() => {
                    linked.cancel();
                    if (linked.status === 'opening') editor.cancelOpen();
                  }}
                >
                  Cancel linked score
                </button>
              )}
              {linked.status === 'error' && (
                <button disabled={!editor.ready || editor.busy} onClick={linked.retry}>
                  Retry linked score
                </button>
              )}
            </>
          )}
        </section>
      )}
      {editor.error && (
        <div className="error" role="alert">
          {editor.error}
          <button onClick={() => editor.setError('')} aria-label="Dismiss message">
            ×
          </button>
        </div>
      )}
      {editor.crashed && (
        <div className="error" role="alert">
          The engine stopped. Your original file remains available.
          <button onClick={() => void editor.reopenOriginal()}>Reopen original</button>
        </div>
      )}
      {editor.workspace.operation.status === 'opening' && (
        <button
          onClick={() => {
            linked.cancel();
            editor.cancelOpen();
          }}
        >
          Cancel opening
        </button>
      )}
      {!snapshot && (
        <section className="welcome" aria-labelledby="welcome-title">
          <div className="music-mark" aria-hidden="true">
            ♫
          </div>
          <h1 id="welcome-title">Open a MuseScore file</h1>
          <p>Drop an .mscz or .mscx score here, or choose one from your device.</p>
          <button disabled={!editor.ready || busy} onClick={() => picker.current?.click()}>
            Choose file
          </button>
          {!editor.ready && !editor.initializing && (
            <button onClick={() => void editor.initialize()}>Retry engine</button>
          )}
          <p className="privacy">
            Your score stays in this browser. Download your edited score when finished.
          </p>
        </section>
      )}
      {snapshot && measure && layout && pageSize && (
        <div className="editor-grid">
          <section className="score-area" aria-label="Score viewport">
            <nav className="page-tools" aria-label="Page and zoom">
              <button
                disabled={busy || editor.crashed || page === 0}
                onClick={() => {
                  if (discardDraft()) void editor.choosePage(page - 1);
                }}
              >
                Previous page
              </button>
              <span>
                Page {page + 1} of {layout.pages.length}
              </span>
              <button
                disabled={busy || editor.crashed || page + 1 === layout.pages.length}
                onClick={() => {
                  if (discardDraft()) void editor.choosePage(page + 1);
                }}
              >
                Next page
              </button>
              <label>
                Zoom
                <select value={zoom} onChange={(event) => setZoom(Number(event.target.value))}>
                  {[50, 75, 100, 125, 150, 200].map((value) => (
                    <option key={value} value={value}>
                      {value}%
                    </option>
                  ))}
                </select>
              </label>
            </nav>
            <div className="page-scroll">
              <div style={{ width: `${zoom}%`, minWidth: 280 }}>
                <ScorePage
                  svg={editor.svg}
                  width={pageSize.width}
                  height={pageSize.height}
                  onHit={(x, y) => {
                    if (discardDraft()) void editor.hitTest(x, y);
                  }}
                  disabled={busy || editor.crashed}
                  {...(selectionBounds?.page === page ? { selection: selectionBounds } : {})}
                />
              </div>
            </div>
          </section>
          <aside aria-label="Score controls">
            <section className="event-panel">
              <h2>Events</h2>
              <label>
                Measure
                <select
                  disabled={busy || editor.crashed}
                  value={measure.id}
                  onChange={(event) =>
                    discardDraft() &&
                    void editor.chooseMeasure(snapshot.score.measureIds.indexOf(event.target.value))
                  }
                >
                  {snapshot.score.measureIds.map((id, index) => (
                    <option key={id} value={id}>
                      {index + 1}
                    </option>
                  ))}
                </select>
              </label>
              <ol className="event-list">
                {measure.events.map((event) => (
                  <li key={event.id}>
                    <button
                      disabled={busy || editor.crashed}
                      aria-pressed={editor.selected === event.id}
                      onClick={() => {
                        if (discardDraft()) void editor.select(event.id);
                      }}
                    >
                      {event.kind === 'rest' ? 'Rest' : 'Chord'} · staff{' '}
                      {Number(event.staffId.split(':')[1]) + 1}, voice {event.voice + 1} ·{' '}
                      {event.duration.numerator}/{event.duration.denominator}
                    </button>
                    {event.notes.map((note) => (
                      <button
                        key={note.id}
                        disabled={busy || editor.crashed}
                        aria-pressed={editor.selected === note.id}
                        onClick={() => {
                          if (discardDraft()) void editor.select(note.id);
                        }}
                      >
                        {note.writtenPitch.step}
                        {note.writtenPitch.alter > 0
                          ? '♯'.repeat(note.writtenPitch.alter)
                          : '♭'.repeat(-note.writtenPitch.alter)}
                        {note.writtenPitch.octave}
                      </button>
                    ))}
                    {event.harmonies.map((item) => (
                      <button
                        key={item.id}
                        disabled={busy || editor.crashed}
                        onClick={() => {
                          if (discardDraft()) void editor.select(item.id);
                        }}
                      >
                        Chord symbol: {item.plainText}
                      </button>
                    ))}
                    {event.lyrics.map((item) => (
                      <button
                        key={item.id}
                        disabled={busy || editor.crashed}
                        onClick={() => {
                          if (discardDraft()) void editor.select(item.id);
                        }}
                      >
                        Lyric {item.verse}: {item.plainText}
                      </button>
                    ))}
                  </li>
                ))}
              </ol>
              {editor.hits.length > 1 && (
                <fieldset>
                  <legend>Objects at this point</legend>
                  {editor.hits.map((hit) => (
                    <button
                      key={hit.id}
                      disabled={busy || editor.crashed}
                      onClick={() => {
                        if (!discardDraft()) return;
                        void editor.select(hit.id, hit.measureId);
                        editor.setHits([]);
                      }}
                    >
                      {hit.label}
                    </button>
                  ))}
                </fieldset>
              )}
            </section>
            <Inspector
              key={`${measure.id}:${editor.selected ?? ''}`}
              measure={measure}
              selected={editor.selected}
              busy={busy}
              editable={editable}
              capabilities={snapshot.capabilities}
              execute={editor.execute}
              measureIds={snapshot.score.measureIds}
              onDirtyChange={setDraftDirty}
            />
          </aside>
        </div>
      )}
      <RecoveryPanel
        engineBuildId={editor.buildId}
        sessionId={
          editor.workspace.document.status === 'ready' ? editor.workspace.document.sessionId : null
        }
        contentToken={snapshot?.contentToken ?? null}
        busy={busy}
        filename={
          editor.workspace.document.status === 'ready' ? editor.workspace.document.filename : ''
        }
        save={editor.checkpoint}
        restore={editor.restoreRecovery}
      />
      <footer>
        Local MuseScore editor ·{' '}
        <a href="https://github.com/justinbornais/musescore-web">Source and licenses</a>
        {' · '}
        <a href="/THIRD_PARTY_NOTICES.txt">Third party notices</a>
      </footer>
    </main>
  );
}
