import type { Metadata, Viewport } from "next";
import "@fontsource/young-serif";
import "@fontsource-variable/hanken-grotesk";
import "@fontsource-variable/noto-sans-telugu";
import "./globals.css";
import Header from "@/components/Header";

const site = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
export const metadata: Metadata = {
  metadataBase: new URL(site),
  title: { default: "Thovva: Sircilla, street by street", template: "%s | Thovva" },
  description: "Offices, hospitals, tiffin centres, shops, colleges, auto stands and every nagar of Sircilla, with open-now hours and directions.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

const themeScript = `try{var t=localStorage.getItem("thovva-theme");if(t)document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeScript }} /></head>
      <body>
        <Header />
        <main className="page">{children}</main>
        <footer className="site-footer">
          <div className="inner">
            <span>Thovva (<span className="te" lang="te">తొవ్వ</span>) is a community guide to Sircilla. Hours and details are updated by residents — call ahead for urgent visits.</span>
            <span>Map data: OpenStreetMap contributors &amp; Overture Maps (when imported).</span>
          </div>
        </footer>
      </body>
    </html>
  );
}
