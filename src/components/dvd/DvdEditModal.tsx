'use client';

import { useEffect, useMemo, useState } from 'react';
import { Check, X } from 'lucide-react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import {
  dvdItemToInput,
  findProbableDuplicate,
  type CatalogSuggestions,
} from '@/lib/dvd/domain';
import { useUnsavedChanges } from '@/lib/dvd/useUnsavedChanges';
import type {
  DvdItemInput,
  DvdItemWithDetails,
  DvdLocation,
  DvdRoom,
} from '@/lib/dvd/types';
import { DvdItemFormFields } from './DvdItemFormFields';

interface DvdEditModalProps {
  open: boolean;
  item: DvdItemWithDetails | null;
  rooms: DvdRoom[];
  locations: DvdLocation[];
  existingItems: DvdItemWithDetails[];
  suggestions: CatalogSuggestions;
  onClose: () => void;
  onSave: (id: string, input: DvdItemInput) => Promise<void>;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

export function DvdEditModal({
  open,
  item,
  rooms,
  locations,
  existingItems,
  suggestions,
  onClose,
  onSave,
  onNotify,
}: DvdEditModalProps) {
  const [busy, setBusy] = useState(false);
  const [initialFormValue, setInitialFormValue] = useState<DvdItemInput | null>(
    null,
  );
  const [formValue, setFormValue] = useState<DvdItemInput | null>(null);

  useEffect(() => {
    if (!open || !item) return;
    const initial = dvdItemToInput(item);
    const current = dvdItemToInput(item);
    setInitialFormValue(initial);
    setFormValue(current);
  }, [open, item]);

  const guard = useUnsavedChanges({
    open: Boolean(open && item),
    initialValue: initialFormValue,
    currentValue: formValue,
    escapeEnabled: true,
    onClose,
  });

  const duplicateTitle = useMemo(() => {
    if (!item || !formValue || !formValue.title_fr.trim()) return null;
    const pool = existingItems.filter((it) => it.id !== item.id);
    const dup = findProbableDuplicate(
      { title_fr: formValue.title_fr, year: formValue.year },
      pool,
    );
    return dup ? `${dup.title_fr}${dup.year ? ` (${dup.year})` : ''}` : null;
  }, [item, formValue, existingItems]);

  if (!open || !item || !formValue) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formValue.title_fr.trim()) {
      onNotify('Le titre français est obligatoire.', 'error');
      return;
    }

    const payload: DvdItemInput = {
      ...formValue,
      title_fr: formValue.title_fr.trim(),
      seasons: formValue.media_type === 'series' ? formValue.seasons : [],
    };

    setBusy(true);
    try {
      await onSave(item.id, payload);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-stretch justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) guard.requestClose();
        }}
      >
        <div className="flex h-[100dvh] w-full flex-col overflow-hidden rounded-none border-0 bg-[#0e0e12] shadow-2xl sm:h-auto sm:max-h-[90vh] sm:max-w-lg sm:rounded-3xl sm:border sm:border-[#27272a] md:max-w-3xl">
          {/* Header sticky */}
          <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-[#27272a] bg-[#0e0e12] px-4 py-3 safe-pt sm:pt-3 md:px-6">
            <h2 className="text-base font-bold text-white">Modifier la fiche</h2>
            <button
              type="button"
              onClick={guard.requestClose}
              aria-label="Fermer"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#27272a] bg-[#121216] text-zinc-400 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Body scrollable */}
          <div className="flex-1 overflow-y-auto px-4 py-4 md:px-6">
            <form
              id="dvd-edit-form"
              onSubmit={(e) => void handleSubmit(e)}
              className="space-y-4"
            >
              <DvdItemFormFields
                value={formValue}
                onChange={setFormValue}
                rooms={rooms}
                locations={locations}
                suggestions={suggestions}
                duplicateTitle={duplicateTitle}
                showPresenceControls
                datalistId="dvd-directors-edit"
              />
            </form>
          </div>

          {/* Footer sticky */}
          <div className="sticky bottom-0 z-10 border-t border-[#27272a] bg-[#0e0e12] px-4 pt-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] sm:pb-3 md:px-6">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={guard.requestClose}
                className="flex-1 rounded-2xl border border-[#27272a] bg-zinc-900 py-3 text-xs font-semibold text-zinc-200 hover:border-zinc-600"
              >
                Annuler
              </button>
              <button
                type="submit"
                form="dvd-edit-form"
                disabled={busy || !guard.isDirty}
                className="flex flex-[2] items-center justify-center gap-2 rounded-2xl bg-[#f59e0b] py-3 text-sm font-bold text-black transition disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Check className="h-4 w-4" />
                Enregistrer
              </button>
            </div>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={guard.confirmOpen}
        title="Abandonner les modifications ?"
        description="Les changements non enregistrés seront perdus."
        cancelLabel="Continuer l'édition"
        confirmLabel="Abandonner"
        onCancel={guard.cancelDiscard}
        onConfirm={guard.confirmDiscard}
      />
    </>
  );
}
