/** Имя пилота для показа: «Имя Фамилия» из анкеты, иначе ник Roblox. */
export function driverName(p: { first_name?: string | null; last_name?: string | null; display_name?: string | null; username?: string | null } | null | undefined) {
  if (!p) return "";
  const full = [p.first_name, p.last_name].map((x) => x?.trim()).filter(Boolean).join(" ");
  return full || p.display_name || p.username || "";
}
