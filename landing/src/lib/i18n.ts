export type Locale = 'en' | 'fr'

export const translations = {
  en: {
    nav: {
      features: 'Features',
      howItWorks: 'How It Works',
      pricing: 'Pricing',
      faq: 'FAQ',
      install: 'Get Early Access',
    },
    hero: {
      badge: 'MCP Protocol Compatible',
      title: 'Your Products,',
      titleHighlight: 'Discoverable by AI Agents',
      subtitle: 'Connect your Shopify catalog to ChatGPT, Claude, Gemini and other AI assistants via the MCP protocol. When users ask for product recommendations, your store is in the conversation.',
      cta: 'Join the Waitlist',
      ctaSecondary: 'See How It Works',
    },
    howItWorks: {
      title: 'How It Works',
      subtitle: 'Three steps to make your catalog AI-accessible',
      step1: {
        title: 'Install the App',
        description: 'Install from the Shopify App Store. No coding required.',
      },
      step2: {
        title: 'Your Catalog Goes Live on MCP',
        description: 'Your products, prices, and inventory are automatically exposed via the Model Context Protocol.',
      },
      step3: {
        title: 'AI Agents Can Find You',
        description: 'When users ask AI assistants for product recommendations, your catalog is searchable.',
      },
    },
    benefits: {
      title: 'Why Connect Your Store?',
      subtitle: 'AI-assisted shopping is growing fast. Here\'s what early access gets you.',
      items: [
        {
          title: 'A New Discovery Channel',
          description: 'Your products appear when people ask AI assistants for recommendations — a channel most stores aren\'t on yet.',
        },
        {
          title: 'Zero Extra Work',
          description: 'Your existing Shopify catalog syncs automatically. No duplicate data entry.',
        },
        {
          title: 'Rich Product Context',
          description: 'AI agents see more than a title and price — features, use cases, and comparisons are structured for better matches.',
        },
        {
          title: 'Analytics on AI Interactions',
          description: 'See which products AI agents query most, and how users interact with your catalog.',
        },
        {
          title: 'Multi-Agent Compatible',
          description: 'Works with any MCP-compatible AI assistant: ChatGPT, Claude, Gemini, and others as they adopt the protocol.',
        },
        {
          title: 'Built with Security in Mind',
          description: 'All connections encrypted. You control which products and data are exposed. GDPR-aware by design.',
        },
      ],
    },
    pricing: {
      title: 'Simple Pricing',
      subtitle: 'Start free. Upgrade when you need more.',
      monthly: 'monthly',
      popular: 'Most Popular',
      cta: 'Get Started',
      ctaEnterprise: 'Talk to Us',
      plans: [
        {
          name: 'Free',
          price: '$0',
          description: 'Try it with your catalog',
          features: [
            'Up to 25 products',
            'Basic MCP endpoint',
            '10 AI orders/month',
            'Community support',
          ],
        },
        {
          name: 'Starter',
          price: '$9.99',
          description: 'For growing stores',
          features: [
            'Up to 200 products',
            'Full MCP protocol',
            '100 AI orders/month',
            'Email support',
          ],
        },
        {
          name: 'Growth',
          price: '$23.99',
          description: 'For larger catalogs',
          features: [
            'Up to 1,000 products',
            'MCP + A2A messaging',
            '500 AI orders/month',
            'Advanced analytics',
            'Custom AI prompts',
          ],
        },
        {
          name: 'Enterprise',
          price: '$99.99',
          description: 'For high-volume stores',
          features: [
            'Up to 10,000 products',
            'Unlimited AI orders',
            'Priority support',
            'SLA available',
            'Custom integrations',
          ],
        },
      ],
    },
    faq: {
      title: 'Questions & Answers',
      subtitle: 'What you should know before installing',
      items: [
        {
          question: 'What is the MCP protocol?',
          answer: 'The Model Context Protocol (MCP) is an open standard created by Anthropic that lets AI assistants securely access external data. It\'s how ChatGPT, Claude, and others can query your product catalog in real-time.',
        },
        {
          question: 'How do AI agents actually find my products?',
          answer: 'When a user asks an AI assistant something like "find me a waterproof backpack under $100," the AI can query your MCP endpoint to search your catalog, check availability, and show relevant results.',
        },
        {
          question: 'What data do you expose?',
          answer: 'Only product data you choose to share: titles, descriptions, prices, inventory. Customer data, order history, and business metrics are never exposed. All connections are encrypted.',
        },
        {
          question: 'Do I need technical skills?',
          answer: 'No. Install the Shopify app, and your catalog is connected. We handle the MCP protocol integration.',
        },
        {
          question: 'Which AI assistants work with this?',
          answer: 'Any AI assistant that supports the MCP protocol. Today that includes ChatGPT, Claude, and Gemini. As more tools adopt MCP, your products become discoverable to them automatically.',
        },
        {
          question: 'Is this actually being used or just a concept?',
          answer: 'The product is live and functional — you can install it and test with real AI agents today. We\'re in early access and actively onboarding merchants.',
        },
      ],
    },
    cta: {
      title: 'Get Your Store in Front of AI Agents',
      subtitle: 'Free plan. No credit card. Set up in under 5 minutes.',
      button: 'Join the Waitlist',
      note: 'Free plan available • 5-minute setup • Cancel anytime',
    },
    footer: {
      description: 'Make your Shopify products discoverable by AI assistants.',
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
      copyright: '© 2026 Agentic Commerce. All rights reserved.',
    },
    languageSwitch: 'Français',
  },
  fr: {
    nav: {
      features: 'Fonctionnalités',
      howItWorks: 'Comment ça marche',
      pricing: 'Tarifs',
      faq: 'FAQ',
      install: 'Accès Anticipé',
    },
    hero: {
      badge: 'Compatible Protocole MCP',
      title: 'Vos Produits,',
      titleHighlight: 'Découvrables par les Agents IA',
      subtitle: 'Connectez votre catalogue Shopify à ChatGPT, Claude, Gemini et autres assistants IA via le protocole MCP. Quand un utilisateur demande une recommandation produit, votre boutique fait partie de la conversation.',
      cta: 'Rejoindre la Waitlist',
      ctaSecondary: 'Voir Comment Ça Marche',
    },
    howItWorks: {
      title: 'Comment Ça Marche',
      subtitle: 'Trois étapes pour rendre votre catalogue accessible aux IA',
      step1: {
        title: 'Installez l\'App',
        description: 'Installez depuis le Shopify App Store. Aucun code requis.',
      },
      step2: {
        title: 'Votre Catalogue Passe en MCP',
        description: 'Vos produits, prix et inventaire sont automatiquement exposés via le Model Context Protocol.',
      },
      step3: {
        title: 'Les Agents IA Vous Trouvent',
        description: 'Quand les utilisateurs demandent des recommandations aux assistants IA, votre catalogue est consultable.',
      },
    },
    benefits: {
      title: 'Pourquoi Connecter Votre Boutique ?',
      subtitle: 'Le shopping assisté par IA progresse vite. Voici ce que l\'accès anticipé vous apporte.',
      items: [
        {
          title: 'Un Nouveau Canal de Découverte',
          description: 'Vos produits apparaissent quand les gens demandent des recommandations aux assistants IA — un canal sur lequel la plupart des boutiques ne sont pas encore.',
        },
        {
          title: 'Zéro Travail Supplémentaire',
          description: 'Votre catalogue Shopify existant se synchronise automatiquement. Pas de double saisie.',
        },
        {
          title: 'Contexte Produit Riche',
          description: 'Les agents IA voient plus qu\'un titre et un prix — caractéristiques, cas d\'usage et comparaisons sont structurés pour de meilleurs résultats.',
        },
        {
          title: 'Analytics des Interactions IA',
          description: 'Voyez quels produits les agents IA consultent le plus, et comment les utilisateurs interagissent avec votre catalogue.',
        },
        {
          title: 'Compatible Multi-Agents',
          description: 'Fonctionne avec tout assistant IA compatible MCP : ChatGPT, Claude, Gemini, et les autres à mesure qu\'ils adoptent le protocole.',
        },
        {
          title: 'Conçu avec la Sécurité en Tête',
          description: 'Toutes les connexions chiffrées. Vous contrôlez quels produits et données sont exposés. Conçu dans le respect du RGPD.',
        },
      ],
    },
    pricing: {
      title: 'Tarification Simple',
      subtitle: 'Commencez gratuitement. Évoluez selon vos besoins.',
      monthly: 'par mois',
      popular: 'Le Plus Populaire',
      cta: 'Commencer',
      ctaEnterprise: 'Nous Contacter',
      plans: [
        {
          name: 'Gratuit',
          price: '0 $',
          description: 'Testez avec votre catalogue',
          features: [
            'Jusqu\'à 25 produits',
            'Endpoint MCP basique',
            '10 commandes IA/mois',
            'Support communautaire',
          ],
        },
        {
          name: 'Starter',
          price: '9,99 $',
          description: 'Pour les boutiques en croissance',
          features: [
            'Jusqu\'à 200 produits',
            'Protocole MCP complet',
            '100 commandes IA/mois',
            'Support email',
          ],
        },
        {
          name: 'Growth',
          price: '23,99 $',
          description: 'Pour les gros catalogues',
          features: [
            'Jusqu\'à 1 000 produits',
            'MCP + messagerie A2A',
            '500 commandes IA/mois',
            'Analytics avancés',
            'Prompts IA personnalisés',
          ],
        },
        {
          name: 'Enterprise',
          price: '99,99 $',
          description: 'Pour les volumes importants',
          features: [
            'Jusqu\'à 10 000 produits',
            'Commandes IA illimitées',
            'Support prioritaire',
            'SLA disponible',
            'Intégrations custom',
          ],
        },
      ],
    },
    faq: {
      title: 'Questions & Réponses',
      subtitle: 'Ce que vous devez savoir avant d\'installer',
      items: [
        {
          question: 'Qu\'est-ce que le protocole MCP ?',
          answer: 'Le Model Context Protocol (MCP) est un standard ouvert créé par Anthropic qui permet aux assistants IA d\'accéder de manière sécurisée aux données externes. C\'est ce qui permet à ChatGPT, Claude et d\'autres d\'interroger votre catalogue produits en temps réel.',
        },
        {
          question: 'Comment les agents IA trouvent-ils concrètement mes produits ?',
          answer: 'Quand un utilisateur demande à un assistant IA quelque chose comme « trouve-moi un sac à dos étanche à moins de 100 € », l\'IA peut interroger votre endpoint MCP pour chercher dans votre catalogue, vérifier la disponibilité et afficher les résultats pertinents.',
        },
        {
          question: 'Quelles données sont exposées ?',
          answer: 'Uniquement les données produits que vous choisissez de partager : titres, descriptions, prix, inventaire. Les données clients, l\'historique des commandes et les métriques métier ne sont jamais exposés. Toutes les connexions sont chiffrées.',
        },
        {
          question: 'Ai-je besoin de compétences techniques ?',
          answer: 'Non. Installez l\'app Shopify et votre catalogue est connecté. Nous gérons l\'intégration du protocole MCP.',
        },
        {
          question: 'Quels assistants IA sont compatibles ?',
          answer: 'Tout assistant IA supportant le protocole MCP. Aujourd\'hui, cela inclut ChatGPT, Claude et Gemini. À mesure que d\'autres outils adoptent MCP, vos produits deviennent automatiquement découvrables.',
        },
        {
          question: 'C\'est vraiment utilisé ou c\'est juste un concept ?',
          answer: 'Le produit est fonctionnel — vous pouvez l\'installer et tester avec de vrais agents IA dès aujourd\'hui. Nous sommes en accès anticipé et nous intégrons activement nos premiers marchands.',
        },
      ],
    },
    cta: {
      title: 'Rendez Votre Boutique Visible par les Agents IA',
      subtitle: 'Plan gratuit. Sans carte bancaire. Configuration en moins de 5 minutes.',
      button: 'Rejoindre la Waitlist',
      note: 'Plan gratuit disponible • Configuration en 5 minutes • Annulez à tout moment',
    },
    footer: {
      description: 'Rendez vos produits Shopify découvrables par les assistants IA.',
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
      copyright: '© 2026 Agentic Commerce. Tous droits réservés.',
    },
    languageSwitch: 'English',
  },
} as const

export type Translations = (typeof translations)[Locale]
