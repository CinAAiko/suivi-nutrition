'use client';

import type { Food, FoodUpdateOptions } from '@/types';
import type { FoodInput } from '@/lib/dataStore';
import { FoodFormModal } from './FoodFormModal';

interface EditFoodModalProps {
  food: Food | null;
  profileId: string;
  onClose: () => void;
  onSave: (
    id: string,
    patch: FoodInput,
    options?: FoodUpdateOptions,
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

export function EditFoodModal({
  food,
  profileId,
  onClose,
  onSave,
  onDelete,
  onNotify,
}: EditFoodModalProps) {
  return (
    <FoodFormModal
      open={Boolean(food)}
      mode="edit"
      profileId={profileId}
      initialFood={food}
      onClose={onClose}
      onCreate={async () => {}}
      onUpdate={onSave}
      onDelete={onDelete}
      onNotify={onNotify}
    />
  );
}
