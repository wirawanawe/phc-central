"use client";

import React, { useEffect, useState } from "react";
import { Clock } from "lucide-react";

export default function FooterClock() {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const year = now ? now.getFullYear() : new Date().getFullYear();

  const dateText = now
    ? new Intl.DateTimeFormat("id-ID", {
        weekday: "long",
        day: "2-digit",
        month: "short",
        year: "numeric",
      }).format(now)
    : "";

  const timeText = now
    ? new Intl.DateTimeFormat("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      }).format(now)
    : "--:--:--";

  return (
    <footer className="mt-auto border-t border-slate-200 bg-white px-4 sm:px-6 lg:px-8 py-3">
      <div className="max-w-7xl mx-auto flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-slate-500">
        <div className="flex items-center gap-2 font-mono text-slate-700">
          <Clock className="w-3.5 h-3.5 text-sky-600 shrink-0" />
          <span>{dateText ? `${dateText} · ${timeText}` : timeText}</span>
        </div>
        <div className="text-slate-500">
          © {year} Copyrights by{" "}
          <span className="font-semibold text-slate-700">PT Doctor PHC Indonesia</span>
        </div>
      </div>
    </footer>
  );
}
