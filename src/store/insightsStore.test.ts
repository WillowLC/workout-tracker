// "What works for you" in the store (Phase 11): hidden insights persist, come
// back in backups and lose only their demo entries with "Clear demo data".
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { useAppStore } from './appStore';
import { db } from '../db/repo';
import { validateBackup } from '../domain/backup';
import { buildBackup } from '../lib/backupActions';

const st = useAppStore.getState;

describe('hidden insights in the store', () => {
  beforeEach(async () => {
    await db.delete();
    await db.open();
    await st().init();
  });

  it('persists hide and show again', async () => {
    await st().setInsightHidden('real', 'setRange:chest_mid', true);
    await st().setInsightHidden('real', 'goodDay:order', true);
    await st().setInsightHidden('real', 'goodDay:order', false);
    await st().init();
    expect(st().meta.hiddenInsights).toEqual(['real:setRange:chest_mid']);
  });

  it('Clear demo data drops only the demo ones, with or without demo workouts', async () => {
    await st().setInsightHidden('real', 'a', true);
    await st().setInsightHidden('demo', 'b', true);
    await st().clearDemoData();
    expect(st().meta.hiddenInsights).toEqual(['real:a']);
    await st().loadDemoData();
    await st().setInsightHidden('demo', 'c', true);
    await st().clearDemoData();
    await st().init();
    expect(st().meta.hiddenInsights).toEqual(['real:a']);
  });

  it('is in the backup; Merge unions, Replace takes the backup’s', async () => {
    await st().setInsightHidden('real', 'a', true);
    const file = JSON.parse(JSON.stringify(buildBackup(st(), Date.now())));
    expect(file.appState.hiddenInsights).toEqual(['real:a']);
    const v = validateBackup(file);
    if (!v.ok) throw new Error('invalid');
    await st().setInsightHidden('real', 'a', false);
    await st().setInsightHidden('real', 'b', true);
    await st().importBackup(v.backup, 'merge');
    expect(st().meta.hiddenInsights).toEqual(['real:b', 'real:a']);
    await st().importBackup(v.backup, 'replace');
    expect(st().meta.hiddenInsights).toEqual(['real:a']);
  });
});
