import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/main';
const mocks = vi.hoisted(() => ({ rpc: vi.fn(), dispose: vi.fn() }));
afterEach(cleanup);
vi.mock('../src/engine/client', () => ({
  createEngineClient: () => ({ dispose: mocks.dispose }),
  rpc: mocks.rpc,
}));
beforeEach(() => {
  mocks.rpc.mockReset();
  mocks.dispose.mockReset();
  mocks.rpc.mockResolvedValue({ revision: 0, result: { buildId: 'test' } });
});

describe('landing screen', () => {
  it('enables the picker only after engine initialization succeeds', async () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Open a MuseScore file' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Choose file' })).toBeDisabled();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Choose file' })).toBeEnabled());
    expect(screen.getByRole('status')).toHaveTextContent(/Ready to open/i);
  });
  it('offers initialization retry and disposes the owned worker on unmount', async () => {
    mocks.rpc.mockRejectedValueOnce(new Error('Unavailable'));
    const view = render(<App />);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Retry engine' })).toBeInTheDocument(),
    );
    expect(screen.getByRole('button', { name: 'Choose file' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Retry engine' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Choose file' })).toBeEnabled());
    view.unmount();
    expect(mocks.dispose).toHaveBeenCalled();
  });
});
