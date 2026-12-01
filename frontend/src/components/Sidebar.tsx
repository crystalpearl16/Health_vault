import React from 'react';
import {
  LayoutDashboard,
  Pill,
  CalendarClock,
  Package,
  LineChart,
  HeartHandshake,
  Video,
  ShieldCheck,
  Settings,
  Bot,
  Watch,
  ClipboardList,
  Stethoscope,
  X
} from 'lucide-react';
import { RotatingLogo } from '../components/RotatingLogo';

export type NavItemKey =
  | 'overview'
  | 'medications'
  | 'schedule'
  | 'stock'
  | 'insights'
  | 'trackers'
  | 'medical_history'
  | 'chatbot'
  | 'caregiver'
  | 'teleconsultation'
  | 'data_ownership'
  | 'settings';

interface SidebarProps {
  activeTab: NavItemKey;
  onTabChange: (tab: NavItemKey) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onSwitchToDoctor?: () => void;
}

export const NAV_ITEMS: { key: NavItemKey; label: string; icon: React.FC<{ className?: string }> }[] = [
  { key: 'overview', label: 'Overview', icon: LayoutDashboard },
  { key: 'medications', label: 'Medications', icon: Pill },
  { key: 'schedule', label: 'Medication Schedule', icon: CalendarClock },
  { key: 'stock', label: 'Stock Monitor', icon: Package },
  { key: 'insights', label: 'Health Insights', icon: LineChart },
  { key: 'trackers', label: 'Health Trackers', icon: Watch },
  { key: 'medical_history', label: 'My Medical History', icon: ClipboardList },
  { key: 'chatbot', label: 'Symptom Chatbot', icon: Bot },
  { key: 'caregiver', label: 'Caregiver', icon: HeartHandshake },
  { key: 'teleconsultation', label: 'Teleconsultation', icon: Video },
  { key: 'data_ownership', label: 'Data Ownership', icon: ShieldCheck },
  { key: 'settings', label: 'Settings', icon: Settings },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onTabChange,
  mobileOpen,
  onCloseMobile,
  onSwitchToDoctor
}) => {
  return (
    <>
      {/* Mobile Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-charcoal-900/40 backdrop-blur-sm lg:hidden"
          onClick={onCloseMobile}
        />
      )}

      {/* Sidebar container */}
      <aside
        className={`fixed top-0 bottom-0 left-0 z-50 w-64 bg-surface border-r border-charcoal-100 flex flex-col transition-transform duration-300 ease-in-out lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand header */}
        <div className="h-20 flex items-center justify-between px-6 border-b border-charcoal-100">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-800 flex items-center justify-center text-white shadow-sm">
              <ShieldCheck className="w-6 h-6 text-emerald-200" />
            <RotatingLogo className="ml-2 w-8 h-8" />
            </div>
            <div>
              <span className="font-bold text-lg text-charcoal-900 tracking-tight">HealthVault</span>
              <span className="block text-[11px] font-medium text-emerald-700 uppercase tracking-wider">
                wHACKiest 2026
              </span>
            </div>
          </div>
          <button
            onClick={onCloseMobile}
            className="lg:hidden p-1.5 rounded-lg text-charcoal-500 hover:bg-charcoal-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tagline snippet */}
        <div className="px-6 py-3 bg-emerald-50/70 border-b border-emerald-100/60">
          <p className="text-[11px] text-emerald-800 font-medium leading-relaxed">
            Track T-3: Know Thyself • Privacy-first intelligence & stock management.
          </p>
        </div>

        {/* Navigation list */}
        <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
          {NAV_ITEMS.map((item, idx) => {
            const Icon = item.icon;
            const isActive = activeTab === item.key;
            return (
              <button
                key={item.key}
                onClick={() => {
                  onTabChange(item.key);
                  onCloseMobile();
                }}
                className={`w-full flex items-center space-x-3 px-3.5 py-2.5 rounded-xl text-sm font-medium nav-item-transition relative group ${
                  isActive
                    ? 'bg-emerald-800 text-white shadow-sm'
                    : 'text-charcoal-600 hover:bg-emerald-50 hover:text-emerald-900'
                }`}
                style={{ animationDelay: `${idx * 0.04}s` }}
              >
                {/* Active left indicator */}
                {isActive && (
                  <span className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-5 bg-emerald-300 rounded-r-full" />
                )}
                <Icon
                  className={`w-4 h-4 shrink-0 nav-item-transition ${
                    isActive ? 'text-emerald-200' : 'text-charcoal-400 group-hover:text-emerald-700'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Privacy badge & Doctor Portal switcher at footer */}
        <div className="p-4 border-t border-charcoal-100 bg-background/50 space-y-2.5">
          {onSwitchToDoctor && (
            <button
              onClick={() => {
                onCloseMobile();
                onSwitchToDoctor();
              }}
              className="w-full py-1.5 px-2.5 rounded-lg bg-slate-900 text-white hover:bg-slate-800 text-[11px] font-semibold flex items-center justify-center space-x-1.5 transition-all shadow-xs"
              title="Switch to Verified Doctor Portal"
            >
              <Stethoscope className="w-3 h-3 text-emerald-400" />
              <span>Doctor Portal</span>
            </button>
          )}
          <div className="p-3 rounded-xl bg-white border border-charcoal-100 shadow-xs">
            <div className="flex items-center space-x-2 text-xs font-semibold text-charcoal-800">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>Local-First Vault</span>
            </div>
            <p className="text-[11px] text-charcoal-500 mt-1 leading-normal">
              IndexedDB Dexie storage active. Health data stored on device.
            </p>
          </div>
        </div>
      </aside>
    </>
  );
};
