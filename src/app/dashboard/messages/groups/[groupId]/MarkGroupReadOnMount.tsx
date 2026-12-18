"use client";

import { useEffect } from "react";
import { markGroupRead } from "@/lib/actions/groupMessages";

export function MarkGroupReadOnMount({ groupId }: { groupId: string }) {
  useEffect(() => {
    void markGroupRead(groupId);
  }, [groupId]);

  return null;
}
