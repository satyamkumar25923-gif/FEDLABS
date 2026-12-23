"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChartLineUp,
  Gear,
  PlugsConnected,
  TrendUp,
  type Icon,
} from "@phosphor-icons/react";

type NavItem = {
  label: string;
  href: string;
  icon: Icon;
  /** Pages that are planned but not built yet are shown, not hidden - it tells
   *  the user where the product is going without pretending it works. */
  soon?: boolean;
};

const NAV: NavItem[] = [
  { label: "Connections", href: "/dashboard/connections", icon: PlugsConnected },
  { label: "Trends", href: "/dashboard/trends", icon: TrendUp },
  { label: "Analytics", href: "/dashboard/analytics", icon: ChartLineUp },
  { label: "Settings", href: "/dashboard/settings", icon: Gear },
];

export function AppSidebar() {
  const pathname = usePathname();

  return (
    <nav aria-label="Dashboard" className="dash-card dash-card--flush p-2">
      <ul className="flex flex-col gap-1">
        {NAV.map((item) => {
          const active = pathname === item.href;
          const ItemIcon = item.icon;

          if (item.soon) {
            return (
              <li key={item.href}>
                <span
                  aria-disabled="true"
                  className="dash-nav-item dash-nav-item--disabled"
                >
                  <ItemIcon
                    weight="fill"
                    size={18}
                    className="dash-nav-icon shrink-0"
                  />
                  <span className="flex-1">{item.label}</span>
                  <span className="rounded-md border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white/40">
                    Soon
                  </span>
                </span>
              </li>
            );
          }

          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`dash-nav-item ${active ? "dash-nav-item--active" : ""}`}
              >
                <ItemIcon
                  weight="fill"
                  size={18}
                  className="dash-nav-icon shrink-0"
                />
                <span>{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
