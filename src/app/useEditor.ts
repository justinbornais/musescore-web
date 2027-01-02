import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import type { Command, FileFormat } from '../domain/contracts';
import type { CommandResult, LayoutSummary, MeasureView, Snapshot, NoteView } from '../domain/dto';
import { initialWorkspaceState, reduceWorkspace } from '../domain/state';
import { createEngineClient, rpc } from '../engine/client';
import { type ClientResult, type EngineClient, EngineClientError } from '../engine/EngineClient';
import { PageCache } from './PageCache';

export function useEditor() {
  const [workspace, dispatch] = useReducer(reduceWorkspace, initialWorkspaceState);
  const [ready, setReady] = useState(false),
    [initializing, setInitializing] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [crashed, setCrashed] = useState(false);
  const original = useRef<File | null>(null);
  const [pages] = useState(() => new PageCache());
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null),
    [layout, setLayout] = useState<LayoutSummary | null>(null),
    [measure, setMeasure] = useState<MeasureView | null>(null);
  const [page, setPage] = useState(0),
    [viewerKey, setViewerKey] = useState<number | null>(null),
    [svg, setSvg] = useState(''),
    [selected, setSelected] = useState<string | null>(null);
  const active = useRef<EngineClient | null>(null),
    available = useRef<EngineClient | null>(null),
    candidate = useRef<EngineClient | null>(null);
  const session = useRef({ revision: 0, measureIndex: 0, page: 0, token: '', filename: '' });
  const buildId = useRef('');
  const locked = useRef(false),
    opening = useRef<string | null>(null),
    mounted = useRef(true);
  const dirty =
    measure !== null &&
    workspace.document.status === 'ready' &&
    workspace.document.contentToken !== workspace.document.cleanToken;

  const initialize = useCallback(async () => {
    const client = createEngineClient();
    available.current?.dispose();
    available.current = client;
    setInitializing(true);
    setError('');
    try {
      const engine = await rpc(client, 'initialize', {}, {});
      buildId.current = engine.result.buildId;
      if (mounted.current && available.current === client) setReady(true);
    } catch {
      if (mounted.current && available.current === client) {
        setReady(false);
        setError('The score engine could not start. Check your connection and retry.');
      }
    } finally {
      if (mounted.current && available.current === client) setInitializing(false);
    }
  }, []);
  useEffect(() => {
    mounted.current = true;
    void initialize();
    return () => {
      mounted.current = false;
      active.current?.dispose();
      available.current?.dispose();
      candidate.current?.dispose();
      pages.clear();
    };
  }, [initialize, pages]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const refresh = async (
    client: EngineClient,
    { result: mutation, revision }: ClientResult<CommandResult>,
    measureIndex = session.current.measureIndex,
    pageIndex = session.current.page,
  ) => {
    if (!snapshot || active.current !== client) return;
    // The bridge invalidates every measure ID on mutation. Commands leave the
    // title, instruments and staves intact. Export still requests a fresh audit.
    const { title, parts, staves } = snapshot.score;
    const measureIds = mutation.changedMeasureIds;
    const state: Snapshot = {
      score: { title, parts, staves, measureIds },
      selection: mutation.selection,
      canUndo: mutation.canUndo,
      canRedo: mutation.canRedo,
      contentToken: mutation.contentToken,
      capabilities: mutation.capabilities,
    };
    const geometry = await rpc(client, 'layout', {}, {});
    const chosenPage = Math.max(0, Math.min(pageIndex, geometry.result.pages.length - 1));
    const chosenMeasure = Math.max(0, Math.min(measureIndex, measureIds.length - 1));
    const measureId = measureIds[chosenMeasure];
    if (!measureId) throw new Error('Measure missing');
    const [image, detail] = await Promise.all([
      rpc(
        client,
        'renderPage',
        { page: chosenPage, layoutRevision: geometry.result.layoutRevision },
        {},
      ),
      rpc(client, 'queryMeasure', { measureId }, {}),
    ]);
    if (active.current !== client) return;
    session.current = {
      ...session.current,
      revision,
      measureIndex: chosenMeasure,
      page: chosenPage,
      token: state.contentToken,
    };
    setSnapshot(state);
    setLayout(geometry.result);
    pages.clear();
    pages.set(chosenPage, image.result.svg);
    setSvg(image.result.svg);
    setMeasure(detail.result);
    setPage(chosenPage);
    setSelected(state.selection?.id ?? null);
    setHits([]);
    dispatch({
      type: 'contentChanged',
      sessionId: client.sessionId,
      revision,
      contentToken: state.contentToken,
    });
  };

  const open = async (
    file: File,
    {
      edit = false,
      fifths = null,
      pageIndex = 0,
    }: { edit?: boolean; fifths?: number | null; pageIndex?: number } = {},
  ) => {
    if (locked.current) return;
    if (dirty && !window.confirm('Discard edits that have not been downloaded?')) return;
    if (file.size > 20 * 1024 * 1024) {
      setError('Choose a score no larger than 20 MiB.');
      return;
    }
    const operationId = crypto.randomUUID();
    opening.current = operationId;
    candidate.current?.dispose();
    const client = available.current ?? createEngineClient();
    available.current = null;
    candidate.current = client;
    locked.current = true;
    setBusy(true);
    setError('');
    dispatch({ type: 'beginOpen', operationId, candidateName: file.name });
    try {
      const engine = await rpc(client, 'initialize', {}, {});
      buildId.current = engine.result.buildId;
      const result = await rpc(
        client,
        'open',
        {
          name: file.name,
          format: file.name.toLowerCase().endsWith('.mscz') ? 'mscz' : 'mscx',
          bytes: await file.arrayBuffer(),
        },
        {},
      );
      const cleanToken = result.result.snapshot.contentToken;
      let state = result.result.snapshot;
      let revision = result.revision;
      if (fifths !== null) {
        await rpc(
          client,
          'execute',
          { command: { kind: 'transposeScore', fifths } },
          { expectedRevision: revision },
        );
        const transposed = await rpc(client, 'snapshot', {}, {});
        state = transposed.result;
        revision = transposed.revision;
      }
      const geometry = await rpc(client, 'layout', {}, {});
      const chosenPage = Math.max(0, Math.min(pageIndex, geometry.result.pages.length - 1));
      const image = await rpc(
        client,
        'renderPage',
        { page: chosenPage, layoutRevision: geometry.result.layoutRevision },
        {},
      );
      const firstId = state.score.measureIds[0];
      if (!firstId) throw new Error('No measures');
      const detail = edit ? await rpc(client, 'queryMeasure', { measureId: firstId }, {}) : null;
      if (opening.current !== operationId) return;
      const previous = active.current;
      active.current = client;
      original.current = file;
      setCrashed(false);
      candidate.current = null;
      previous?.dispose();
      session.current = {
        revision,
        measureIndex: 0,
        page: chosenPage,
        token: state.contentToken,
        filename: file.name,
      };
      setSnapshot(state);
      setLayout(geometry.result);
      pages.clear();
      pages.set(chosenPage, image.result.svg);
      setSvg(image.result.svg);
      setMeasure(detail?.result ?? null);
      setPage(chosenPage);
      setViewerKey(fifths);
      setSelected(null);
      setHits([]);
      dispatch({
        type: 'openCommitted',
        operationId,
        document: {
          status: 'ready',
          sessionId: client.sessionId,
          filename: file.name,
          revision,
          contentToken: state.contentToken,
          cleanToken,
        },
      });
      if (result.result.summary.warnings.length) setError(result.result.summary.warnings.join(' '));
      return true;
    } catch (cause) {
      client.dispose();
      if (opening.current === operationId) {
        setError(
          fifths !== null && cause instanceof EngineClientError && cause.code === 'UNSAFE_EDIT'
            ? 'This score cannot be safely transposed to the selected key.'
            : cause instanceof EngineClientError
              ? cause.message
              : 'This score could not be opened.',
        );
        dispatch({
          type: 'failOperation',
          operationId,
          error: {
            code: 'INVALID_FILE',
            message: 'The score could not be opened.',
            retryable: false,
          },
        });
      }
    } finally {
      if (opening.current === operationId) {
        opening.current = null;
        candidate.current = null;
        locked.current = false;
        setBusy(false);
      }
    }
  };
  const chooseViewerKey = async (fifths: number | null) => {
    if (!original.current || measure || fifths === viewerKey) return;
    // Every preview starts from the input so key changes cannot stack or change octave.
    await open(original.current, { fifths, pageIndex: session.current.page });
  };
  const cancelOpen = () => {
    opening.current = null;
    candidate.current?.dispose();
    candidate.current = null;
    locked.current = false;
    setBusy(false);
    dispatch({ type: 'finishOperation', operationId: workspace.activeOperationId ?? '' });
  };
  const run = async (task: (client: EngineClient) => Promise<void>) => {
    const client = active.current;
    if (!client || locked.current) return;
    locked.current = true;
    setBusy(true);
    setError('');
    try {
      await task(client);
    } catch (cause) {
      if (
        cause instanceof EngineClientError &&
        ['ENGINE_CRASH', 'ENGINE_TIMEOUT', 'ENGINE_UNAVAILABLE'].includes(cause.code)
      )
        setCrashed(true);
      if (active.current === client)
        setError(
          cause instanceof Error ? cause.message : 'The score operation could not be completed.',
        );
    } finally {
      locked.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  const execute = (command: Command) =>
    run(async (client) => {
      const response = await rpc(
        client,
        'execute',
        { command },
        { expectedRevision: session.current.revision },
      );
      if (response.result.changed) await refresh(client, response);
      else {
        setSelected(response.result.selection?.id ?? null);
        setHits([]);
      }
    });
  const history = (method: 'undo' | 'redo') =>
    run(async (client) => {
      const response = await rpc(
        client,
        method,
        {},
        { expectedRevision: session.current.revision },
      );
      await refresh(client, response);
    });
  const chooseMeasure = (index: number) =>
    run(async (client) => {
      const id = snapshot?.score.measureIds[index];
      if (!id) return;
      const result = await rpc(client, 'queryMeasure', { measureId: id }, {});
      if (active.current === client) {
        session.current.measureIndex = index;
        setMeasure(result.result);
        setSelected(null);
        setHits([]);
      }
    });
  const choosePage = (index: number) =>
    run(async (client) => {
      if (!layout) return;
      let rendered = pages.get(index);
      if (rendered === undefined) {
        const result = await rpc(
          client,
          'renderPage',
          { page: index, layoutRevision: layout.layoutRevision },
          {},
        );
        rendered = result.result.svg;
      }
      if (active.current === client) {
        pages.set(index, rendered);
        session.current.page = index;
        setPage(index);
        setSvg(rendered);
        setSelected(null);
        setHits([]);
      }
    });
  const select = (id: string | null, measureId?: string) =>
    run(async (client) => {
      if (measureId && measureId !== measure?.id) {
        const detail = await rpc(client, 'queryMeasure', { measureId }, {});
        setMeasure(detail.result);
        session.current.measureIndex = snapshot?.score.measureIds.indexOf(measureId) ?? 0;
      }
      await rpc(client, 'select', { id }, {});
      if (active.current === client) setSelected(id);
    });
  const [hits, setHits] = useState<{ id: string; label: string; measureId?: string }[]>([]);
  const hitTest = async (x: number, y: number): Promise<NoteView | null> => {
    let picked: NoteView | null = null;
    await run(async (client) => {
      if (!layout) return;
      const result = await rpc(
        client,
        'hitTest',
        { page, x, y, layoutRevision: layout.layoutRevision },
        {},
      );
      const candidates = result.result.candidates.sort(
        (a, b) => a.bounds.width * a.bounds.height - b.bounds.width * b.bounds.height,
      );
      setHits(
        candidates.map(({ id, label, measureId }) => ({
          id,
          label,
          ...(measureId ? { measureId } : {}),
        })),
      );
      if (candidates[0]) {
        const measureId = candidates[0].measureId;
        let pickedMeasure = measure;
        if (measureId && measureId !== measure?.id) {
          const detail = await rpc(client, 'queryMeasure', { measureId }, {});
          setMeasure(detail.result);
          pickedMeasure = detail.result;
          session.current.measureIndex = snapshot?.score.measureIds.indexOf(measureId) ?? 0;
        }
        await rpc(client, 'select', { id: candidates[0].id }, {});
        setSelected(candidates[0].id);
        picked =
          pickedMeasure?.events
            .flatMap((event) => event.notes)
            .find((note) => note.id === candidates[0]?.id) ?? null;
      }
    });
    return picked;
  };
  const exportBytes = async (client: EngineClient, format: FileFormat) => {
    const result = await rpc(
      client,
      'export',
      { format },
      { expectedRevision: session.current.revision },
    );
    const validation = createEngineClient();
    try {
      await rpc(validation, 'initialize', {}, {});
      const reopened = await rpc(
        validation,
        'open',
        { name: result.result.filename, format, bytes: result.result.bytes },
        {},
      );
      const current = await rpc(client, 'snapshot', {}, {});
      if (
        !current.result.score.styleSignature ||
        !current.result.score.notationSignature ||
        current.result.score.notationSignature !==
          reopened.result.snapshot.score.notationSignature ||
        current.result.score.styleSignature !== reopened.result.snapshot.score.styleSignature ||
        JSON.stringify(current.result.score.linkedPartSignatures) !==
          JSON.stringify(reopened.result.snapshot.score.linkedPartSignatures)
      )
        throw new Error('Export changed score styles or linked parts');
      if (
        JSON.stringify(current.result.score.parts) !==
          JSON.stringify(reopened.result.snapshot.score.parts) ||
        JSON.stringify(current.result.score.staves) !==
          JSON.stringify(reopened.result.snapshot.score.staves)
      )
        throw new Error('Export changed instruments or staff configuration');
      if (
        reopened.result.summary.measureCount !== current.result.score.measureIds.length ||
        reopened.result.summary.staffCount !== current.result.score.staves.length
      )
        throw new Error('Export changed score structure');
      // Independently compare musical projections; IDs, bounds and layout are derived.
      const semantic = (measure: MeasureView) =>
        JSON.stringify({
          actualDuration: measure.actualDuration,
          timeSignature: measure.timeSignature,
          events: measure.events.map((event) => ({
            staff: event.staffId,
            voice: event.voice,
            offset: event.offset,
            duration: event.duration,
            kind: event.kind,
            articulations: event.articulations,
            notes: event.notes.map((note) => ({
              pitch: note.soundingMidi,
              written: note.writtenPitch,
            })),
            harmonies: event.harmonies.map((harmony) => ({
              text: harmony.plainText,
              root: harmony.root,
            })),
            lyrics: event.lyrics.map((lyric) => ({
              verse: lyric.verse,
              text: lyric.plainText,
              syllabic: lyric.syllabic,
              melisma: lyric.hasMelisma,
            })),
          })),
        });
      for (let index = 0; index < current.result.score.measureIds.length; index++) {
        const left = current.result.score.measureIds[index],
          right = reopened.result.snapshot.score.measureIds[index];
        if (!left || !right) throw new Error('Export measure missing');
        const [expected, actual] = await Promise.all([
          rpc(client, 'queryMeasure', { measureId: left }, {}),
          rpc(validation, 'queryMeasure', { measureId: right }, {}),
        ]);
        if (semantic(expected.result) !== semantic(actual.result))
          throw new Error('Export changed score semantics');
      }
    } finally {
      validation.dispose();
    }
    return result;
  };
  const download = (format: FileFormat) =>
    run(async (client) => {
      const operationId = crypto.randomUUID();
      dispatch({ type: 'beginOperation', operationId, status: 'exporting' });
      try {
        const result = await exportBytes(client, format);
        if (
          result.result.warnings.length &&
          !window.confirm(`${result.result.warnings.join(' ')} Continue with download?`)
        )
          return;
        const url = URL.createObjectURL(
          new Blob([result.result.bytes], { type: result.result.mime }),
        );
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = result.result.filename;
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(url), 30_000);
        dispatch({
          type: 'exportOffered',
          operationId,
          sessionId: client.sessionId,
          expectedRevision: result.revision,
          contentToken: result.result.contentToken,
        });
      } finally {
        dispatch({ type: 'finishOperation', operationId });
      }
    });
  const close = () => {
    if (
      locked.current ||
      (dirty && !window.confirm('Discard edits that have not been downloaded?'))
    )
      return;
    active.current?.dispose();
    active.current = null;
    original.current = null;
    setCrashed(false);
    setSnapshot(null);
    setMeasure(null);
    pages.clear();
    setSvg('');
    setLayout(null);
    dispatch({ type: 'closeDocument' });
  };
  const restoreRecovery = async (file: File) => {
    if (await open(file, { edit: true })) {
      const client = active.current;
      if (!client) return;
      dispatch({
        type: 'recoveryRestored',
        sessionId: client.sessionId,
        filename: file.name,
        revision: session.current.revision,
        contentToken: session.current.token,
      });
    }
  };
  const checkpoint = async () => {
    let saved: Awaited<ReturnType<typeof exportBytes>> | null = null;
    await run(async (client) => {
      saved = await exportBytes(client, 'mscz');
    });
    return saved === null ? null : (saved as Awaited<ReturnType<typeof exportBytes>>).result;
  };
  return {
    workspace,
    ready,
    initializing,
    busy,
    error,
    setError,
    snapshot,
    layout,
    measure,
    page,
    viewerKey,
    chooseViewerKey,
    svg,
    selected,
    hits,
    setHits,
    dirty,
    initialize,
    open,
    cancelOpen,
    execute,
    history,
    chooseMeasure,
    choosePage,
    select,
    hitTest,
    download,
    close,
    exportBytes,
    active,
    session,
    run,
    checkpoint,
    restoreRecovery,
    buildId: buildId.current,
    crashed,
    reopenOriginal: async () => {
      if (original.current) await open(original.current);
    },
    downloadOriginal: () => {
      if (!original.current) return;
      const url = URL.createObjectURL(original.current);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = original.current.name;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    },
  };
}
