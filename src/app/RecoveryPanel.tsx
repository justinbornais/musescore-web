import { useEffect, useRef, useState } from 'react';
import type { ExportResult } from '../domain/dto';
import { RecoveryRepository, type Checkpoint } from '../storage/RecoveryRepository';

interface Props {
  sessionId: string | null;
  contentToken: string | null;
  busy: boolean;
  filename: string;
  engineBuildId: string;
  save: () => Promise<ExportResult | null>;
  restore: (file: File) => Promise<void>;
}
export function RecoveryPanel({
  sessionId,
  contentToken,
  busy,
  filename,
  save,
  restore,
  engineBuildId,
}: Props) {
  const repository = useRef(new RecoveryRepository());
  const [enabled, setEnabled] = useState(false),
    [copies, setCopies] = useState<Checkpoint[]>([]),
    [message, setMessage] = useState('');
  const [owner] = useState(() => {
    try {
      let id = sessionStorage.getItem('musescore-web-tab-id');
      if (!id) {
        id = crypto.randomUUID();
        sessionStorage.setItem('musescore-web-tab-id', id);
      }
      return id;
    } catch {
      return crypto.randomUUID();
    }
  });
  const callbacks = useRef({ save, restore, busy });
  callbacks.current = { save, restore, busy };
  const last = useRef('');
  useEffect(() => {
    let live = true;
    void Promise.all([repository.current.enabled(), repository.current.list()])
      .then(([enabled, copies]) => {
        if (live) {
          setEnabled(enabled);
          setCopies(copies);
        }
      })
      .catch(() => {
        if (live) setMessage('Local recovery is unavailable in this browser.');
      });
    return () => {
      live = false;
    };
  }, []);
  useEffect(() => {
    if (!enabled || !sessionId || !contentToken || last.current === `${sessionId}:${contentToken}`)
      return;
    let canceled = false;
    const captured = `${sessionId}:${contentToken}`;
    let timer: ReturnType<typeof setTimeout>;
    const checkpoint = () => {
      if (callbacks.current.busy) {
        timer = setTimeout(checkpoint, 1000);
        return;
      }
      void (async () => {
        try {
          const result = await callbacks.current.save();
          if (!result || canceled) return;
          await repository.current.save({
            schemaVersion: 1,
            sessionId,
            ownerTabId: owner,
            filename,
            sourceFormat: 'mscz',
            engineBuildId,
            writerSchema: result.writerSchema ?? '4.70',
            contentToken: result.contentToken,
            updatedAt: Date.now(),
            bytes: new Blob([result.bytes]),
          });
          last.current = captured;
          if (!canceled) {
            setMessage('A recovery copy is available on this device.');
            setCopies(await repository.current.list());
          }
        } catch {
          if (!canceled)
            setMessage('Recovery could not be saved. Download your score to keep your work.');
        }
      })();
    };
    timer = setTimeout(checkpoint, 2000);
    return () => {
      canceled = true;
      clearTimeout(timer);
    };
  }, [enabled, sessionId, contentToken, owner, filename, engineBuildId]);
  return (
    <section className="recovery-panel" aria-label="Local recovery">
      <label>
        <input
          type="checkbox"
          checked={enabled}
          onChange={(event) => {
            const next = event.target.checked;
            setEnabled(next);
            void repository.current
              .setEnabled(next)
              .then(() => {
                setEnabled(next);
                setMessage(
                  next
                    ? 'Recovery enabled on this device.'
                    : 'Automatic recovery disabled. Existing copies can be deleted below.',
                );
              })
              .catch(() => {
                setEnabled(!next);
                setMessage('Local recovery preferences could not be saved.');
              });
          }}
        />
        Keep a recovery copy on this device
      </label>
      {message && <small>{message}</small>}
      {copies.map((copy) => (
        <div key={copy.sessionId}>
          <span>
            {copy.filename} · {new Date(copy.updatedAt).toLocaleString()}
          </span>
          <button
            disabled={busy}
            onClick={() =>
              void copy.bytes.arrayBuffer().then((bytes) =>
                callbacks.current.restore(
                  new File([bytes], copy.filename.replace(/\.(mscz|mscx)$/i, '') + '.mscz', {
                    type: 'application/octet-stream',
                  }),
                ),
              )
            }
          >
            Restore recovery
          </button>
          <button
            disabled={busy}
            onClick={() => {
              if (window.confirm('Delete this recovery copy from this device?'))
                void repository.current
                  .remove(copy.sessionId)
                  .then(() =>
                    setCopies((current) =>
                      current.filter((item) => item.sessionId !== copy.sessionId),
                    ),
                  )
                  .catch(() => setMessage('Recovery copy could not be deleted.'));
            }}
          >
            Delete recovery
          </button>
        </div>
      ))}
    </section>
  );
}
