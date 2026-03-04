import "./globals.css";

export const metadata = {
  title: "Jupiter Litterbox Tracker",
  description: "Live tracker for JUP token accumulation in the Jupiter Litterbox Trust.",
  openGraph: {
    title: "Jupiter Litterbox Tracker",
    description: "Watch JUP accumulate in the Litterbox Trust in real-time.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Jupiter Litterbox Tracker",
    description: "Watch JUP accumulate in the Litterbox Trust in real-time.",
  },
  icons: { icon: "/favicon.svg" },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className="h-full">
      <body className="h-full">{children}</body>
    </html>
  );
}
