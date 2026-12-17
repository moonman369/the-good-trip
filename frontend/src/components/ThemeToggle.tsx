import { setTheme, useTheme } from "../lib/app-state";

export function ThemeToggle() {
  const theme = useTheme();
  return (
    <button
      id="theme"
      type="button"
      aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
      onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
    >
      {theme === "dark" ? "☀ Light" : "☾ Dark"}
    </button>
  );
}
