// codewit/client/src/hooks/useAuth.ts
import { useState, useEffect } from 'react';
import { User } from "@codewit/interfaces"
import axios from 'axios';

export function useAuth() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const refresh = () => {
      axios.get('/api/oauth2/google/userInfo')
        .then(response => {
          setUser(response.data.user);
          localStorage.setItem('userId', response.data.user.googleId);
        })
        .catch(() => setUser(null))
        .finally(() => setLoading(false));
    };
    refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('auth:changed', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener('auth:changed', refresh);
    };
  }, []);

  const handleLogout = () => {
    axios.get('/api/oauth2/google/logout')
      .then(() => {
        setUser(null);
        window.location.href = '/';
      })
      .catch(error => {
        console.error('Logout failed:', error);
      });
  };

  return { user, loading, handleLogout };
}
