import React, { useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { ChevronRight, ChevronLeft, ChevronDown, X, Sparkles } from "lucide-react";
import { useAuthStore } from "../../stores/authStore";
import { getFilteredNavigation } from "./navConfig";

function isLinkActive(pathname, item) {
  if (item.exact) return pathname === item.to;
  return pathname === item.to || pathname.startsWith(item.to + "/");
}

function NavSection({ section, icon: SectionIcon, links, onClose, collapsed, isOpen, onToggle }) {
  const { pathname } = useLocation();

  if (collapsed) {
    return (
      <div className="space-y-1 py-1.5 border-b border-[var(--ui-border)] last:border-b-0">
        {links.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.exact}
              onClick={onClose}
              title={item.label}
              className={({ isActive }) =>
                `relative mx-auto flex h-9 w-10 items-center justify-center rounded-xl transition-all duration-150 ${
                  isActive
                    ? "bg-[var(--ui-accent-soft)] text-[var(--ui-accent)] shadow-xs ring-1 ring-blue-500/20"
                    : "text-[var(--ui-muted)] hover:bg-[var(--ui-surface-2)] hover:text-[var(--ui-text)]"
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && (
                    <span className="absolute -left-2 top-2 bottom-2 w-[3px] rounded-r-full bg-[var(--ui-accent)]" />
                  )}
                  <Icon size={17} strokeWidth={isActive ? 2.2 : 1.85} />
                </>
              )}
            </NavLink>
          );
        })}
      </div>
    );
  }

  if (links.length === 1 && section === links[0].label) {
    const item = links[0];
    const Icon = item.icon;
    return (
      <div className="pb-1">
        <NavLink
          to={item.to}
          end={item.exact}
          onClick={onClose}
          className={({ isActive }) =>
            `group relative flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold transition-all duration-150 ${
              isActive
                ? "bg-[var(--ui-accent-soft)] text-[var(--ui-accent)] ring-1 ring-blue-500/20"
                : "text-[var(--ui-text)]/85 hover:bg-[var(--ui-surface-2)] hover:text-[var(--ui-text)]"
            }`
          }
        >
          {({ isActive }) => (
            <>
              {isActive && (
                <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-[var(--ui-accent)]" />
              )}
              <Icon
                size={15}
                strokeWidth={isActive ? 2.2 : 1.85}
                className={isActive ? "text-[var(--ui-accent)]" : "text-[var(--ui-muted)] group-hover:text-[var(--ui-text)]"}
              />
              <span className="truncate">{item.label}</span>
            </>
          )}
        </NavLink>
      </div>
    );
  }

  return (
    <div className="pt-2 mt-2 border-t border-[var(--ui-border)]/70 first:border-t-0 first:pt-0 first:mt-0">
      <button
        type="button"
        onClick={onToggle}
        className="w-full flex items-center justify-between px-2 py-1 text-[10px] font-bold uppercase tracking-[0.1em] text-[var(--ui-muted)] hover:text-[var(--ui-text)] transition-colors select-none"
      >
        <span className="truncate">{section}</span>
        <ChevronDown
          size={12}
          className={`shrink-0 opacity-60 transition-transform duration-200 ${isOpen ? "rotate-0" : "-rotate-90"}`}
        />
      </button>

      {isOpen && (
        <div className="space-y-0.5 mt-1 pl-1">
          {links.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.exact}
                onClick={onClose}
                className={({ isActive }) =>
                  `group relative flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs transition-all duration-150 ${
                    isActive
                      ? "bg-[var(--ui-accent-soft)] text-[var(--ui-accent)] font-semibold ring-1 ring-blue-500/20"
                      : "text-[var(--ui-text)] font-medium hover:bg-[var(--ui-surface-2)] hover:translate-x-0.5"
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-[var(--ui-accent)]" />
                    )}
                    <Icon
                      size={15}
                      strokeWidth={isActive ? 2.2 : 1.85}
                      className={`shrink-0 transition-colors ${
                        isActive
                          ? "text-[var(--ui-accent)]"
                          : "text-[var(--ui-muted)] group-hover:text-[var(--ui-text)]"
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </>
                )}
              </NavLink>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function Sidebar({ isOpen, onClose, collapsed = false, onToggleCollapse }) {
  const user = useAuthStore((state) => state.user);
  const hasPermission = useAuthStore((state) => state.hasPermission);
  const navigation = getFilteredNavigation(user, hasPermission);
  const { pathname } = useLocation();

  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth < 1024 : false
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleResize = () => setIsMobile(window.innerWidth < 1024);
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  const [openSections, setOpenSections] = useState(() => {
    const initial = {};
    navigation.forEach((g) => {
      initial[g.section] = true;
    });
    return initial;
  });

  useEffect(() => {
    navigation.forEach((group) => {
      if (group.links.some((item) => isLinkActive(pathname, item))) {
        setOpenSections((prev) => (prev[group.section] ? prev : { ...prev, [group.section]: true }));
      }
    });
  }, [pathname]);

  const [isHovered, setIsHovered] = useState(false);
  const isSidebarCollapsed = collapsed && !isMobile && !isHovered;

  const displayName = user?.name || user?.email?.split("@")[0] || "Glowy User";
  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <>
      <div
        className={`hidden lg:block shrink-0 transition-all duration-200 ${
          collapsed ? "w-[68px]" : "w-[236px]"
        }`}
      />

      <div
        className={`fixed inset-0 z-30 bg-slate-950/45 backdrop-blur-[1px] transition lg:hidden ${
          isOpen ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
        }`}
        onClick={onClose}
      />

      <aside
        onMouseEnter={() => {
          if (collapsed && !isMobile) setIsHovered(true);
        }}
        onMouseLeave={() => {
          if (collapsed && !isMobile) setIsHovered(false);
        }}
        className={`fixed inset-y-0 left-0 z-40 border-r border-[var(--ui-border)] bg-[var(--ui-surface)] text-[var(--ui-text)] shadow-[1px_0_12px_rgba(15,23,42,0.04)] transition-all duration-200 flex flex-col shrink-0 ${
          isOpen || !isMobile ? "translate-x-0" : "-translate-x-full"
        } ${isSidebarCollapsed ? "w-[68px] px-2 py-3" : "w-[236px] px-3 py-3"}`}
      >
        <div
          className={`flex items-center ${
            isSidebarCollapsed ? "justify-center flex-col gap-2" : "justify-between"
          } pb-3 mb-2.5 border-b border-[var(--ui-border)]`}
        >
          {!isSidebarCollapsed ? (
            <>
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center font-bold text-sm shadow-sm shadow-blue-500/25 shrink-0">
                  <Sparkles size={15} />
                </div>
                <div className="min-w-0 leading-tight">
                  <div className="font-bold text-sm tracking-tight truncate">Glowy</div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--ui-muted)] truncate">
                    {user?.role ? user.role.replace("_", " ") : "Salon OS"}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onToggleCollapse}
                className="hidden lg:flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--ui-border)] bg-[var(--ui-surface-2)]/60 text-[var(--ui-muted)] hover:text-[var(--ui-text)] hover:bg-[var(--ui-surface-2)] transition-colors"
                title="Collapse sidebar (Ctrl+B)"
              >
                <ChevronLeft size={14} />
              </button>
              <button
                type="button"
                onClick={onClose}
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--ui-border)] text-[var(--ui-muted)] lg:hidden"
                aria-label="Close sidebar"
              >
                <X size={14} />
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onToggleCollapse}
              className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-sm shadow-blue-500/25 hover:opacity-95 transition"
              title="Expand sidebar (Ctrl+B)"
            >
              <ChevronRight size={16} />
            </button>
          )}
        </div>

        <nav className="flex-1 overflow-y-auto custom-scrollbar space-y-2 pr-0.5">
          {navigation.map((group) => (
            <NavSection
              key={group.section}
              section={group.section}
              icon={group.icon}
              links={group.links}
              onClose={onClose}
              collapsed={isSidebarCollapsed}
              isOpen={openSections[group.section] !== false}
              onToggle={() =>
                setOpenSections((prev) => ({
                  ...prev,
                  [group.section]: prev[group.section] === false,
                }))
              }
            />
          ))}
        </nav>

        <div className="pt-2.5 mt-2 border-t border-[var(--ui-border)]">
          {!isSidebarCollapsed ? (
            <div className="flex items-center gap-2.5 rounded-xl bg-[var(--ui-surface-2)]/80 border border-[var(--ui-border)] px-2.5 py-2">
              <div className="w-7 h-7 rounded-lg bg-[var(--ui-accent-soft)] text-[var(--ui-accent)] flex items-center justify-center font-bold text-xs shrink-0">
                {initials}
              </div>
              <div className="min-w-0 flex-1 leading-tight">
                <div className="text-xs font-semibold truncate">{displayName}</div>
                <div className="text-[10px] text-[var(--ui-muted)] truncate">
                  {user?.email || "Active Session"}
                </div>
              </div>
              <kbd className="hidden xl:inline-block rounded border border-[var(--ui-border)] bg-[var(--ui-surface)] px-1 py-0.5 text-[9px] font-mono text-[var(--ui-muted)]">
                ^B
              </kbd>
            </div>
          ) : (
            <div
              className="mx-auto w-8 h-8 rounded-lg bg-[var(--ui-accent-soft)] text-[var(--ui-accent)] flex items-center justify-center font-bold text-xs"
              title={`${displayName} (${user?.role || "Staff"})`}
            >
              {initials}
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
