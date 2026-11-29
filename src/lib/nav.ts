export type NavIcon =
  | "today"
  | "training"
  | "calendar"
  | "goals"
  | "plans"
  | "log"
  | "health"
  | "coach"
  | "more";

export type NavItem = {
  href: string;
  label: string;
  icon: NavIcon;
  activePaths?: string[];
  excludePaths?: string[];
};

export type NavGroup = {
  items: NavItem[];
};

/** Training workspaces, with Calendar as the combined planned/completed surface. */
export const primaryNavGroups: NavGroup[] = [
  { items: [{ href: "/", label: "Today", icon: "today" }] },
  {
    items: [
      {
        href: "/calendar",
        label: "Calendar",
        icon: "calendar",
      },
      {
        href: "/workouts",
        label: "Logbook",
        icon: "training",
        excludePaths: ["/workouts/new"],
      },
      { href: "/goals", label: "Goals", icon: "goals" },
      { href: "/plans", label: "Plans", icon: "plans" },
    ],
  },
  {
    items: [
      {
        href: "/health",
        label: "Health",
        icon: "health",
        activePaths: [
          "/steps",
          "/sleep",
          "/heart-rate",
          "/nutrition",
          "/weigh-ins",
          "/metrics",
          "/injuries",
        ],
      },
      { href: "/coach", label: "Coach", icon: "coach" },
    ],
  },
  {
    items: [
      {
        href: "/more",
        label: "More",
        icon: "more",
        activePaths: ["/imports", "/background", "/history", "/settings"],
      },
    ],
  },
];

export const primaryNav: NavItem[] = primaryNavGroups.flatMap(
  (group) => group.items,
);

/** Bottom navigation keeps the global logging action within thumb reach. */
export const mobileNav: NavItem[] = [
  { href: "/", label: "Today", icon: "today" },
  {
    href: "/calendar",
    label: "Calendar",
    icon: "calendar",
  },
  { href: "/workouts/new", label: "Log", icon: "log" },
  {
    href: "/health",
    label: "Health",
    icon: "health",
    activePaths: [
      "/steps",
      "/sleep",
      "/heart-rate",
      "/nutrition",
      "/weigh-ins",
      "/metrics",
      "/injuries",
    ],
  },
  { href: "/coach", label: "Coach", icon: "coach" },
];
