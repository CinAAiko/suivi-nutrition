import { PinGate } from '@/components/PinGate';
import { AppShell } from '@/components/AppShell';

export default function HomePage() {
  return (
    <PinGate>
      <AppShell />
    </PinGate>
  );
}
