import type { Metadata, Viewport } from 'next';
import { Inter, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';
import Navbar from '@/components/Navbar';
import ServiceWorkerRegister from '@/components/ServiceWorkerRegister';

const inter = Inter({
  subsets: ['latin', 'latin-ext'],
  display: 'swap',
  variable: '--font-body',
});

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin', 'latin-ext'],
  display: 'swap',
  variable: '--font-heading',
});

export const metadata: Metadata = {
  title: 'NewsLingo — Haberlerle A2/B1 İngilizce Geliştir',
  description:
    'Güncel İngilizce haberleri CEFR A2 ve B1 seviyesinde okuyun, doğal erkek İngilizce seslendirmeyle dinleyin, özet yazın ve konuşma pratiği yapın.',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'NewsLingo',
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
    <html lang="tr" className={`${inter.variable} ${plusJakartaSans.variable}`}>
      <body
        className={`${inter.className} min-h-screen text-slate-900`}
      >
        <ServiceWorkerRegister />
        <Navbar />
        <main className="mx-auto max-w-5xl px-4 pb-24 pt-6 sm:px-6 sm:pb-16 sm:pt-8">
          {children}
        </main>
      </body>
    </html>
  );
}
