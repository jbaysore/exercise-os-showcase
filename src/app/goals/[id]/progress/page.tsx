import { notFound, redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function GoalProgressRedirect({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: idRaw } = await params;
  const id = Number(idRaw);
  if (!Number.isFinite(id)) notFound();
  redirect(`/goals/${id}`);
}
