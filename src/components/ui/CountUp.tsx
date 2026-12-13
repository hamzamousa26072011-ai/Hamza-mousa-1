import { useEffect } from "react";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { EASE } from "../../lib/motion";

interface CountUpProps {
  value: number;
  className?: string;
  format?: (n: number) => string;
}

/** A number that tweens to its new value instead of jumping. */
export function CountUp({ value, className = "", format = (n) => String(Math.round(n)) }: CountUpProps) {
  const reduce = useReducedMotion();
  const mv = useMotionValue(reduce ? value : 0);
  const text = useTransform(mv, (n) => format(n));

  useEffect(() => {
    if (reduce) {
      mv.set(value);
      return;
    }
    const controls = animate(mv, value, { duration: 0.7, ease: EASE });
    return () => controls.stop();
  }, [value, reduce, mv]);

  return <motion.span className={`tabular ${className}`}>{text}</motion.span>;
}

export default CountUp;
