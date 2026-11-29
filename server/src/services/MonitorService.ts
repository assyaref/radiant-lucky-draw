/**
 * Monitor Service
 *
 * Holds what every Monitor screen displays (table `monitor_state`, one row):
 *  - mode 'event'    → the booth lucky-draw screen (default)
 *  - mode 'namespin' → the name wheel (Spin Nama)
 * plus the wheel's display data (a sample of the names, title, prize).
 * Changes are broadcast as `monitor:state` so open screens switch instantly;
 * screens that load later read GET /api/monitor/state.
 * Display state only — no draw results are stored.
 */

import { prisma } from '../lib/prisma';
import { PrizeRepository } from '../repositories';
import { RealtimeService } from '../realtime';
import { NotFoundError } from '../utils';
import { cleanNames, sampleForWheel } from '../utils/names';

export type MonitorMode = 'event' | 'namespin';

export interface PrizeSegment {
  id: string;
  name: string;
  icon?: string;
  imageUrl?: string;
}

export interface WheelDisplay {
  /** Names drawn on the wheel (sample when the list is long). */
  names: string[];
  totalNames: number;
  title: string | null;
  prizeName: string | null;
  prizeImageUrl: string | null;
  /** Prize segments for dual-layer wheel (each unit = 1 segment). */
  prizeSegments?: PrizeSegment[];
  /** Total prize units available. */
  totalPrizes?: number;
  /** Display mode: 'single', 'dual' or 'prize'. */
  displayMode?: 'single' | 'dual' | 'prize';
}

/** Per-event look & sound of the Spin Nama screen. */
export interface MonitorTheme {
  /** Logo shown top-left; null = built-in Radiant logo. */
  logoUrl: string | null;
  /** Small label next to the logo, e.g. "DRAW EVENT". */
  eventLabel: string | null;
  /** Sound looped while the wheel turns; null = built-in tick sound. */
  spinSoundUrl: string | null;
  /** Sound played when the winner is revealed; null = built-in fanfare. */
  winSoundUrl: string | null;
  /** Play sounds on Monitor screens. */
  soundEnabled: boolean;
}

export interface MonitorState {
  mode: MonitorMode;
  wheel: WheelDisplay;
  theme: MonitorTheme;
  updatedAt: string;
}

export interface UpdateMonitorStateRequest {
  mode?: MonitorMode;
  wheel?: {
    names?: string[];
    title?: string | null;
    prizeId?: string | null;
    prizeName?: string | null;
    prizeSegments?: PrizeSegment[];
    totalPrizes?: number;
    displayMode?: 'single' | 'dual' | 'prize';
  };
  theme?: Partial<MonitorTheme>;
}

const DEFAULT_THEME: MonitorTheme = {
  logoUrl: null,
  eventLabel: null,
  spinSoundUrl: null,
  winSoundUrl: null,
  soundEnabled: true,
};

const EMPTY_WHEEL: WheelDisplay = {
  names: [],
  totalNames: 0,
  title: null,
  prizeName: null,
  prizeImageUrl: null,
  prizeSegments: [],
  totalPrizes: 0,
  displayMode: 'single',
};

export class MonitorService {
  constructor(
    private prizeRepository: PrizeRepository,
    private realtimeService: RealtimeService,
  ) {}

  async get(): Promise<MonitorState> {
    const rows = await prisma.$queryRawUnsafe(
      `SELECT mode, data, updated_at FROM monitor_state WHERE id = 1`,
    );
    const row = rows[0];
    if (!row) {
      return {
        mode: 'event',
        wheel: EMPTY_WHEEL,
        theme: DEFAULT_THEME,
        updatedAt: new Date().toISOString(),
      };
    }
    const data = typeof row.data === 'string' ? JSON.parse(row.data) : (row.data ?? {});
    return {
      mode: row.mode === 'namespin' ? 'namespin' : 'event',
      wheel: { ...EMPTY_WHEEL, ...(data.wheel ?? {}) },
      theme: { ...DEFAULT_THEME, ...(data.theme ?? {}) },
      updatedAt: new Date(row.updated_at).toISOString(),
    };
  }

  async update(req: UpdateMonitorStateRequest): Promise<MonitorState> {
    console.log('[MonitorService] Update request received:', req);
    console.log('[MonitorService] req.wheel:', req.wheel);
    console.log('[MonitorService] req.wheel?.displayMode:', req.wheel?.displayMode);
    const current = await this.get();
    const wheel: WheelDisplay = { ...current.wheel };

    if (req.wheel) {
      if (req.wheel.names !== undefined) {
        const names = cleanNames(req.wheel.names);
        wheel.names = sampleForWheel(names);
        wheel.totalNames = names.length;
      }
      if (req.wheel.title !== undefined) wheel.title = req.wheel.title?.trim() || null;
      if (req.wheel.displayMode !== undefined) wheel.displayMode = req.wheel.displayMode;
      if (req.wheel.prizeSegments !== undefined) wheel.prizeSegments = req.wheel.prizeSegments;
      if (req.wheel.totalPrizes !== undefined) wheel.totalPrizes = req.wheel.totalPrizes;
      // Single mode must never retain stale dual-layer prize data.
      if (wheel.displayMode === 'single') {
        wheel.prizeSegments = [];
        wheel.totalPrizes = 0;
      }
      if (wheel.displayMode === 'prize') {
        wheel.names = [];
        wheel.totalNames = 0;
      }
      if (req.wheel.prizeId) {
        const prize = await this.prizeRepository.findById(req.wheel.prizeId);
        if (!prize) throw new NotFoundError('Prize', req.wheel.prizeId);
        wheel.prizeName = prize.name;
        wheel.prizeImageUrl = prize.imageUrl ?? null;
      } else if (req.wheel.prizeId === null || req.wheel.prizeName !== undefined) {
        wheel.prizeName = req.wheel.prizeName?.trim() || null;
        wheel.prizeImageUrl = null;
      }
    }

    const theme: MonitorTheme = { ...current.theme };
    if (req.theme) {
      const t = req.theme;
      const text = (v: string | null | undefined) => (v == null ? null : v.trim() || null);
      if (t.logoUrl !== undefined) theme.logoUrl = text(t.logoUrl);
      if (t.eventLabel !== undefined) theme.eventLabel = text(t.eventLabel);
      if (t.spinSoundUrl !== undefined) theme.spinSoundUrl = text(t.spinSoundUrl);
      if (t.winSoundUrl !== undefined) theme.winSoundUrl = text(t.winSoundUrl);
      if (t.soundEnabled !== undefined) theme.soundEnabled = !!t.soundEnabled;
    }

    const mode: MonitorMode = req.mode ?? current.mode;
    await prisma.$queryRawUnsafe(
      `UPDATE monitor_state SET mode = $1, data = $2::jsonb, updated_at = now() WHERE id = 1`,
      mode,
      JSON.stringify({ wheel, theme }),
    );
    const state = await this.get();
    await this.realtimeService.broadcastNow('monitor:state', { ...state });
    return state;
  }
}
