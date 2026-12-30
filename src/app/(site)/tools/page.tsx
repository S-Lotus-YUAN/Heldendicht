import type { Metadata } from "next";
import Link from "next/link";
import { SITE_TOOLS } from "@/lib/tools";

export const metadata: Metadata = {
  title: "小工具",
  description: "替角色與世界觀做點東西的小工具,不用登入也能用。",
};

export default function ToolsPage() {
  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-12">
      <h1 className="text-2xl font-semibold">小工具</h1>
      <p className="mt-1 text-sm text-muted-foreground">替你的角色與世界觀做點東西。</p>
      <ul className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
        {SITE_TOOLS.map((tool) => (
          <li key={tool.href}>
            <Link
              href={tool.href}
              className="flex h-full flex-col gap-1 rounded-lg border border-border bg-surface p-4 hover:border-primary"
            >
              <span className="font-medium">{tool.title}</span>
              <span className="text-sm text-muted-foreground">{tool.description}</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
