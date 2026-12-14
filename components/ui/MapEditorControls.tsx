import React from 'react';

export const SidebarItem = ({ children, active, onClick }: any) => (
  <button
    onClick={onClick}
    className={`w-full p-4 rounded-2xl border-2 transition-all text-left ${
      active ? 'bg-blue-50 border-blue-200 shadow-md' : 'bg-white border-slate-50 hover:border-slate-100'
    }`}
  >
    {children}
  </button>
);

export const ToolIconButton = ({ active, icon, onClick, title }: any) => (
  <button
    onClick={onClick}
    title={title}
    className={`p-5 rounded-2xl transition-all ${
      active ? 'bg-blue-600 text-white shadow-2xl scale-110 z-10' : 'text-slate-400 hover:bg-slate-50 hover:text-slate-600'
    }`}
  >
    {icon}
  </button>
);

export const TabButton = ({ active, onClick, label, color = 'text-blue-600' }: any) => (
  <button
    onClick={onClick}
    className={`flex-1 py-4 text-[10px] font-black uppercase rounded-2xl transition-all ${
      active ? `bg-white shadow-xl ${color}` : 'text-slate-400 hover:bg-white/50'
    }`}
  >
    {label}
  </button>
);

export const ZoomButton = ({ onClick, icon }: any) => (
  <button
    onClick={onClick}
    className="w-16 h-16 bg-white/95 backdrop-blur-md rounded-2xl shadow-2xl flex items-center justify-center text-slate-600 hover:text-blue-600 border border-slate-100 transition-all active:scale-90"
  >
    {icon}
  </button>
);
