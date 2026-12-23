import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'What does the chain show about a Bitcoin address? | BTCFi',
  description: 'Paste a Bitcoin address and see what 8 plain rules find in its last transactions. Free, no signup. No score and no verdict.',
  openGraph: {
    title: 'What does the chain show about a Bitcoin address? | BTCFi',
    description: 'Paste a Bitcoin address and see what 8 plain rules find in its last transactions. Free, no signup. No score and no verdict.',
    type: 'website',
    url: 'https://btcfi.aiindigo.com/safe',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'What does the chain show about a Bitcoin address? | BTCFi',
    description: 'Paste a Bitcoin address and see what 8 plain rules find in its last transactions. Free, no signup. No score and no verdict.',
  },
};

export default function SafeLayout({ children }: { children: React.ReactNode }) {
  return children;
}
