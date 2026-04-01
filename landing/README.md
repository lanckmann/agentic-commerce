# Agentic Commerce Landing Page

A modern, high-performance marketing landing page for Agentic Commerce - a Shopify app that connects stores to AI agents via MCP protocol.

## Features

- **Next.js 14** with App Router
- **Tailwind CSS** for styling
- **Responsive Design** - Mobile-first approach
- **Vercel Ready** - One-click deployment

## Quick Start

### Prerequisites

- Node.js 18+
- npm or yarn

### Installation

```bash
cd landing
npm install
```

### Development

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) to see the result.

### Build

```bash
npm run build
```

## Environment Variables

Create a `.env.local` file based on `.env.example`:

```env
# App URL
NEXT_PUBLIC_APP_URL=https://agentic-commerce.com

# PostHog Analytics
NEXT_PUBLIC_POSTHOG_KEY=phc_your_project_api_key
NEXT_PUBLIC_POSTHOG_HOST=https://app.posthog.com

# Resend Email Service
RESEND_API_KEY=re_your_api_key
RESEND_AUDIENCE_ID=your_audience_id
FROM_EMAIL=Agentic Commerce <hello@agentic-commerce.com>

# Analytics (optional)
NEXT_PUBLIC_GA_ID=G-XXXXXXXXXX

# Site URL for SEO
NEXT_PUBLIC_SITE_URL=https://agentic-commerce.com
```

## Project Structure

```
landing/
├── public/
│   ├── manifest.json
│   └── robots.txt
├── src/
│   ├── app/
│   │   ├── globals.css
│   │   ├── layout.tsx
│   │   └── page.tsx
│   ├── components/
│   │   ├── Benefits.tsx
│   │   ├── CTA.tsx
│   │   ├── FAQ.tsx
│   │   ├── Footer.tsx
│   │   ├── Hero.tsx
│   │   ├── HowItWorks.tsx
│   │   ├── JsonLd.tsx
│   │   ├── Navbar.tsx
│   │   └── Pricing.tsx
│   └── lib/
│       ├── i18n.ts
│       └── LanguageContext.tsx
├── next.config.js
├── package.json
├── tailwind.config.ts
├── tsconfig.json
└── vercel.json
```

## Performance Optimizations

- **Font Optimization** - Next.js font loading with Inter
- **Image Optimization** - AVIF/WebP formats
- **CSS Optimization** - Tailwind purging unused styles
- **Smooth Scrolling** - CSS-based, no JS overhead
- **Animations** - CSS animations with `will-change`
- **Lazy Loading** - Components load as needed

## SEO Features

- Complete meta tags
- OpenGraph for social sharing
- Twitter Card support
- Schema.org structured data:
  - Organization
  - SoftwareApplication
  - FAQPage
  - BreadcrumbList
- Sitemap support
- robots.txt configuration

## Customization

### Colors

Edit `tailwind.config.ts` to modify the color palette:

```ts
colors: {
  primary: { ... },
  accent: { ... },
}
```

### Translations

Edit `src/lib/i18n.ts` to modify or add translations.

### Content

All content is centralized in `src/lib/i18n.ts` for easy editing.

## License

Copyright © 2024 Agentic Commerce. All rights reserved.
