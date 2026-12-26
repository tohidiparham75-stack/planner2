import React, { useEffect, useRef, useState } from 'react';
import { Trophy } from 'lucide-react';

interface AnimatedScoreProps {
  value: number;
  title?: string;
}

export const AnimatedScore: React.FC<AnimatedScoreProps> = ({ value, title }) => {
  const [displayValue, setDisplayValue] = useState(value);
  const [bounceKey, setBounceKey] = useState(0);
  const [deltaPop, setDeltaPop] = useState<{ id: number; amount: number } | null>(null);
  const prevValueRef = useRef(value);
  const displayRef = useRef(value);
  const rafRef = useRef<number | null>(null);
  const popTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const prev = prevValueRef.current;
    prevValueRef.current = value;

    if (value === prev) return;

    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    // Decreasing score (e.g. unchecking a task) updates smoothly without celebration bounce
    if (value < prev) {
      displayRef.current = value;
      setDisplayValue(value);
      return;
    }

    const earned = value - prev;
    setBounceKey((k) => k + 1);
    setDeltaPop({ id: Date.now(), amount: earned });
    if (popTimerRef.current) window.clearTimeout(popTimerRef.current);
    popTimerRef.current = window.setTimeout(() => {
      setDeltaPop(null);
    }, 950);

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) {
      displayRef.current = value;
      setDisplayValue(value);
      return;
    }

    const startVal = displayRef.current;
    const diff = value - startVal;
    const duration = Math.min(720, Math.max(380, diff * 26));
    const startTime = performance.now();

    const step = (now: number) => {
      const t = Math.min(1, (now - startTime) / duration);
      // Smooth ease-out-back-lite feel on the count-up itself
      const eased = 1 - Math.pow(1 - t, 3);
      const next = Math.round(startVal + diff * eased);
      displayRef.current = next;
      setDisplayValue(next);
      if (t < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        rafRef.current = null;
      }
    };

    rafRef.current = requestAnimationFrame(step);
  }, [value]);

  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (popTimerRef.current) window.clearTimeout(popTimerRef.current);
    };
  }, []);

  return (
    <div className="score-pill-wrap">
      <div
        key={bounceKey}
        className={`hud-glass-pill score-pill ${bounceKey > 0 ? 'score-bounce' : ''}`}
        title={title}
      >
        <Trophy size={14} className="score-icon" />
        <span className="score-val">{displayValue}</span>
      </div>
      {deltaPop && (
        <span key={deltaPop.id} className="score-delta-pop" aria-hidden="true">
          +{deltaPop.amount}
        </span>
      )}
    </div>
  );
};
