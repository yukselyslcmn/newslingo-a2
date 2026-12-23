import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import Navbar from '@/components/Navbar';

const inter = Inter({
  subsets: ['latin', 'latin-ext'],
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'NewsLingo A2 — Haberlerle İngilizce Geliştir',
  description:
    'Güncel İngilizce haberleri CEFR A2 seviyesinde okuyun, sesli dinleyin, bilmediğiniz kelimelere dokunarak çevirin ve Kelime Defterinize kaydedin.',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'NewsLingo A2',
  },
  icons: {
    icon: '/icons/icon-192.svg',
    apple: '/icons/icon-192.svg',
  },
};

export const viewport: Viewport = {
  themeColor: '#2563eb',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="tr">
      <body className={`${inter.className} min-h-screen bg-slate-50 text-slate-900`}>
        <Navbar />
        <main className="mx-auto max-w-4xl px-4 pb-24 pt-5 sm:px-6 sm:pb-14 sm:pt-7">
          {children}
        </main>
      </body>
    </html>
  );
}
