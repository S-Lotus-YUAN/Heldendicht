"use client";

import * as motion from "motion/react-client";
import { useReducedMotion } from "motion/react";

const gridVariants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.06 } },
};

const cardVariants = {
  hidden: { opacity: 0, y: 12 },
  show: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.28, ease: "easeOut" as const },
  },
};

/**
 * 個人檔案頁「參加的企劃」與「PC 展示區」共用的 Motion 進場／懸停格線容器。
 * 遵循全站慣例使用 useReducedMotion，關閉動態效果時直接以最終狀態呈現。
 */
export function ProfileMotionGrid({
  className,
  children,
}: {
  className: string;
  children: React.ReactNode;
}) {
  const shouldReduceMotion = useReducedMotion();

  return (
    <motion.div
      variants={gridVariants}
      initial={shouldReduceMotion ? false : "hidden"}
      whileInView="show"
      viewport={{ once: true, amount: 0.15 }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function ProfileMotionCard({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  const shouldReduceMotion = useReducedMotion();

  return (
    <motion.div
      variants={cardVariants}
      whileHover={shouldReduceMotion ? undefined : { y: -3, transition: { duration: 0.18 } }}
      whileTap={shouldReduceMotion ? undefined : { scale: 0.99 }}
      className={className}
    >
      {children}
    </motion.div>
  );
}
