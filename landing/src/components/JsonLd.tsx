export function JsonLd() {
  const organizationSchema = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'Agentic Commerce',
    url: 'https://agentic-commerce.com',
    logo: 'https://agentic-commerce.com/logo.png',
    sameAs: [
      'https://twitter.com/agenticcommerce',
      'https://linkedin.com/company/agentic-commerce',
      'https://github.com/agentic-commerce',
    ],
    contactPoint: {
      '@type': 'ContactPoint',
      telephone: '+1-555-123-4567',
      contactType: 'customer service',
      availableLanguage: ['English', 'French'],
    },
  }

  const softwareSchema = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'Agentic Commerce',
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web',
    offers: [
      {
        '@type': 'Offer',
        name: 'Free',
        price: '0',
        priceCurrency: 'USD',
      },
      {
        '@type': 'Offer',
        name: 'Starter',
        price: '9.99',
        priceCurrency: 'USD',
      },
      {
        '@type': 'Offer',
        name: 'Growth',
        price: '23.99',
        priceCurrency: 'USD',
      },
      {
        '@type': 'Offer',
        name: 'Enterprise',
        price: '99.99',
        priceCurrency: 'USD',
      },
    ],
    description:
      'Connect your Shopify store to AI agents like ChatGPT, Claude, and Gemini via MCP protocol. Make your products discoverable through AI-powered conversations.',
    featureList: [
      'MCP Protocol Integration',
      'Multi-AI Agent Support',
      'Real-time Product Sync',
      'Analytics Dashboard',
      'Security First',
    ],
  }

  const faqSchema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: [
      {
        '@type': 'Question',
        name: 'What is the MCP protocol?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'The Model Context Protocol (MCP) is an open standard created by Anthropic that lets AI assistants securely access external data. It\'s how ChatGPT, Claude, and others can query your product catalog in real-time.',
        },
      },
      {
        '@type': 'Question',
        name: 'How do AI agents actually find my products?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'When a user asks an AI assistant something like "find me a waterproof backpack under $100," the AI can query your MCP endpoint to search your catalog, check availability, and show relevant results.',
        },
      },
      {
        '@type': 'Question',
        name: 'What data do you expose?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'Only product data you choose to share: titles, descriptions, prices, inventory. Customer data, order history, and business metrics are never exposed. All connections are encrypted.',
        },
      },
      {
        '@type': 'Question',
        name: 'Do I need technical skills?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'No. Install the Shopify app, and your catalog is connected. We handle the MCP protocol integration.',
        },
      },
      {
        '@type': 'Question',
        name: 'Which AI assistants work with this?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'Any AI assistant that supports the MCP protocol. Today that includes ChatGPT, Claude, and Gemini. As more tools adopt MCP, your products become discoverable to them automatically.',
        },
      },
      {
        '@type': 'Question',
        name: 'Is this actually being used or just a concept?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'The product is live and functional — you can install it and test with real AI agents today. We\'re in early access and actively onboarding merchants.',
        },
      },
    ],
  }

  const breadcrumbSchema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: 'Home',
        item: 'https://agentic-commerce.com',
      },
    ],
  }

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(softwareSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
      />
    </>
  )
}
