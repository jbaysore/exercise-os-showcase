/** Serializable equipment option — keep this free of server/DB imports for client forms. */
export type EquipmentOption = {
  id: number;
  name: string;
  category: string;
  retired: boolean;
};

function equipmentCategoryLabel(category: string) {
  switch (category) {
    case "bike":
      return "Bike";
    case "belt":
      return "Belt";
    case "gloves":
      return "Gloves";
    case "watch":
      return "Watch";
    case "band":
      return "Band";
    case "brace":
      return "Brace";
    default:
      return "Other";
  }
}

export function EquipmentPicker({
  equipment,
  selectedIds = [],
}: {
  equipment: EquipmentOption[];
  selectedIds?: number[];
}) {
  const available = equipment.filter(
    (e) => !e.retired || selectedIds.includes(e.id),
  );
  if (!available.length) return null;

  return (
    <div className="block text-sm">
      <span className="text-[var(--muted)]">Equipment used</span>
      <div className="mt-2 flex flex-wrap gap-2">
        {available.map((e) => (
          <label
            key={e.id}
            className="flex items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 text-xs"
          >
            <input
              type="checkbox"
              name="equipmentIds"
              value={e.id}
              defaultChecked={selectedIds.includes(e.id)}
            />
            {e.name}
            <span className="text-[var(--muted)]">
              · {equipmentCategoryLabel(e.category)}
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}
