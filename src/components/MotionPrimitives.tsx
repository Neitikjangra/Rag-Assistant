import { useEffect, useRef, useState } from 'react';

export function useInView(threshold = 0.2) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [threshold]);

  return { ref, visible };
}

interface BlurHeadlineProps {
  text: string;
  visible: boolean;
  className?: string;
  baseDelayMs?: number;
  staggerMs?: number;
  as?: 'h1' | 'h2' | 'h3';
}

export function BlurHeadline({
  text,
  visible,
  className = '',
  baseDelayMs = 60,
  staggerMs = 75,
  as = 'h2',
}: BlurHeadlineProps) {
  const words = text.split(' ');
  const Tag = as;
  return (
    <Tag className={className}>
      {words.map((word, idx) => (
        <span key={`${word}-${idx}`} className="inline-block whitespace-pre">
          <span
            className="word-blur"
            data-visible={visible ? 'true' : 'false'}
            style={{ transitionDelay: `${baseDelayMs + idx * staggerMs}ms` }}
          >
            {word}
          </span>
          {idx < words.length - 1 ? ' ' : ''}
        </span>
      ))}
    </Tag>
  );
}

interface CountUpValueProps {
  target: number;
  visible: boolean;
  decimals?: number;
  suffix?: string;
  prefix?: string;
  durationMs?: number;
  className?: string;
}

export function CountUpValue({
  target,
  visible,
  decimals = 0,
  suffix = '',
  prefix = '',
  durationMs = 1200,
  className = '',
}: CountUpValueProps) {
  const [value, setValue] = useState(0);

  useEffect(() => {
    if (!visible) return;
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setValue(target * eased);
      if (progress < 1) {
        raf = requestAnimationFrame(tick);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, visible, durationMs]);

  return (
    <span className={`tabular-nums ${className}`}>
      {prefix}
      {value.toFixed(decimals)}
      {suffix}
    </span>
  );
}
