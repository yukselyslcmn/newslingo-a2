import type { Metadata, Viewport } from 'next';
import {
  JetBrains_Mono,
  Newsreader,
  Plus_Jakarta_Sans,
} from 'next/font/google';
import './globals.css';
import Navbar from '@/components/Navbar';
import ServiceWorkerRegister from '@/components/ServiceWorkerRegister';

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin', 'latin-ext'],
  display: 'swap',
  variable: '--font-body',
});

const newsreader = Newsreader({
  subsets: ['latin', 'latin-ext'],
  display: 'swap',
  variable: '--font-serif',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin', 'latin-ext'],
  display: 'swap',
  variable: '--font-mono',
});

export const metadata: Metadata = {
  title: 'NewsLingo — Haberlerle A1–C2 İngilizce Geliştir',
  description:
    'Dünyanın en iyi 10 İngilizce haber kaynağından güncel haberleri CEFR A1, A2, B1, B2, C1 ve C2 seviyelerinde okuyun, sesli dinleyin, quiz çözün, özet yazın ve AI telaffuz koçu ile konuşma pratiği yapın.',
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
  themeColor: '#0F1D36',
  width: 'device-width',
  initialScale: 1,
};

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('newslingo_theme');if(t==='dark'||(!t&&window.matchMedia('(prefers-color-scheme: dark)').matches)){document.documentElement.classList.add('dark');}else{document.documentElement.classList.remove('dark');}}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="tr"
      suppressHydrationWarning
      className={`${plusJakartaSans.variable} ${newsreader.variable} ${jetbrainsMono.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className={`${plusJakartaSans.className} min-h-screen`}>
        <ServiceWorkerRegister />
        <Navbar />
        <main className="mx-auto max-w-6xl px-4 pb-28 pt-5 sm:px-6 md:pb-16 md:pt-6">
          {children}
        </main>
      </body>
    </html>
  );
}
