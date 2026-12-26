import { notFound } from "next/navigation";
import { ROLES, type Role } from "@/lib/play";
import { Stage } from "./stage";

export const dynamicParams = false;
export const generateStaticParams = () => Object.keys(ROLES).map((role) => ({ role }));

export default async function RolePage({ params }: { params: Promise<{ role: string }> }) {
  const { role } = await params;
  if (!(role in ROLES)) notFound();
  return <Stage key={role} role={role as Role} />;
}
