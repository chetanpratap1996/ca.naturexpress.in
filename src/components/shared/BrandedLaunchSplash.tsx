"use client";

import React from "react";

interface BrandedLaunchSplashProps {
  label?: string;
}

export const BrandedLaunchSplash: React.FC<BrandedLaunchSplashProps> = ({
  label = "Brains & Taxes",
}) => {
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-950 text-white select-none overflow-hidden relative">
      {/* Subtle radial ambient glow */}
      <div
        className="absolute w-[420px] h-[420px] rounded-full opacity-20 blur-3xl pointer-events-none"
        style={{
          background:
            "radial-gradient(circle, rgba(220,38,38,0.65) 0%, rgba(15,23,42,0) 70%)",
        }}
      />

      <div className="relative flex flex-col items-center gap-6 animate-in fade-in zoom-in-95 duration-500">
        {/* Netflix-inspired crisp architectural monogram */}
        <div className="relative flex items-center justify-center">
          <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-red-600 via-red-700 to-rose-900 shadow-2xl shadow-red-950/60 border border-red-500/30 flex items-center justify-center transform transition-transform duration-700 animate-pulse">
            <span className="text-3xl font-black tracking-tighter text-white">
              B<span className="text-red-200">&amp;</span>T
            </span>
          </div>
        </div>

        {/* Brand wordmark + sleek progress bar */}
        <div className="flex flex-col items-center gap-2.5">
          <span className="text-sm font-bold tracking-[0.22em] uppercase text-slate-200">
            {label}
          </span>
          <div className="w-40 h-0.5 bg-slate-800 rounded-full overflow-hidden">
            <div className="h-full w-1/2 bg-gradient-to-r from-red-600 via-rose-400 to-red-600 rounded-full animate-[pulse_1.2s_ease-in-out_infinite] translate-x-1/2" />
          </div>
        </div>
      </div>
    </div>
  );
};
