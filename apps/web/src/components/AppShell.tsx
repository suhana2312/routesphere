'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Activity,
  BarChart3,
  Bell,
  Bot,
  Compass,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  Radio,
  Search,
  Sun,
  Truck,
  Warehouse,
  Wrench,
} from 'lucide-react';
import { clearSession, getStoredUser, RoleCode, SessionUser } from '@/lib/api';

interface NavItem {
  href: string;
  label: string;
  icon: React.ReactNode;
  roles: RoleCode[];
}

const NAV_ITEMS: NavItem[] = [
  { href: '/', label: 'Dashboard', icon: <LayoutDashboard className="w-4 h-4" />, roles: ['DISPATCHER', 'FLEET_ADMIN', 'WAREHOUSE_OPERATOR'] },
  { href: '/dispatch', label: 'Dispatch Center', icon: <Radio className="w-4 h-4" />, roles: ['DISPATCHER', 'FLEET_ADMIN'] },
  { href: '/shipments', label: 'Shipments', icon: <Package className="w-4 h-4" />, roles: ['DISPATCHER', 'FLEET_ADMIN', 'WAREHOUSE_OPERATOR'] },
  { href: '/fleet', label: 'Fleet & Drivers', icon: <Truck className="w-4 h-4" />, roles: ['DISPATCHER', 'FLEET_ADMIN'] },
  { href: '/driver-portal', label: 'Driver Portal', icon: <Activity className="w-4 h-4" />, roles: ['DRIVER', 'DISPATCHER', 'FLEET_ADMIN'] },
  { href: '/warehouse', label: 'Warehouse', icon: <Warehouse className="w-4 h-4" />, roles: ['WAREHOUSE_OPERATOR', 'DISPATCHER', 'FLEET_ADMIN'] },
  { href: '/route-planner', label: 'Route Planner', icon: <Compass className="w-4 h-4" />, roles: ['DISPATCHER', 'FLEET_ADMIN'] },
  { href: '/tracking', label: 'Live GPS & Simulator', icon: <Radio className="w-4 h-4" />, roles: ['DISPATCHER', 'FLEET_ADMIN', 'DRIVER'] },
  { href: '/track', label: 'Customer Tracking', icon: <Search className="w-4 h-4" />, roles: ['CUSTOMER', 'DISPATCHER', 'FLEET_ADMIN'] },
  { href: '/analytics', label: 'Analytics & Reports', icon: <BarChart3 className="w-4 h-4" />, roles: ['DISPATCHER', 'FLEET_ADMIN'] },
  { href: '/ai-assistant', label: 'AI Assistant', icon: <Bot className="w-4 h-4" />, roles: ['DISPATCHER', 'FLEET_ADMIN', 'DRIVER', 'WAREHOUSE_OPERATOR', 'CUSTOMER'] },
];

export function AppShell({ title, children }: { title: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [dark, setDark] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    const u = getStoredUser();
    if (!u) {
      router.push('/login');
      return;
    }
    setUser(u);
  }, [router]);

  const toggleDark = () => {
    setDark((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle('dark', next);
      return next;
    });
  };

  const handleLogout = () => {
    clearSession();
    router.push('/login');
  };

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-200">
        <div className="animate-pulse text-sm">Loading RouteSphere Control Center...</div>
      </div>
    );
  }

  const visibleNav = NAV_ITEMS.filter((item) => item.roles.includes(user.role));

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950">
      {/* Sidebar */}
      <aside
        className={`${
          collapsed ? 'w-16' : 'w-64'
        } bg-slate-900 text-slate-100 flex flex-col border-r border-slate-800 transition-all duration-200 shrink-0`}
      >
        <div className="h-16 flex items-center justify-between px-4 border-b border-slate-800">
          {!collapsed && (
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-sky-600 flex items-center justify-center font-bold text-white">
                RS
              </div>
              <div>
                <div className="font-semibold text-sm tracking-tight">RouteSphere</div>
                <div className="text-[10px] text-teal-400 uppercase tracking-wider">Logistics OS</div>
              </div>
            </div>
          )}
          <button
            type="button"
            aria-label="Toggle sidebar"
            onClick={() => setCollapsed((c) => !c)}
            className="p-1.5 rounded-md hover:bg-slate-800 text-slate-300"
          >
            <Menu className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 py-4 px-2 space-y-1 overflow-y-auto" aria-label="Primary navigation">
          {visibleNav.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                  active
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                {item.icon}
                {!collapsed && <span>{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800">
          {!collapsed && (
            <div className="mb-2 px-2">
              <div className="text-xs font-medium text-white truncate">{user.fullName}</div>
              <div className="text-[11px] text-sky-400 font-mono">{user.role}</div>
            </div>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-slate-300 hover:bg-rose-950/60 hover:text-rose-200"
          >
            <LogOut className="w-4 h-4" />
            {!collapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <h1 className="text-lg font-semibold text-slate-900 dark:text-white truncate">{title}</h1>
            <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-teal-50 text-teal-700 dark:bg-teal-950 dark:text-teal-300 border border-teal-200 dark:border-teal-800">
              Synthetic Demo Env
            </span>
          </div>

          <div className="flex items-center gap-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (searchTerm.trim()) router.push(`/track?q=${encodeURIComponent(searchTerm.trim())}`);
              }}
              className="hidden md:flex items-center bg-slate-100 dark:bg-slate-800 rounded-lg px-3 py-1.5"
            >
              <Search className="w-4 h-4 text-slate-400 mr-2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Track RS-2026-..."
                aria-label="Global tracking search"
                className="bg-transparent text-sm focus:outline-none w-44 text-slate-800 dark:text-slate-100"
              />
            </form>

            <button
              type="button"
              onClick={toggleDark}
              aria-label="Toggle color theme"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <Link
              href="/dispatch"
              aria-label="Notifications"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 relative"
            >
              <Bell className="w-4 h-4" />
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-amber-500" />
            </Link>
          </div>
        </header>

        <main className="flex-1 p-6 overflow-y-auto">{children}</main>
      </div>
    </div>
  );
}
