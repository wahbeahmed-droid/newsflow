import type { CSSProperties } from "react";

export const box: CSSProperties = {
  background: "#fff",
  border: "1px solid #ddd",
  borderRadius: 8,
  padding: 16,
};

export const input: CSSProperties = {
  width: "100%",
  padding: 8,
  marginBottom: 8,
  boxSizing: "border-box",
  border: "1px solid #ccc",
  borderRadius: 6,
  font: "inherit",
};

export const btn: CSSProperties = {
  padding: "8px 14px",
  border: "1px solid #333",
  background: "#1a1a1a",
  color: "#fff",
  borderRadius: 6,
  cursor: "pointer",
};

export const btnLight: CSSProperties = { ...btn, background: "#fff", color: "#1a1a1a" };

export const btnSmall: CSSProperties = { ...btnLight, padding: "3px 9px", fontSize: 12 };
