import {
  Boxes,
  Briefcase,
  CalendarCheck,
  CreditCard,
  DollarSign,
  FileText,
  LayoutDashboard,
  Package,
  Receipt,
  Ruler,
  Scissors,
  Settings,
  Shield,
  Store,
  Tag,
  Tags,
  Ticket,
  Users,
  Wallet,
  Bell,
  ClipboardList,
  BarChart2,
  UserCheck,
  BookOpen,
  Building2,
  Monitor,
  History,
} from "lucide-react";

export const posNav = [
  { section: "My leave", icon: CalendarCheck, links: [{ label: "Leave management", to: "/leave", icon: CalendarCheck }] },
  {
    section: "POS & Billing",
    icon: CreditCard,
    links: [
      { label: "Point of Sale", to: "/pos", icon: CreditCard, exact: true },
      { label: "Billing History", to: "/pos/bills", icon: Receipt },
      { label: "Coupons", to: "/coupons", icon: Tag },
      { label: "Vouchers", to: "/vouchers", icon: Ticket },
      { label: "Terminals", to: "/pos-management/terminals", icon: Monitor },
      { label: "Shift History", to: "/pos-management/shift-history", icon: History },
    ],
  },
];

export const adminNav = [
  {
    section: "Dashboard",
    icon: LayoutDashboard,
    links: [
      { label: "Dashboard", to: "/dashboard", icon: LayoutDashboard },
    ],
  },
  {
    section: "Daily Desk",
    icon: CalendarCheck,
    links: [
      { label: "Appointments", to: "/appointments", icon: CalendarCheck },
      { label: "Customer CRM", to: "/customers", icon: Users },
      { label: "Point of Sale", to: "/pos", icon: CreditCard, exact: true },
      { label: "Billing History", to: "/pos/bills", icon: Receipt },
      { label: "Coupons", to: "/coupons", icon: Tag },
      { label: "Vouchers", to: "/vouchers", icon: Ticket },
      { label: "Terminals", to: "/pos-management/terminals", icon: Monitor },
      { label: "Shift History", to: "/pos-management/shift-history", icon: History },
    ],
  },
  {
    section: "Catalog & Stock",
    icon: Package,
    links: [
      { label: "Services", to: "/services", icon: Scissors, exact: true },
      { label: "Service Categories", to: "/services/categories", icon: Tags },
      { label: "Packages", to: "/packages", icon: Boxes, exact: true },
      { label: "Inventory", to: "/inventory", icon: Package, exact: true },
      { label: "Purchase Orders", to: "/inventory/purchase-orders", icon: ClipboardList },
      { label: "Unit Master", to: "/inventory/units", icon: Ruler },
    ],
  },
  {
    section: "Team & HR",
    icon: Users,
    links: [
      { label: "Employees", to: "/staff", icon: Users, exact: true },
      { label: "Attendance", to: "/attendance", icon: CalendarCheck, exact: true },
      { label: "Attendance Summary", to: "/attendance/summary", icon: UserCheck },
      { label: "Leave management", to: "/leave", icon: CalendarCheck },
      { label: "Contracts", to: "/contracts", icon: FileText, exact: true },
      { label: "Contract Masters", to: "/contracts/masters", icon: BookOpen },
      { label: "Commission Rules", to: "/payroll/commission-masters", icon: Briefcase },
      { label: "Salary & Payroll", to: "/payroll", icon: Wallet, exact: true },
    ],
  },
  {
    section: "Finance & Admin",
    icon: Wallet,
    links: [
      { label: "Expenses", to: "/expenses", icon: Receipt, exact: true },
      { label: "Budgets", to: "/budgets", icon: Wallet },
      { label: "Outlets", to: "/outlets", icon: Store },
      { label: "Bank Accounts", to: "/bank", icon: Building2, exact: true },
      { label: "Reports & Analytics", to: "/reports", icon: BarChart2 },
      { label: "App Users", to: "/users", icon: Shield, exact: true },
      { label: "Settings", to: "/settings", icon: Settings },
      { label: "Notifications", to: "/notifications", icon: Bell },
    ],
  },
];

export const staffNav = [
  {
    section: "Dashboard",
    icon: LayoutDashboard,
    links: [
      { label: "Dashboard", to: "/dashboard", icon: LayoutDashboard },
    ],
  },
  {
    section: "Daily Desk",
    icon: CreditCard,
    links: [
      { label: "Point of Sale", to: "/pos", icon: CreditCard, exact: true, permission: "pos:view" },
      { label: "Billing History", to: "/pos/bills", icon: Receipt, permission: "pos:view" },
      { label: "Coupons", to: "/coupons", icon: Tag, permission: "pos:view" },
      { label: "Terminals", to: "/pos-management/terminals", icon: Monitor, permission: "pos:view" },
      { label: "Shift History", to: "/pos-management/shift-history", icon: History, permission: "pos:view" },
    ],
  },
  {
    section: "Catalog & Stock",
    icon: Package,
    links: [
      { label: "Services", to: "/services", icon: Scissors, exact: true, permission: "services:view" },
      { label: "Service Categories", to: "/services/categories", icon: Tags, permission: "services:view" },
      { label: "Packages", to: "/packages", icon: Boxes, exact: true, permission: "services:view" },
      { label: "Inventory", to: "/inventory", icon: Package, exact: true, permission: "inventory:view" },
      { label: "Purchase Orders", to: "/inventory/purchase-orders", icon: ClipboardList, permission: "inventory:view" },
      { label: "Unit Master", to: "/inventory/units", icon: Ruler, permission: "inventory:view" },
    ],
  },
  {
    section: "Team & HR",
    icon: Users,
    links: [
      { label: "Employees", to: "/staff", icon: Users, exact: true, permission: "staff:view" },
      { label: "Attendance", to: "/attendance", icon: CalendarCheck, exact: true, permission: "attendance:view" },
      { label: "Attendance Summary", to: "/attendance/summary", icon: UserCheck, permission: "attendance:view" },
      { label: "Leave management", to: "/leave", icon: CalendarCheck },
      { label: "Contracts", to: "/contracts", icon: FileText, exact: true, permission: "contracts:view" },
      { label: "Contract Masters", to: "/contracts/masters", icon: BookOpen, permission: "contracts:view" },
      { label: "Commission Rules", to: "/payroll/commission-masters", icon: Briefcase, permission: "payroll:view" },
    ],
  },
  {
    section: "Finance & Admin",
    icon: Wallet,
    links: [
      { label: "Expenses", to: "/expenses", icon: Receipt, exact: true, permission: "expenses:view" },
      { label: "Budgets", to: "/budgets", icon: Wallet, permission: "expenses:view" },
      { label: "Bank Accounts", to: "/bank", icon: Building2, exact: true, permission: "finance:view" },
      { label: "App Users", to: "/users", icon: Shield, exact: true, permission: "users:view" },
      { label: "Settings", to: "/settings", icon: Settings },
      { label: "Notifications", to: "/notifications", icon: Bell },
    ],
  },
];

export function getFilteredNavigation(user, hasPermission) {
  const isAdmin = user?.role === "admin" || user?.role === "super_admin";
  const isPosUser = user?.role === "cashier" || user?.role === "pos";
  const raw = isPosUser ? posNav : isAdmin ? adminNav : staffNav;

  return raw
    .map((group) => ({
      ...group,
      links: group.links.filter((item) => !item.permission || hasPermission(item.permission)),
    }))
    .filter((group) => group.links.length > 0);
}
