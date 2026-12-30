// Trusted local integration harness, never part of the published application.
import create from '/webmscore.lib.js';
onmessage = async ({ data }) => {
  let stage = 'initialize';
  try {
    const module = await create({ print: () => {}, printErr: () => {} });
    module._init(0, 0);
    const decode = (pointer, binary = false) => {
      const heap = module.HEAPU8;
      if (!Number.isInteger(pointer) || pointer <= 0 || pointer > heap.length - 8)
        throw new Error('Invalid result');
      const view = new DataView(heap.buffer, pointer, 8);
      const code = view.getInt32(0, true),
        length = view.getUint32(4, true);
      if (length > 32 * 1024 * 1024 || length > heap.length - pointer - 8)
        throw new Error('Invalid result size');
      const bytes = heap.slice(pointer + 8, pointer + 8 + length);
      module._free(pointer);
      if (code !== 0) throw new Error('Native rejection');
      return binary ? bytes : JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    };
    const open = (bytes, format) => {
      const meta = new TextEncoder().encode(
        JSON.stringify({ sessionId: 'native-harness', name: `fixture.${format}`, format }),
      );
      const metadata = module._malloc(meta.length),
        input = module._malloc(bytes.byteLength);
      module.HEAPU8.set(meta, metadata);
      module.HEAPU8.set(new Uint8Array(bytes), input);
      try {
        const opened = decode(module._mw_open(metadata, meta.length, input, bytes.byteLength));
        if (!Number.isInteger(opened.handle) || opened.handle <= 0)
          throw new Error('Invalid handle');
        return opened;
      } finally {
        module._free(metadata);
        module._free(input);
      }
    };
    let opened = open(data.bytes, data.format ?? 'mscz');
    let sequence = 0;
    let revision = 0;
    const dispatch = (method, params) => {
      const encoded = new TextEncoder().encode(
        JSON.stringify({
          protocol: 1,
          requestId: `harness:${++sequence}`,
          sessionId: 'native-harness',
          expectedRevision: revision,
          method,
          params,
        }),
      );
      const pointer = module._malloc(encoded.length);
      module.HEAPU8.set(encoded, pointer);
      try {
        const response = decode(module._mw_dispatch(opened.handle, pointer, encoded.length));
        if (!response.ok) throw new Error('Native dispatch rejected');
        revision = response.revision;
        return response.result;
      } finally {
        module._free(pointer);
      }
    };
    const snapshot = dispatch('snapshot', {});
    let events = 0,
      notes = 0;
    for (const measureId of snapshot.score.measureIds) {
      const measure = dispatch('queryMeasure', { measureId });
      events += measure.events.length;
      for (const event of measure.events) notes += event.notes.length;
    }
    const layout = dispatch('layout', {});
    const tested = [];
    let historyBounded = false;
    if (data.commands) {
      const first = () => {
        const snapshot = dispatch('snapshot', {});
        return dispatch('queryMeasure', { measureId: snapshot.score.measureIds[0] });
      };
      const run = (kind, create, verify) => {
        stage = `${kind}:execute`;
        const baseline = dispatch('snapshot', {}).contentToken;
        const result = dispatch('execute', { command: create(first()) });
        if (
          !result.changed ||
          result.contentToken === baseline ||
          !verify(first(), dispatch('snapshot', {}))
        )
          throw new Error('Edit invariant failed');
        const editedToken = result.contentToken;
        stage = `${kind}:undo`;
        const undo = dispatch('undo', {});
        if (undo.contentToken !== baseline) throw new Error('Undo token failed');
        stage = `${kind}:redo`;
        const redo = dispatch('redo', {});
        if (redo.contentToken !== editedToken || !verify(first(), dispatch('snapshot', {})))
          throw new Error('Redo failed');
        const styles = decode(module._mw_styleAudit(opened.handle));
        const signature = dispatch('snapshot', {}).score.notationSignature;
        stage = `${kind}:export`;
        const exportRequest = new TextEncoder().encode(
          JSON.stringify({
            protocol: 1,
            requestId: `harness:${++sequence}`,
            sessionId: 'native-harness',
            expectedRevision: revision,
            method: 'export',
            params: { format: 'mscz' },
          }),
        );
        const exportPointer = module._malloc(exportRequest.length);
        module.HEAPU8.set(exportRequest, exportPointer);
        let exported;
        try {
          exported = decode(
            module._mw_export(opened.handle, exportPointer, exportRequest.length),
            true,
          );
        } finally {
          module._free(exportPointer);
        }
        decode(module._mw_close(opened.handle));
        opened = open(exported.buffer, 'mscz');
        revision = 0;
        const afterStyles = decode(module._mw_styleAudit(opened.handle));
        const differences = Object.keys(styles).filter(
          (key) => JSON.stringify(styles[key]) !== JSON.stringify(afterStyles[key]),
        );
        if (differences.length)
          throw new Error(
            JSON.stringify(
              differences.map((key) => ({
                styleIndex: key,
                before: styles[key].value,
                after: afterStyles[key].value,
              })),
            ),
          );
        if (!verify(first(), dispatch('snapshot', {})))
          throw new Error('Native export/reopen changed the edit');
        if (dispatch('snapshot', {}).score.notationSignature !== signature)
          throw new Error('Native notation signature changed on export/reopen');
        decode(module._mw_close(opened.handle));
        opened = open(data.bytes, data.format ?? 'mscz');
        revision = 0;
        tested.push(kind);
      };
      run(
        'setPitch',
        (m) => ({
          kind: 'setPitch',
          noteId: m.events[0].notes[0].id,
          step: 'C',
          alter: 1,
          octave: 4,
        }),
        (m) => m.events[0].notes[0].soundingMidi === 61,
      );
      run(
        'shiftPitch',
        (m) => ({ kind: 'shiftPitch', noteId: m.events[0].notes[0].id, semitones: 1 }),
        (m) => m.events[0].notes[0].soundingMidi === 61,
      );
      run(
        'addChordTone',
        (m) => ({ kind: 'addChordTone', chordId: m.events[0].id, step: 'E', alter: 0, octave: 4 }),
        (m) => m.events[0].notes.length === 2,
      );
      run(
        'removeNote',
        (m) => ({ kind: 'removeNote', noteId: m.events[0].notes[0].id }),
        (m) => m.events[0].kind === 'rest',
      );
      run(
        'replaceRest',
        (m) => ({ kind: 'replaceRest', restId: m.events[1].id, step: 'D', alter: 0, octave: 4 }),
        (m) => m.events[1].notes[0]?.soundingMidi === 62,
      );
      run(
        'setDuration',
        (m) => ({ kind: 'setDuration', eventId: m.events[0].id, denominator: 2, dots: 0 }),
        (m) => m.events[0].duration.numerator / m.events[0].duration.denominator === 0.5,
      );
      run(
        'setHarmony',
        (m) => ({ kind: 'setHarmony', anchorId: m.events[0].id, text: 'C7' }),
        (m) => m.events[0].harmonies[0]?.plainText === 'C7',
      );
      run(
        'setLyric',
        (m) => ({
          kind: 'setLyric',
          chordId: m.events[0].id,
          verse: 1,
          text: 'test',
          syllabic: 'single',
        }),
        (m) => m.events[0].lyrics[0]?.plainText === 'test',
      );
      run(
        'dragPitch',
        (m) => ({ kind: 'dragPitch', noteId: m.events[0].notes[0].id, steps: 1 }),
        (m) => m.events[0].notes[0].soundingMidi === 62,
      );
      for (const articulation of ['accent', 'staccato', 'tenuto', 'marcato'])
        run(
          `articulation:${articulation}`,
          (m) => ({ kind: 'setArticulation', chordId: m.events[0].id, articulation }),
          (m) =>
            m.events[0].articulations.some((name) => name.toLowerCase().includes(articulation)),
        );
      for (const text of ['Eb', 'E♭', 'Eb7/Gb'])
        run(
          `harmony:${text}`,
          (m) => ({ kind: 'setHarmony', anchorId: m.events[0].id, text }),
          (m) =>
            m.events[0].harmonies[0]?.root?.step === 'E' &&
            m.events[0].harmonies[0]?.root?.alter === -1,
        );
      run(
        'duration:breve',
        (m) => ({ kind: 'setDuration', eventId: m.events[0].id, denominator: 0.5, dots: 0 }),
        (m) => m.events[0].duration.numerator === m.events[0].duration.denominator,
      );
      run(
        'duration:append',
        () => {
          const state = dispatch('snapshot', {});
          const last = dispatch('queryMeasure', { measureId: state.score.measureIds.at(-1) });
          return { kind: 'setDuration', eventId: last.events[0].id, denominator: 0.5, dots: 0 };
        },
        (_, state) => state.score.measureIds.length === 3,
      );
      const prepareSlur = () => {
        const m = first();
        dispatch('execute', {
          command: { kind: 'replaceRest', restId: m.events[1].id, step: 'D', alter: 0, octave: 4 },
        });
      };
      prepareSlur();
      run(
        'setSlur',
        (m) => ({ kind: 'setSlur', chordId: m.events[0].id, enabled: true }),
        (m) => m.events[0].slurs.length === 1,
      );
      prepareSlur();
      dispatch('execute', {
        command: { kind: 'setSlur', chordId: first().events[0].id, enabled: true },
      });
      run(
        'removeSlur',
        (m) => ({ kind: 'setSlur', chordId: m.events[0].id, enabled: false }),
        (m) => m.events[0].slurs.length === 0,
      );
      run(
        'insertMeasures',
        () => ({ kind: 'insertMeasures', beforeMeasureId: null, count: 1 }),
        (_, s) => s.score.measureIds.length === 3,
      );
      run(
        'deleteMeasures',
        (m) => ({ kind: 'deleteMeasures', firstMeasureId: m.id, lastMeasureId: m.id }),
        (_, s) => s.score.measureIds.length === 1,
      );
    }
    if (data.history) {
      for (let index = 0; index < 105; index++) {
        const state = dispatch('snapshot', {}),
          detail = dispatch('queryMeasure', { measureId: state.score.measureIds[0] });
        dispatch('execute', {
          command: {
            kind: 'shiftPitch',
            noteId: detail.events[0].notes[0].id,
            semitones: index % 2 === 0 ? 1 : -1,
          },
        });
      }
      for (let index = 0; index < 100; index++) dispatch('undo', {});
      if (dispatch('snapshot', {}).canUndo) throw new Error('Native history cap failed');
      let rejected = false;
      try {
        dispatch('undo', {});
      } catch {
        rejected = true;
      }
      if (!rejected) throw new Error('Evicted history remained reachable');
      historyBounded = true;
    }
    decode(module._mw_close(opened.handle));
    postMessage({
      noDom: typeof window === 'undefined' && typeof document === 'undefined',
      measures: snapshot.score.measureIds.length,
      staves: snapshot.score.staves.length,
      linkedParts: snapshot.score.linkedPartSignatures?.length ?? 0,
      events,
      notes,
      pages: layout.pages.length,
      tested,
      historyBounded,
    });
  } catch (error) {
    postMessage({
      failed: true,
      stage: `${stage}: ${error instanceof Error ? error.stack?.slice(0, 1400) : 'native failure'}`,
    });
  }
};
