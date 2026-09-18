import { initials } from "../board/order";

const MAX_VISIBLE = 3;

export type AvatarPerson = {
  userId: string;
  name: string;
};

/** ProofHub-style stacked initials with +N overflow. */
export function AssigneeAvatars({
  people,
  unassignedLabel,
  size = "sm",
}: {
  people: AvatarPerson[];
  unassignedLabel: string;
  size?: "sm" | "md";
}) {
  const dim = size === "md" ? "h-7 w-7 text-caption" : "h-6 w-6 text-caption";
  if (people.length === 0) {
    return (
      <span
        className={`inline-flex ${dim} items-center justify-center rounded-full bg-neutral-50 font-medium text-neutral-500`}
        title={unassignedLabel}
      >
        —
      </span>
    );
  }

  const visible = people.slice(0, MAX_VISIBLE);
  const overflow = people.length - visible.length;
  const title = people.map((p) => p.name).join(", ");

  return (
    <span className="inline-flex items-center" title={title}>
      {visible.map((person, index) => (
        <span
          key={person.userId}
          className={`inline-flex ${dim} items-center justify-center rounded-full border border-white bg-neutral-100 font-medium text-neutral-700 ${
            index > 0 ? "-ml-1.5" : ""
          }`}
          style={{ zIndex: visible.length - index }}
        >
          {initials(person.name)}
        </span>
      ))}
      {overflow > 0 ? (
        <span
          className={`inline-flex ${dim} -ml-1.5 items-center justify-center rounded-full border border-white bg-neutral-200 font-medium text-neutral-600`}
          style={{ zIndex: 0 }}
        >
          +{overflow}
        </span>
      ) : null}
    </span>
  );
}
