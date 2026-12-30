import type { AppError, DocumentState, OperationState } from './contracts';

export interface WorkspaceState {
  document: DocumentState;
  operation: OperationState;
}

export const initialWorkspaceState: WorkspaceState = {
  document: { status: 'idle' },
  operation: { status: 'idle' },
};

export type WorkspaceAction =
  | { type: 'beginOpen'; candidateName: string }
  | { type: 'beginOperation'; status: 'initializing' | 'mutating' | 'layout' | 'exporting' }
  | { type: 'failOperation'; error: AppError }
  | { type: 'finishOperation' }
  | {
      type: 'openCommitted';
      document: Extract<DocumentState, { status: 'ready' }>;
    }
  | { type: 'contentChanged'; sessionId: string; revision: number; contentToken: string }
  | { type: 'exportOffered'; sessionId: string; expectedRevision: number }
  | {
      type: 'recoveryRestored';
      sessionId: string;
      filename: string;
      revision: number;
      contentToken: string;
    }
  | { type: 'engineCrashed'; filename: string; recoveryAvailable: boolean }
  | { type: 'closeDocument' };

/** Pure UI projection reducer. The native document remains authoritative. */
export function reduceWorkspace(state: WorkspaceState, action: WorkspaceAction): WorkspaceState {
  switch (action.type) {
    case 'beginOpen':
      return { ...state, operation: { status: 'opening', candidateName: action.candidateName } };
    case 'beginOperation':
      return { ...state, operation: { status: action.status } };
    case 'failOperation':
      return { ...state, operation: { status: 'error', error: action.error } };
    case 'finishOperation':
      return { ...state, operation: { status: 'idle' } };
    case 'openCommitted':
      return { document: action.document, operation: { status: 'idle' } };
    case 'contentChanged': {
      const document = state.document;
      if (document.status !== 'ready' || document.sessionId !== action.sessionId) return state;
      if (action.revision <= document.revision || action.contentToken === document.contentToken)
        return state;
      return {
        ...state,
        document: { ...document, revision: action.revision, contentToken: action.contentToken },
        operation: { status: 'idle' },
      };
    }
    case 'exportOffered': {
      const document = state.document;
      if (
        document.status !== 'ready' ||
        document.sessionId !== action.sessionId ||
        document.revision !== action.expectedRevision
      )
        return state;
      return {
        ...state,
        document: { ...document, cleanToken: document.contentToken },
        operation: { status: 'idle' },
      };
    }
    case 'recoveryRestored':
      return {
        document: {
          status: 'ready',
          sessionId: action.sessionId,
          filename: action.filename,
          revision: action.revision,
          contentToken: action.contentToken,
          cleanToken: null,
        },
        operation: { status: 'idle' },
      };
    case 'engineCrashed':
      return {
        document: {
          status: 'crashed',
          filename: action.filename,
          recoveryAvailable: action.recoveryAvailable,
        },
        operation: { status: 'idle' },
      };
    case 'closeDocument':
      return { document: { status: 'idle' }, operation: { status: 'idle' } };
  }
}
