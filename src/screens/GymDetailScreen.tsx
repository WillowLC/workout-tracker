import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import type { GymInventory } from '../domain/types';
import { inventoryFor } from '../domain/inventory';
import { useAppStore } from '../store/appStore';
import { useUiStore } from '../store/uiStore';
import { InventoryEditor } from '../components/GymInventory';
import { Button, Card, ConfirmDialog, EmptyState, PageHeader, Toggle, inputClass } from '../components/ui';
import { IconChevronLeft } from '../components/icons';

/** One gym: name, whether new workouts use it, its plates and bars, delete. */
export function GymDetailScreen() {
  const { id } = useParams();
  const navigate = useNavigate();
  const gym = useAppStore((s) => s.gyms.find((g) => g.id === id));
  const settings = useAppStore((s) => s.settings);
  const workoutCount = useAppStore((s) => s.workouts.filter((w) => w.gymId === id).length);
  const { saveGym, deleteGym, setCurrentGym } = useAppStore();
  const showToast = useUiStore((s) => s.showToast);
  const [name, setName] = useState(gym?.name ?? '');
  const [deleting, setDeleting] = useState(false);
  useEffect(() => setName(gym?.name ?? ''), [gym?.name]);

  const back = <Button variant="ghost" aria-label="Back" onClick={() => navigate(-1)}><IconChevronLeft size={20} /></Button>;
  if (!gym) {
    return (
      <div className="pb-8">
        <PageHeader title="Gym" left={back} />
        <main className="px-4"><Card><EmptyState title="Gym not found" message="It may have been deleted. Go back to your gyms to pick another." action={<Button variant="primary" onClick={() => navigate('/settings/gyms', { replace: true })}>Your gyms</Button>} /></Card></main>
      </div>
    );
  }

  const inventory = inventoryFor(gym, settings);
  const saveName = () => {
    const n = name.trim();
    if (n && n !== gym.name) void saveGym({ ...gym, name: n });
    else setName(gym.name);
  };
  const saveInventory = (next: GymInventory, undo?: string) => {
    const before = gym;
    void saveGym({ ...gym, inventory: next });
    if (undo) showToast(undo, () => void saveGym(before));
  };

  return (
    <div className="pb-8">
      <PageHeader title={<span className="block truncate">{gym.name}</span>} left={back} />
      <main className="px-4 flex flex-col gap-4 max-w-2xl mx-auto">
        <Card>
          <form className="px-3 py-3 border-b border-border" onSubmit={(e) => { e.preventDefault(); saveName(); (document.activeElement as HTMLElement | null)?.blur(); }}>
            <label className="flex flex-col gap-1 text-sm">
              Name
              <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} onBlur={saveName} />
            </label>
          </form>
          <div className="flex items-center gap-3 px-3 min-h-[52px] py-2">
            <div className="flex-1">
              <p className="text-sm">Use for new workouts</p>
              <p className="text-xs text-muted">{workoutCount} workout{workoutCount === 1 ? '' : 's'} here{gym.demo ? ' · demo gym' : ''}</p>
            </div>
            <Toggle label="Use for new workouts" checked={settings.currentGymId === gym.id} onChange={(on) => void setCurrentGym(on ? gym.id : undefined)} />
          </div>
        </Card>

        <InventoryEditor inventory={inventory} appUnit={settings.unit} onChange={saveInventory} />

        <Button variant="ghost" className="!text-danger self-start" onClick={() => setDeleting(true)}>Delete gym</Button>
      </main>
      <ConfirmDialog open={deleting} title={`Delete “${gym.name}”?`} message="Its workouts are kept; they just won’t have a gym any more. Its plates and bars are deleted." onClose={() => setDeleting(false)}
        actions={[{ label: 'Delete gym', variant: 'danger', onClick: async () => { setDeleting(false); const n = gym.name; navigate('/settings/gyms', { replace: true }); await deleteGym(gym.id); showToast(`Deleted “${n}”`); } }]} />
    </div>
  );
}
