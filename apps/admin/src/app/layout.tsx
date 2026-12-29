import type { Metadata } from 'next';
import '@fontsource-variable/inter';
import './globals.css';
import { AuthProvider } from '@/lib/auth';

export const metadata: Metadata = {
  title: { default: 'Apna Vahaan Admin', template: '%s · Apna Vahaan Admin' },
  description: 'Operations console for the Apna Vahaan truck logistics marketplace',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className="h-full antialiased">
      <body className="min-h-full">
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
