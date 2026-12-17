import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { socket } from '../lib/socket';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5000';

async function request(path: string, options: RequestInit = {}) {
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${localStorage.getItem('smartqr_token') || ''}`,
      ...options.headers
    }
  });
  if (!response.ok) {
    throw new Error((await response.json().catch(() => ({ message: 'Request failed' }))).message);
  }
  return response.json();
}

type TableRecord = { _id: string; tableNumber: string; status: string; currentOrderId?: string | null; clearedAt?: string | null };
type OrderRecord = { _id: string; tableNumber: string; orderStatus: string; paymentStatus: string; orderNumber: string; totalAmount: number; createdAt: string };
type WaiterCall = { _id: string; tableNumber: string; reason: string; status: string };

export default function TableFloorMap() {
  const [tables, setTables] = useState<TableRecord[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [calls, setCalls] = useState<WaiterCall[]>([]);
  const [freshPins, setFreshPins] = useState<Record<string, string>>({});
  const [regenerating, setRegenerating] = useState<string | null>(null);
  const [clearing, setClearing] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  const refresh = useCallback(async () => {
    try {
      const [tableRows, orderRows, callRows] = await Promise.all([
        request('/api/floor/tables'),
        request('/api/admin/orders'),
        request('/api/waiter-calls')
      ]);
      setTables(tableRows);
      setOrders(orderRows);
      setCalls(callRows);
      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const onTableUpdated = (updated: any) => {
      if (!updated?.id) return;
      setTables(previous => previous.map(table => table._id === String(updated.id) ? { ...table, ...updated, _id: String(updated.id) } : table));
    };
    socket.on('tables:update', refresh);
    socket.on('table:updated', onTableUpdated);
    socket.on('order:new', refresh);
    socket.on('order:updated', refresh);
    socket.on('waiter-call:new', refresh);
    socket.on('waiter-call:updated', refresh);
    return () => {
      socket.off('tables:update', refresh);
      socket.off('table:updated', onTableUpdated);
      socket.off('order:new', refresh);
      socket.off('order:updated', refresh);
      socket.off('waiter-call:new', refresh);
      socket.off('waiter-call:updated', refresh);
    };
  }, [refresh]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 3500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const regeneratePin = async (table: TableRecord) => {
    setRegenerating(table._id);
    setError('');
    try {
      const updated = await request(`/api/tables/${table._id}/regenerate-pin`, { method: 'PATCH' });
      setFreshPins(previous => ({ ...previous, [table._id]: updated.tablePin }));
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRegenerating(null);
    }
  };

  const clearTable = async (table: TableRecord) => {
    setError('');
    setClearing(table._id);
    setTables(previous => previous.map(current => current._id === table._id
      ? { ...current, status: 'available', currentOrderId: null, clearedAt: new Date().toISOString() }
      : current));
    setCalls(previous => previous.filter(call => call.tableNumber !== table.tableNumber || call.status !== 'pending'));
    setOrders(previous => previous.map(order => order.tableNumber === table.tableNumber && ['Pending', 'Preparing', 'Ready', 'Served', 'Placed', 'placed', 'pending', 'preparing', 'ready', 'served'].includes(order.orderStatus)
      ? { ...order, orderStatus: 'Served' }
      : order));
    try {
      await request(`/api/tables/${encodeURIComponent(table.tableNumber)}/clear`, { method: 'PATCH' });
      await refresh();
    } catch (e) {
      setToast((e as Error).message);
      await refresh();
    } finally {
      setClearing(null);
    }
  };

  return (
    <section className="mb-6">
      <h2 className="mb-3 text-lg font-semibold">Live Table Floor Map</h2>
      <div className="mb-3 flex flex-wrap gap-3 text-xs text-slate-400">
        <span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-emerald-400"/>Available</span>
        <span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-amber-400"/>Ordering / Eating</span>
        <span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-full bg-red-400"/>Needs Waiter / Bill Requested</span>
      </div>
      {error && <p role="alert" className="mb-3 rounded-lg border border-red-400/30 bg-red-500/10 p-3 text-sm text-red-300">{error}</p>}
      {toast&&<p role="alert" className="fixed bottom-4 right-4 z-50 max-w-sm rounded-xl border border-red-400/30 bg-red-950 p-4 text-sm text-red-100 shadow-xl">{toast}</p>}
      <div className="grid gap-3 grid-cols-2 md:grid-cols-3 xl:grid-cols-6">
        {tables.map(table => {
          const openCall = calls.find(call => call.tableNumber === table.tableNumber && call.status === 'pending');
          const tableOrders = orders
            .filter(order => order.tableNumber === table.tableNumber && ['Pending', 'Preparing', 'Ready', 'Served', 'Placed', 'placed', 'pending', 'preparing', 'ready', 'served'].includes(order.orderStatus))
            .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
          const currentOrder = tableOrders[0];
          const occupiedOrder = table.status === 'occupied' ? currentOrder : null;
          const occupied = table.status === 'occupied';
          const state = openCall
            ? 'Needs Waiter / Bill Requested'
            : occupied
              ? 'Ordering / Eating'
              : 'Available';
          const tone = openCall
            ? 'border-red-400/40 bg-red-500/10'
            : occupied
              ? 'border-amber-400/40 bg-amber-500/10'
              : 'border-emerald-400/40 bg-emerald-500/10';
          const dot = openCall ? 'bg-red-400' : occupied ? 'bg-amber-400' : 'bg-emerald-400';

          return (
            <article key={table._id} className={`rounded-xl border p-3 ${tone}`}>
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-semibold">{table.tableNumber}</h3>
                <span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${dot}`} aria-label={state}/>
              </div>
              <p className="mt-1 min-h-8 text-xs text-slate-300">{state}</p>
              {openCall && <p className="truncate text-xs text-red-200">{openCall.reason}</p>}
              {occupiedOrder && <p className="truncate text-xs text-amber-200">{occupiedOrder.orderNumber} · {occupiedOrder.paymentStatus}</p>}
              {freshPins[table._id] && <p className="mt-2 text-sm font-medium">New PIN: {freshPins[table._id]}</p>}
              <button
                type="button"
                disabled={regenerating === table._id}
                onClick={() => void regeneratePin(table)}
                className="mt-3 flex w-full items-center justify-center gap-1 rounded-lg border border-white/10 px-2 py-2 text-xs hover:bg-white/10 disabled:opacity-50"
              >
                <RefreshCw size={13} className={regenerating === table._id ? 'animate-spin' : ''}/>
                Regenerate PIN
              </button>
              {table.status !== 'available' && <button
                type="button"
                disabled={clearing === table._id}
                onClick={() => void clearTable(table)}
                className="mt-2 w-full rounded-lg bg-emerald-600 px-2 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                {clearing === table._id ? 'Clearing…' : 'Clear Table'}
              </button>}
            </article>
          );
        })}
      </div>
    </section>
  );
}
