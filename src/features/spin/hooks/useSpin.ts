/**
 * useSpin Hook
 *
 * Hook for managing spin wheel logic.
 * Integrates spinStore with API data.
 * Provides spinPrize and spinName functions.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSpinStore } from '../store/spinStore';
import type { Participant } from '@/engine/types/participant';
import { api } from '@/api/client';

/**
 * Fetch participants from the API.
 * Falls back to mock data if the API endpoint is not available.
 */
async function fetchParticipants(): Promise<Participant[]> {
  try {
    const response = await api.get<{ data: Participant[] }>('/participants');
    return response.data;
  } catch {
    // Fallback mock participants for demo/testing
    return [
      {
        id: 'p1',
        number: 'T001',
        fullName: 'Budi Santoso',
        company: 'PT Teknologi Maju',
        phone: '081234567890',
        email: 'budi@example.com',
        hasWon: false,
      },
      {
        id: 'p2',
        number: 'T002',
        fullName: 'Siti Nurhaliza',
        company: 'CV Kreatif Digital',
        phone: '081234567891',
        email: 'siti@example.com',
        hasWon: false,
      },
      {
        id: 'p3',
        number: 'T003',
        fullName: 'Ahmad Rizki',
        company: 'PT Bangun Persada',
        phone: '081234567892',
        email: 'ahmad@example.com',
        hasWon: false,
      },
      {
        id: 'p4',
        number: 'T004',
        fullName: 'Dewi Lestari',
        company: 'PT Mega Finance',
        phone: '081234567893',
        email: 'dewi@example.com',
        hasWon: false,
      },
      {
        id: 'p5',
        number: 'T005',
        fullName: 'Rudi Hermawan',
        company: 'PT Indo Teknologi',
        phone: '081234567894',
        email: 'rudi@example.com',
        hasWon: false,
      },
    ];
  }
}

export function useSpin() {
  // Local participants state
  const [participants, setParticipants] = useState<Participant[]>([]);

  const mode = useSpinStore((s) => s.mode);
  const segments = useSpinStore((s) => s.segments);
  const isSpinning = useSpinStore((s) => s.isSpinning);
  const result = useSpinStore((s) => s.result);
  const history = useSpinStore((s) => s.history);
  const error = useSpinStore((s) => s.error);
  const config = useSpinStore((s) => s.config);
  const setSegments = useSpinStore((s) => s.setSegments);
  const setError = useSpinStore((s) => s.setError);
  const spin = useSpinStore((s) => s.spin);
  const reset = useSpinStore((s) => s.reset);
  const clearResultAction = useSpinStore((s) => s.clearResult);
  const setMode = useSpinStore((s) => s.setMode);
  const addSegment = useSpinStore((s) => s.addSegment);
  const removeSegment = useSpinStore((s) => s.removeSegment);
  const clearSegments = useSpinStore((s) => s.clearSegments);

  // Load participants for name mode
  useEffect(() => {
    if (mode === 'name' && participants.length === 0) {
      let cancelled = false;
      fetchParticipants().then((ps) => {
        if (cancelled) return;
        setParticipants(ps);
        setSegments(
          ps.map((p) => ({
            id: p.id,
            label: p.fullName,
            value: p.id,
            color: '#34d399',
            weight: 1,
          })),
        );
      });
      return () => {
        cancelled = true;
      };
    }
  }, [mode, participants.length, setSegments]);

  // Sync segments when mode changes
  useEffect(() => {
    if (mode === 'name' && participants.length > 0) {
      setSegments(
        participants.map((p) => ({
          id: p.id,
          label: p.fullName,
          value: p.id,
          color: '#34d399',
          weight: 1,
        })),
      );
    }
  }, [mode, participants, setSegments]);

  /**
   * Spin the prize wheel.
   * Selects a segment based on weighted probability.
   */
  const spinPrize = useCallback(
    (seed?: number) => {
      if (segments.length === 0) {
        setError('No prizes available for spinning');
        return null;
      }
      useSpinStore.setState({ isSpinning: true, error: null });
      return spin(seed);
    },
    [segments, setError, spin],
  );

  /**
   * Spin the name wheel.
   * Selects a participant with equal probability.
   */
  const spinName = useCallback(
    (seed?: number) => {
      if (segments.length === 0) {
        setError('No participants available for spinning');
        return null;
      }
      useSpinStore.setState({ isSpinning: true, error: null });
      return spin(seed);
    },
    [segments, setError, spin],
  );

  /**
   * Reset the spin state.
   */
  const resetSpin = useCallback(() => {
    reset();
  }, [reset]);

  /**
   * Clear the current result.
   */
  const clearResult = useCallback(() => {
    clearResultAction();
  }, [clearResultAction]);

  /**
   * Set the spin mode.
   */
  const setSpinMode = useCallback(
    (mode: 'prize' | 'name') => {
      setMode(mode);
    },
    [setMode],
  );

  // Memoized result with typed fields
  const typedResult = useMemo(() => {
    if (!result?.success || !result.segment) return null;

    if (mode === 'prize') {
      return {
        ...result,
        prizeId: result.segment.value,
        prizeName: result.segment.label,
      };
    }
    return {
      ...result,
      participantId: result.segment.value,
      participantName: result.segment.label,
    };
  }, [result, mode]);

  return {
    // State
    mode,
    segments,
    isSpinning,
    result: typedResult,
    history,
    error,
    config,
    participants,

    // Actions
    spinPrize,
    spinName,
    resetSpin,
    clearResult,
    setSpinMode,
    setSegments,
    addSegment,
    removeSegment,
    clearSegments,
  };
}
