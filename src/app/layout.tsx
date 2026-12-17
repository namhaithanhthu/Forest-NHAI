import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "leaflet/dist/leaflet.css";
import "./globals.css";
import { config } from "@/lib/config";

export const metadata: Metadata = {
  title: { default: "Food Nearby", template: "%s · Food Nearby" },
  description: `Decide what to eat and find nearby places to eat it in ${config.launchArea.name}.`,
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#7e22ce" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi">
      <body>
        <header className="site-header">
          <div className="container">
            <Link href="/" className="logo" aria-label="Food Nearby home">
              🍜 Food<span>Nearby</span>
            </Link>
            <nav className="nav" aria-label="Main">
              <Link href="/">Trợ lý</Link>
              <Link href="/foods">Món ăn</Link>
              <Link href="/restaurants">Gần đây</Link>
              <Link href="/specialties">Đặc sản</Link>
              <Link href="/random">Chọn ngẫu nhiên</Link>
            </nav>
          </div>
        </header>
        <main className="main">
          <div className="container">{children}</div>
        </main>
        <footer className="site-footer">
          <div className="container spread">
            <span>
              Food Nearby MVP · Coverage: {config.launchArea.name}
            </span>
            <span>
              Place data ©{" "}
              <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
                OpenStreetMap contributors
              </a>{" "}
              (ODbL)
            </span>
          </div>
        </footer>
      </body>
    </html>
  );
}
