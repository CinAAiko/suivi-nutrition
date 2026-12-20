'use client';

import { CheckCircle2, XCircle } from 'lucide-react';

export interface ToastState {
  id: number;
  message: string;
  tone: 'success' | 'error';
}

export function ToastBanner({ toast }: { toast: ToastState | null }) {
  if (!toast) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-[70] flex justify-center px-4">
      <div
        className={`flex max-w-md items-center gap-2 rounded-2xl border px-3.5 py-2.5 text-xs font-medium shadow-xl backdrop-blur-md ${
          toast.tone === 'success'
            ? 'border-[#10b981]/50 bg-[#0d1f19]/95 text-[#6ee7b7]'
            : 'border-red-500/50 bg-[#231012]/95 text-red-300'
        }`}
      >
        {toast.tone === 'success' ? (
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#10b981]" />
        ) : (
          <XCircle className="h-4 w-4 shrink-0 text-red-400" />
        )}
        <span>{toast.message}</span>
      </div>
    </div>
  );
}
