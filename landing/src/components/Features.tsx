'use client'

import { Network, Brain, BarChart3, Shield, Zap, Globe } from 'lucide-react'

export default function Features() {
  const features = [
    {
      icon: Network,
      title: 'MCP Protocol',
      description: 'Native support for the Model Context Protocol. Your products become instantly accessible to any MCP-compatible AI agent.',
      highlight: 'Industry Standard',
      color: 'primary',
    },
    {
      icon: Brain,
      title: 'AI Recommendations',
      description: 'Smart product matching powered by AI. Agents understand context, preferences, and intent to recommend the perfect products.',
      highlight: 'Intelligent Matching',
      color: 'accent',
    },
    {
      icon: BarChart3,
      title: 'Revenue Attribution',
      description: 'Track every sale driven by AI agents. Understand which products perform best and optimize your AI commerce strategy.',
      highlight: 'Full Analytics',
      color: 'green',
    },
    {
      icon: Zap,
      title: 'Real-time Sync',
      description: 'Inventory, pricing, and product updates sync instantly. AI agents always have accurate, up-to-date information.',
      highlight: 'Always Current',
      color: 'yellow',
    },
    {
      icon: Shield,
      title: 'Enterprise Security',
      description: 'SOC2 compliant infrastructure. Your data is encrypted, protected, and only shared based on your permissions.',
      highlight: 'SOC2 Compliant',
      color: 'red',
    },
    {
      icon: Globe,
      title: 'Multi-Agent Support',
      description: 'Works with ChatGPT, Claude, Gemini, and any MCP-enabled assistant. One integration, universal reach.',
      highlight: 'Universal Access',
      color: 'indigo',
    },
  ]

  const colorClasses = {
    primary: {
      bg: 'bg-primary-100',
      icon: 'text-primary-600',
      badge: 'bg-primary-100 text-primary-700',
    },
    accent: {
      bg: 'bg-purple-100',
      icon: 'text-purple-600',
      badge: 'bg-purple-100 text-purple-700',
    },
    green: {
      bg: 'bg-green-100',
      icon: 'text-green-600',
      badge: 'bg-green-100 text-green-700',
    },
    yellow: {
      bg: 'bg-yellow-100',
      icon: 'text-yellow-600',
      badge: 'bg-yellow-100 text-yellow-700',
    },
    red: {
      bg: 'bg-red-100',
      icon: 'text-red-600',
      badge: 'bg-red-100 text-red-700',
    },
    indigo: {
      bg: 'bg-indigo-100',
      icon: 'text-indigo-600',
      badge: 'bg-indigo-100 text-indigo-700',
    },
  }

  return (
    <section id="features" className="py-24 gradient-bg">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center mb-16">
          <h2 className="text-4xl md:text-5xl font-bold text-gray-900 mb-4">
            Powerful Features for <span className="gradient-text">AI Commerce</span>
          </h2>
          <p className="text-xl text-gray-600 max-w-2xl mx-auto">
            Everything you need to make your products discoverable by AI agents
          </p>
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
          {features.map((feature, index) => {
            const colors = colorClasses[feature.color as keyof typeof colorClasses]
            return (
              <div
                key={index}
                className="bg-white rounded-2xl p-8 card-hover border border-gray-100 group"
              >
                <div className="flex items-start justify-between mb-6">
                  <div className={`w-14 h-14 rounded-2xl ${colors.bg} flex items-center justify-center group-hover:scale-110 transition-transform`}>
                    <feature.icon className={`w-7 h-7 ${colors.icon}`} />
                  </div>
                  <span className={`text-xs font-semibold px-3 py-1 rounded-full ${colors.badge}`}>
                    {feature.highlight}
                  </span>
                </div>
                <h3 className="text-xl font-bold text-gray-900 mb-3">
                  {feature.title}
                </h3>
                <p className="text-gray-600 leading-relaxed">
                  {feature.description}
                </p>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
