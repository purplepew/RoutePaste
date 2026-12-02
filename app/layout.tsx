import type { Metadata } from 'next';
import { Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
});

export const metadata: Metadata = {
  title: 'RoutePaste',
  description:
    'Turn pasted LLM transit and commute responses containing coordinates into an interactive map with road-snapping, multi-leg timelines, and saved route history.',
  openGraph: {
    title: 'RoutePaste',
    description:
      'Turn pasted LLM transit and commute responses containing coordinates into an interactive map with road-snapping, multi-leg timelines, and saved route history.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'RoutePaste',
    description:
      'Turn pasted LLM transit and commute responses containing coordinates into an interactive map with road-snapping, multi-leg timelines, and saved route history.',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${plusJakarta.variable} ${jetbrainsMono.variable}`}>
      <body
        suppressHydrationWarning
        className="font-sans antialiased bg-slate-950 text-slate-100 selection:bg-sky-500/30 selection:text-sky-200 overflow-hidden"
      >
        {children}
      </body>
    </html>
  );
}
