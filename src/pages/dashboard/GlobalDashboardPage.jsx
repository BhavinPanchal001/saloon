import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Store, Users, Scissors, Package, Wallet, TrendingUp, ShoppingBag, BarChart3, ArrowRight, Plus, Receipt } from "lucide-react";
import { PageHeader } from "../../components/ui/PageHeader";
import { fetchOutletsFromAPI, fetchDashboardSummaryFromAPI } from "../../services/api";
import { formatCurrency, formatRoleLabel } from "../../utils/format";
import { useAuthStore } from "../../stores/authStore";

const money = (value) => formatCurrency(Number(value) || 0);

function MetricCard({ label, value, icon: Icon, detail }) {
  return <div className="glass-card !p-4">
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0"><p className="text-xs font-medium text-[var(--ui-muted)]">{label}</p><p className="mt-2 truncate text-xl font-semibold tracking-tight text-[var(--ui-text)]" title={String(value)}>{value}</p>{detail && <p className="mt-1 text-xs text-[var(--ui-muted)]">{detail}</p>}</div>
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--ui-accent-soft)] text-[var(--ui-accent)]"><Icon size={17} /></span>
    </div>
  </div>;
}

function Panel({ title, subtitle, to, children }) {
  return <section className="table-container min-w-0">
    <div className="flex items-center justify-between gap-3 border-b border-[var(--ui-border)] px-4 py-3">
      <div><h2 className="text-sm font-semibold text-[var(--ui-text)]">{title}</h2>{subtitle && <p className="mt-0.5 text-xs text-[var(--ui-muted)]">{subtitle}</p>}</div>
      {to && <Link to={to} className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[var(--ui-accent)] hover:underline">View all <ArrowRight size={14} /></Link>}
    </div>{children}
  </section>;
}

function Empty({ children }) { return <p className="px-4 py-10 text-center text-xs text-[var(--ui-muted)]">{children}</p>; }

function RevenueChart({ data }) {
  const max = Math.max(...data.map((item) => Number(item.revenue) || 0), 1);
  if (!data.length) return <Empty>No revenue data available yet.</Empty>;
  return <div className="px-4 pb-4 pt-3"><div className="flex h-44 items-end gap-2 border-b border-[var(--ui-border)] sm:gap-4" role="img" aria-label="Daily revenue for this week">
    {data.map((item, index) => <div key={`${item.day}-${index}`} className="flex h-full min-w-0 flex-1 items-end justify-center" title={`${item.day}: ${money(item.revenue)}`}><div className="w-full max-w-10 rounded-t-md bg-[var(--ui-accent)] transition-opacity hover:opacity-75" style={{ height: `${Math.max((Number(item.revenue) || 0) / max * 100, 2)}%`, opacity: Number(item.revenue) === max ? 1 : 0.45 }} /></div>)}
  </div><div className="mt-2 flex gap-2 sm:gap-4">{data.map((item, index) => <span key={`${item.day}-${index}`} className="min-w-0 flex-1 truncate text-center text-[10px] text-[var(--ui-muted)]">{item.day}</span>)}</div></div>;
}

export function GlobalDashboardPage() {
  const { user } = useAuthStore();
  const isAdmin = user?.role === "admin" || user?.role === "super_admin";
  const [data, setData] = useState(null);
  const [outlets, setOutlets] = useState([]);
  const [selectedOutlet, setSelectedOutlet] = useState(() => (!isAdmin && user?.outlet_id ? String(user.outlet_id) : "all"));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => { if (!isAdmin && user?.outlet_id) setSelectedOutlet(String(user.outlet_id)); }, [user, isAdmin]);
  useEffect(() => {
    let active = true;
    setLoading(true); setError(false);
    Promise.all([fetchDashboardSummaryFromAPI({ outletId: selectedOutlet }), fetchOutletsFromAPI().catch(() => [])])
      .then(([summary, outletList]) => { if (active) { setData(summary); setOutlets(outletList || []); } })
      .catch((err) => { console.error("Failed to fetch dashboard data:", err); if (active) { setData(null); setError(true); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [selectedOutlet]);

  const metrics = data?.metrics;
  const summary = data?.summary;
  const chart = data?.revenueChart || [];
  const today = data?.todayOrders;
  const services = data?.servicePerformance || [];
  const staff = data?.staffPerformance || [];
  const packages = data?.packageSales || [];
  const value = (v) => loading || v == null ? "--" : v;
  const currency = (v) => loading || v == null ? "--" : money(v);
  const growth = (v) => v == null ? undefined : `${Number(v) > 0 ? "+" : ""}${v}% growth`;

  return <div className="space-y-4">
    <PageHeader eyebrow={user ? formatRoleLabel(user.role) : "Dashboard"} title="Dashboard" description="A quick overview of your business and recent activity." action={<div className="flex flex-wrap items-center gap-2">
      {isAdmin && <label className="sr-only" htmlFor="dashboard-outlet">Filter by outlet</label>}
      {isAdmin && <select id="dashboard-outlet" value={selectedOutlet} onChange={(e) => setSelectedOutlet(e.target.value)} className="premium-input !w-auto !py-2 !text-xs"><option value="all">All outlets</option>{outlets.map((outlet) => <option key={outlet.id} value={outlet.id}>{outlet.name}</option>)}</select>}
      <Link to="/pos" className="btn-premium-primary"><Plus size={14} /> Create bill</Link>
    </div>} />
    {error && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-200">Could not load dashboard data. Please refresh the page to try again.</div>}
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-busy={loading}>
      <MetricCard label="Total revenue" value={currency(summary?.totalRevenue)} icon={TrendingUp} detail={!loading ? growth(summary?.revenueGrowth) : undefined} />
      <MetricCard label="Services billed" value={value(summary?.totalServices == null ? null : Number(summary.totalServices).toLocaleString())} icon={Scissors} detail={!loading ? growth(summary?.serviceGrowth) : undefined} />
      <MetricCard label="Average bill value" value={currency(summary?.avgBillValue)} icon={BarChart3} detail="Per transaction" />
      <MetricCard label="Total customers" value={value(summary?.customerCount == null ? null : Number(summary.customerCount).toLocaleString())} icon={Users} detail={!loading && summary?.newCustomers != null ? `${summary.newCustomers} new customers` : undefined} />
    </div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      {[["Active outlets", metrics?.activeOutlets, Store], ["Total staff", metrics?.staffCount, Users], ["Live services", metrics?.serviceCount, Scissors], ["Live packages", metrics?.packageCount, Package], ["Monthly budget", metrics?.totalBudget == null ? null : money(metrics.totalBudget), Wallet]].map(([label, count, Icon]) => <div key={label} className="glass-card flex items-center gap-3 !p-3"><span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--ui-surface-2)] text-[var(--ui-muted)]"><Icon size={15} /></span><div className="min-w-0"><p className="truncate text-xs text-[var(--ui-muted)]">{label}</p><p className="truncate text-sm font-semibold text-[var(--ui-text)]">{value(count)}</p></div></div>)}
    </div>
    <div className="grid gap-4 xl:grid-cols-2">
      <Panel title="Weekly revenue" subtitle="Daily revenue this week"><div className="px-4 pt-4"><p className="text-xl font-semibold text-[var(--ui-text)]">{loading || !data ? "--" : money(chart.reduce((sum, day) => sum + (Number(day.revenue) || 0), 0))}</p></div>{loading ? <Empty>Loading revenue...</Empty> : <RevenueChart data={chart} />}</Panel>
      <Panel title="Today's orders" subtitle={`${today?.todayCount ?? 0} bills · ${currency(today?.todayRevenue)}`} to="/pos/bills">{loading ? <Empty>Loading orders...</Empty> : today?.recentBills?.length ? <div className="max-h-64 overflow-auto"><table className="premium-table"><thead><tr><th>Customer</th><th>Bill</th><th className="text-right">Amount</th></tr></thead><tbody>{today.recentBills.map((bill) => <tr key={bill.id}><td><Link className="font-semibold text-[var(--ui-accent)] hover:underline" to={`/pos/bills?search=${encodeURIComponent(bill.billNumber || "")}`}>{bill.customer || "Walk-in customer"}</Link></td><td className="text-[var(--ui-muted)]">{bill.billNumber}</td><td className="text-right font-semibold">{money(bill.total)}</td></tr>)}</tbody></table></div> : <Empty>No orders generated today yet.</Empty>}</Panel>
    </div>
    <div className="grid gap-4 xl:grid-cols-2">
      <Panel title="Top services" subtitle="Ranked by revenue" to="/services">{loading ? <Empty>Loading services...</Empty> : services.length ? <div className="overflow-x-auto"><table className="premium-table"><thead><tr><th>Service</th><th>Count</th><th className="text-right">Revenue</th></tr></thead><tbody>{services.slice(0, 4).map((item, index) => <tr key={`${item.name}-${index}`}><td className="font-semibold">{item.name}</td><td className="text-[var(--ui-muted)]">{item.count}</td><td className="text-right font-semibold">{money(item.revenue)}</td></tr>)}</tbody></table></div> : <Empty>No services billed yet.</Empty>}</Panel>
      <Panel title="Staff leaderboard" subtitle="Top performers by revenue" to="/staff">{loading ? <Empty>Loading staff...</Empty> : staff.length ? <div className="overflow-x-auto"><table className="premium-table"><thead><tr><th>Staff member</th><th>Services</th><th className="text-right">Revenue</th></tr></thead><tbody>{staff.slice(0, 4).map((item, index) => <tr key={`${item.name}-${index}`}><td className="font-semibold"><span className="mr-2 text-[var(--ui-muted)]">{index + 1}.</span>{item.name}</td><td className="text-[var(--ui-muted)]">{item.services}</td><td className="text-right font-semibold">{money(item.revenue)}</td></tr>)}</tbody></table></div> : <Empty>No staff performance recorded yet.</Empty>}</Panel>
    </div>
    <Panel title="Package sales" subtitle="Best-selling packages" to="/packages">{loading ? <Empty>Loading packages...</Empty> : packages.length ? <div className="overflow-x-auto"><table className="premium-table"><thead><tr><th>Package</th><th>Sold</th><th className="text-right">Revenue</th></tr></thead><tbody>{packages.slice(0, 4).map((item, index) => <tr key={`${item.name}-${index}`}><td className="font-semibold">{item.name}</td><td className="text-[var(--ui-muted)]">{item.sold}</td><td className="text-right font-semibold">{money(item.revenue)}</td></tr>)}</tbody></table></div> : <Empty>No package sales recorded yet.</Empty>}</Panel>
  </div>;
}
