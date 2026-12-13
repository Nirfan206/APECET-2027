export type ThemePref = "system" | "dark" | "light";
const KEY = "ecet-theme";
export const getTheme = (): ThemePref => (localStorage.getItem(KEY) as ThemePref) || "system";
export function applyTheme(pref: ThemePref) {
  const resolved = pref === "system" ? (window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark") : pref;
  document.documentElement.setAttribute("data-theme", resolved);
}
export function setTheme(pref: ThemePref) { localStorage.setItem(KEY, pref); applyTheme(pref); }
