import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import UserManagement from './UserManagement';

const { setAdmin, setTeacher, users } = vi.hoisted(() => ({
  setAdmin: vi.fn(),
  setTeacher: vi.fn(),
  users: [
    { uid: 1, email: 'user@example.com', isAdmin: false, isTeacher: false },
    { uid: 2, email: 'teacher@example.com', isAdmin: false, isTeacher: true },
    { uid: 3, email: 'admin@example.com', isAdmin: true, isTeacher: false },
    { uid: 4, email: 'both@example.com', isAdmin: true, isTeacher: true },
  ],
}));

vi.mock('../hooks/useUsers', () => ({
  useFetchUsers: () => ({ data: users, loading: false }),
  useSearchUser: () => vi.fn(),
  useSetAdmin: () => setAdmin,
  useSetTeacher: () => setTeacher,
}));

const row = (email: string) => {
  const element = screen.getByText(email).closest('tr');
  if (!element) throw new Error(`Missing row for ${email}`);
  return within(element);
};

beforeEach(() => {
  setAdmin.mockReset();
  setTeacher.mockReset();
});

afterEach(cleanup);

describe('Manage Users role control', () => {
  it('defaults each row to Teacher and derives both actions from the corresponding role', () => {
    render(<UserManagement />);

    for (const user of users) {
      const userRow = row(user.email);
      expect(userRow.getByRole('button', { name: user.isTeacher ? 'Remove Teacher' : 'Make Teacher' })).toBeTruthy();
      fireEvent.click(userRow.getByRole('button', { name: `Choose role for ${user.email}` }));
      fireEvent.click(userRow.getByRole('menuitem', { name: user.isAdmin ? 'Remove Admin' : 'Make Admin' }));
      expect(userRow.getByRole('button', { name: user.isAdmin ? 'Remove Admin' : 'Make Admin' })).toBeTruthy();
    }
  });

  it('supports keyboard selection and Escape while retaining independent row selections', () => {
    render(<UserManagement />);
    const first = row('user@example.com');
    const second = row('teacher@example.com');
    const toggle = first.getByRole('button', { name: 'Choose role for user@example.com' });

    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    fireEvent.keyDown(first.getByRole('menuitem', { name: 'Make Admin' }), { key: 'Escape' });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(toggle);

    fireEvent.click(toggle);
    fireEvent.keyDown(first.getByRole('menuitem', { name: 'Make Teacher' }), { key: 'ArrowDown' });
    expect(document.activeElement).toBe(first.getByRole('menuitem', { name: 'Make Admin' }));
    fireEvent.click(first.getByRole('menuitem', { name: 'Make Admin' }));
    expect(first.getByRole('button', { name: 'Make Admin' })).toBeTruthy();
    expect(second.getByRole('button', { name: 'Remove Teacher' })).toBeTruthy();
    expect(document.activeElement).toBe(toggle);
  });

  it('cancels without changes and retains Admin selection after confirming', async () => {
    setAdmin.mockResolvedValue({ ...users[0], isAdmin: true });
    render(<UserManagement />);
    const userRow = row('user@example.com');
    fireEvent.click(userRow.getByRole('button', { name: 'Choose role for user@example.com' }));
    fireEvent.click(userRow.getByRole('menuitem', { name: 'Make Admin' }));
    fireEvent.click(userRow.getByRole('button', { name: 'Make Admin' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(setAdmin).not.toHaveBeenCalled();
    expect(setTeacher).not.toHaveBeenCalled();

    fireEvent.click(userRow.getByRole('button', { name: 'Make Admin' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(userRow.getByRole('button', { name: 'Remove Admin' })).toBeTruthy());
    expect(setAdmin).toHaveBeenCalledWith(1, true);
    expect(setTeacher).not.toHaveBeenCalled();
  });

  it('preserves the warning and mutation when removing Teacher', async () => {
    setTeacher.mockResolvedValue({ ...users[1], isTeacher: false });
    render(<UserManagement />);
    const userRow = row('teacher@example.com');
    fireEvent.click(userRow.getByRole('button', { name: 'Remove Teacher' }));
    expect(screen.getByText(/This also removes all instructor assignments/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(userRow.getByRole('button', { name: 'Make Teacher' })).toBeTruthy());
    expect(setTeacher).toHaveBeenCalledWith(2, false);
    expect(setAdmin).not.toHaveBeenCalled();
  });
});
