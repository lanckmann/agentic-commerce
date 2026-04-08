'use client'

import { useEffect } from 'react'
import { Bot, Clock, Shield, Sparkles, ArrowRight } from 'lucide-react'
import { trackEvent } from '@/lib/posthog'

const aiPlatforms = [
  {
    name: 'ChatGPT',
    description: 'OpenAI\'s assistant can search your catalog and recommend products in conversation.',
    logo: (
      <svg className="w-8 h-8" viewBox="0 0 24 24" fill="currentColor">
        <path d="M22.282 9.821a5.985 5.985 0 0 0-.516-4.91 6.046 6.046 0 0 0-6.51-2.9A6.065 6.065 0 0 0 4.981 4.18a5.985 5.985 0 0 0-3.998 2.9 6.046 6.046 0 0 0 .743 7.097 5.98 5.98 0 0 0 .51 4.911 6.051 6.051 0 0 0 6.515 2.9A5.985 5.985 0 0 0 13.26 24a6.056 6.056 0 0 0 5.772-4.206 5.99 5.99 0 0 0 3.997-2.9 6.056 6.056 0 0 0-.747-7.073zM13.26 22.43a4.476 4.476 0 0 1-2.876-1.04l.141-.081 4.779-2.758a.795.795 0 0 0 .392-.681v-6.737l2.02 1.168a.071.071 0 0 1 .038.052v5.583a4.504 4.504 0 0 1-4.494 4.494zM3.6 18.304a4.47 4.47 0 0 1-.535-3.014l.142.085 4.783 2.759a.771.771 0 0 0 .78 0l5.843-3.369v2.332a.08.08 0 0 1-.033.062L9.74 19.95a4.5 4.5 0 0 1-6.14-1.646zM2.34 7.896a4.485 4.485 0 0 1 2.366-1.973V11.6a.766.766 0 0 0 .388.676l5.815 3.355-2.02 1.168a.076.076 0 0 1-.071 0l-4.83-2.786A4.504 4.504 0 0 1 2.34 7.872zm16.597 3.855l-5.833-3.387L15.119 7.2a.076.076 0 0 1 .071 0l4.83 2.791a4.494 4.494 0 0 1-.676 8.105v-5.678a.79.79 0 0 0-.407-.667zm2.01-3.023l-.141-.085-4.774-2.782a.776.776 0 0 0-.785 0L9.409 9.23V6.897a.066.066 0 0 1 .028-.061l4.83-2.787a4.5 4.5 0 0 1 6.68 4.66zm-12.64 4.135l-2.02-1.164a.08.08 0 0 1-.038-.057V6.075a4.5 4.5 0 0 1 7.375-3.453l-.142.08L8.704 5.46a.795.795 0 0 0-.393.681zm1.097-2.365l2.602-1.5 2.607 1.5v2.999l-2.597 1.5-2.607-1.5z"/>
      </svg>
    )
  },
  {
    name: 'Claude',
    description: 'Anthropic\'s assistant queries your MCP endpoint to find relevant products for users.',
    logo: (
      <svg className="w-8 h-8" viewBox="0 0 24 24" fill="currentColor">
        <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17.93c-3.95-.49-7-3.85-7-7.93 0-.62.08-1.21.21-1.79L9 15v1c0 1.1.9 2 2 2v1.93zm6.9-2.54c-.26-.81-1-1.39-1.9-1.39h-1v-3c0-.55-.45-1-1-1H8v-2h2c.55 0 1-.45 1-1V7h2c1.1 0 2-.9 2-2v-.41c2.93 1.19 5 4.06 5 7.41 0 2.08-.8 3.97-2.1 5.39z"/>
      </svg>
    )
  },
  {
    name: 'Gemini',
    description: 'Google\'s assistant can access your product data through the MCP protocol.',
    logo: (
      <svg className="w-8 h-8" viewBox="0 0 24 24" fill="currentColor">
        <path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/>
      </svg>
    )
  },
]

const earlyAdopterBenefits = [
  { icon: Clock, text: 'Early-adopter pricing locked in' },
  { icon: Shield, text: 'Priority onboarding & direct support' },
  { icon: Bot, text: 'Direct input on product roadmap' },
]

