import type { ReactNode } from 'react';
import type { TileKind } from '../../domain/homeLayout';
import {
  IconAlert, IconBulb, IconCalendar, IconCheckCircle, IconDownload, IconFolder, IconGauge, IconHistory, IconLocation,
  IconPlay, IconQuote, IconTimer, IconTrophy, IconWeight, IconWorkout, IconChevronRight, IconMoon, IconExercises, IconScale, IconInsights,
} from '../../components/icons';

/** Name, one-line description and icon of each tile, for "Add tile" and screen readers. */
export const TILE_INFO: Record<TileKind, { name: string; description: string; icon: ReactNode }> = {
  today: { name: 'Today', description: 'Today’s workout from the plan you follow, ready to start', icon: <IconPlay size={20} /> },
  week: { name: 'This week', description: 'Workouts this week, day by day', icon: <IconCheckCircle size={20} /> },
  streak: { name: 'Week streak', description: 'Weeks in a row with at least one workout', icon: <IconCalendar size={20} /> },
  recap: { name: 'Recap ready', description: 'Your monthly or yearly recap, when one is ready', icon: <IconBulb size={20} /> },
  prs: { name: 'PRs this month', description: 'Personal records this month, and the latest', icon: <IconTrophy size={20} /> },
  sets: { name: 'Sets this week', description: 'Weekly sets per muscle against your target', icon: <IconExercises size={20} /> },
  rested: { name: 'Most rested', description: 'Muscles that have rested longest', icon: <IconMoon size={20} /> },
  gym: { name: 'Current gym', description: 'The gym new workouts are tagged with', icon: <IconLocation size={20} /> },
  mainLift: { name: 'Main lift', description: 'Estimated 1RM over 12 months for today’s main lift', icon: <IconGauge size={20} /> },
  lastWorkout: { name: 'Last workout', description: 'Time, volume, sets and PRs from your last session', icon: <IconHistory size={20} /> },
  volume: { name: 'Weekly volume', description: 'Weight lifted per week over the last 8 weeks', icon: <IconWeight size={20} /> },
  intensity: { name: 'Intensity', description: 'How hard this month felt, from your ratings', icon: <IconGauge size={20} /> },
  pushPull: { name: 'Push : pull', description: 'Balance of push and pull sets this month', icon: <IconWorkout size={20} /> },
  tomorrow: { name: 'Next workout', description: 'What comes next in your plan', icon: <IconChevronRight size={20} /> },
  time: { name: 'Time this week', description: 'Time trained this week, per session', icon: <IconTimer size={20} /> },
  calendar: { name: 'Last 3 weeks', description: 'Calendar of the last 3 weeks, with day notes', icon: <IconCalendar size={20} /> },
  plateau: { name: 'Plateau alerts', description: 'Lifts that have stalled, with ideas to break through', icon: <IconAlert size={20} /> },
  rhythm: { name: 'Your rhythm', description: 'When you usually start, and your favourite day', icon: <IconTimer size={20} /> },
  backup: { name: 'Backup', description: 'When you last backed up, with a one-tap backup', icon: <IconDownload size={20} /> },
  allTime: { name: 'All time', description: 'Everything you’ve ever lifted', icon: <IconWeight size={20} /> },
  quote: { name: 'Words to lift by', description: 'A quote or gym fact, new each day', icon: <IconQuote size={20} /> },
  insights: { name: 'What works for you', description: 'Your clearest training pattern, from your own history', icon: <IconInsights size={20} /> },
  bodyweight: { name: 'Bodyweight', description: 'Your latest weight and trend, with a quick Log button', icon: <IconScale size={20} /> },
  templates: { name: 'Templates', description: 'Your templates by folder, to preview and start', icon: <IconFolder size={20} /> },
};
