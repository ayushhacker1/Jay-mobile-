
export enum OrderStatus {
  PENDING = 'Pending for confirmation',
  CONFIRMED = 'Confirmed',
  READY = 'Order Ready',
  DISPATCHED = 'Dispatched'
}

export interface OrderItem {
  id: string;
  name: string;
  quantity: number;
  picked?: boolean;
  price?: number;
}

export interface Order {
  id: string;
  partyName: string;
  partyNumber: string;
  items: OrderItem[];
  status: OrderStatus;
  createdAt: string;
  lastUpdated: string;
}

export interface UserSession {
  id: string;
  name: string;
  number: string;
  role: 'party' | 'admin';
  isOnline: boolean;
  isTyping: boolean;
  lastActive: number;
}

export interface AppState {
  orders: Order[];
  users: UserSession[];
}
