import { useEffect, useRef, useState } from 'react';
import { downloadScoreUrl, parseScoreUrl } from '../files/ScoreUrl';

type Status = 'waiting' | 'downloading' | 'opening' | 'done' | 'error' | 'canceled';

export function useScoreUrl(ready: boolean, open: (file: File) => Promise<boolean | undefined>) {
  const [source] = useState(() => parseScoreUrl(window.location.search));
  const [status, setStatus] = useState<Status>('waiting');
  const [message, setMessage] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [enabled, setEnabled] = useState(true);
  const controller = useRef<AbortController | null>(null);
  const openLatest = useRef(open);
  openLatest.current = open;
  useEffect(() => {
    if (!ready || source?.kind !== 'remote' || !enabled) return;
    let live = true;
    const current = new AbortController();
    controller.current = current;
    setStatus('downloading');
    setMessage('');
    void (async () => {
      try {
        const file = await downloadScoreUrl(source, current.signal);
        if (!live || current.signal.aborted) return;
        setStatus('opening');
        const opened = await openLatest.current(file);
        if (!live || current.signal.aborted) return;
        setStatus(opened ? 'done' : 'error');
        if (!opened) setMessage('The linked score was not opened. Choose a file or retry.');
      } catch (cause) {
        if (!live || current.signal.aborted) return;
        setStatus('error');
        setMessage(
          cause instanceof Error ? cause.message : 'The linked score could not be downloaded.',
        );
      }
    })();
    return () => {
      live = false;
      current.abort();
      if (controller.current === current) controller.current = null;
    };
  }, [ready, source, attempt, enabled]);
  return {
    source,
    status,
    message,
    loading: status === 'downloading' || status === 'opening',
    cancel: () => {
      controller.current?.abort();
      setEnabled(false);
      setStatus('canceled');
    },
    retry: () => {
      setEnabled(true);
      setAttempt((value) => value + 1);
    },
  };
}
