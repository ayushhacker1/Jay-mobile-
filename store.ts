
import { AppState, Order, UserSession, OrderStatus } from './types';

const BASE_URL = 'https://jsonblob.com/api/jsonBlob';
// Using a slightly more standard ID format or ensuring this one is accessible
const MASTER_STORE_ID = '1344211155981443072'; 
const LOCAL_STORAGE_KEY = 'jay_mobile_cache_v4';

const defaultState: AppState = {
  orders: [],
  users: []
};

let cachedState: AppState = defaultState;
let isSaving = false;

const clone = <T>(obj: T): T => JSON.parse(JSON.stringify(obj));

const performFetch = async (url: string, options: RequestInit = {}): Promise<Response> => {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000); // Increased timeout

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        ...options.headers,
      },
    });
    clearTimeout(timeoutId);
    return response;
  } catch (err) {
    clearTimeout(timeoutId);
    console.warn(`Fetch to ${url} failed:`, err);
    throw err;
  }
};

export const fetchStore = async (): Promise<AppState> => {
  try {
    const response = await performFetch(`${BASE_URL}/${MASTER_STORE_ID}`, { 
      method: 'GET',
      mode: 'cors', // Explicitly set cors
    });
    
    if (response.status === 404) {
      await saveStore(defaultState);
      return clone(defaultState);
    }

    if (!response.ok) throw new Error(`HTTP Error: ${response.status}`);
    const data = await response.json();
    
    if (data && typeof data === 'object' && Array.isArray(data.orders)) {
      cachedState = data;
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(data));
      return clone(data);
    }
    throw new Error('Invalid cloud data structure');
  } catch (error) {
    console.error('fetchStore failed, using local cache:', error);
    const local = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (local) {
      try { 
        const parsed = JSON.parse(local);
        cachedState = parsed;
        return clone(parsed);
      } catch (e) {}
    }
    return clone(cachedState);
  }
};

export const saveStore = async (state: AppState): Promise<boolean> => {
  if (isSaving) return false;
  
  // Anti-corruption check
  if (cachedState.orders.length > 0 && state.orders.length === 0 && !confirm('Warning: Deleting all data?')) {
    return false;
  }

  isSaving = true;
  try {
    const stateToSave = clone(state);
    cachedState = stateToSave;
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(stateToSave));

    const response = await performFetch(`${BASE_URL}/${MASTER_STORE_ID}`, {
      method: 'PUT',
      mode: 'cors',
      body: JSON.stringify(stateToSave)
    });

    if (!response.ok) throw new Error(`Save failed with status ${response.status}`);
    return true;
  } catch (error) {
    console.error('Cloud persistence failed:', error);
    return false; // UI should handle this by showing a sync error
  } finally {
    setTimeout(() => { isSaving = false; }, 800);
  }
};

export const updatePresence = async (userId: string, isTyping: boolean = false, forceOffline: boolean = false) => {
  try {
    const state = await fetchStore();
    const now = Date.now();
    
    state.users = state.users.filter(u => (now - u.lastActive) < 40000 || u.id === userId);
    
    const userIdx = state.users.findIndex(u => u.id === userId);
    if (userIdx !== -1) {
      state.users[userIdx].isOnline = !forceOffline;
      state.users[userIdx].isTyping = forceOffline ? false : isTyping;
      state.users[userIdx].lastActive = forceOffline ? 0 : now;
    }
    
    await saveStore(state);
  } catch (e) {}
};

export const createOrder = async (partyName: string, partyNumber: string, items: any[]) => {
  const state = await fetchStore();
  const newOrder: Order = {
    id: Math.random().toString(36).substr(2, 6).toUpperCase(),
    partyName,
    partyNumber,
    items: items.map(item => ({ 
      ...item, 
      id: Math.random().toString(36).substr(2, 9),
      picked: false,
      price: 0
    })),
    status: OrderStatus.PENDING,
    createdAt: new Date().toLocaleString('en-IN'),
    lastUpdated: new Date().toLocaleString('en-IN')
  };
  state.orders = [newOrder, ...state.orders];
  const success = await saveStore(state);
  if (!success) throw new Error('Failed to save order to cloud');
  return newOrder;
};

export const deleteOrder = async (orderId: string) => {
  const state = await fetchStore();
  state.orders = state.orders.filter(o => o.id !== orderId);
  await saveStore(state);
};

export const removeUser = async (userId: string) => {
  const state = await fetchStore();
  state.users = state.users.filter(u => u.id !== userId);
  await saveStore(state);
};

// Fixed: Return Promise<boolean> so success can be checked in App.tsx
export const updateOrderStatus = async (orderId: string, status: OrderStatus): Promise<boolean> => {
  const state = await fetchStore();
  const orderIdx = state.orders.findIndex(o => o.id === orderId);
  if (orderIdx !== -1) {
    state.orders[orderIdx].status = status;
    state.orders[orderIdx].lastUpdated = new Date().toLocaleString('en-IN');
    return await saveStore(state);
  }
  return false;
};

export const updateOrderItem = async (orderId: string, itemId: string, updates: any) => {
  const state = await fetchStore();
  const orderIdx = state.orders.findIndex(o => o.id === orderId);
  if (orderIdx !== -1) {
    const itemIdx = state.orders[orderIdx].items.findIndex(i => i.id === itemId);
    if (itemIdx !== -1) {
      state.orders[orderIdx].items[itemIdx] = { ...state.orders[orderIdx].items[itemIdx], ...updates };
      await saveStore(state);
    }
  }
};
