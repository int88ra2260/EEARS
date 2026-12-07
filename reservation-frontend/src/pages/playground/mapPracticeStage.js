import { useEffect, useState } from 'react';

export function readMapStage() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return { compact: false, lean: false };
  }
  const narrow = window.matchMedia('(max-width: 768px)').matches;
  const short = window.matchMedia('(max-height: 500px)').matches;
  const coarse = window.matchMedia('(pointer: coarse)').matches
    || window.matchMedia('(hover: none)').matches;
  const coarseTablet = coarse && window.matchMedia('(max-width: 1024px)').matches;
  const cores = navigator.hardwareConcurrency || 8;
  const memory = navigator.deviceMemory || 8;
  return {
    compact: narrow || short || coarseTablet,
    lean: cores <= 4 || memory <= 4,
  };
}

export function useMapStage() {
  const [stage, setStage] = useState(readMapStage);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const queries = [
      window.matchMedia('(max-width: 768px)'),
      window.matchMedia('(max-width: 1024px)'),
      window.matchMedia('(max-height: 500px)'),
      window.matchMedia('(pointer: coarse)'),
      window.matchMedia('(hover: none)'),
    ];
    const update = () => setStage(readMapStage());
    queries.forEach((query) => query.addEventListener('change', update));
    window.addEventListener('orientationchange', update);
    window.addEventListener('resize', update);
    return () => {
      queries.forEach((query) => query.removeEventListener('change', update));
      window.removeEventListener('orientationchange', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  return stage;
}

export function canUseWebGL() {
  if (typeof document === 'undefined') return true;
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent || '')) return true;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}
