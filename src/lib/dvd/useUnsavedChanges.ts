'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { DvdItemInput } from './types';
import { isDvdItemFormDirty } from './unsavedChanges';

interface BaseUseUnsavedChangesOptions<T> {
  open: boolean;
  initialValue: T | null;
  currentValue: T | null;
  forceDirty?: boolean;
  escapeEnabled?: boolean;
  onClose: () => void;
}

interface UseUnsavedChangesOptionsWithCheck<T>
  extends BaseUseUnsavedChangesOptions<T> {
  isDirtyCheck: (current: T | null, initial: T | null) => boolean;
}

interface UseUnsavedChangesOptionsDefault
  extends BaseUseUnsavedChangesOptions<DvdItemInput> {
  isDirtyCheck?: (
    current: DvdItemInput | null,
    initial: DvdItemInput | null,
  ) => boolean;
}

type UseUnsavedChangesOptions<T = DvdItemInput> =
  | UseUnsavedChangesOptionsDefault
  | UseUnsavedChangesOptionsWithCheck<T>;

export interface UnsavedChangesGuard {
  isDirty: boolean;
  confirmOpen: boolean;
  requestClose: () => void;
  cancelDiscard: () => void;
  confirmDiscard: () => void;
}

export function useUnsavedChanges(
  options: UseUnsavedChangesOptionsDefault,
): UnsavedChangesGuard;
export function useUnsavedChanges<T>(
  options: UseUnsavedChangesOptionsWithCheck<T>,
): UnsavedChangesGuard;
export function useUnsavedChanges<T = DvdItemInput>({
  open,
  initialValue,
  currentValue,
  forceDirty = false,
  escapeEnabled = true,
  isDirtyCheck,
  onClose,
}: UseUnsavedChangesOptions<T>): UnsavedChangesGuard {
  const [confirmOpen, setConfirmOpen] = useState(false);

  const isDirty = useMemo(() => {
    if (!open) return false;
    if (forceDirty) return true;
    if (isDirtyCheck) {
      return (isDirtyCheck as (c: unknown, i: unknown) => boolean)(
        currentValue,
        initialValue,
      );
    }
    return isDvdItemFormDirty(
      currentValue as unknown as DvdItemInput | null,
      initialValue as unknown as DvdItemInput | null,
    );
  }, [open, forceDirty, isDirtyCheck, currentValue, initialValue]);

  useEffect(() => {
    if (!open) {
      setConfirmOpen(false);
    }
  }, [open]);

  const requestClose = useCallback(() => {
    if (isDirty) {
      setConfirmOpen(true);
    } else {
      setConfirmOpen(false);
      onClose();
    }
  }, [isDirty, onClose]);

  const cancelDiscard = useCallback(() => {
    setConfirmOpen(false);
  }, []);

  const confirmDiscard = useCallback(() => {
    setConfirmOpen(false);
    onClose();
  }, [onClose]);

  useEffect(() => {
    if (!open || !escapeEnabled) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      if (confirmOpen) {
        setConfirmOpen(false);
      } else {
        requestClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, escapeEnabled, confirmOpen, requestClose]);

  return {
    isDirty,
    confirmOpen,
    requestClose,
    cancelDiscard,
    confirmDiscard,
  };
}
