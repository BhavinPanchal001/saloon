import { useEffect, useState } from "react";
import { LogOut, Menu, Bell, Settings, Search, Moon, Sun } from "lucide-react";
import { useNavigate, Link } from "react-router-dom";
import { useAuthStore } from "../../stores/authStore";
import { useToastStore } from "../../stores/toastStore";
import { useSearchStore } from "../../stores/searchStore";
import { ConfirmModal } from "../ui/Modal";
import { fetchOutletsFromAPI, fetchNotificationsAPI } from "../../services/api";

export function Navbar({ onOpenSidebar }) {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const logout = useAuthStore((state) => state.logout);
  const toast = useToastStore();
  const openSearch = useSearchStore((state) => state.openSearch);

  const [outletName, setOutletName] = useState("");
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  const [notificationCount, setNotificationCount] = useState(0);
  const [isDark, setIsDark] = useState(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem("glowyTheme") === "dark";
  });

  useEffect(() => {
    document.documentElement.classList.toggle("dark", isDark);
    localStorage.setItem("glowyTheme", isDark ? "dark" : "light");
  }, [isDark]);

  useEffect(() => {
    const loadUnreadCount = async () => {
      try {
        const data = await fetchNotificationsAPI({ read: false });
        setNotificationCount(data.unreadCount ?? 0);
      } catch {
        // silently ignore
      }
    };
    loadUnreadCount();
    const interval = setInterval(loadUnreadCount, 60000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const outletId = user?.outlet_id;
    if (outletId == null || outletId === "") {
      setOutletName("All Outlets");
      return;
    }
    const id = String(outletId);
    setOutletName(/^\d+$/.test(id) ? `Outlet #${id}` : id.replace(/^outlet_/, "").toUpperCase());
    let cancelled = false;
    const loadOutletName = async () => {
      try {
        const outlets = await fetchOutletsFromAPI();
        const outlet = outlets.find((o) => String(o.id) === id);
        if (!cancelled && outlet?.name) setOutletName(outlet.name);
      } catch {
        // Retain the scoped fallback when the outlet request fails.
      }
    };
    loadOutletName();
    return () => { cancelled = true; };
  }, [user?.outlet_id]);

  const confirmLogout = () => {
    logout();
    toast.success("Logged out successfully");
    navigate("/login");
  };

  return (
    <>
      <header className="sticky top-0 z-20 border-b border-[var(--ui-border)] bg-[var(--ui-surface)]">
        <div className="flex items-center justify-between gap-2 px-3 py-2 md:px-5">
          {/* Left: Mobile Menu + Search */}
          <div className="flex items-center gap-2.5 flex-1 min-w-0">
            <button
              type="button"
              className="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] p-1.5 text-[var(--ui-text)] lg:hidden shrink-0"
              onClick={onOpenSidebar}
              aria-label="Open menu"
            >
              <Menu size={16} />
            </button>

            <button
              type="button"
              onClick={() => openSearch()}
              className="flex items-center justify-between gap-2 w-full max-w-sm rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-2)] px-2.5 py-1.5 text-xs text-[var(--ui-muted)] hover:text-[var(--ui-text)] transition-colors"
              aria-label="Open global search"
            >
              <span className="flex items-center gap-2 truncate">
                <Search size={13} className="shrink-0" />
                <span className="truncate">Search customers, services, bills, staff...</span>
              </span>
              <kbd className="hidden sm:inline-flex items-center rounded border border-[var(--ui-border)] bg-[var(--ui-surface)] px-1.5 py-0.5 text-[10px] font-mono shrink-0">
                Ctrl K
              </kbd>
            </button>
          </div>

          {/* Right: Theme + Bell + Outlet/User + Settings + Logout */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsDark((d) => !d)}
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] text-[var(--ui-muted)] hover:text-[var(--ui-text)] hover:bg-[var(--ui-surface-2)] transition-colors"
              title={isDark ? "Switch to Light mode" : "Switch to Dark mode"}
            >
              {isDark ? <Sun size={15} /> : <Moon size={15} />}
            </button>

            <Link
              to="/notifications"
              className="relative flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] text-[var(--ui-muted)] hover:text-[var(--ui-text)] hover:bg-[var(--ui-surface-2)] transition-colors"
              title="Notifications"
            >
              <Bell size={15} />
              {notificationCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-rose-500 text-[10px] font-bold text-white">
                  {notificationCount}
                </span>
              )}
            </Link>

            <div className="hidden md:flex flex-col items-end px-2 text-right leading-tight">
              <span className="text-xs font-semibold text-[var(--ui-text)]">{user?.name || user?.email}</span>
              <span className="text-[11px] text-[var(--ui-muted)]">{outletName}</span>
            </div>

            {!(user?.role === "cashier" || user?.role === "pos") && (
              <Link
                to="/settings"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] text-[var(--ui-muted)] hover:text-[var(--ui-text)] hover:bg-[var(--ui-surface-2)] transition-colors"
                title="Settings"
              >
                <Settings size={15} />
              </Link>
            )}

            <button
              type="button"
              onClick={() => setShowLogoutConfirm(true)}
              className="flex h-8 items-center gap-1.5 rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface)] px-2.5 text-xs font-semibold text-[var(--ui-text)] hover:bg-[var(--ui-surface-2)] transition-colors"
              title="Logout"
            >
              <LogOut size={14} />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </div>
      </header>

      <ConfirmModal
        isOpen={showLogoutConfirm}
        onClose={() => setShowLogoutConfirm(false)}
        onConfirm={confirmLogout}
        title="Confirm Logout"
        message="Are you sure you want to logout?"
        confirmText="Logout"
        cancelText="Cancel"
        variant="logout"
      />
    </>
  );
}
