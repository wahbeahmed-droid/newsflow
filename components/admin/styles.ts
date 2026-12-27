import type { CSSProperties } from "react";

// Colours come from CSS variables defined in admin.module.css, so light and dark mode both work.

export const box: CSSProperties = {
  background: "var(--panel)",
  border: "1px solid var(--border)",
  borderRadius: 8,
  padding: 16,
  color: "var(--text)",
};

export const input: CSSProperties = {
  width: "100%",
  padding: 8,
  marginBottom: 8,
  boxSizing: "border-box",
  border: "1px solid var(--border-strong)",
  borderRadius: 6,
  font: "inherit",
  background: "var(--input-bg)",
  color: "var(--text)",
};

export const btn: CSSProperties = {
  padding: "8px 14px",
  border: "1px solid var(--btn-bg)",
  background: "var(--btn-bg)",
  color: "var(--btn-text)",
  borderRadius: 6,
  cursor: "pointer",
  font: "inherit",
};

export const btnLight: CSSProperties = {
  ...btn,
  background: "var(--panel)",
  color: "var(--text)",
  border: "1px solid var(--border-strong)",
};

export const btnSmall: CSSProperties = { ...btnLight, padding: "3px 9px", fontSize: 12 };
