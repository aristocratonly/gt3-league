/**
 * Окрашивает всю страницу в цвет команды: фон, панели, линии и акценты.
 * Работает через локальную подмену токенов темы, поэтому подхватывается всеми вложенными блоками.
 */
export function TeamTint({ color, children }: { color: string; children: React.ReactNode }) {
  const c = /^#[0-9a-f]{6}$/i.test(color) ? color : "#f0263b";
  const vars = {
    "--team": c,
    "--color-panel": `color-mix(in oklab, ${c} 7%, var(--panel-base))`,
    "--color-panel-2": `color-mix(in oklab, ${c} 10%, var(--panel-base))`,
    "--color-line": `color-mix(in oklab, ${c} 26%, var(--line-base))`,
    "--color-red-400": `color-mix(in oklab, ${c} 75%, var(--color-chalk))`,
    "--color-red-500": c,
    "--color-red-600": c,
  } as React.CSSProperties;
  return (
    <div className="relative flex flex-1 flex-col" style={vars}>
      <div aria-hidden className="pointer-events-none absolute inset-x-0 -top-24 h-[56rem] overflow-hidden">
        <div className="absolute inset-0" style={{ background: `radial-gradient(60% 55% at 85% 0%, ${c}38, transparent 70%), radial-gradient(45% 45% at 0% 35%, ${c}1c, transparent 70%)` }} />
        <div className="absolute inset-x-0 top-24 h-px" style={{ background: `linear-gradient(90deg, transparent, ${c}, transparent)` }} />
      </div>
      <div className="relative flex flex-1 flex-col">{children}</div>
    </div>
  );
}
