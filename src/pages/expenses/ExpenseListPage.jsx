import { useConfirm } from "../../components/ui/ConfirmProvider";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Receipt,
  History,
  Trash2,
  PlusCircle,
  Wallet,
  ArrowUpRight,
  PieChart,
  Calendar,
  AlertTriangle,
  Ban,
  Store,
} from "lucide-react";
import { PageHeader } from "../../components/ui/PageHeader";
import { ListStatsBar, ListFilterBar } from "../../components/ui/ListLayout";
import {
  fetchBudgetSummaryFromAPI,
  fetchExpensesFromAPI,
  deleteExpenseAPI,
  fetchOutletsFromAPI,
} from "../../services/api";
import { useAuthStore } from "../../stores/authStore";
import { formatCurrency } from "../../utils/format";

export function ExpenseListPage() {
  const confirmAction = useConfirm();
  const user = useAuthStore((state) => state.user);
  const isAdmin = user?.role === "admin" || user?.role === "super_admin";
  const userOutletId = user?.outlet_id;

  const navigate = useNavigate();
  const [budget, setBudget] = useState(null);
  const [expenses, setExpenses] = useState([]);
  const [outlets, setOutlets] = useState([]);
  const [selectedOutletId, setSelectedOutletId] = useState(userOutletId);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [paymentFilter, setPaymentFilter] = useState("all");

  const loadData = async () => {
    setIsLoading(true);
    setError(null);
    try {
      // Use current month consistently
      const now = new Date();
      const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      
      const [budgetSummary, expenseList] = await Promise.all([
        fetchBudgetSummaryFromAPI({ outletId: selectedOutletId, monthKey: currentMonthKey }),
        fetchExpensesFromAPI({ outletId: selectedOutletId, monthKey: currentMonthKey }),
      ]);

      setBudget(budgetSummary);
      setExpenses(expenseList);
    } catch (err) {
      console.error("Failed to load expenses:", err);
      setError("Failed to load expenses. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const loadOutlets = async () => {
    if (!isAdmin) return;
    try {
      const outletList = await fetchOutletsFromAPI();
      setOutlets(outletList);
    } catch (err) {
      console.error("Failed to load outlets:", err);
    }
  };

  useEffect(() => {
    if (user) {
      loadOutlets();
      loadData();
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      loadData();
    }
  }, [selectedOutletId]);

  const handleDelete = async (id) => {
    if (await confirmAction("Are you sure you want to delete this expense?")) {
      try { await deleteExpenseAPI(id); await loadData(); } catch (err) { setError(err.message || "Failed to delete expense."); }
    }
  };

  const paymentStatus = (expense) => {
    const paid = (expense.payments || []).reduce((sum, payment) => sum + Number(payment.totalAmount || 0), 0);
    if (paid <= 0) return "unpaid";
    return paid >= Number(expense.totalAmount || expense.total_amount || 0) ? "paid" : "partial";
  };
  const counts = expenses.reduce((result, expense) => { result[paymentStatus(expense)]++; return result; }, { paid: 0, partial: 0, unpaid: 0 });
  const filteredExpenses = expenses.filter((expense) => {
    const query = searchQuery.trim().toLowerCase();
    return (!query || [expense.itemName, expense.billNo].some(value => String(value || "").toLowerCase().includes(query))) && (paymentFilter === "all" || paymentStatus(expense) === paymentFilter);
  });

  return (
    <div className="space-y-3">
      <PageHeader
        title="Expense Management"
        description="Monitor expenses and manage spending for the current month."
        action={<button onClick={() => navigate(selectedOutletId ? `/expenses/add?outletId=${selectedOutletId}` : "/expenses/add")} className="btn-premium-primary disabled:cursor-not-allowed disabled:opacity-50" disabled={budget && budget.remainingBalance <= 0}><PlusCircle size={16} /> Add Expense</button>}
      />

      {/* Budget Alert */}
      {budget && budget.spendPercentage >= 90 && (
        <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4 flex items-center gap-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-100 text-rose-600">
            <AlertTriangle size={20} />
          </div>
          <div className="flex-1">
            <p className="font-bold text-rose-900">Budget Alert</p>
            <p className="text-sm text-rose-700">
              {budget.spendPercentage >= 100
                ? `Budget exhausted! Remaining: ${formatCurrency(budget.remainingBalance)}. No new expenses can be added until budget is increased.`
                : `Budget ${budget.spendPercentage}% utilized. Only ${formatCurrency(budget.remainingBalance)} remaining.`}
            </p>
          </div>
          {isAdmin && (
            <button
              onClick={() => navigate("/budgets")}
              className="btn-premium-outline text-sm !border-rose-300 !text-rose-700 hover:!bg-rose-100"
            >
              Increase Budget
            </button>
          )}
        </div>
      )}

      {/* Error Message */}
      {error && (
        <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4 flex items-center gap-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-100 text-rose-600">
            <Ban size={20} />
          </div>
          <div className="flex-1">
            <p className="font-bold text-rose-900">Error</p>
            <p className="text-sm text-rose-700">{error}</p>
          </div>
          <button
            onClick={() => setError(null)}
            className="text-sm text-rose-600 hover:text-rose-800 font-medium"
          >
            Dismiss
          </button>
        </div>
      )}

      <ListStatsBar items={[
        { label: "Total Budget", value: budget ? formatCurrency(budget.totalMonthlyBudget) : "--" },
        { label: "Accrued Expenses", value: budget ? formatCurrency(budget.totalExpensesSoFar) : "--", tone: "accent" },
        { label: "Available Balance", value: budget ? formatCurrency(budget.remainingBalance) : "--", tone: budget && budget.remainingBalance <= 0 ? "danger" : "success" },
        { label: "Expenses", value: expenses.length },
      ]} />
      <ListFilterBar searchValue={searchQuery} onSearchChange={setSearchQuery} searchPlaceholder="Search item or reference..."
        statusOptions={[
          { value: "all", label: "All", count: expenses.length },
          { value: "paid", label: "Paid", count: counts.paid },
          { value: "partial", label: "Partial", count: counts.partial },
          { value: "unpaid", label: "Unpaid", count: counts.unpaid },
        ]} statusValue={paymentFilter} onStatusChange={setPaymentFilter}
        rightSlot={isAdmin && <select aria-label="Filter by outlet" value={selectedOutletId || ""} onChange={(e) => setSelectedOutletId(e.target.value || null)} className="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] px-3 py-1.5 text-xs text-[var(--ui-text)]"><option value="">All Outlets</option>{outlets.map(outlet => <option key={outlet.id} value={outlet.id}>{outlet.name}</option>)}</select>}
      />

      {/* Expense History Table */}
      <div className="table-container overflow-x-auto">
        <table className="premium-table min-w-[720px]">
          <thead>
            <tr>
              <th>Item Details</th>
              <th className="text-center">Reference</th>
              <th className="text-right">Quantity</th>
              <th className="text-right">Unit Price</th>
              <th className="text-right">Net Amount</th>
              <th className="text-center">Payment</th>
              <th className="text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={7} className="py-20 text-center">
                  <div className="flex flex-col items-center gap-3 opacity-50">
                    <div className="w-8 h-8 border-2 border-navy-300 border-t-navy-600 rounded-full animate-spin" />
                    <p className="text-sm font-medium">Loading expenses...</p>
                  </div>
                </td>
              </tr>
            ) : filteredExpenses.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-20 text-center">
                  <div className="flex flex-col items-center gap-3 opacity-30">
                    <History size={48} />
                    <p className="text-sm font-medium">No expenses found for the selected filters</p>
                  </div>
                </td>
              </tr>
            ) : (
              filteredExpenses.map((expense) => (
                <tr key={expense.id} className="group">
                  <td>
                    <div className="flex flex-col">
                      <span className="font-bold text-[var(--ui-text)]">{expense.itemName}</span>
                      <span className="text-[10px] text-[var(--ui-muted)]">
                        {new Date(expense.createdAt).toLocaleDateString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric'
                        })}
                      </span>
                    </div>
                  </td>
                  <td className="text-center">
                    <span className="status-badge bg-[var(--ui-surface-2)] text-[var(--ui-muted)] border border-[var(--ui-border)]">
                      {expense.billNo || "N/A"}
                    </span>
                  </td>
                  <td className="text-right font-medium text-[var(--ui-text)]">{expense.qty || "--"}</td>
                  <td className="text-right text-[var(--ui-muted)]">{formatCurrency(expense.price)}</td>
                  <td className="text-right">
                    <span className="font-black text-[var(--ui-text)]">{formatCurrency(expense.totalAmount)}</span>
                  </td>
                  <td className="text-center">
                    {(() => {
                      const payments = expense.payments || [];
                      const paid = payments.reduce((s, p) => s + Number(p.totalAmount || 0), 0);
                      const total = Number(expense.totalAmount || expense.total_amount || 0);
                      if (paid <= 0) {
                        return (
                          <span className="status-badge bg-slate-100 text-slate-500 border border-slate-200">
                            Unpaid
                          </span>
                        );
                      }
                      if (paid >= total) {
                        return (
                          <span className="status-badge bg-emerald-50 text-emerald-700 border border-emerald-200">
                            Paid
                          </span>
                        );
                      }
                      return (
                        <span className="status-badge bg-amber-50 text-amber-700 border border-amber-200">
                          Partial
                        </span>
                      );
                    })()}
                  </td>
                  <td className="text-right">
                    <button
                      onClick={() => handleDelete(expense.id)}
                      title="Delete expense"
                      aria-label="Delete expense"
                      className="rounded-xl p-2.5 text-[var(--ui-muted)] transition-all hover:bg-rose-50 hover:text-rose-500 group-hover:scale-110"
                    >
                      <Trash2 size={16} />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
