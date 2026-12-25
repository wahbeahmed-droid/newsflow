import type { ReactNode } from "react";

export const metadata = { title: "NewsFlow" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          fontFamily: "system-ui, sans-serif",
          background: "#fafaf8",
          color: "#1a1a1a",
        }}
      >
        {children}
      </body>
    </html>
  );
}
