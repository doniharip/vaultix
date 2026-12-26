"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ROLES } from "@/lib/play";

export function RoleNav() {
  const path = usePathname();
  return (
    <nav aria-label="Demo roles">
      <ul className="nav-links">
        {Object.entries(ROLES).map(([id, { name }]) => (
          <li key={id}><Link href={`/demo/${id}`} aria-current={path === `/demo/${id}` ? "page" : undefined}>{name}</Link></li>
        ))}
      </ul>
    </nav>
  );
}
