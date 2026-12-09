import React from 'react';
import { NavLink } from 'react-router-dom';

const navItems = [
  { label: 'Contract Groups', path: '/contracts/list' },
  { label: 'Contract Masters', path: '/contracts/masters' },
];

const ContractModuleLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return (
    <div className="space-y-3">
      {/* Module Header */}
      <header className="glass-card !p-3">
        <div className="flex items-center justify-between mb-2">
          <div>
            <h1 className="text-base font-semibold text-[var(--ui-text)]">Contract Group</h1>
            <p className="text-xs text-[var(--ui-muted)]">Manage contract groups and their associated contracts.</p>
          </div>
          <div className="flex gap-3">
             {/* Global Module Actions could go here */}
          </div>
        </div>

        {/* Sub Navigation */}
        <nav className="flex gap-1">
          {navItems.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              className={({ isActive }) => `
                px-3 py-1 text-xs font-semibold rounded-md transition-all duration-200
                ${isActive 
                  ? 'bg-[var(--ui-surface-2)] text-[var(--ui-accent)]' 
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'}
              `}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      </header>

      {/* Page Content */}
      <main>
        {children}
      </main>
    </div>
  );
};

export default ContractModuleLayout;
