import type { Metadata, Viewport } from 'next';
import { inter } from './fonts/inter';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Astra Travel Workbench', template: '%s · Astra Travel' },
  description: 'Operations workbench for the Astra Travel policy management platform.',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f5f7fa' },
    { media: '(prefers-color-scheme: dark)', color: '#0a1120' },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-US" className={inter.variable}>
      <body className="min-h-dvh font-sans">{children}</body>
    </html>
  );
}