export default function SocialProof() {
  useEffect(() => {
    trackEvent('social_proof_view')
  }, [])

  return (
    <section className="py-20 bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">

        {/* AI Platforms Compatibility */}
        <div className="text-center mb-16">
          <div className="inline-flex items-center space-x-2 bg-primary-50 border border-primary-100 rounded-full px-4 py-2 mb-6">
            <Bot className="w-4 h-4 text-primary-600" />
            <span className="text-sm font-medium text-primary-700">Native MCP Protocol Integration</span>
          </div>
          <h2 className="text-3xl md:text-4xl font-bold text-gray-900 mb-4">
            Compatible with Major <span className="gradient-text">AI Assistants</span>
          </h2>
          <p className="text-lg text-gray-600 max-w-2xl mx-auto">
            One integration via the MCP protocol. Your catalog becomes searchable by any compatible AI assistant.
          </p>
        </div>

        {/* AI Platform Cards */}
        <div className="grid md:grid-cols-3 gap-6 mb-20">
          {aiPlatforms.map((platform, index) => (
            <div
              key={index}
              className="group relative bg-gradient-to-br from-gray-50 to-white rounded-2xl p-8 border border-gray-100 hover:border-primary-200 hover:shadow-lg transition-all duration-300"
            >
              <div className="flex items-center justify-between mb-4">
                <div className="text-gray-700 group-hover:text-primary-600 transition-colors">
                  {platform.logo}
                </div>
                <span className="text-xs font-medium text-gray-500 bg-gray-100 px-3 py-1 rounded-full">
                  MCP Compatible
                </span>
              </div>
              <h3 className="text-xl font-bold text-gray-900 mb-2">{platform.name}</h3>
              <p className="text-sm text-gray-600">
                {platform.description}
              </p>
              <div className="absolute bottom-4 right-4 opacity-0 group-hover:opacity-100 transition-opacity">
                <ArrowRight className="w-5 h-5 text-primary-500" />
              </div>
            </div>
          ))}
        </div>

        {/* Early Adopter CTA */}
        <div className="relative overflow-hidden bg-gradient-to-r from-primary-600 to-accent-600 rounded-3xl p-10">
          <div className="absolute top-0 right-0 w-64 h-64 bg-white/10 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2" />

          <div className="relative grid md:grid-cols-2 gap-10 items-center">
            <div>
              <div className="inline-flex items-center space-x-2 bg-white/20 backdrop-blur-sm rounded-full px-4 py-2 mb-6">
                <Sparkles className="w-4 h-4 text-yellow-300" />
                <span className="text-sm font-medium text-white">Early Access Open</span>
              </div>
              <h3 className="text-3xl md:text-4xl font-bold text-white mb-4">
                Get In Early
              </h3>
              <p className="text-lg text-primary-100 mb-6">
                AI-assisted shopping is still new. Most stores aren&apos;t connected yet.
                Early adopters shape the product and lock in the best pricing.
              </p>
              <div className="space-y-3">
                {earlyAdopterBenefits.map((benefit, index) => (
                  <div key={index} className="flex items-center space-x-3 text-white">
                    <div className="w-8 h-8 bg-white/20 rounded-lg flex items-center justify-center">
                      <benefit.icon className="w-4 h-4" />
                    </div>
                    <span className="text-sm">{benefit.text}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white/10 backdrop-blur-sm rounded-2xl p-8 border border-white/20">
              <div className="text-center">
                <div className="text-2xl font-bold text-white mb-2">Why now?</div>
                <div className="space-y-4 text-left mt-6">
                  <div className="flex items-start space-x-3">
                    <div className="w-6 h-6 bg-white/20 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5">
                      <span className="text-xs text-white font-bold">1</span>
                    </div>
                    <p className="text-sm text-primary-100">MCP adoption is accelerating across major AI platforms</p>
                  </div>
                  <div className="flex items-start space-x-3">
                    <div className="w-6 h-6 bg-white/20 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5">
                      <span className="text-xs text-white font-bold">2</span>
                    </div>
                    <p className="text-sm text-primary-100">Early merchants build AI discoverability data before competitors</p>
                  </div>
                  <div className="flex items-start space-x-3">
                    <div className="w-6 h-6 bg-white/20 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5">
                      <span className="text-xs text-white font-bold">3</span>
                    </div>
                    <p className="text-sm text-primary-100">Free plan lets you test with zero risk</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

      </div>
    </section>
  )
}
