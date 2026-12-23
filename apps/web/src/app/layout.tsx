import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'RouteSphere — Fleet, Shipment, Dispatch & Real-Time Tracking',
  description: 'Enterprise logistics control center for shipments, fleet dispatch, route optimization, and AI-assisted operations.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 antialiased">
        {children}
      </body>
    </html>
  );
}
