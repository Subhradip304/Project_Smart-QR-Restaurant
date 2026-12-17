import { useCallback, useEffect, useState } from 'react';
import {
  Bar, BarChart, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer,
  Tooltip, XAxis, YAxis
} from 'recharts';
import { socket } from '../lib/socket';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5000';

type AnalyticsData = {
  dailyRevenue: { date: string; revenue: number; orderCount: number }[];
  hourlyOrders: { hour: number; label: string; orderCount: number }[];
  topDishes: { name: string; orderCount: number; quantity: number; revenue: number }[];
};
type DishRatingData = {
  dishes: { menuItemId?: string; name: string; averageRating: number; ratingCount: number }[];
  averageRating: number;
  ratingCount: number;
};

async function getAnalytics(): Promise<AnalyticsData> {
  const response = await fetch(`${API}/api/admin/analytics`, {
    headers: { Authorization: `Bearer ${localStorage.getItem('smartqr_token') || ''}` }
  });
  if (!response.ok) {
    throw new Error((await response.json().catch(() => ({ message: 'Unable to load analytics' }))).message);
  }
  return response.json();
}

async function getDishRatings(): Promise<DishRatingData> {
  const response = await fetch(`${API}/api/admin/dish-ratings`, {
    headers: { Authorization: `Bearer ${localStorage.getItem('smartqr_token') || ''}` }
  });
  if (!response.ok) {
    throw new Error((await response.json().catch(() => ({ message: 'Unable to load dish ratings' }))).message);
  }
  return response.json();
}

export default function AdminAnalytics() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [error, setError] = useState('');
  const [dishRatings, setDishRatings] = useState<DishRatingData | null>(null);
  const [dishRatingsError, setDishRatingsError] = useState('');
  const load = useCallback(async () => {
    try {
      setData(await getAnalytics());
      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  const loadDishRatings = useCallback(async () => {
    try {
      setDishRatings(await getDishRatings());
      setDishRatingsError('');
    } catch (e) {
      setDishRatingsError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
    void loadDishRatings();
    socket.on('order:new', load);
    socket.on('order:updated', load);
    socket.on('review:new', loadDishRatings);
    return () => {
      socket.off('order:new', load);
      socket.off('order:updated', load);
      socket.off('review:new', loadDishRatings);
    };
  }, [load, loadDishRatings]);

  if (error) return <p role="alert" className="rounded-xl border border-red-400/30 bg-red-500/10 p-4 text-red-300">{error}</p>;
  if (!data) return <p className="text-sm text-slate-400">Loading analytics…</p>;

  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <section className="rounded-2xl border border-white/10 bg-slate-900 p-4 xl:col-span-2">
        <h2 className="mb-4 font-semibold">Daily Revenue &amp; Order Volume · Last 7 Days</h2>
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data.dailyRevenue}>
              <CartesianGrid stroke="#334155" strokeDasharray="3 3"/>
              <XAxis dataKey="date" stroke="#94a3b8"/>
              <YAxis yAxisId="revenue" stroke="#a78bfa"/>
              <YAxis yAxisId="orders" orientation="right" allowDecimals={false} stroke="#34d399"/>
              <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 12 }}/>
              <Legend/>
              <Bar yAxisId="revenue" dataKey="revenue" name="Revenue (₹)" fill="#8b5cf6" radius={[5,5,0,0]}/>
              <Line yAxisId="orders" dataKey="orderCount" name="Orders" stroke="#34d399" strokeWidth={2} dot={{ r: 3 }}/>
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="rounded-2xl border border-white/10 bg-slate-900 p-4">
        <h2 className="mb-4 font-semibold">Hourly Peak Orders · Last 30 Days</h2>
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.hourlyOrders}>
              <CartesianGrid stroke="#334155" strokeDasharray="3 3"/>
              <XAxis dataKey="label" stroke="#94a3b8" interval={2}/>
              <YAxis allowDecimals={false} stroke="#94a3b8"/>
              <Tooltip contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 12 }}/>
              <Bar dataKey="orderCount" name="Orders" fill="#f59e0b" radius={[5,5,0,0]}/>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="rounded-2xl border border-white/10 bg-slate-900 p-4">
        <h2 className="mb-4 font-semibold">Top 5 Best-Selling Dishes</h2>
        {data.topDishes.length ? (
          <ol className="space-y-3">
            {data.topDishes.map((dish, index) => (
              <li key={dish.name} className="flex items-center justify-between gap-3 rounded-xl bg-black/20 p-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-violet-500/20 text-sm font-semibold text-violet-300">{index + 1}</span>
                  <div className="min-w-0">
                    <p className="truncate font-medium">{dish.name}</p>
                    <p className="text-xs text-slate-400">{dish.quantity} sold · {dish.orderCount} orders</p>
                  </div>
                </div>
                <b className="shrink-0 text-emerald-300">₹{Number(dish.revenue).toFixed(2)}</b>
              </li>
            ))}
          </ol>
        ) : <p className="text-sm text-slate-400">No dish order data yet.</p>}
      </section>

      <section className="rounded-2xl border border-white/10 bg-slate-900 p-4 xl:col-span-2">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Dish Rating Leaderboard</h2>
          {dishRatings && <p className="text-sm text-amber-300">
            ★ {dishRatings.averageRating.toFixed(1)} / 5 overall · {dishRatings.ratingCount} reviews
          </p>}
        </div>
        {dishRatingsError ? (
          <p role="alert" className="text-sm text-red-300">{dishRatingsError}</p>
        ) : !dishRatings ? (
          <p className="text-sm text-slate-400">Loading dish ratings…</p>
        ) : dishRatings.dishes.length ? (
          <ol className="grid gap-3 md:grid-cols-2">
            {dishRatings.dishes.map((dish, index) => (
              <li key={dish.menuItemId || dish.name} className="flex items-center justify-between gap-3 rounded-xl bg-black/20 p-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-amber-500/15 text-sm font-semibold text-amber-300">{index + 1}</span>
                  <div className="min-w-0">
                    <p className="truncate font-medium">{dish.name}</p>
                    <p className="text-xs text-slate-400">{dish.ratingCount} dish ratings</p>
                  </div>
                </div>
                <b className="shrink-0 text-amber-300">★ {Number(dish.averageRating).toFixed(1)} / 5</b>
              </li>
            ))}
          </ol>
        ) : <p className="text-sm text-slate-400">No dish ratings yet.</p>}
      </section>
    </div>
  );
}
