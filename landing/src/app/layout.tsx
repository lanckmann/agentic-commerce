import type { Metadata } from 'next'
import { Inter } from 'next/font/google'
import './globals.css'
import { LanguageProvider } from '@/lib/LanguageContext'
import PostHogProvider from '@/components/PostHogProvider'
import { Suspense } from 'react'

const inter = Inter({ subsets: ['latin'], display: 'swap' })

export const metadata: Metadata = {
  metadataBase: new URL('https://agentic-commerce.com'),
  title: 'Agentic Commerce | Connect Your Shopify Store to AI Agents',
  description: 'Make your Shopify products discoverable by ChatGPT, Claude, Gemini and other AI agents via MCP protocol. Connect your catalog in minutes.',
  keywords: ['Shopify app', 'AI commerce', 'MCP protocol', 'ChatGPT shopping', 'Claude shopping', 'AI agents', 'ecommerce AI', 'product discovery'],
  authors: [{ name: 'Agentic Commerce' }],
  creator: 'Agentic Commerce',
  publisher: 'Agentic Commerce',
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  openGraph: {
    type: 'website',
    locale: 'en_US',
    alternateLocale: 'fr_FR',
    url: 'https://agentic-commerce.com',
    siteName: 'Agentic Commerce',
    title: 'Agentic Commerce | Your Products, Discoverable by AI Agents',
    description: 'Connect your Shopify catalog to ChatGPT, Claude, Gemini and other AI agents via MCP. When users ask for recommendations, your store is in the conversation.',
    images: [
      {
        url: '/og-image.png',
        width: 1200,
        height: 630,
        alt: 'Agentic Commerce - AI-Powered Product Discovery',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Agentic Commerce | AI-Powered Product Discovery',
    description: 'Make your Shopify products discoverable by AI agents via MCP protocol.',
    images: ['/og-image.png'],
    creator: '@agenticcommerce',
  },
  verification: {
    google: 'google-site-verification-code',
  },
  alternates: {
    canonical: 'https://agentic-commerce.com',
    languages: {
      'en-US': 'https://agentic-commerce.com',
      'fr-FR': 'https://agentic-commerce.com/fr',
    },
  },
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" className="scroll-smooth">
      <head>
        <link rel="icon" href="/favicon.ico" sizes="any" />
        <link rel="icon" href="/icon.svg" type="image/svg+xml" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <link rel="manifest" href="/manifest.json" />
        <meta name="theme-color" content="#0ea5e9" />
      </head>
      <body className={inter.className}>
        <LanguageProvider>
          <Suspense fallback={null}>
            <PostHogProvider>
              {children}
            </PostHogProvider>
          </Suspense>
        </LanguageProvider>
      </body>
    </html>
  )
}
