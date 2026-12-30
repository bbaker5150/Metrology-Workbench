import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import StorageGate from './StorageGate';
import { CONTAINERS } from './sharepoint/spStore';
import { getDeviceKey } from '../modules/uncertainty/utils/deviceKey';

const readyStore = (overrides = {}) => ({
  prefix: 'Uncertainty',
  currentUser: vi.fn().mockResolvedValue({ id: 41, title: 'Analyst One' }),
  listExists: vi.fn().mockResolvedValue(true),
  ensureInstrumentSecurity: vi.fn().mockResolvedValue(undefined),
  provision: vi.fn(),
  ...overrides,
});

describe('SharePoint storage gate authentication', () => {
  it('displays an invalid hosting context without requesting or creating storage', async () => {
    const store = readyStore();
    render(<StorageGate store={store} startupError={new Error('Open the intended Firepit hosting web.')}><div>Private workspace</div></StorageGate>);
    await screen.findByText('Open the intended Firepit hosting web.');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(store.currentUser).not.toHaveBeenCalled();
    expect(store.provision).not.toHaveBeenCalled();
    expect(screen.queryByText('Private workspace')).toBeNull();
  });
  it('resolves the signed-in SharePoint user before mounting session data', async () => {
    const store = readyStore();
    render(
      <StorageGate store={store}>
        <div>Private workspace</div>
      </StorageGate>,
    );

    await screen.findByText('Private workspace');
    expect(store.currentUser).toHaveBeenCalledOnce();
    expect(store.currentUser.mock.invocationCallOrder[0]).toBeLessThan(
      store.listExists.mock.invocationCallOrder[0],
    );
    expect(getDeviceKey()).toBe('sharepoint-user:41');
  });

  it('does not render an empty workspace when SharePoint sign-in cannot be resolved', async () => {
    const store = readyStore({
      currentUser: vi.fn().mockRejectedValue(new Error('Sign in again')),
    });
    render(
      <StorageGate store={store}>
        <div>Private workspace</div>
      </StorageGate>,
    );

    await waitFor(() => expect(screen.getByText('Sign in again')).toBeInTheDocument());
    expect(screen.queryByText('Private workspace')).not.toBeInTheDocument();
    expect(store.listExists).not.toHaveBeenCalled();
  });

  it('opens the workspace only after an owner finishes an incomplete instrument migration', async () => {
    const store = readyStore({
      ensureInstrumentSecurity: vi.fn().mockRejectedValueOnce(new Error('Ask a site owner to finish migrating the shared instrument library.')).mockResolvedValue(undefined),
      provision: vi.fn().mockResolvedValue({ alreadyProvisioned: false }),
    });
    render(<StorageGate store={store}><div>Private workspace</div></StorageGate>);
    const finish = await screen.findByRole('button', { name: 'Finish instrument setup' });
    expect(screen.queryByText('Private workspace')).toBeNull();
    fireEvent.click(finish);
    await screen.findByText('Private workspace');
    expect(store.ensureInstrumentSecurity).toHaveBeenCalledTimes(2);
  });

  it('checks every list at once and opens only when all have answered', async () => {
    const answers = [];
    const store = readyStore({ listExists: vi.fn(() => new Promise(resolve => answers.push(resolve))) });
    render(<StorageGate store={store}><div>Private workspace</div></StorageGate>);
    await waitFor(() => expect(answers).toHaveLength(CONTAINERS.length));
    await act(async () => answers.slice(1).forEach(answer => answer(true)));
    expect(screen.queryByText('Private workspace')).toBeNull();
    answers[0](true);
    await screen.findByText('Private workspace');
  });

  it('shows the Site contents names for both missing instrument lists', async () => {
    const store = readyStore({
      listExists: vi.fn(async title => !['UncertaintyInstrumentDrafts', 'UncertaintyPublishedInstruments'].includes(title)),
    });
    render(<StorageGate store={store}><div>Private workspace</div></StorageGate>);
    expect(await screen.findByText('Uncertalytics - Instrument Drafts')).toBeInTheDocument();
    expect(screen.getByText('Uncertalytics - Published Instruments')).toBeInTheDocument();
    expect(screen.queryByText('Private workspace')).toBeNull();
  });
});

it('shows the branded loading screen while sign-in is pending', () => {
  const store = readyStore({ currentUser: () => new Promise(() => {}) });
  render(<StorageGate store={store}><div>Private workspace</div></StorageGate>);
  expect(screen.getByRole('status', { name: 'Loading Uncertalytics' })).toBeInTheDocument();
  expect(screen.getByRole('img', { name: 'NPSL' })).toBeInTheDocument();
  expect(screen.queryByText(/Checking SharePoint/)).toBeNull();
  expect(screen.queryByText('Private workspace')).toBeNull();
});
