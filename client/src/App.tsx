import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import { QRCodeCanvas } from 'qrcode.react';
import { Bell, Copy, Download, LogOut, MessageCircle, Plus, Printer, Search, ShoppingCart, Star, Users, Wifi, X } from 'lucide-react';
import KotPrintReceipt from './components/KotPrintReceipt';
import SoundToggle from './components/SoundToggle';
import TableFloorMap from './components/TableFloorMap';
import { socket } from './lib/socket';
import LoginPage from './pages/LoginPage';
import { translateMenuText, type MenuLanguage } from './utils/menuTranslations';
import { playNewOrderBell, playOrderReadyChime, playWaiterCallChime } from './utils/soundAlerts';

const AdminAnalytics = lazy(() => import('./pages/AdminAnalytics'));
const API = import.meta.env.VITE_API_URL || 'http://localhost:5000';
const token = () => localStorage.getItem('smartqr_token') || '';
const normalizeWhatsAppPhone = (value: string) => {
  const digits = String(value || '').replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  return digits;
};
const api = async (path: string, options: RequestInit = {}) => {
  const res = await fetch(`${API}${path}`, { ...options, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token()}`, ...options.headers } });
  if (!res.ok) {
    const responseText = await res.text();
    let message = `Request failed (${res.status})`;
    try {
      message = JSON.parse(responseText).message || message;
    } catch {
      const readableError = responseText.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
      if (readableError) message = readableError.slice(0, 240);
    }
    throw new Error(message);
  }
  return res.status === 204 ? null : res.json();
};

function Protected({ roles, children }: { roles: string[]; children: React.ReactNode }) {
  const user = JSON.parse(localStorage.getItem('smartqr_user') || 'null');
  if (!token() || !user) return <Navigate to="/login" replace />;
  if (!roles.includes(user.role)) return <Navigate to={`/${user.role}`} replace />;
  return <>{children}</>;
}

function StaffLayout({ title, children }: { title: string; children: React.ReactNode }) {
  const navigate = useNavigate();
  const logout = () => { localStorage.clear(); navigate('/login'); };
  return <div className="min-h-screen bg-slate-950 text-white"><header className="sticky top-0 z-40 flex items-center justify-between border-b border-white/10 bg-slate-950/90 px-4 py-3 backdrop-blur"><h1 className="font-semibold">{title}</h1><div className="flex items-center gap-2"><SoundToggle/><button onClick={logout} className="flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-sm"><LogOut size={16}/>Logout</button></div></header><main className="p-4 md:p-6">{children}</main></div>;
}

function KitchenPage() {
  const [orders, setOrders] = useState<any[]>([]);
  const [printOrder, setPrintOrder] = useState<any | null>(null);
  const [now, setNow] = useState(Date.now());
  const load = () => api('/api/admin/orders').then(setOrders).catch(() => {});
  useEffect(() => {
    load();
    const onNewOrder = () => {
      load();
      playNewOrderBell();
    };
    socket.on('order:new', onNewOrder);
    socket.on('order:updated', load);
    socket.on('orders:updated', load);
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => { socket.off('order:new', onNewOrder); socket.off('order:updated', load); socket.off('orders:updated', load); clearInterval(timer); };
  }, []);
  useEffect(() => {
    if (!printOrder) return;
    const clearPrintOrder = () => setPrintOrder(null);
    window.addEventListener('afterprint', clearPrintOrder);
    const timer = window.setTimeout(() => window.print(), 100);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('afterprint', clearPrintOrder);
    };
  }, [printOrder]);
  const update = async (order: any, status: string) => { await api(`/api/orders/${order._id}/status`, { method: 'PATCH', body: JSON.stringify({ orderStatus: status }) }); };
  const toggleItem = async (order: any, itemIndex: number) => {
    try {
      const updated = await api(`/api/orders/${order._id}/items/${itemIndex}/toggle`, { method: 'PATCH' });
      setOrders(current => current.map(existing => existing._id === updated._id ? updated : existing));
    } catch (error) {
      alert((error as Error).message);
    }
  };
  const activeOrders=orders.filter(order=>['placed','pending','preparing','ready'].includes(String(order.orderStatus).toLowerCase()));
  return <StaffLayout title="Kitchen Display"><div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{activeOrders.map(order => {
    const elapsed = Math.floor((now - new Date(order.createdAt).getTime()) / 60000);
    const status=String(order.orderStatus).toLowerCase();
    const next = status === 'pending'||status==='placed' ? 'Preparing' : status === 'preparing' ? 'Ready' : 'Served';
    const label = status === 'pending'||status==='placed' ? 'Start Preparing' : status === 'preparing' ? 'Mark Ready' : 'Mark Served';
    return <article key={order._id} className={`rounded-2xl border p-4 ${elapsed > 15 ? 'border-red-500 bg-red-950/30' : 'border-white/10 bg-slate-900'}`}>
      <div className="flex justify-between"><div><p className="text-xs text-slate-400">{order.orderNumber}</p><h2 className="text-xl font-bold">{order.tableNumber}</h2></div><div className="text-right"><span className={`rounded-full px-2 py-1 text-xs ${order.paymentStatus === 'paid' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'}`}>{order.paymentStatus.toUpperCase()}</span><p className={`mt-2 font-mono ${elapsed > 15 ? 'text-red-400' : 'text-slate-300'}`}>{elapsed}m elapsed</p></div></div>
      <div className="my-4 space-y-2">{order.items.map((item: any, i: number) => <button type="button" key={i} aria-pressed={Boolean(item.isDone)} onClick={() => void toggleItem(order, i)} className="flex w-full items-start gap-3 rounded-lg bg-black/20 p-3 text-left hover:bg-black/30"><span role="checkbox" aria-checked={Boolean(item.isDone)} className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border ${item.isDone?'border-emerald-400 bg-emerald-500 text-white':'border-slate-500'}`}>{item.isDone?'✓':''}</span><span className="min-w-0 flex-1"><span className={`block font-semibold ${item.isDone?'text-slate-400 line-through':''}`}>{item.quantity}× {item.name}</span><span className={`mt-0.5 block text-xs ${item.isDone?'text-emerald-300':'text-slate-400'}`}>{item.isDone?'Done':'Cooking'}</span>{item.selectedCustomizations && <span className="mt-1 block text-xs text-slate-400">{JSON.stringify(item.selectedCustomizations)}</span>}{item.specialNote && <span className="mt-1 block text-sm text-amber-300">Note: {item.specialNote}</span>}</span></button>)}</div>
      <div className="grid grid-cols-2 gap-2"><button type="button" onClick={() => setPrintOrder(order)} className="flex items-center justify-center gap-2 rounded-xl border border-white/15 py-3 font-semibold hover:bg-white/5"><Printer size={16}/>Print KOT</button><button onClick={() => update(order, next)} className="rounded-xl bg-violet-600 py-3 font-semibold">{label}</button></div>
    </article>;
  })}</div>{printOrder&&<KotPrintReceipt order={printOrder}/>}</StaffLayout>;
}

function WaiterPage() {
  const [calls, setCalls] = useState<any[]>([]);
  const [tables, setTables] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const load = () => { api('/api/waiter-calls').then(setCalls).catch(() => {}); api('/api/admin/tables').then(setTables).catch(() => {}); api('/api/admin/orders').then(setOrders).catch(() => {}); };
  useEffect(() => {
    const onWaiterCall = (alert: any) => { playWaiterCallChime(String(alert?.type || alert?.reason || '')); load(); };
    const onNewOrder = () => { playNewOrderBell(); load(); };
    load();
    socket.on('waiter-call:new', onWaiterCall);
    socket.on('tables:update', load);
    socket.on('order:updated', load);
    socket.on('order:new', onNewOrder);
    return () => {
      socket.off('waiter-call:new', onWaiterCall);
      socket.off('tables:update', load);
      socket.off('order:updated', load);
      socket.off('order:new', onNewOrder);
    };
  }, []);
  const attend = async (id: string) => api(`/api/waiter-calls/${id}/attend`, { method: 'PATCH' }).then(load);
  const paid = async (id: string) => api(`/api/orders/${id}/payment`, { method: 'PATCH' }).then(load);
  const reset = async (id: string) => api(`/api/admin/tables/${id}/reset`, { method: 'POST' }).then(load);
  return <StaffLayout title="Waiter Panel"><TableFloorMap/><div className="mb-6 space-y-2">{calls.map(call => <div key={call._id} className="flex items-center justify-between rounded-xl border border-amber-400/30 bg-amber-400/10 p-4"><div><b>{call.tableNumber}</b><span className="ml-3 text-amber-200">{call.reason}</span></div><button onClick={() => attend(call._id)} className="rounded-lg bg-amber-500 px-3 py-2 font-semibold text-black">Mark Attended</button></div>)}</div>
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{tables.map(table => { const pending = orders.find(o => o.tableNumber === table.tableNumber && o.paymentStatus === 'pending'); return <article key={table._id} className="rounded-2xl border border-white/10 bg-slate-900 p-4"><div className="flex justify-between"><h2 className="text-xl font-bold">{table.tableNumber}</h2><span className={table.status === 'occupied' ? 'text-amber-400' : 'text-emerald-400'}>{table.status}</span></div>{pending && <div className="mt-4 rounded-lg bg-black/20 p-3"><p>{pending.orderNumber} · ₹{pending.totalAmount}</p><button onClick={() => paid(pending._id)} className="mt-2 w-full rounded-lg bg-emerald-600 py-2">Mark as Paid</button></div>}<button onClick={() => reset(table._id)} className="mt-4 w-full rounded-lg border border-white/10 py-2">Reset Session</button></article>; })}</div></StaffLayout>;
}

function AdminPage() {
  const [tab, setTab] = useState('overview');
  const [overview, setOverview] = useState<any>({});
  const [menu, setMenu] = useState<any[]>([]);
  const [tables, setTables] = useState<any[]>([]);
  const [staff, setStaff] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [auditLogError, setAuditLogError] = useState('');
  const [clearingKitchen, setClearingKitchen] = useState(false);
  const [kitchenClearMessage, setKitchenClearMessage] = useState('');
  const [kitchenClearError, setKitchenClearError] = useState('');
  const load = () => { api('/api/admin/overview').then(setOverview).catch(() => {}); api('/api/admin/menu').then(setMenu).catch(() => {}); api('/api/admin/tables').then(setTables).catch(() => {}); api('/api/admin/staff').then(setStaff).catch(() => {}); };
  const loadAuditLogs = () => api('/api/admin/audit-logs').then((logs: any[]) => { setAuditLogs(logs); setAuditLogError(''); }).catch((error: Error) => setAuditLogError(error.message));
  const clearKitchenOrders = async () => {
    if (!window.confirm('Clear all active orders from the Kitchen Display? This keeps order history but marks active tickets as served.')) return;
    setClearingKitchen(true);
    setKitchenClearMessage('');
    setKitchenClearError('');
    try {
      const result = await api('/api/admin/clear-kitchen', { method: 'POST' });
      setKitchenClearMessage(`${result.clearedCount} active kitchen order${result.clearedCount === 1 ? '' : 's'} cleared.`);
    } catch (error) {
      setKitchenClearError((error as Error).message);
    } finally {
      setClearingKitchen(false);
    }
  };
  useEffect(() => {
    load();
    loadAuditLogs();
    const refreshMenu = () => api('/api/admin/menu').then(setMenu).catch(() => {});
    const onWaiterCall = (alert: any) => playWaiterCallChime(String(alert?.type || alert?.reason || ''));
    socket.on('audit-log:new', loadAuditLogs);
    socket.on('inventory:updated', refreshMenu);
    socket.on('order:new', playNewOrderBell);
    socket.on('waiter-call:new', onWaiterCall);
    return () => {
      socket.off('audit-log:new', loadAuditLogs);
      socket.off('inventory:updated', refreshMenu);
      socket.off('order:new', playNewOrderBell);
      socket.off('waiter-call:new', onWaiterCall);
    };
  }, []);
  const toggleStock = async (item: any) => api(`/api/admin/menu/${item._id}`, { method: 'PUT', body: JSON.stringify({ inStock: !item.inStock }) }).then(load);
  const addMenuItem = async () => {
    const name = prompt('Dish name:'); if (!name) return;
    const price = Number(prompt('Price:') || 0);
    const category = prompt('Category (Starters, Main Course, Beverages, Desserts):') || 'Main Course';
    await api('/api/admin/menu', { method: 'POST', body: JSON.stringify({ name, price, category, description: 'Freshly prepared in-house', isVeg: true, imageUrl: 'https://images.unsplash.com/photo-1547592180-85f173990554?w=800', inStock: true, prepTimeMinutes: 15, customizations: [] }) });
    load();
  };
  const deleteMenuItem = async (item: any) => { if (confirm(`Delete ${item.name}?`)) { await api(`/api/admin/menu/${item._id}`, { method: 'DELETE' }); load(); } };
  const restockMenuItem = async (item: any) => {
    try { await api(`/api/admin/menu/${item._id}/restock`, { method: 'PATCH' }); load(); }
    catch (error) { alert((error as Error).message); }
  };
  const exportCsv = async () => {
    try {
      const orders = await api('/api/admin/orders/export');
      const escapeCsv = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;
      const rows = [
        ['Order ID', 'Date', 'Table', 'Items', 'Subtotal', 'CGST', 'SGST', 'Total', 'Payment Status'],
        ...orders.map((order: any) => {
          const gstAmount = Number(order.gstAmount) || 0;
          const cgst = Math.round(gstAmount / 2 * 100) / 100;
          const items = (order.items || []).map((item: any) => `${item.quantity}x ${item.name}`).join('; ');
          return [
            order.orderNumber || order._id,
            order.createdAt ? new Date(order.createdAt).toISOString() : '',
            order.tableNumber,
            items,
            Number(order.subtotal || 0).toFixed(2),
            cgst.toFixed(2),
            (gstAmount - cgst).toFixed(2),
            Number(order.totalAmount || 0).toFixed(2),
            order.paymentStatus
          ];
        })
      ];
      const csv = `\uFEFF${rows.map(row => row.map(escapeCsv).join(',')).join('\r\n')}`;
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `smart-dine-orders-${new Date().toISOString().slice(0, 10)}.csv`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      alert((error as Error).message);
    }
  };
  const addTable = async () => { const number = prompt('Table number (1-50):'); const pin = prompt('Four-digit PIN:'); if (!number || !pin) return; await api('/api/admin/tables', { method: 'POST', body: JSON.stringify({ tableNumber:`Table ${number}`, tablePin:pin, status:'available', wifiSsid:'SmartDine_WiFi', wifiPassword:'Dine@2026' }) }); load(); };
  const addStaff = async () => { const name=prompt('Staff name:'); const email=prompt('Staff Gmail:'); const role=prompt('Role (kitchen/waiter):'); if(!name||!email||!role)return; await api('/api/admin/staff',{method:'POST',body:JSON.stringify({name,email,password:'Staff@123',role})});load(); };
  const lowStockItems = menu.filter(item => Number(item.stockCount ?? 50) <= 5);
  return <StaffLayout title="Owner Dashboard"><div className="mb-6 flex gap-2 overflow-x-auto">{['overview','analytics','menu','tables','staff'].map(x => <button key={x} onClick={()=>setTab(x)} className={`rounded-full px-4 py-2 capitalize ${tab===x?'bg-violet-600':'border border-white/10'}`}>{x}</button>)}</div>
  {lowStockItems.length>0&&<div role="alert" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/30 bg-amber-500/10 p-4 text-amber-100"><div><b>Low Stock Alert</b><p className="mt-1 text-sm text-amber-200">{lowStockItems.map(item=>`${item.name} (${item.stockCount ?? 50})`).join(' · ')}</p></div><button onClick={()=>setTab('menu')} className="rounded-lg border border-amber-300/30 px-3 py-2 text-sm font-medium hover:bg-amber-500/10">Manage Stock</button></div>}
  {(tab==='overview'||tab==='analytics')&&<div className="mb-4 flex justify-end"><button onClick={()=>void exportCsv()} className="flex items-center gap-2 rounded-lg border border-white/10 px-4 py-2 text-sm hover:bg-white/5"><Download size={16}/>Export CSV Report</button></div>}
  {tab==='analytics'&&<Suspense fallback={<p className="text-sm text-slate-400">Loading analytics charts…</p>}><AdminAnalytics/></Suspense>}
  {tab==='overview' && <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">{[['Today Revenue',`₹${overview.revenue||0}`],['Total Orders',overview.orders||0],['Active Tables',overview.activeTables||0],['Pending Bills',overview.pendingBills||0],['Rating',`${(overview.rating||0).toFixed(1)} (${overview.ratingCount||0})`]].map(([label,value]) => <div key={String(label)} className="rounded-2xl border border-white/10 bg-slate-900 p-5"><p className="text-sm text-slate-400">{label}</p><b className="mt-2 block text-2xl">{value}</b></div>)}</div>}
  {tab==='overview'&&<section className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-red-400/20 bg-red-500/5 p-4"><div><h2 className="font-semibold">Kitchen Display Cleanup</h2><p className="mt-1 text-sm text-slate-400">Remove stale active tickets without deleting order history.</p>{kitchenClearMessage&&<p role="status" className="mt-2 text-sm text-emerald-300">{kitchenClearMessage}</p>}{kitchenClearError&&<p role="alert" className="mt-2 text-sm text-red-300">{kitchenClearError}</p>}</div><button type="button" disabled={clearingKitchen} onClick={()=>void clearKitchenOrders()} className="rounded-lg bg-red-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-50">{clearingKitchen?'Clearing…':'Clear All Active Kitchen Orders'}</button></section>}
  {tab==='menu' && <><button onClick={addMenuItem} className="mb-4 rounded-lg bg-violet-600 px-4 py-2"><Plus size={16} className="inline"/> Add Dish</button><div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{menu.map(item=><article key={item._id} className="flex gap-3 rounded-2xl border border-white/10 bg-slate-900 p-3"><img src={item.imageUrl} className="h-24 w-24 rounded-xl object-cover"/><div className="flex-1"><h3 className="font-semibold">{item.name}</h3><p className="text-sm text-slate-400">₹{item.price} · {item.category}</p><p className={`mt-2 text-sm ${(item.stockCount??50)<=5?'text-amber-300':'text-slate-400'}`}>Stock: {item.stockCount??50}</p><div className="mt-3 flex flex-wrap gap-2"><button onClick={()=>restockMenuItem(item)} className="rounded-lg bg-emerald-700 px-3 py-2 text-sm">+20 Restock</button><button onClick={()=>toggleStock(item)} className={`rounded-lg px-3 py-2 text-sm ${item.inStock?'bg-emerald-600':'bg-red-600'}`}>{item.inStock?'In Stock':'Out of Stock'}</button><button onClick={()=>deleteMenuItem(item)} className="rounded-lg border border-red-400/30 px-3 py-2 text-sm text-red-400">Delete</button></div></div></article>)}</div></>}
  {tab==='tables' && <><TableFloorMap/><button onClick={addTable} className="mb-4 rounded-lg bg-violet-600 px-4 py-2"><Plus size={16} className="inline"/> Add Table</button><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{tables.map(table=><article key={table._id} className="rounded-2xl border border-white/10 bg-slate-900 p-4 text-center"><h3 className="mb-3 font-bold">{table.tableNumber}</h3>{table.qrCodeUrl?<img src={table.qrCodeUrl} className="mx-auto h-40 w-40"/>:<QRCodeCanvas value={`${window.location.origin}/table/${table.tableNumber.replace(/\D/g,'')}`} size={160} className="mx-auto"/>}<p className="mt-3 text-sm text-slate-400">PIN: {table.tablePin}</p><button onClick={async()=>{const pin=prompt('New 4-digit PIN:',table.tablePin);if(pin)await api(`/api/admin/tables/${table._id}`,{method:'PUT',body:JSON.stringify({tablePin:pin,generateQr:true})}).then(load)}} className="mt-3 rounded-lg border px-3 py-2 text-sm">Edit PIN & QR</button></article>)}</div></>}
  {tab==='staff' && <><section className="mb-6 rounded-2xl border border-white/10 bg-slate-900 p-4"><h2 className="mb-3 text-lg font-semibold">Activity Log</h2>{auditLogError?<p role="alert" className="text-sm text-red-300">{auditLogError}</p>:auditLogs.length?<ol className="max-h-96 space-y-2 overflow-y-auto">{auditLogs.map(log=><li key={log._id} className="flex flex-wrap items-start justify-between gap-2 rounded-xl bg-black/20 p-3"><div><p className="text-sm"><b>{log.actorName}</b><span className="ml-2 text-xs uppercase text-slate-400">{log.actorRole}</span></p><p className="mt-1 text-sm text-slate-200">{log.details}</p><p className="mt-1 text-xs text-slate-500">{new Date(log.createdAt).toLocaleString()}</p></div><span className="rounded-full border border-white/10 px-2 py-1 text-xs text-slate-400">{log.target}</span></li>)}</ol>:<p className="text-sm text-slate-400">No staff activity recorded yet.</p>}</section><button onClick={addStaff} className="mb-4 rounded-lg bg-violet-600 px-4 py-2"><Users size={16} className="inline"/> Add Staff</button><div className="space-y-2">{staff.map(s=><div key={s._id} className="flex justify-between rounded-xl border border-white/10 bg-slate-900 p-4"><div><b>{s.name}</b><p className="text-sm text-slate-400">{s.email} · {s.role}</p></div><button onClick={()=>api(`/api/admin/staff/${s._id}`,{method:'DELETE'}).then(load)} className="text-red-400">Remove</button></div>)}</div></>}
  </StaffLayout>;
}

function CustomerPage() {
  const { tableId } = useParams();
  const [language, setLanguage] = useState<MenuLanguage>(() => {
    const savedLanguage = localStorage.getItem('smartqr_menu_language');
    return savedLanguage === 'hi' || savedLanguage === 'bn' ? savedLanguage : 'en';
  });
  const t = (text: string) => translateMenuText(text, language);
  const changeLanguage = (nextLanguage: MenuLanguage) => {
    localStorage.setItem('smartqr_menu_language', nextLanguage);
    setLanguage(nextLanguage);
  };
  const [menu, setMenu] = useState<any[]>([]);
  const [category, setCategory] = useState('All');
  const [search, setSearch] = useState('');
  const [vegOnly, setVegOnly] = useState(false);
  const [menuFilter, setMenuFilter] = useState('All');
  const [cart, setCart] = useState<any[]>([]);
  const cartRef = useRef<any[]>([]);
  const promoRequestId = useRef(0);
  const [promoCodeInput, setPromoCodeInput] = useState('');
  const [appliedPromoCode, setAppliedPromoCode] = useState('');
  const [promoValidation, setPromoValidation] = useState<any>({ promoDiscountAmount: 0, happyHourDiscountAmount: 0, label: '' });
  const [promoLoading, setPromoLoading] = useState(false);
  const [promoError, setPromoError] = useState('');
  const [promoClock, setPromoClock] = useState(0);
  const sharedCartJoinedRef = useRef(false);
  const [sharedCartJoined, setSharedCartJoined] = useState(false);
  const [guestNickname, setGuestNickname] = useState('');
  const [cartUpdatedBy, setCartUpdatedBy] = useState('');
  const [sharedCartOpen, setSharedCartOpen] = useState(false);
  const [sharedCartLoading, setSharedCartLoading] = useState(false);
  const [sharedCartError, setSharedCartError] = useState('');
  const [kitchenQueueCount, setKitchenQueueCount] = useState(0);
  const [cartOpen, setCartOpen] = useState(false);
  const [wifiOpen, setWifiOpen] = useState(false);
  const [callOpen, setCallOpen] = useState(false);
  const [pinOpen, setPinOpen] = useState(false);
  const [placingOrder, setPlacingOrder] = useState(false);
  const [orderError, setOrderError] = useState('');
  const [payment, setPayment] = useState('online');
  const [table, setTable] = useState<any>(null);
  const [orders, setOrders] = useState<any[]>([]);
  const ordersRef = useRef<any[]>([]);
  const [orderReadyToast, setOrderReadyToast] = useState(false);
  const readyToastTimer = useRef<number | null>(null);
  const [customerPhone, setCustomerPhoneState] = useState('');
  const customerPhoneRef = useRef('');
  const setCustomerPhone = useCallback((value:string)=>{
    customerPhoneRef.current=value;
    setCustomerPhoneState(value);
  },[]);
  const [whatsappMessages, setWhatsappMessages] = useState<any[]>([]);
  const [whatsappChatOpen, setWhatsappChatOpen] = useState(false);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [dishRatingValues, setDishRatingValues] = useState<Record<string, number>>({});
  const [feedbackSubmittedFor, setFeedbackSubmittedFor] = useState('');
  const [feedbackSubmitting, setFeedbackSubmitting] = useState(false);
  const [feedbackError, setFeedbackError] = useState('');
  const [guestCount, setGuestCount] = useState(1);
  const [sessionFinished, setSessionFinished] = useState(false);
  const [tableResetByStaff, setTableResetByStaff] = useState(false);
  const [sessionError, setSessionError] = useState('');
  const [clearingSession, setClearingSession] = useState(false);
  const tablePinKey = `smartqr_table_${tableId}_pin`;
  const tableSessionKey = `smartqr_table_${tableId}_session`;
  const tableNumber = `Table ${tableId}`;
  const nicknameKey = `smartqr_table_${tableId}_nickname`;
  const clearGuestTableState=useCallback((staffReset:boolean)=>{
    cartRef.current=[];
    sharedCartJoinedRef.current=false;
    setCart([]);
    ordersRef.current=[];
    setOrders([]);
    setOrderReadyToast(false);
    if(readyToastTimer.current!==null)window.clearTimeout(readyToastTimer.current);
    readyToastTimer.current=null;
    setSharedCartJoined(false);
    setGuestNickname('');
    setCartUpdatedBy('');
    setCustomerPhone('');
    setWhatsappMessages([]);
    setWhatsappChatOpen(false);
    setSharedCartError('');
    setCartOpen(false);
    setPinOpen(false);
    setSharedCartOpen(false);
    setWifiOpen(false);
    setCallOpen(false);
    setAppliedPromoCode('');
    setPromoCodeInput('');
    setPromoValidation({promoDiscountAmount:0,happyHourDiscountAmount:0,label:''});
    setPromoError('');
    setFeedbackSubmittedFor('');
    setFeedbackError('');
    setRating(5);
    setComment('');
    setDishRatingValues({});
    setClearingSession(false);
    setSessionError('');
    setSessionFinished(!staffReset);
    setTableResetByStaff(staffReset);
    for(const storage of [sessionStorage,localStorage]){
      storage.removeItem(tablePinKey);
      storage.removeItem(tableSessionKey);
      storage.removeItem(nicknameKey);
    }
  },[nicknameKey,tablePinKey,tableSessionKey,setCustomerPhone]);
  useEffect(()=>{
    const timer=window.setInterval(()=>setPromoClock(Date.now()),60000);
    return()=>window.clearInterval(timer);
  },[]);
  const joinSharedCart = useCallback(async (pin:string, nickname:string) => {
    await api('/api/tables/verify',{method:'POST',body:JSON.stringify({tableNumber,pin})});
    const localItems=cartRef.current;
    const joined=await new Promise<any>((resolve,reject)=>{
      const timeout=window.setTimeout(()=>reject(new Error('Joining the shared cart timed out. Check your connection and try again.')),10000);
      socket.emit('cart:join',{tableNumber,pin,nickname},(result:any)=>{
        window.clearTimeout(timeout);
        if(!result?.ok){reject(new Error(result?.message||'Unable to join the shared cart.'));return;}
        resolve(result);
      });
    });
    const name=joined.guestNickname;
    const sharedItems=Array.isArray(joined.cart?.items)?joined.cart.items:[];
    const mergedItems=[...sharedItems];
    for(const localItem of localItems){
      const found=mergedItems.findIndex(item=>item._id===localItem._id);
      if(found>=0)mergedItems[found]={...mergedItems[found],quantity:mergedItems[found].quantity+localItem.quantity};
      else mergedItems.push({...localItem,addedBy:name});
    }
    cartRef.current=mergedItems;
    setCart(mergedItems);
    setGuestNickname(name);
    setCartUpdatedBy(joined.cart?.updatedBy||'');
    sharedCartJoinedRef.current=true;
    setSharedCartJoined(true);
    sessionStorage.setItem(tablePinKey,pin);
    sessionStorage.setItem(tableSessionKey,'active');
    sessionStorage.setItem(nicknameKey,name);
    if(localItems.length)socket.emit('cart:update',{tableNumber,items:mergedItems});
  },[nicknameKey,tableNumber,tablePinKey,tableSessionKey]);
  const updateCart=(items:any[],updatedBy=guestNickname)=>{
    cartRef.current=items;
    setCart(items);
    if(sharedCartJoinedRef.current){
      socket.emit('cart:update',{tableNumber,items},(result:any)=>{
        if(result&&!result.ok)setSharedCartError(result.message||'Unable to sync shared cart.');
        else setCartUpdatedBy(updatedBy);
      });
    }
  };
  useEffect(() => {
    const loadQueue=()=>api('/api/orders/queue-count').then(result=>setKitchenQueueCount(Number(result.count)||0)).catch(()=>{});
    const onMenuUpdate=()=>api('/api/menu').then(setMenu);
    const onOrderUpdate=(order:any)=>{
      const currentTable=String(tableNumber||'').replace(/^table\s*/i,'').trim();
      const updatedTable=String(order?.tableNumber||'').replace(/^table\s*/i,'').trim();
      const matchesTable=currentTable===updatedTable;
      const previousOrder=ordersRef.current.find(existing=>existing._id===order._id);
      const previousStatus=String(previousOrder?.orderStatus||previousOrder?.status||'').toLowerCase();
      const updatedStatus=String(order?.orderStatus||order?.status||'').toLowerCase();
      const nextOrders=previousOrder
        ?ordersRef.current.map(existing=>existing._id===order._id?order:existing)
        :matchesTable?[order,...ordersRef.current]:ordersRef.current;
      ordersRef.current=nextOrders;
      setOrders(nextOrders);
      if(matchesTable&&updatedStatus==='ready'&&previousStatus!=='ready'){
        playOrderReadyChime();
        setOrderReadyToast(true);
        if(readyToastTimer.current!==null)window.clearTimeout(readyToastTimer.current);
        readyToastTimer.current=window.setTimeout(()=>setOrderReadyToast(false),6500);
      }
      loadQueue();
    };
    const onCartSync=(shared:any)=>{const items=Array.isArray(shared?.items)?shared.items:[];cartRef.current=items;setCart(items);setCartUpdatedBy(shared?.updatedBy||'');};
    const onWhatsAppMessage=(message:any)=>{
      const currentPhone=normalizeWhatsAppPhone(customerPhoneRef.current);
      if(normalizeWhatsAppPhone(message?.phone||'')!==currentPhone||!currentPhone)return;
      const currentTable=String(tableId||'').replace(/^table\s*/i,'').trim();
      const messageTable=String(message?.tableNumber||'').replace(/^table\s*/i,'').trim();
      if(currentTable!==messageTable)return;
      setWhatsappMessages(previous=>previous.some(existing=>existing.timestamp===message.timestamp&&existing.orderNumber===message.orderNumber)
        ?previous
        :[...previous,message]);
    };
    const normalizeTableNumber=(value:any)=>String(value||'').replace(/^table\s*/i,'').trim();
    const onTableReset=(payload:any)=>{
      if(normalizeTableNumber(payload?.tableNumber)===normalizeTableNumber(tableId))clearGuestTableState(true);
    };
    const onCartSessionEnded=(payload:any)=>clearGuestTableState(Boolean(payload?.staffInitiated));
    api('/api/menu').then(setMenu).catch(()=>{});
    api(`/api/tables/${tableId}`).then(setTable).catch(()=>{});
    api(`/api/orders/table/${tableId}`).then((loaded:any[])=>{
      ordersRef.current=loaded;
      setOrders(loaded);
      const orderWithPhone=loaded.find(order=>order.customerPhone);
      if(orderWithPhone)setCustomerPhone(orderWithPhone.customerPhone);
    }).catch(()=>{});
    loadQueue();
    socket.on('menu:update',onMenuUpdate);
    socket.on('order:new',loadQueue);
    socket.on('order:updated',onOrderUpdate);
    socket.on('cart:sync',onCartSync);
    socket.on('cart:session-ended',onCartSessionEnded);
    socket.on('table:reset',onTableReset);
    socket.on('whatsapp:message',onWhatsAppMessage);
    return()=>{
      socket.off('menu:update',onMenuUpdate);
      socket.off('order:new',loadQueue);
      socket.off('order:updated',onOrderUpdate);
      socket.off('cart:sync',onCartSync);
      socket.off('cart:session-ended',onCartSessionEnded);
      socket.off('table:reset',onTableReset);
      socket.off('whatsapp:message',onWhatsAppMessage);
      if(readyToastTimer.current!==null)window.clearTimeout(readyToastTimer.current);
    };
  },[clearGuestTableState,tableId,tableNumber,nicknameKey,tablePinKey,tableSessionKey,setCustomerPhone]);
  useEffect(()=>{
    const savedPin=sessionStorage.getItem(tablePinKey);
    const savedName=sessionStorage.getItem(nicknameKey)||'';
    if(savedPin){
      void joinSharedCart(savedPin,savedName).catch(error=>{
        sessionStorage.removeItem(tablePinKey);
        sessionStorage.removeItem(tableSessionKey);
        sessionStorage.removeItem(nicknameKey);
        setSharedCartError((error as Error).message);
      });
    }
  },[joinSharedCart,nicknameKey,tablePinKey,tableSessionKey]);
  const filtered=useMemo(()=>menu.filter(i=>{
    const tags = Array.isArray(i.tags) ? i.tags.map((tag:string)=>tag.toLowerCase()) : [];
    const searchable = `${i.name} ${i.description || ''} ${tags.join(' ')}`.toLowerCase();
    const spicy = tags.includes('spicy') || /\b(spicy|chilli|chili|pepper|masala|65)\b/.test(searchable);
    const chefSpecial = i.isChefSpecial === true || tags.some((tag:string)=>['chef special', "chef's special", 'chef-special', 'special'].includes(tag)) || (tags.length === 0 && i.category === 'Main Course');
    const matchesPill = menuFilter === 'All'
      || (menuFilter === 'Pure Veg' && i.isVeg)
      || (menuFilter === 'Spicy' && spicy)
      || (menuFilter === "Chef's Special" && chefSpecial)
      || (menuFilter === 'Under ₹250' && i.price < 250);
    return matchesPill && (category==='All'||i.category===category) && (!vegOnly||i.isVeg) && i.name.toLowerCase().includes(search.toLowerCase());
  }),[menu,category,vegOnly,search,menuFilter]);
  const subtotal=cart.reduce((s,i)=>s+i.price*i.quantity,0);
  const discountItems=useMemo(()=>cart.map(item=>({menuItemId:item.menuItemId||item._id,quantity:item.quantity})),[cart]);
  const discountItemsKey=JSON.stringify(discountItems);
  useEffect(()=>{
    const requestId=++promoRequestId.current;
    api('/api/orders/validate-promo',{method:'POST',body:JSON.stringify({code:appliedPromoCode,subtotal,items:discountItems})})
      .then(result=>{
        if(requestId!==promoRequestId.current)return;
        setPromoValidation(result);
        if(appliedPromoCode&&!result.valid){
          setPromoError(result.label||'This promo code is no longer valid for this cart.');
          setAppliedPromoCode('');
          setPromoCodeInput('');
        }
      })
      .catch(error=>{
        if(requestId===promoRequestId.current)setPromoError((error as Error).message);
      });
    return()=>{if(requestId===promoRequestId.current)promoRequestId.current+=1;};
  },[discountItemsKey,appliedPromoCode,subtotal,promoClock]);
  const promoDiscountAmount=Number(promoValidation.promoDiscountAmount)||0;
  const happyHourDiscountAmount=Number(promoValidation.happyHourDiscountAmount)||0;
  const discountAmount=Math.min(subtotal,promoDiscountAmount+happyHourDiscountAmount);
  const taxableSubtotal=Math.max(0,subtotal-discountAmount);
  const gst=Math.round(taxableSubtotal*.05*100)/100;
  const cgst=Math.round(gst/2*100)/100;
  const sgst=gst-cgst;
  const total=taxableSubtotal+gst;
  const applyPromo=async(codeValue=promoCodeInput)=>{
    const code=codeValue.trim().toUpperCase();
    setPromoLoading(true);
    setPromoError('');
    const requestId=++promoRequestId.current;
    try{
      const result=await api('/api/orders/validate-promo',{method:'POST',body:JSON.stringify({code,subtotal,items:discountItems})});
      if(requestId!==promoRequestId.current)return;
      setPromoValidation(result);
      if(!result.valid){
        setAppliedPromoCode('');
        setPromoError(result.label||'This promo code is not valid for this order.');
        return;
      }
      setAppliedPromoCode(code);
      setPromoCodeInput(code);
    }catch(error){
      if(requestId===promoRequestId.current)setPromoError((error as Error).message);
    }finally{
      if(requestId===promoRequestId.current)setPromoLoading(false);
    }
  };
  const add=(item:any)=>{
    const old=cartRef.current;
    const found=old.find(i=>i._id===item._id);
    const next=found
      ?old.map(i=>i._id===item._id?{...i,quantity:i.quantity+1}:i)
      :[...old,{...item,menuItemId:item._id,quantity:1,selectedCustomizations:{},specialNote:'',addedBy:guestNickname||'You'}];
    updateCart(next);
  };
  const suggestedItems=useMemo(()=>{
    if(!cart.length)return [];
    const inCart=new Set(cart.map(item=>item._id));
    const hasDrinkOrDessert=cart.some(item=>['Beverages','Desserts'].includes(item.category));
    const preferredCategories=hasDrinkOrDessert?['Desserts','Beverages','Main Course']:['Beverages','Desserts','Main Course'];
    return menu.filter(item=>!inCart.has(item._id))
      .sort((a,b)=>{
        const aRank=preferredCategories.indexOf(a.category);
        const bRank=preferredCategories.indexOf(b.category);
        return (aRank<0?preferredCategories.length:aRank)-(bRank<0?preferredCategories.length:bRank);
      })
      .slice(0,2);
  },[cart,menu]);
  const place=async()=>{setOrderError('');setPinOpen(true)};
  const submitOrder=async(pin:string)=>{
    const enteredNickname=(document.getElementById('table-guest-nickname') as HTMLInputElement|null)?.value||sessionStorage.getItem(nicknameKey)||'';
    setPlacingOrder(true);
    setOrderError('');
    try{
      if(!sharedCartJoinedRef.current)await joinSharedCart(pin,enteredNickname);
      const order=await api('/api/orders',{method:'POST',body:JSON.stringify({tableNumber,pin,items:cartRef.current.map(i=>({...i,prepTimeMinutes:i.prepTimeMinutes})),customerPhone:normalizeWhatsAppPhone(customerPhone),paymentMethod:payment==='online'?'online':payment==='cash'?'cash_at_table':'pay_at_counter',promoCode:appliedPromoCode,discountAmount})});
      sessionStorage.setItem(tablePinKey,pin);
      sessionStorage.setItem(tableSessionKey,'active');
      const nextOrders=[order,...ordersRef.current];
      ordersRef.current=nextOrders;
      setOrders(nextOrders);
      setCustomerPhone(order.customerPhone||normalizeWhatsAppPhone(customerPhone));
      setTableResetByStaff(false);
      setRating(5);
      setComment('');
      setDishRatingValues({});
      setFeedbackSubmittedFor('');
      setFeedbackError('');
      cartRef.current=[];
      setCart([]);
      setCartOpen(false);
      setPinOpen(false);
    }catch(error){setOrderError((error as Error).message);}
    finally{setPlacingOrder(false);}
  };
  const callWaiter=async(reason:string)=>{await api('/api/waiter-calls',{method:'POST',body:JSON.stringify({tableNumber:`Table ${tableId}`,reason})});setCallOpen(false)};
  const latest=orders.find(order=>!['completed','cancelled'].includes(String(order.orderStatus).toLowerCase()));
  const whatsappPhone=normalizeWhatsAppPhone(String(latest?.customerPhone||customerPhone));
  const whatsappPreviewText=(status:string)=>{
    const normalized=status.toLowerCase();
    if(normalized==='order placed')return 'Order Confirmed';
    if(normalized==='preparing in kitchen')return 'Chef Started Preparing';
    if(normalized==='ready to serve')return 'Food is Ready!';
    return status;
  };
  const canFinishDining=Boolean(latest&&(String(latest.orderStatus).toLowerCase()==='served'||latest.paymentStatus==='paid'));
  const dishRatingKey=(item:any,index:number)=>String(item.menuItemId||item.name||index);
  const review=async()=>{
    if(!latest)return;
    setFeedbackSubmitting(true);
    setFeedbackError('');
    try{
      const dishRatings=(latest.items||[]).map((item:any,index:number)=>({
        menuItemId:String(item.menuItemId||''),
        name:String(item.name||'Menu item'),
        rating:dishRatingValues[dishRatingKey(item,index)]||rating
      }));
      await api(`/api/orders/${latest._id}/feedback`,{method:'POST',body:JSON.stringify({rating,comment,dishRatings})});
      setFeedbackSubmittedFor(latest._id);
    }catch(error){setFeedbackError((error as Error).message);}
    finally{setFeedbackSubmitting(false);}
  };
  const downloadReceipt=async(order:any)=>{
    const { jsPDF } = await import('jspdf');
    const doc=new jsPDF();
    const left=16;
    const pageWidth=doc.internal.pageSize.getWidth();
    const subtotalAmount=Number(order.subtotal)||0;
    const discount=Number(order.discountAmount)||0;
    const promoDiscount=Number(order.promoDiscountAmount)||0;
    const happyHourDiscount=Number(order.happyHourDiscountAmount)||0;
    const otherDiscount=Math.max(0,discount-promoDiscount-happyHourDiscount);
    const taxable= Math.max(0,subtotalAmount-discount);
    const taxAmount=Number(order.gstAmount)||Math.round(taxable*.05*100)/100;
    const cgst=Math.round(taxAmount/2*100)/100;
    const sgst=taxAmount-cgst;
    const grandTotal=Number(order.totalAmount)||taxable+taxAmount;
    let y=20;
    doc.setFont('helvetica','bold');doc.setFontSize(20);doc.text('Smart Dine',left,y);
    doc.setFont('helvetica','normal');doc.setFontSize(10);y+=9;
    doc.text(`Table: ${order.tableNumber || `Table ${tableId}`}`,left,y);y+=6;
    doc.text(`Order: ${order.orderNumber || 'Guest Order'}`,left,y);y+=6;
    doc.text(`Date / Time: ${new Date(order.createdAt || Date.now()).toLocaleString()}`,left,y);y+=8;
    doc.setDrawColor(180);doc.line(left,y,pageWidth-left,y);y+=7;
    doc.setFont('helvetica','bold');doc.text('Item',left,y);doc.text('Qty',pageWidth-76,y);doc.text('Price',pageWidth-48,y);doc.text('Amount',pageWidth-left,y,{align:'right'});y+=6;
    doc.setFont('helvetica','normal');
    for(const item of order.items || []){
      const nameLines=doc.splitTextToSize(String(item.name || 'Menu item'),pageWidth-100);
      if(y+Math.max(7,nameLines.length*5)>270){doc.addPage();y=20;}
      doc.text(nameLines,left,y);
      doc.text(String(item.quantity || 0),pageWidth-76,y);
      doc.text(`Rs. ${Number(item.price || 0).toFixed(2)}`,pageWidth-48,y);
      doc.text(`Rs. ${(Number(item.price || 0)*Number(item.quantity || 0)).toFixed(2)}`,pageWidth-left,y,{align:'right'});
      y+=Math.max(7,nameLines.length*5);
    }
    y+=2;doc.setDrawColor(180);doc.line(left,y,pageWidth-left,y);y+=8;
    const line=(label:string,value:number,bold=false)=>{
      doc.setFont('helvetica',bold?'bold':'normal');
      doc.text(label,left,y);doc.text(`Rs. ${value.toFixed(2)}`,pageWidth-left,y,{align:'right'});y+=7;
    };
    line('Subtotal',subtotalAmount);
    if(discount>0){
      if(promoDiscount>0)line(`Promo${order.promoCode?` (${order.promoCode})`:''}`,-promoDiscount);
      if(happyHourDiscount>0)line('Happy Hour - Beverages',-happyHourDiscount);
      if(otherDiscount>0)line('Discount',-otherDiscount);
      line('Taxable Subtotal',taxable);
    }
    line('2.5% CGST',cgst);
    line('2.5% SGST',sgst);
    line('Grand Total',grandTotal,true);
    y+=2;doc.setFont('helvetica','normal');
    doc.text(`Payment Status: ${String(order.paymentStatus || 'pending').toUpperCase()}`,left,y);
    doc.save(`${String(order.orderNumber || 'smart-dine-receipt').replace(/[^a-z0-9-_]/gi,'_')}.pdf`);
  };
  const splitBill=(amount:number,compact=false)=><div className={`${compact?'mt-2 p-2.5':'mt-4 p-3'} flex flex-wrap items-center justify-between gap-3 rounded-xl bg-orange-50`}><div><p className="text-sm font-semibold">{t('Split Bill')}</p><p className="text-xs text-slate-500">₹{(amount/guestCount).toFixed(2)} / {t(guestCount===1?'guest':'guests')}</p></div><div className="flex items-center gap-3"><button type="button" aria-label="Remove guest" disabled={guestCount<=1} onClick={()=>setGuestCount(count=>Math.max(1,count-1))} className="h-8 w-8 rounded-full border disabled:opacity-40">−</button><span className="min-w-16 text-center text-sm">{guestCount} {t(guestCount===1?'guest':'guests')}</span><button type="button" aria-label="Add guest" disabled={guestCount>=12} onClick={()=>setGuestCount(count=>Math.min(12,count+1))} className="h-8 w-8 rounded-full border disabled:opacity-40">+</button></div></div>;
  const finishDining=async()=>{
    if(!window.confirm('Finish dining and clear this table for the next guests?'))return;
    setClearingSession(true);
    setSessionError('');
    try{
      let pin=sessionStorage.getItem(tablePinKey)||localStorage.getItem(tablePinKey)||'';
      if(!pin)pin=window.prompt('Enter this table’s 4-digit PIN to finish the session:')||'';
      if(!pin)throw new Error('A table PIN is required to finish this session.');
      await api(`/api/tables/${encodeURIComponent(String(tableId))}/clear`,{method:'PATCH',body:JSON.stringify({pin})});
      sessionStorage.removeItem(tablePinKey);
      sessionStorage.removeItem(tableSessionKey);
      localStorage.removeItem(tablePinKey);
      localStorage.removeItem(tableSessionKey);
      const completedOrders=ordersRef.current.map(order=>['Pending','Preparing','Ready','Served','pending','preparing','ready','served'].includes(order.orderStatus)?{...order,orderStatus:'completed'}:order);
      ordersRef.current=completedOrders;
      setOrders(completedOrders);
      setSessionFinished(true);
    }catch(error){setSessionError((error as Error).message);}
    finally{setClearingSession(false);}
  };
  const submitSharedCartJoin=async(event:React.FormEvent<HTMLFormElement>)=>{
    event.preventDefault();
    const form=new FormData(event.currentTarget);
    setSharedCartLoading(true);
    setSharedCartError('');
    try{
      await joinSharedCart(String(form.get('pin')||''),String(form.get('nickname')||''));
      setSharedCartOpen(false);
    }catch(error){setSharedCartError((error as Error).message);}
    finally{setSharedCartLoading(false);}
  };
  const startNewSession=async()=>{
    const pin=window.prompt('Enter the new 4-digit table PIN:')||'';
    if(!/^\d{4}$/.test(pin)){setSessionError('Enter a valid 4-digit table PIN to start a new session.');return;}
    try{
      setSessionError('');
      const nickname=window.prompt('Guest nickname (optional):')||'';
      await joinSharedCart(pin,nickname);
      setSessionFinished(false);
    }catch(error){setSessionError((error as Error).message);}
  };
  if(sessionFinished)return <div className="flex min-h-screen items-center justify-center bg-orange-50 p-5 text-slate-900"><section className="w-full max-w-md rounded-3xl border bg-white p-8 text-center shadow-lg"><div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-3xl text-emerald-700">✓</div><p className="text-sm text-slate-500">Table #{tableId}</p><h1 className="mt-2 text-2xl font-bold">{t('Thank you for dining with us!')}</h1><p className="mt-2 text-slate-500">{t('We hope to see you again soon.')}</p>{sessionError&&<p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{sessionError}</p>}<button onClick={()=>void startNewSession()} className="mt-6 w-full rounded-xl bg-orange-600 py-3 font-semibold text-white">{t('Start New Session')}</button></section></div>;
  return <div className="min-h-screen bg-orange-50 pb-28 text-slate-900"><header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-2 border-b bg-white/95 px-4 py-3 backdrop-blur"><div><p className="text-xs text-slate-500">Smart Dine</p><b>Table #{tableId}</b></div><div className="flex flex-wrap items-center justify-end gap-2"><SoundToggle/><div role="group" aria-label="Menu language" className="inline-flex rounded-full border bg-white p-1 text-xs"><button type="button" aria-pressed={language==='en'} onClick={()=>changeLanguage('en')} className={`rounded-full px-2.5 py-1.5 font-semibold ${language==='en'?'bg-slate-900 text-white':'text-slate-600'}`}>EN</button><button type="button" aria-pressed={language==='hi'} onClick={()=>changeLanguage('hi')} className={`rounded-full px-2.5 py-1.5 font-semibold ${language==='hi'?'bg-slate-900 text-white':'text-slate-600'}`}>हिं</button><button type="button" aria-pressed={language==='bn'} onClick={()=>changeLanguage('bn')} className={`rounded-full px-2.5 py-1.5 font-semibold ${language==='bn'?'bg-slate-900 text-white':'text-slate-600'}`}>বাং</button></div>{sharedCartJoined?<span className="flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-2 text-xs font-semibold text-emerald-800"><Users size={15}/>{t('Live Shared Cart')} · {guestNickname}</span>:<button onClick={()=>{setSharedCartError('');setSharedCartOpen(true)}} className="flex items-center gap-1 rounded-full border px-3 py-2 text-xs font-semibold"><Users size={15}/>{t('Join Shared Cart')}</button>}<button onClick={()=>setWifiOpen(true)} className="flex items-center gap-1 rounded-full border px-3 py-2 text-sm"><Wifi size={16}/>{t('Wi-Fi')}</button><button onClick={()=>setCallOpen(true)} className="flex items-center gap-1 rounded-full bg-orange-600 px-3 py-2 text-sm text-white"><Bell size={16}/>{t('Call Waiter')}</button></div></header>
  {orderReadyToast&&<div role="status" className="fixed left-1/2 top-20 z-40 -translate-x-1/2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white shadow-lg">Your order is ready!</div>}
  {tableResetByStaff&&<div role="alert" className="mx-auto mt-3 max-w-5xl px-4"><p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">This table session was closed by staff. Enter the new table PIN to start a fresh order.</p></div>}
  {sharedCartError&&<div role="alert" className="mx-auto mt-3 max-w-5xl px-4"><p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{sharedCartError}</p></div>}
  <main className="mx-auto max-w-5xl p-4"><div className="mb-4 flex items-center justify-between"><h1 className="text-xl font-bold">{t('Menu')}</h1></div><div className="mb-4 flex gap-2"><div className="relative flex-1"><Search className="absolute left-3 top-3 text-slate-400" size={18}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder={t('Search dishes')} className="w-full rounded-xl border bg-white py-3 pl-10 pr-3"/></div><button onClick={()=>setVegOnly(v=>!v)} className={`rounded-xl border px-3 ${vegOnly?'border-green-600 bg-green-100 text-green-700':'bg-white'}`}>{vegOnly?t('Veg'):t('All')}</button></div>
  <div className="mb-5 flex gap-2 overflow-x-auto">{['All','Starters','Main Course','Beverages','Desserts'].map(c=><button key={c} onClick={()=>setCategory(c)} className={`whitespace-nowrap rounded-full px-4 py-2 ${category===c?'bg-slate-900 text-white':'border bg-white'}`}>{t(c)}</button>)}</div>
  <div className="mb-5 flex gap-2 overflow-x-auto">{['All','Pure Veg','Spicy',"Chef's Special",'Under ₹250'].map(filter=><button key={filter} aria-pressed={menuFilter===filter} onClick={()=>setMenuFilter(filter)} className={`whitespace-nowrap rounded-full px-4 py-2 text-sm ${menuFilter===filter?'bg-orange-600 text-white':'border bg-white'}`}>{t(filter)}</button>)}</div>
  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{filtered.map(item=><article key={item._id} className="overflow-hidden rounded-2xl border bg-white shadow-sm"><img src={item.imageUrl} className="h-44 w-full object-cover" alt={t(item.name)}/><div className="p-4"><div className="flex justify-between"><h3 className="font-bold">{t(item.name)}</h3><span className="rounded-full bg-orange-100 px-2 py-1 text-xs text-orange-700">{item.prepTimeMinutes} {t('min')}</span></div><p className="mt-1 line-clamp-2 text-sm text-slate-500">{t(item.description || '')}</p><div className="mt-4 flex items-center justify-between"><b>₹{item.price}</b><button onClick={()=>add(item)} className="rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white"><Plus size={16} className="mr-1 inline"/>{t('Add')}</button></div></div></article>)}</div>
  {filtered.length===0&&<p className="rounded-xl border border-dashed bg-white p-8 text-center text-slate-500">{t('No dishes match these filters. Try another option.')}</p>}
  {latest&&<section className="mt-6 rounded-2xl bg-slate-900 p-5 text-white">
    <div className="flex flex-wrap items-center justify-between gap-2"><b>{latest.orderNumber}</b><span className="rounded-full bg-amber-400/15 px-3 py-1 text-sm font-semibold text-amber-200">Smart prep estimate · {10+4*kitchenQueueCount} {t('min')}</span></div>
    <div className="mt-4 flex justify-between">{['Pending','Preparing','Ready','Served'].map((s,i)=><div key={s} className="text-center"><div className={`mx-auto h-3 w-3 rounded-full ${['Pending','Preparing','Ready','Served'].indexOf(latest.orderStatus)>=i?'bg-green-400':'bg-slate-600'}`}/><p className="mt-1 text-xs">{s}</p></div>)}</div>
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3"><span className="text-sm">{t('Bill total')}: ₹{Number(latest.totalAmount||0).toFixed(2)}</span><div className="flex flex-wrap gap-2"><button onClick={()=>downloadReceipt(latest)} className="flex items-center gap-2 rounded-lg bg-white px-3 py-2 text-sm font-semibold text-slate-900"><Download size={16}/>{t('Download Bill (PDF)')}</button>{whatsappPhone&&<a href={`https://wa.me/${whatsappPhone}?text=${encodeURIComponent(`Smart Dine bill for ${latest.tableNumber}. Order ${latest.orderNumber}. Total ₹${Number(latest.totalAmount||0).toFixed(2)}. Payment status: ${latest.paymentStatus}.`)}`} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-lg bg-emerald-500 px-3 py-2 text-sm font-semibold text-white"><MessageCircle size={16}/>Share Bill on WhatsApp</a>}</div></div>
    {sessionError&&<p role="alert" className="mt-3 rounded-lg bg-red-500/15 p-3 text-sm text-red-200">{sessionError}</p>}
    {canFinishDining&&(feedbackSubmittedFor===latest._id
      ?<p className="mt-4 rounded-lg bg-emerald-500/15 p-3 text-sm text-emerald-200">{t('Feedback submitted. Thank you!')}</p>
      :<section className="mt-4 rounded-xl bg-white p-4 text-slate-900">
        <h3 className="font-semibold">{t('How was your food today?')}</h3>
        <div className="mt-2 flex gap-1" role="group" aria-label={t('How was your food today?')}>
          {[1,2,3,4,5].map(score=><button type="button" key={score} aria-label={score+' / 5'} aria-pressed={rating===score} onClick={()=>setRating(score)}><Star fill={score<=rating?'currentColor':'none'} className={score<=rating?'text-amber-400':'text-slate-300'} size={28}/></button>)}
        </div>
        <details className="mt-3">
          <summary className="cursor-pointer text-sm font-medium">{t('Rate individual dishes (optional)')}</summary>
          <div className="mt-2 space-y-2">{(latest.items||[]).map((item:any,index:number)=>{
            const key=dishRatingKey(item,index);
            const selectedRating=dishRatingValues[key]||0;
            return <div key={key} className="flex flex-wrap items-center justify-between gap-2 border-t pt-2">
              <span className="text-sm">{t(item.name||'Menu item')}</span>
              <div className="flex gap-0.5" role="group" aria-label={t('Rating for')+' '+t(item.name||'Menu item')}>
                {[1,2,3,4,5].map(score=><button type="button" key={score} aria-label={score+' / 5'} aria-pressed={selectedRating===score} onClick={()=>setDishRatingValues(current=>({...current,[key]:score}))}><Star fill={score<=selectedRating?'currentColor':'none'} className={score<=selectedRating?'text-amber-400':'text-slate-300'} size={20}/></button>)}
              </div>
            </div>;
          })}</div>
        </details>
        <textarea value={comment} onChange={event=>setComment(event.target.value)} maxLength={2000} placeholder={t('Quick comment (optional)')} className="mt-3 w-full rounded-lg border p-2 text-sm"/>
        {feedbackError&&<p role="alert" className="mt-2 text-sm text-red-600">{feedbackError}</p>}
        <button type="button" disabled={feedbackSubmitting} onClick={()=>void review()} className="mt-2 w-full rounded-lg bg-slate-900 py-2.5 text-sm font-semibold text-white disabled:opacity-50">{feedbackSubmitting?'Submitting…':t('Submit Feedback')}</button>
      </section>)}
    {canFinishDining&&<button type="button" disabled={clearingSession} onClick={()=>void finishDining()} className="mt-4 w-full rounded-lg bg-emerald-500 py-3 font-semibold text-white hover:bg-emerald-400 disabled:opacity-60">{clearingSession?'Finishing session…':t('Finish Dining & Leave Table')}</button>}
    {splitBill(Number(latest.totalAmount||0))}
  </section>}
  </main>
  {latest&&whatsappPhone&&<div className="fixed bottom-24 right-4 z-40 flex flex-col items-end gap-2">
    {whatsappChatOpen&&<section aria-label="WhatsApp order updates" className="w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-emerald-200 bg-white text-slate-900 shadow-2xl">
      <header className="flex items-center justify-between bg-emerald-600 px-4 py-3 text-white"><div><b className="block text-sm">WhatsApp Updates</b><span className="mt-1 inline-flex rounded-full bg-white/15 px-2 py-1 text-[11px] font-medium text-emerald-50">Live Instant Notifications • Sent to +{whatsappPhone}</span></div><button type="button" aria-label="Close WhatsApp preview" onClick={()=>setWhatsappChatOpen(false)} className="rounded-full px-2 py-1 hover:bg-emerald-700"><X size={16}/></button></header>
      <div className="max-h-72 space-y-2 overflow-y-auto bg-emerald-50/60 p-3">
        {whatsappMessages.length===0?<p className="rounded-xl bg-white p-3 text-sm text-slate-500">Order updates will appear here.</p>:whatsappMessages.map((message,index)=><article key={`${message.orderNumber}-${message.timestamp}-${index}`} className="ml-auto max-w-[90%] rounded-2xl rounded-br-sm bg-white p-3 shadow-sm">
          <p className="text-sm font-semibold text-slate-800">{whatsappPreviewText(String(message.status||''))}</p>
          <p className="mt-1 text-sm text-slate-600">{message.text}</p>
          <div className="mt-1 flex justify-end gap-1 text-[11px] text-slate-400"><time>{new Date(message.timestamp).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</time><span aria-label="Delivered">✓✓</span></div>
        </article>)}
      </div>
    </section>}
    <button type="button" onClick={()=>setWhatsappChatOpen(open=>!open)} className="flex items-center gap-2 rounded-full bg-emerald-600 px-4 py-3 text-sm font-semibold text-white shadow-lg hover:bg-emerald-700"><MessageCircle size={18}/>WhatsApp Updates</button>
  </div>}
  {cart.length>0&&<button onClick={()=>setCartOpen(true)} className="fixed bottom-4 left-1/2 z-30 flex w-[calc(100%-32px)] max-w-lg -translate-x-1/2 items-center justify-between rounded-2xl bg-slate-900 px-5 py-4 text-white shadow-xl"><span><ShoppingCart className="mr-2 inline" size={18}/>{cart.reduce((s,i)=>s+i.quantity,0)} {t('items')}</span><b>{t('View Cart')} · ₹{total.toFixed(0)}</b></button>}
  {sharedCartOpen&&<Modal title={t('Join Live Shared Cart')} onClose={()=>setSharedCartOpen(false)}><p className="mb-4 text-sm text-slate-500">Enter this table’s PIN so everyone can add dishes to the same cart. Your nickname is optional.</p>{sharedCartError&&<p role="alert" className="mb-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{sharedCartError}</p>}<form onSubmit={submitSharedCartJoin} className="space-y-3"><input name="pin" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} required placeholder={t('Enter 4-digit PIN')} className="w-full rounded-xl border p-3 text-center tracking-widest"/><input name="nickname" maxLength={40} placeholder="Nickname (optional; e.g. Alex)" className="w-full rounded-xl border p-3"/><button type="submit" disabled={sharedCartLoading} className="w-full rounded-xl bg-slate-900 py-3 font-semibold text-white disabled:opacity-50">{sharedCartLoading?'Joining…':t('Verify PIN & Join')}</button></form></Modal>}
  {wifiOpen&&<Modal title="Wi-Fi Details" onClose={()=>setWifiOpen(false)}><div className="space-y-3"><p>Network: <b>{table?.wifiSsid}</b></p><div className="flex items-center justify-between rounded-lg bg-slate-100 p-3"><code>{table?.wifiPassword}</code><button onClick={()=>navigator.clipboard.writeText(table?.wifiPassword||'')}><Copy size={18}/></button></div></div></Modal>}
  {callOpen&&<Modal title={t('Call Waiter')} onClose={()=>setCallOpen(false)}><div className="grid grid-cols-2 gap-2">{['Need Water','Need Cutlery','Request Bill','General Help'].map(r=><button key={r} onClick={()=>callWaiter(r)} className="rounded-xl border p-4">{t(r)}</button>)}</div></Modal>}
  {cartOpen&&<div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
    <section role="dialog" aria-modal="true" aria-labelledby="cart-modal-title" className="flex max-h-[82vh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-white text-slate-900 shadow-2xl">
      <header className="flex shrink-0 items-center justify-between border-b px-4 py-3">
        <h2 id="cart-modal-title" className="text-lg font-bold">{t('Your Cart / Order')}</h2>
        <button type="button" aria-label="Close cart" onClick={()=>setCartOpen(false)} className="rounded-lg p-1.5 hover:bg-slate-100"><X size={20}/></button>
      </header>
      <div className="cart-scroll-region flex min-h-0 flex-1 flex-col space-y-2.5 overflow-y-auto px-4 py-3">
        {sharedCartJoined&&<p className="shrink-0 rounded-lg bg-emerald-50 p-2.5 text-xs text-emerald-800"><b>{t('Live Shared Cart')}</b>{cartUpdatedBy&&` · Last updated by ${cartUpdatedBy}`}</p>}
        <div className="space-y-2.5">
          {cart.map((item,i)=><div key={item._id} className="flex justify-between gap-3 border-b pb-2.5">
            <div className="min-w-0 flex-1"><b>{t(item.name)}</b>{sharedCartJoined&&<p className="text-xs text-slate-500">{t('Added by')} {item.addedBy||'A guest'}</p>}<input value={item.specialNote} onChange={e=>updateCart(cartRef.current.map((x,j)=>j===i?{...x,specialNote:e.target.value}:x))} placeholder={t('Cooking note')} className="mt-1.5 block w-full rounded-lg border px-2 py-1 text-sm"/></div>
            <div className="shrink-0 text-right"><b>₹{item.price*item.quantity}</b><div className="mt-1.5 flex items-center justify-end gap-2"><button type="button" aria-label="Remove one" onClick={()=>updateCart(cartRef.current.map((x,j)=>j===i?{...x,quantity:x.quantity-1}:x).filter(x=>x.quantity>0))} className="rounded px-1 hover:bg-slate-100">−</button><span>{item.quantity}</span><button type="button" aria-label="Add one" onClick={()=>updateCart(cartRef.current.map((x,j)=>j===i?{...x,quantity:x.quantity+1}:x))} className="rounded px-1 hover:bg-slate-100">+</button></div></div>
          </div>)}
        </div>
        {suggestedItems.length>0&&<section className="rounded-xl border bg-orange-50 p-2.5"><h3 className="mb-1.5 text-sm font-semibold">{t('Frequently Ordered Together')}</h3><div className="flex gap-2 overflow-x-auto">{suggestedItems.map(item=><div key={item._id} className="min-w-48 rounded-lg border bg-white p-2.5"><p className="truncate text-sm font-medium">{t(item.name)}</p><div className="mt-1.5 flex items-center justify-between gap-2"><span className="text-sm">₹{item.price}</span><button type="button" onClick={()=>add(item)} className="whitespace-nowrap rounded-lg bg-orange-600 px-2.5 py-1.5 text-xs font-semibold text-white">+ {t('Add')}</button></div></div>)}</div></section>}
        <section className="rounded-xl border bg-white p-2.5">
          <h3 className="text-sm font-semibold">{t('Have a Promo Code?')}</h3>
          <div className="mt-1.5 flex gap-2"><input value={promoCodeInput} onChange={event=>setPromoCodeInput(event.target.value.toUpperCase())} placeholder="Enter code" aria-label="Promo code" className="min-w-0 flex-1 rounded-lg border px-2.5 py-1.5 text-sm"/><button type="button" disabled={promoLoading} onClick={()=>void applyPromo()} className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm font-semibold text-white disabled:opacity-50">{promoLoading?'Checking…':t('Apply')}</button></div>
          <div className="mt-1.5 flex gap-2">{['WELCOME10','FEAST100'].map(code=><button type="button" key={code} disabled={promoLoading} onClick={()=>{setPromoCodeInput(code);void applyPromo(code);}} className="rounded-full border border-orange-200 px-2.5 py-1 text-xs font-medium text-orange-700">{code}</button>)}</div>
          {promoError&&<p role="alert" className="mt-1.5 text-xs text-red-600">{promoError}</p>}
          {happyHourDiscountAmount>0&&<p className="mt-1.5 text-xs font-medium text-emerald-700">Happy Hour discount is active for beverages.</p>}
        </section>
        <div className="space-y-1 text-sm">
          <p className="flex justify-between"><span>{t('Subtotal')}</span><b>₹{subtotal.toFixed(2)}</b></p>
          {promoDiscountAmount>0&&<p className="flex justify-between text-emerald-700"><span>{appliedPromoCode||'Promo'} discount</span><b>−₹{promoDiscountAmount.toFixed(2)}</b></p>}
          {happyHourDiscountAmount>0&&<p className="flex justify-between text-emerald-700"><span>Happy Hour · Beverages</span><b>−₹{happyHourDiscountAmount.toFixed(2)}</b></p>}
          {discountAmount>0&&<p className="flex justify-between border-t pt-1"><span>{t('Taxable subtotal')}</span><b>₹{taxableSubtotal.toFixed(2)}</b></p>}
          <p className="flex justify-between"><span>2.5% CGST</span><b>₹{cgst.toFixed(2)}</b></p>
          <p className="flex justify-between"><span>2.5% SGST</span><b>₹{sgst.toFixed(2)}</b></p>
          <p className="flex justify-between border-t pt-1 text-base"><b>{t('Total')}</b><b>₹{total.toFixed(2)}</b></p>
        </div>
        {splitBill(total,true)}
        <label className="block rounded-xl border border-emerald-200 bg-emerald-50 p-2.5">
          <span className="text-sm font-semibold text-emerald-900">WhatsApp Order Updates (Optional)</span>
          <input type="tel" inputMode="tel" autoComplete="tel" maxLength={18} value={customerPhone} onChange={event=>setCustomerPhone(event.target.value)} placeholder="Enter 10-digit WhatsApp number (e.g. 9876543210)" className="mt-1.5 w-full rounded-lg border border-emerald-200 bg-white px-3 py-2 text-sm"/>
        </label>
      </div>
      <footer className="shrink-0 border-t bg-slate-50 px-4 py-3">
        <div className="grid grid-cols-3 gap-1.5">{[['online','Pay Online (UPI / Card)'],['cash','Cash at Table'],['counter','Pay at Counter']].map(([v,label])=><button type="button" key={v} aria-pressed={payment===v} onClick={()=>setPayment(v)} className={`min-w-0 rounded-lg border px-1.5 py-2 text-center text-xs font-medium ${payment===v?'border-orange-600 bg-orange-100 text-orange-800':'bg-white text-slate-700'}`}>{t(label)}</button>)}</div>
        <button type="button" onClick={place} className="mt-2 w-full rounded-xl bg-orange-600 py-2.5 font-bold text-white">{t('Place Order')}</button>
      </footer>
    </section>
  </div>}
  {pinOpen&&<Modal title={t('Security PIN')} onClose={()=>setPinOpen(false)}><input id="table-pin" inputMode="numeric" maxLength={4} placeholder={t('Enter 4-digit PIN')} className="w-full rounded-xl border p-4 text-center text-xl tracking-widest"/><label htmlFor="table-guest-nickname" className="mt-3 block text-sm text-slate-500">Optional guest nickname for the live shared cart</label><input id="table-guest-nickname" maxLength={40} defaultValue={guestNickname} placeholder="Leave blank for Guest 1, Guest 2…" className="mt-1 w-full rounded-xl border p-3"/>{orderError&&<p role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{orderError}</p>}<button disabled={placingOrder} onClick={()=>submitOrder((document.getElementById('table-pin') as HTMLInputElement).value)} className="mt-3 w-full rounded-xl bg-slate-900 py-3 text-white disabled:cursor-not-allowed disabled:opacity-60">{placingOrder?'Placing order...':t('Verify & Place Order')}</button></Modal>}
  </div>;
}

function Modal({ title, onClose, children }: {title:string;onClose:()=>void;children:React.ReactNode}) {
  return <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center"><div className="w-full max-w-lg rounded-t-3xl bg-white p-5 text-slate-900 sm:rounded-3xl"><div className="mb-4 flex justify-between"><h2 className="text-xl font-bold">{title}</h2><button onClick={onClose}><X/></button></div>{children}</div></div>;
}

function App() {
  return <BrowserRouter><Routes><Route path="/" element={<Navigate to="/login"/>}/><Route path="/login" element={<LoginPage/>}/><Route path="/table/:tableId" element={<CustomerPage/>}/><Route path="/kitchen" element={<Protected roles={['admin','kitchen']}><KitchenPage/></Protected>}/><Route path="/waiter" element={<Protected roles={['admin','waiter']}><WaiterPage/></Protected>}/><Route path="/admin" element={<Protected roles={['admin']}><AdminPage/></Protected>}/><Route path="*" element={<Navigate to="/login"/>}/></Routes></BrowserRouter>;
}
export default App;
