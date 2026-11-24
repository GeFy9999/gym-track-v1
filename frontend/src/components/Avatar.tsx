import { useState } from "react";
import { API_URL } from "../lib/api";

export const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || "?";

// A user's round picture (avatarUrl from the API, "/users/:id/avatar?v=…"),
// or their initials on the app's orange when they have none.
export default function Avatar({
  name,
  avatarUrl,
  className = "w-11 h-11 text-sm",
}: {
  name: string;
  avatarUrl: string | null | undefined;
  // Size and text size, e.g. "w-24 h-24 text-3xl".
  className?: string;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const showImage = avatarUrl && failed !== avatarUrl;

  return (
    <div
      className={`rounded-full bg-[#c9552c] flex items-center justify-center font-black text-white overflow-hidden flex-shrink-0 ${className}`}
    >
      {showImage ? (
        <img
          src={`${API_URL}${avatarUrl}`}
          alt=""
          className="w-full h-full object-cover"
          onError={() => setFailed(avatarUrl)}
        />
      ) : (
        initialsOf(name)
      )}
    </div>
  );
}
