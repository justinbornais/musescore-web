import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { describe, expect, it } from 'vitest';
import { App } from '../src/main';

describe('landing screen', () => {
  it('clearly reports that score editing is unavailable until the engine is built', () => {
    render(<App />);
    expect(screen.getByRole('heading', { name: 'Open a MuseScore file' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Choose file' })).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent(/engine is being built/i);
  });
});
