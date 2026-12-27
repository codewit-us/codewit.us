// codewit/client/src/utils/UserManagement.tsx
import React, { useState, useEffect, useRef } from 'react';
import { AcademicCapIcon, ChevronDownIcon, MagnifyingGlassIcon, ShieldCheckIcon, ShieldExclamationIcon } from '@heroicons/react/24/outline';
import { User } from '@codewit/interfaces';
import { useFetchUsers, useSearchUser, useSetAdmin, useSetTeacher } from '../hooks/useUsers';

type Role = 'admin' | 'teacher';

const RoleControl: React.FC<{
  user: User;
  role: Role;
  onSelect: (role: Role) => void;
  onAction: () => void;
}> = ({ user, role, onSelect, onAction }) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const hasRole = (value: Role) => value === 'admin' ? user.isAdmin : user.isTeacher;
  const label = (value: Role) => `${hasRole(value) ? 'Remove' : 'Make'} ${value === 'admin' ? 'Admin' : 'Teacher'}`;
  const icon = (value: Role) => value === 'teacher'
    ? <AcademicCapIcon className="h-5 w-5 mr-2" />
    : hasRole(value) ? <ShieldExclamationIcon className="h-5 w-5 mr-2" /> : <ShieldCheckIcon className="h-5 w-5 mr-2" />;

  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
    const closeOutside = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', closeOutside);
    return () => document.removeEventListener('mousedown', closeOutside);
  }, [open]);

  const closeMenu = () => {
    setOpen(false);
    toggleRef.current?.focus();
  };

  const handleMenuKey = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeMenu();
    } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      const items = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []);
      const current = items.indexOf(document.activeElement as HTMLButtonElement);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
        : (current + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items[next]?.focus();
    } else if (event.key === 'Tab') {
      closeMenu();
    }
  };

  const color = hasRole(role) ? 'bg-red-500 hover:bg-red-600' : 'bg-green-500 hover:bg-green-600';
  return (
    <div className="relative inline-flex text-left" ref={containerRef}>
      <button type="button" className={`inline-flex items-center w-40 px-3 py-1 rounded-l-md text-sm leading-5 text-white ${color}`} onClick={onAction}>
        {icon(role)}{label(role)}
      </button>
      <button
        type="button"
        ref={toggleRef}
        aria-label={`Choose role for ${user.email}`}
        aria-haspopup="menu"
        aria-expanded={open}
        className={`px-2 py-1 border-l border-white/30 rounded-r-md text-white ${color}`}
        onClick={() => setOpen(value => !value)}
      >
        <ChevronDownIcon className="h-5 w-5" />
      </button>
      {open && (
        <div ref={menuRef} role="menu" aria-label={`Role actions for ${user.email}`} onKeyDown={handleMenuKey} className="absolute right-0 top-full z-20 mt-1 w-48 rounded-md bg-gray-700 shadow-lg">
          {(['teacher', 'admin'] as const).map(value => (
            <button
              key={value}
              type="button"
              role="menuitem"
              className="flex w-full items-center px-3 py-2 text-sm text-white hover:bg-gray-600 focus:bg-gray-600"
              onClick={() => { onSelect(value); closeMenu(); }}
            >
              {icon(value)}{label(value)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

interface ModalProps {
  user: User;
  onClose: () => void;
  onSave: () => void;
  role: Role;
}

const Modal: React.FC<ModalProps> = ({ user, onClose, onSave, role }) => (
  <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center p-4">
    <div className="bg-gray-800 p-6 rounded-lg space-y-4 w-full max-w-md">
      <h2 className="text-white text-lg font-semibold">Change {role === 'admin' ? 'Admin' : 'Teacher'} Status</h2>
      <p className="text-white">
        Are you sure you want to {(role === 'admin' ? user.isAdmin : user.isTeacher) ? 'remove' : 'assign'} {role} rights {role === 'admin' ? 'to' : 'for'} {user.email}?
        {role === 'teacher' && user.isTeacher && ' This also removes all instructor assignments.'}
      </p>
      <div className="flex justify-end space-x-2">
        <button onClick={onClose} className="bg-gray-500 hover:bg-gray-600 text-white px-4 py-2 rounded">Cancel</button>
        <button onClick={onSave} className="bg-blue-500 hover:bg-blue-600 text-white px-4 py-2 rounded">Confirm</button>
      </div>
    </div>
  </div>
);

const UserManagement: React.FC = () => {
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filteredUsers, setFilteredUsers] = useState<User[]>([]);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [showModal, setShowModal] = useState<boolean>(false);
  const [page, setPage] = useState(0);
  const [role, setRole] = useState<Role>('admin');
  const [selectedRoles, setSelectedRoles] = useState<Record<number, Role>>({});


  const searchUser = useSearchUser();
  const setAdmin = useSetAdmin();
  const setTeacher = useSetTeacher();
  const { data: allUsers, loading } = useFetchUsers();
  const pageSize = 10;
  const goToPage = (n: number) => {
    setPage(n);
  };
  const totalPages = Math.max(1, Math.ceil((filteredUsers?.length ?? 0) / pageSize));

  useEffect(() => {
    if (Array.isArray(allUsers) && allUsers.length) {
      setFilteredUsers(allUsers); 
      setPage(0);
    }
  }, [allUsers]);

  const handleSearch = async () => {
    if (!searchQuery.trim()) {
      // Empty search = reset to full list
      setFilteredUsers(allUsers ?? []);
      return; 
    }

    if (loading) return;
    
    try {
      const response = await searchUser(searchQuery);
      if (Array.isArray(response)) {
        setFilteredUsers(response);
      } else {
        setFilteredUsers([response]);
      }
      setPage(0);
    } catch (error: any) {
      if (error.response && error.response.status === 404) {
        setFilteredUsers([]);
      } else {
        console.error('Error searching for users:', error);
      }
    }
  };

  const toggleRole = (user: User, selectedRole: Role) => {
    setCurrentUser(user);
    setRole(selectedRole);
    setShowModal(true);
  };

  const saveAdminStatus = async () => {
    try {
      if (currentUser) {
        const updatedUser = role === 'admin'
          ? await setAdmin(currentUser.uid, !currentUser.isAdmin)
          : await setTeacher(currentUser.uid, !currentUser.isTeacher);
        setFilteredUsers(prevUsers =>
          prevUsers.map(user => user.uid === updatedUser.uid ? updatedUser : user)
        );
        window.dispatchEvent(new Event('auth:changed'));
        setShowModal(false);
      }
    } catch (error) {
      console.error('Error updating user role:', error);
      alert('An error occurred while updating the user role.');
    }
  };

  return (
    <div 
      className="flex flex-col items-center w-full h-full bg-zinc-900 p-6 overflow-y-auto"
    >
      <div className="mb-6 w-full max-w-7xl">
        <div className="flex">
          <input
            type="text"
            className="w-full md:w-64 py-2 px-5 border border-gray-600 rounded-l-md focus:outline-none focus:ring-2 focus:ring-blue-500 bg-gray-700 text-white"
            placeholder="Search by email"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <button
            className="bg-accent-500 hover:bg-accent-600 text-white p-2 px-3 rounded-r-md disabled:opacity-50"
            onClick={handleSearch}
            disabled={loading}
          >
            <MagnifyingGlassIcon className="h-5 w-5" />
          </button>
        </div>
      </div>

      {loading && (
        <div className="flex items-center justify-center my-8 text-blue-400 font-medium">
          <svg
            className="h-6 w-6 animate-spin"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
          >
            <circle cx="12" cy="12" r="10" strokeWidth="4" opacity=".25" />
            <path
              d="M22 12a10 10 0 0 1-10 10"
              strokeWidth="4"
              strokeLinecap="round"
              opacity=".75"
            />
          </svg>
          <span className="ml-3">Loading users…</span>
        </div>
      )}
      
      <div className="w-full max-w-7xl bg-gray-800 shadow rounded-lg">
        <div>
          <table className="min-w-full table-fixed w-full">
            <thead className="bg-gray-700">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-white uppercase tracking-wider">
                  Email
                </th>
                <th className="px-6 py-3 text-center text-xs font-medium text-white uppercase tracking-wider">
                  Role
                </th>
                <th className="px-6 py-3 text-right text-xs font-medium text-white uppercase tracking-wider">
                  Actions
                </th>
              </tr>
            </thead>     
            <tbody className="bg-gray-800 divide-y divide-gray-700">
              {filteredUsers
                .slice(page * pageSize, (page + 1) * pageSize)
                .map((user) => (
                <tr key={user.uid}>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-300">
                    {user.email}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-center text-sm text-gray-300">
                    {[user.isAdmin && 'Admin', user.isTeacher && 'Teacher'].filter(Boolean).join(', ') || 'User'}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                    <RoleControl
                      user={user}
                      role={selectedRoles[user.uid] ?? 'teacher'}
                      onSelect={selectedRole => setSelectedRoles(previous => ({ ...previous, [user.uid]: selectedRole }))}
                      onAction={() => toggleRole(user, selectedRoles[user.uid] ?? 'teacher')}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="w-full max-w-7xl flex justify-between items-center mt-4 px-2">
        <p className="text-sm text-gray-400">
          Page {Math.min(page + 1, totalPages)} of {totalPages}
        </p>
        <div className="flex gap-2">
          <button
            disabled={page === 0}
            onClick={() => goToPage(page - 1)}
            className="px-3 py-1 bg-gray-600 text-white rounded disabled:opacity-50"
          >
            Prev
          </button>
          <button
            disabled={(page + 1) * pageSize >= filteredUsers.length}
            onClick={() => goToPage(page + 1)}
            className="px-3 py-1 bg-gray-600 text-white rounded disabled:opacity-50"
          >
            Next
          </button>
        </div>
      </div>
      {showModal && currentUser && (
        <Modal user={currentUser} role={role} onClose={() => setShowModal(false)} onSave={saveAdminStatus} />
      )}
    </div>
  );
};

export default UserManagement;
