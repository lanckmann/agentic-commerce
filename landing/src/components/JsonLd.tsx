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
    aggregateRating: {
      '@type': 'AggregateRating',
      ratingValue: '4.8',
      reviewCount: '127',
    },
    description:
      'Connect your Shopify store to AI agents like ChatGPT, Claude, and Gemini via MCP protocol. Make your products discoverable through AI-powered conversations.',
    featureList: [
      'MCP Protocol Integration',
      'Multi-AI Agent Support',
      'Real-time Product Sync',
      'Analytics Dashboard',
      'Enterprise Security',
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
          text: 'The Model Context Protocol (MCP) is an open standard that allows AI agents to securely access external data and tools. It enables AI assistants like ChatGPT and Claude to interact with your product catalog in real-time.',
        },
      },
      {
        '@type': 'Question',
        name: 'How do AI agents find my products?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'When users ask AI assistants for product recommendations, the AI can query your MCP endpoint to search your catalog, compare products, check availability, and provide accurate information to potential customers.',
        },
      },
      {
        '@type': 'Question',
        name: 'Is my data secure?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'Absolutely. We only expose product data you choose to share. All connections are encrypted, and we are SOC2 compliant. AI agents cannot access customer data, order history, or any sensitive business information.',
        },
      },
      {
        '@type': 'Question',
        name: 'Do I need technical knowledge?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'No coding required. Simply install our Shopify app and your products are automatically connected. We handle all the technical complexity of the MCP protocol.',
        },
      },
      {
        '@type': 'Question',
        name: 'Which AI agents are supported?',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'Any AI assistant that supports the MCP protocol, including ChatGPT, Claude, Gemini, and many others. As more AI tools adopt MCP, your products automatically become discoverable to them.',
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
