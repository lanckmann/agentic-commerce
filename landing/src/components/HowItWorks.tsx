'use client'

import { Download, Link, DollarSign } from 'lucide-react'

export default function HowItWorks() {
  const steps = [
    {
      icon: Download,
      title: 'Install',
      description: 'One-click installation from the Shopify App Store. No coding required, setup takes less than 5 minutes.',
      color: 'from-blue-500 to-cyan-500',
      label: 'Step 1',
    },
    {
      icon: Link,
      title: 'Connect',
      description: 'Your products are automatically exposed via MCP protocol. AI agents can now discover your catalog.',
      color: 'from-primary-500 to-accent-500',
      label: 'Step 2',
    },
    {
      icon: DollarSign,
      title: 'Earn',
      description: 'AI agents recommend your products to millions of users. Track conversions and watch your revenue grow.',
      color: 'from-green-500 to-emerald-500',
      label: 'Step 3',
    },
  ]

  return (
    <section id="how-it-works" className="py-24 bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center mb-16">
          <h2 className="text-4xl md:text-5xl font-bold text-gray-900 mb-4">
            How It Works
          </h2>
          <p className="text-xl text-gray-600 max-w-2xl mx-auto">
            Get started in minutes with our simple 3-step process
          </p>
        </div>

        <div className="relative">
          <div className="hidden md:block absolute top-1/2 left-0 right-0 h-0.5 bg-gradient-to-r from-blue-200 via-primary-200 to-accent-200 -translate-y-1/2" />

          <div className="grid md:grid-cols-3 gap-8 md:gap-12">
            {steps.map((step, index) => (
              <div key={index} className="relative">
                <div className="bg-white rounded-2xl p-8 text-center card-hover border border-gray-100 relative z-10">
                  <div className="absolute -top-4 left-1/2 -translate-x-1/2 w-8 h-8 bg-white border-2 border-gray-200 rounded-full flex items-center justify-center text-sm font-bold text-gray-600">
                    {index + 1}
                  </div>

                  <div className={`w-16 h-16 mx-auto mb-6 rounded-2xl bg-gradient-to-br ${step.color} flex items-center justify-center shadow-lg`}>
                    <step.icon className="w-8 h-8 text-white" />
                  </div>

                  <h3 className="text-xl font-bold text-gray-900 mb-3">
                    {step.title}
                  </h3>
                  <p className="text-gray-600">
                    {step.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
