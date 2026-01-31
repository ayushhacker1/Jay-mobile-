
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { UserSession, AppState } from './types';
import { fetchStore, updatePresence, updateOrderStatus, updateOrderItem, deleteOrder, removeUser, saveStore } from './store';
import LoginPage from './components/LoginPage';
import PartyOrderPage from './components/PartyOrderPage';
import AdminDashboard from './components/AdminDashboard';
import { Cloud, RefreshCw, LogOut, WifiOff } from 'lucide-react';

const SESSION_KEY = 'jay_mobile_session_v2';

const App: React.FC = () => {
  const [user, setUser] = useState<UserSession | null>(() => {
    const saved = localStorage.getItem(SESSION_KEY);
    return saved ? JSON.parse(saved) : null;
  });
  
  const [appState, setAppState] = useState<AppState>({ orders: [], users: [] });
  const [isSyncing, setIsSyncing] = useState(false);
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [syncError, setSyncError] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<string>('Never');
  
  const pollingTimeoutRef = useRef<number | null>(null);

  const performSync = useCallback(async () => {
    if (isOffline) return;
    setIsSyncing(true);
    try {
      const data = await fetchStore();
      setAppState(prev => {
        if (JSON.stringify(prev) === JSON.stringify(data)) return prev;
        return data;
      });
      setLastUpdated(new Date().toLocaleTimeString());
      setSyncError(false);
    } catch (err) {
      setSyncError(true);
    } finally {
      setIsSyncing(false);
      if (pollingTimeoutRef.current) window.clearTimeout(pollingTimeoutRef.current);
      pollingTimeoutRef.current = window.setTimeout(performSync, syncError ? 10000 : 6000);
    }
  }, [isOffline, syncError]);

  const handleOrderStatusChange = async (orderId: string, status: any) => {
    const newState = {
      ...appState,
      orders: appState.orders.map(o => o.id === orderId ? { ...o, status, lastUpdated: new Date().toLocaleString() } : o)
    };
    setAppState(newState);
    const success = await updateOrderStatus(orderId, status);
    if (success === false) setSyncError(true);
  };

  const handleOrderItemChange = async (orderId: string, itemId: string, updates: any) => {
    const newState = {
      ...appState,
      orders: appState.orders.map(o => o.id === orderId ? {
        ...o, items: o.items.map(i => i.id === itemId ? { ...i, ...updates } : i)
      } : o)
    };
    setAppState(newState);
    await updateOrderItem(orderId, itemId, updates);
  };

  const handleDeleteOrder = async (orderId: string) => {
    if (!confirm('Are you sure you want to delete this order permanently?')) return;
    setAppState(prev => ({
      ...prev,
      orders: prev.orders.filter(o => o.id !== orderId)
    }));
    await deleteOrder(orderId);
  };

  const handleDeleteUser = async (userId: string) => {
    if (!confirm('Remove this party from active sessions?')) return;
    setAppState(prev => ({
      ...prev,
      users: prev.users.filter(u => u.id !== userId)
    }));
    await removeUser(userId);
  };

  const handleLogout = async () => {
    if (user) await updatePresence(user.id, false, true);
    setUser(null);
    localStorage.removeItem(SESSION_KEY);
  };

  useEffect(() => {
    if (!user || isOffline) return;
    const sendHeartbeat = () => updatePresence(user.id, false, false).catch(() => {});
    const interval = setInterval(sendHeartbeat, 10000);
    const handleUnload = () => updatePresence(user.id, false, true);
    window.addEventListener('beforeunload', handleUnload);
    return () => {
      clearInterval(interval);
      window.removeEventListener('beforeunload', handleUnload);
    };
  }, [user, isOffline]);

  useEffect(() => {
    const handleOnline = () => { setIsOffline(false); performSync(); };
    const handleOffline = () => setIsOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [performSync]);

  useEffect(() => {
    if (user && !isOffline) performSync();
    return () => { if (pollingTimeoutRef.current) window.clearTimeout(pollingTimeoutRef.current); };
  }, [user?.id, isOffline, performSync]);

  if (!user) return <LoginPage onLogin={(s) => { setUser(s); localStorage.setItem(SESSION_KEY, JSON.stringify(s)); }} />;

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col font-sans">
      <header className="bg-blue-600 text-white p-4 shadow-md sticky top-0 z-50 flex justify-between items-center">
        <div className="flex items-center gap-3">
          <div className="bg-white/10 p-2 rounded-xl">
             {isOffline ? (
               <WifiOff className="w-6 h-6 text-red-300 animate-pulse" />
             ) : (
               <Cloud className={`w-6 h-6 ${isSyncing ? 'animate-pulse text-green-300' : syncError ? 'text-red-300' : 'text-white'}`} />
             )}
          </div>
          <div>
            <h1 className="text-xl font-black italic">JAY MOBILE</h1>
            <p className="text-[8px] uppercase font-black opacity-80">
              {syncError ? 'SYNC ERROR - CHECK INTERNET' : `SYNC: ${lastUpdated}`}
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          <button onClick={() => performSync()} className="bg-white/10 p-2 rounded-xl active:rotate-180 transition-transform duration-500">
            <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
          </button>
          <button onClick={handleLogout} className="bg-white/10 p-2 rounded-xl hover:bg-red-500 transition-colors">
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>
      <main className="flex-1 overflow-auto">
        {user.role === 'admin' ? (
          <AdminDashboard 
            appState={appState} 
            onStatusChange={handleOrderStatusChange}
            onItemChange={handleOrderItemChange}
            onDeleteOrder={handleDeleteOrder}
            onDeleteUser={handleDeleteUser}
          />
        ) : (
          <PartyOrderPage currentUser={user} appState={appState} />
        )}
      </main>
    </div>
  );
};

export default App;
