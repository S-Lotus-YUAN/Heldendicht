import type { NodeUsage } from "@/lib/nodeUsage";

export function NodeUsageBadge({ usage }: { usage: NodeUsage }) {
  const official = usage.kind === "official";
  return (
    <span
      className={
        official
          ? "rounded-full bg-badge-info-bg px-2 py-0.5 text-xs text-badge-info-fg"
          : "rounded-full bg-badge-neutral-bg px-2 py-0.5 text-xs text-badge-neutral-fg"
      }
    >
      {official ? "官方" : "非官方"}
    </span>
  );
}
