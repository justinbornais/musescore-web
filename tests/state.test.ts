import { describe, expect, it } from 'vitest';
import { initialWorkspaceState, reduceWorkspace } from '../src/domain/state';

const readyDocument = {
  status: 'ready' as const,
  sessionId: 's1',
  filename: 'score.mscz',
  revision: 0,
  contentToken: 'opened',
  cleanToken: 'opened',
};

function openReady() {
  const opening = reduceWorkspace(initialWorkspaceState, {
    type: 'beginOpen',
    operationId: 'open-1',
    candidateName: readyDocument.filename,
  });
  return reduceWorkspace(opening, {
    type: 'openCommitted',
    operationId: 'open-1',
    document: readyDocument,
  });
}

describe('workspace document state', () => {
  it('preserves the current document when a candidate open fails', () => {
    const current = openReady();
    const opening = reduceWorkspace(current, {
      type: 'beginOpen',
      operationId: 'open-2',
      candidateName: 'new.mscz',
    });
    expect(opening.document).toEqual(readyDocument);
    const failed = reduceWorkspace(opening, {
      type: 'failOperation',
      operationId: 'open-2',
      error: { code: 'INVALID_FILE', message: 'Invalid file', retryable: false },
    });
    expect(failed.document).toEqual(readyDocument);
    expect(failed.operation.status).toBe('error');
  });

  it('ignores stale operation completions after a newer candidate starts', () => {
    const first = reduceWorkspace(initialWorkspaceState, {
      type: 'beginOpen',
      operationId: 'open-1',
      candidateName: 'first.mscz',
    });
    const second = reduceWorkspace(first, {
      type: 'beginOpen',
      operationId: 'open-2',
      candidateName: 'second.mscz',
    });
    expect(
      reduceWorkspace(second, {
        type: 'openCommitted',
        operationId: 'open-1',
        document: readyDocument,
      }),
    ).toBe(second);
    expect(
      reduceWorkspace(second, {
        type: 'failOperation',
        operationId: 'open-1',
        error: { code: 'INVALID_FILE', message: 'stale', retryable: false },
      }),
    ).toBe(second);
    expect(reduceWorkspace(second, { type: 'finishOperation', operationId: 'open-1' })).toBe(
      second,
    );
  });

  it('tracks dirty history tokens independently of monotonically increasing revisions', () => {
    let state = openReady();
    state = reduceWorkspace(state, {
      type: 'contentChanged',
      sessionId: 's1',
      revision: 1,
      contentToken: 'edited',
    });
    expect(state.document).toMatchObject({
      revision: 1,
      contentToken: 'edited',
      cleanToken: 'opened',
    });
    state = reduceWorkspace(state, {
      type: 'contentChanged',
      sessionId: 's1',
      revision: 2,
      contentToken: 'opened',
    });
    expect(state.document).toMatchObject({
      revision: 2,
      contentToken: 'opened',
      cleanToken: 'opened',
    });
    expect(
      reduceWorkspace(state, {
        type: 'contentChanged',
        sessionId: 's1',
        revision: 1,
        contentToken: 'old',
      }),
    ).toBe(state);
    expect(
      reduceWorkspace(state, {
        type: 'contentChanged',
        sessionId: 'old-session',
        revision: 99,
        contentToken: 'wrong',
      }),
    ).toBe(state);
  });

  it('locks content changes during export and marks the frozen token clean', () => {
    const changed = reduceWorkspace(openReady(), {
      type: 'contentChanged',
      sessionId: 's1',
      revision: 1,
      contentToken: 'edited',
    });
    const exporting = reduceWorkspace(changed, {
      type: 'beginOperation',
      operationId: 'export-1',
      status: 'exporting',
    });
    expect(
      reduceWorkspace(exporting, {
        type: 'contentChanged',
        sessionId: 's1',
        revision: 2,
        contentToken: 'newer',
      }),
    ).toBe(exporting);
    const offered = reduceWorkspace(exporting, {
      type: 'exportOffered',
      operationId: 'export-1',
      sessionId: 's1',
      expectedRevision: 1,
      contentToken: 'edited',
    });
    expect(offered.document).toMatchObject({ contentToken: 'edited', cleanToken: 'edited' });
    expect(offered.activeOperationId).toBeNull();
  });

  it('ignores stale or future export acknowledgments', () => {
    const state = openReady();
    const exporting = reduceWorkspace(state, {
      type: 'beginOperation',
      operationId: 'export-2',
      status: 'exporting',
    });
    expect(
      reduceWorkspace(exporting, {
        type: 'exportOffered',
        operationId: 'old',
        sessionId: 's1',
        expectedRevision: 0,
        contentToken: 'old-export',
      }),
    ).toBe(exporting);
    expect(
      reduceWorkspace(exporting, {
        type: 'exportOffered',
        operationId: 'export-2',
        sessionId: 's1',
        expectedRevision: 1,
        contentToken: 'future',
      }),
    ).toBe(exporting);
  });

  it('marks recovered documents dirty and closes to idle', () => {
    const recovered = reduceWorkspace(initialWorkspaceState, {
      type: 'recoveryRestored',
      sessionId: 's2',
      filename: 'recover.mscz',
      revision: 0,
      contentToken: 'recovered',
    });
    expect(recovered.document).toMatchObject({
      status: 'ready',
      contentToken: 'recovered',
      cleanToken: null,
    });
    expect(reduceWorkspace(recovered, { type: 'closeDocument' })).toEqual(initialWorkspaceState);
  });
});
