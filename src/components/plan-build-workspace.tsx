"use client";

import {
  createContext,
  useContext,
  useState,
  type ReactNode,
} from "react";
import { AdvancedBuildTools } from "@/components/advanced-build-tools";

const SelectingContext = createContext<{
  selecting: boolean;
  toggle: () => void;
} | null>(null);

/** Week editor plus Advanced. Select reveals bulk checkboxes and the bulk bar. */
export function PlanBuildWorkspace({
  children,
  advanced,
}: {
  children: ReactNode;
  advanced: ReactNode;
}) {
  const [selecting, setSelecting] = useState(false);

  return (
    <SelectingContext.Provider
      value={{ selecting, toggle: () => setSelecting((on) => !on) }}
    >
      <div
        className="plan-build-workspace space-y-8"
        data-selecting={selecting ? "true" : undefined}
      >
        {children}
        <AdvancedBuildTools>{advanced}</AdvancedBuildTools>
      </div>
    </SelectingContext.Provider>
  );
}

/** Select toggle for the week header; the bulk bar shows while it is on. */
export function PlanSelectToggle({ bulkToolbar }: { bulkToolbar: ReactNode }) {
  const context = useContext(SelectingContext);
  if (!context) return null;
  return (
    <div className="flex flex-wrap items-end gap-3">
      {context.selecting ? bulkToolbar : null}
      <button
        type="button"
        aria-pressed={context.selecting}
        onClick={context.toggle}
        className="btn btn-ghost btn-sm"
      >
        {context.selecting ? "Done selecting" : "Select"}
      </button>
    </div>
  );
}
