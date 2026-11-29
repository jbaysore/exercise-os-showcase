"use client";

import { useState, type ReactNode } from "react";

/** Keep the detailed wizard out of the tree until Advanced is opened. */
export function AdvancedBuildTools({
  children,
  onOpenChange,
}: {
  children: ReactNode;
  onOpenChange?: (open: boolean) => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <details
      className="build-tools"
      open={open}
      onToggle={(event) => {
        const next = event.currentTarget.open;
        setOpen(next);
        onOpenChange?.(next);
      }}
    >
      <summary>Advanced</summary>
      {open ? <div className="build-tools-body">{children}</div> : null}
    </details>
  );
}
