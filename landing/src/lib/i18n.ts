export type Locale = 'en' | 'fr'

export const translations = {
  en: {
    nav: {
      features: 'Features',
      howItWorks: 'How It Works',
      pricing: 'Pricing',
      faq: 'FAQ',
      install: 'Install on Shopify',
    },
    hero: {
      badge: 'MCP Protocol Compatible',
      title: 'Your Products,',
      titleHighlight: 'Discoverable by AI Agents',
      subtitle: 'Connect your Shopify store to ChatGPT, Claude, Gemini and other AI agents. Let millions of AI users discover, compare and buy your products through natural conversations.',
      cta: 'Install on Shopify',
      ctaSecondary: 'Watch Demo',
      trustedBy: 'Trusted by 500+ Shopify merchants',
    },
    howItWorks: {
      title: 'How It Works',
      subtitle: 'Get started in minutes with our simple 3-step process',
      step1: {
        title: 'Install the App',
        description: 'One-click installation from the Shopify App Store. No coding required.',
      },
      step2: {
        title: 'Connect MCP Protocol',
        description: 'Your products are automatically exposed via the Model Context Protocol.',
      },
      step3: {
        title: 'Get Discovered',
        description: 'AI agents can now search, compare and recommend your products to users.',
      },
    },
    benefits: {
      title: 'Why Agentic Commerce?',
      subtitle: 'Stay ahead of the AI-driven commerce revolution',
      items: [
        {
          title: 'New Sales Channel',
          description: 'Tap into the growing market of AI-assisted shopping. Reach customers where they already ask for recommendations.',
        },
        {
          title: 'Zero Extra Work',
          description: 'Your existing product catalog is automatically synced. AI agents see real-time inventory and pricing.',
        },
        {
          title: 'Rich Product Context',
          description: 'AI agents understand your products deeply - features, comparisons, use cases - not just basic listings.',
        },
        {
          title: 'Analytics & Insights',
          description: 'Understand how AI agents interact with your products. Optimize for AI discoverability.',
        },
        {
          title: 'Multi-Agent Support',
          description: 'Compatible with ChatGPT, Claude, Gemini, and any MCP-enabled AI assistant.',
        },
        {
          title: 'Enterprise Ready',
          description: 'SOC2 compliant, GDPR ready. Built for scale with 99.9% uptime SLA.',
        },
      ],
    },
    pricing: {
      title: 'Simple, Transparent Pricing',
      subtitle: 'Start free. Scale as you grow.',
      monthly: 'monthly',
      popular: 'Most Popular',
      cta: 'Get Started',
      ctaEnterprise: 'Contact Sales',
      plans: [
        {
          name: 'Free',
          price: '$0',
          description: 'Perfect for testing',
          features: [
            'Up to 50 products',
            'Basic MCP endpoint',
            '1,000 AI queries/month',
            'Community support',
          ],
        },
        {
          name: 'Starter',
          price: '$29',
          description: 'For small stores',
          features: [
            'Up to 500 products',
            'Full MCP protocol',
            '10,000 AI queries/month',
            'Email support',
            'Basic analytics',
          ],
        },
        {
          name: 'Growth',
          price: '$99',
          description: 'For growing businesses',
          features: [
            'Up to 5,000 products',
            'Full MCP + extensions',
            '100,000 AI queries/month',
            'Priority support',
            'Advanced analytics',
            'Custom AI prompts',
          ],
        },
        {
          name: 'Enterprise',
          price: 'Custom',
          description: 'For large operations',
          features: [
            'Unlimited products',
            'Custom MCP extensions',
            'Unlimited AI queries',
            'Dedicated support',
            'White-label options',
            'SLA guarantee',
            'Custom integrations',
          ],
        },
      ],
    },
    faq: {
      title: 'Frequently Asked Questions',
      subtitle: 'Everything you need to know about Agentic Commerce',
      items: [
        {
          question: 'What is the MCP protocol?',
          answer: 'The Model Context Protocol (MCP) is an open standard that allows AI agents to securely access external data and tools. It enables AI assistants like ChatGPT and Claude to interact with your product catalog in real-time.',
        },
        {
          question: 'How do AI agents find my products?',
          answer: 'When users ask AI assistants for product recommendations, the AI can query your MCP endpoint to search your catalog, compare products, check availability, and provide accurate information to potential customers.',
        },
        {
          question: 'Is my data secure?',
          answer: 'Absolutely. We only expose product data you choose to share. All connections are encrypted, and we are SOC2 compliant. AI agents cannot access customer data, order history, or any sensitive business information.',
        },
        {
          question: 'Do I need technical knowledge?',
          answer: 'No coding required. Simply install our Shopify app and your products are automatically connected. We handle all the technical complexity of the MCP protocol.',
        },
        {
          question: 'Which AI agents are supported?',
          answer: 'Any AI assistant that supports the MCP protocol, including ChatGPT, Claude, Gemini, and many others. As more AI tools adopt MCP, your products automatically become discoverable to them.',
        },
        {
          question: 'Can I control which products are visible?',
          answer: 'Yes, you have full control. You can choose to expose your entire catalog or select specific collections. You can also set up rules for pricing visibility, inventory thresholds, and more.',
        },
      ],
    },
    cta: {
      title: 'Ready to Join the AI Commerce Revolution?',
      subtitle: 'Start free today. No credit card required.',
      button: 'Install on Shopify Now',
      note: 'Free plan available • 5-minute setup • Cancel anytime',
    },
    footer: {
      description: 'Connect your Shopify store to the AI-powered future of commerce.',
      product: 'Product',
      company: 'Company',
      legal: 'Legal',
      links: {
        features: 'Features',
        pricing: 'Pricing',
        docs: 'Documentation',
        api: 'API Reference',
        about: 'About Us',
        blog: 'Blog',
        careers: 'Careers',
        contact: 'Contact',
        privacy: 'Privacy Policy',
        terms: 'Terms of Service',
        gdpr: 'GDPR',
      },
      copyright: '© 2024 Agentic Commerce. All rights reserved.',
    },
    languageSwitch: 'Français',
  },
  fr: {
    nav: {
      features: 'Fonctionnalités',
      howItWorks: 'Comment ça marche',
      pricing: 'Tarifs',
      faq: 'FAQ',
      install: 'Installer sur Shopify',
    },
    hero: {
      badge: 'Compatible Protocole MCP',
      title: 'Vos Produits,',
      titleHighlight: 'Découvrables par les Agents IA',
      subtitle: 'Connectez votre boutique Shopify à ChatGPT, Claude, Gemini et autres agents IA. Laissez des millions d\'utilisateurs IA découvrir, comparer et acheter vos produits via des conversations naturelles.',
      cta: 'Installer sur Shopify',
      ctaSecondary: 'Voir la Démo',
      trustedBy: 'Utilisé par plus de 500 marchands Shopify',
    },
    howItWorks: {
      title: 'Comment Ça Marche',
      subtitle: 'Démarrez en quelques minutes avec notre processus simple en 3 étapes',
      step1: {
        title: 'Installez l\'App',
        description: 'Installation en un clic depuis le Shopify App Store. Aucun code requis.',
      },
      step2: {
        title: 'Connectez le Protocole MCP',
        description: 'Vos produits sont automatiquement exposés via le Model Context Protocol.',
      },
      step3: {
        title: 'Soyez Découvert',
        description: 'Les agents IA peuvent maintenant chercher, comparer et recommander vos produits.',
      },
    },
    benefits: {
      title: 'Pourquoi Agentic Commerce ?',
      subtitle: 'Prenez de l\'avance sur la révolution du commerce IA',
      items: [
        {
          title: 'Nouveau Canal de Vente',
          description: 'Accédez au marché croissant du shopping assisté par IA. Atteignez les clients là où ils demandent des recommandations.',
        },
        {
          title: 'Zéro Travail Supplémentaire',
          description: 'Votre catalogue produits existant est synchronisé automatiquement. Les agents IA voient l\'inventaire et les prix en temps réel.',
        },
        {
          title: 'Contexte Produit Riche',
          description: 'Les agents IA comprennent vos produits en profondeur - caractéristiques, comparaisons, cas d\'usage.',
        },
        {
          title: 'Analytics & Insights',
          description: 'Comprenez comment les agents IA interagissent avec vos produits. Optimisez pour la découvrabilité IA.',
        },
        {
          title: 'Support Multi-Agents',
          description: 'Compatible avec ChatGPT, Claude, Gemini, et tout assistant IA compatible MCP.',
        },
        {
          title: 'Prêt pour l\'Entreprise',
          description: 'Conforme SOC2, prêt RGPD. Conçu pour l\'échelle avec un SLA de 99.9% de disponibilité.',
        },
      ],
    },
    pricing: {
      title: 'Tarification Simple et Transparente',
      subtitle: 'Commencez gratuitement. Évoluez selon votre croissance.',
      monthly: 'par mois',
      popular: 'Le Plus Populaire',
      cta: 'Commencer',
      ctaEnterprise: 'Contacter les Ventes',
      plans: [
        {
          name: 'Gratuit',
          price: '0 $',
          description: 'Parfait pour tester',
          features: [
            'Jusqu\'à 50 produits',
            'Endpoint MCP basique',
            '1 000 requêtes IA/mois',
            'Support communautaire',
          ],
        },
        {
          name: 'Starter',
          price: '29 $',
          description: 'Pour les petites boutiques',
          features: [
            'Jusqu\'à 500 produits',
            'Protocole MCP complet',
            '10 000 requêtes IA/mois',
            'Support email',
            'Analytics basiques',
          ],
        },
        {
          name: 'Growth',
          price: '99 $',
          description: 'Pour les entreprises en croissance',
          features: [
            'Jusqu\'à 5 000 produits',
            'MCP complet + extensions',
            '100 000 requêtes IA/mois',
            'Support prioritaire',
            'Analytics avancés',
            'Prompts IA personnalisés',
          ],
        },
        {
          name: 'Enterprise',
          price: 'Sur mesure',
          description: 'Pour les grandes opérations',
          features: [
            'Produits illimités',
            'Extensions MCP custom',
            'Requêtes IA illimitées',
            'Support dédié',
            'Options marque blanche',
            'Garantie SLA',
            'Intégrations custom',
          ],
        },
      ],
    },
    faq: {
      title: 'Questions Fréquentes',
      subtitle: 'Tout ce que vous devez savoir sur Agentic Commerce',
      items: [
        {
          question: 'Qu\'est-ce que le protocole MCP ?',
          answer: 'Le Model Context Protocol (MCP) est un standard ouvert qui permet aux agents IA d\'accéder de manière sécurisée aux données et outils externes. Il permet aux assistants IA comme ChatGPT et Claude d\'interagir avec votre catalogue produits en temps réel.',
        },
        {
          question: 'Comment les agents IA trouvent-ils mes produits ?',
          answer: 'Quand les utilisateurs demandent des recommandations produits aux assistants IA, l\'IA peut interroger votre endpoint MCP pour chercher dans votre catalogue, comparer les produits, vérifier la disponibilité et fournir des informations précises aux clients potentiels.',
        },
        {
          question: 'Mes données sont-elles sécurisées ?',
          answer: 'Absolument. Nous n\'exposons que les données produits que vous choisissez de partager. Toutes les connexions sont chiffrées et nous sommes conformes SOC2. Les agents IA ne peuvent pas accéder aux données clients, à l\'historique des commandes ou à toute information commerciale sensible.',
        },
        {
          question: 'Ai-je besoin de connaissances techniques ?',
          answer: 'Aucun code requis. Installez simplement notre app Shopify et vos produits sont automatiquement connectés. Nous gérons toute la complexité technique du protocole MCP.',
        },
        {
          question: 'Quels agents IA sont supportés ?',
          answer: 'Tout assistant IA supportant le protocole MCP, incluant ChatGPT, Claude, Gemini et bien d\'autres. À mesure que plus d\'outils IA adoptent MCP, vos produits deviennent automatiquement découvrables par eux.',
        },
        {
          question: 'Puis-je contrôler quels produits sont visibles ?',
          answer: 'Oui, vous avez le contrôle total. Vous pouvez choisir d\'exposer tout votre catalogue ou sélectionner des collections spécifiques. Vous pouvez aussi définir des règles pour la visibilité des prix, les seuils d\'inventaire, et plus.',
        },
      ],
    },
    cta: {
      title: 'Prêt à Rejoindre la Révolution du Commerce IA ?',
      subtitle: 'Commencez gratuitement aujourd\'hui. Aucune carte de crédit requise.',
      button: 'Installer sur Shopify Maintenant',
      note: 'Plan gratuit disponible • Configuration en 5 minutes • Annulez à tout moment',
    },
    footer: {
      description: 'Connectez votre boutique Shopify au futur du commerce propulsé par l\'IA.',
      product: 'Produit',
      company: 'Entreprise',
      legal: 'Légal',
      links: {
        features: 'Fonctionnalités',
        pricing: 'Tarifs',
        docs: 'Documentation',
        api: 'Référence API',
        about: 'À Propos',
        blog: 'Blog',
        careers: 'Carrières',
        contact: 'Contact',
        privacy: 'Politique de Confidentialité',
        terms: 'Conditions d\'Utilisation',
        gdpr: 'RGPD',
      },
      copyright: '© 2024 Agentic Commerce. Tous droits réservés.',
    },
    languageSwitch: 'English',
  },
} as const

export type Translations = (typeof translations)[Locale]
