import { useEffect, useState } from 'react';
import { useSelector, useStore } from 'react-redux';
import { Outlet, useLocation } from 'react-router-dom';
import { selectAccessToken } from '../../features/auth';
import { useChatSync } from '../../features/messaging';
import { connectSocket, disconnectSocket } from '../api/socketService';
import { useLiveBoards } from '../hooks/useLiveBoards';
import Navbar from './Navbar';
import Sidebar from './Sidebar';

// Logged-in layout: fixed 256px sidebar + sticky top bar; the page content scrolls underneath.
export default function AppShell() {
  const [menuOpen, setMenuOpen] = useState(false);
  const { pathname } = useLocation();
  const store = useStore();
  const loggedIn = useSelector((state) => Boolean(selectAccessToken(state)));

  useEffect(() => {
    setMenuOpen(false); // close the mobile drawer after navigating
  }, [pathname]);

  // The live connection lasts as long as someone is logged in and inside the app.
  useEffect(() => {
    if (!loggedIn) return undefined;
    connectSocket(() => selectAccessToken(store.getState()));
    return disconnectSocket;
  }, [loggedIn, store]);

  useChatSync(); // keeps chat and its unread counts current on every page
  useLiveBoards(); // and task boards, comments and the dashboard

  return (
    <div className="min-h-screen bg-dash-bg font-body text-dash-text">
      <Sidebar open={menuOpen} onClose={() => setMenuOpen(false)} />

      <div className="md:pl-64">
        <Navbar onMenuClick={() => setMenuOpen(true)} />
        <main className="px-5 pb-5 pt-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
