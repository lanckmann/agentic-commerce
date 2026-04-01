'use client'

import { Sparkles, Rocket } from 'lucide-react'
import EmailForm from './EmailForm'

export default function CTA() {
  return (
    <section className="py-24 bg-gradient-to-br from-primary-600 via-primary-700 to-accent-700 relative overflow-hidden">
      <div className="absolute inset-0">
        <div className="absolute top-0 left-1/4 w-72 h-72 bg-white/10 rounded-full blur-3xl" />
        <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-accent-500/20 rounded-full blur-3xl" />
      </div>

      <div className="relative max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
        <div className="inline-flex items-center space-x-2 bg-white/10 backdrop-blur-sm border border-white/20 rounded-full px-4 py-2 mb-8">
          <Sparkles className="w-4 h-4 text-yellow-300" />
          <span className="text-sm font-medium text-white">Join the AI Commerce Revolution</span>
        </div>

        <h2 className="text-4xl md:text-5xl font-bold text-white mb-6">
          Ready to Let AI Agents Sell for You?
        </h2>
        <p className="text-xl text-primary-100 mb-10 max-w-2xl mx-auto">
          Be among the first merchants to tap into AI-powered commerce. 
          Get early access and exclusive launch pricing.
        </p>

        <div className="max-w-lg mx-auto">
          <EmailForm variant="cta" />
        </div>

        <div className="mt-10 flex flex-wrap items-center justify-center gap-6 text-primary-200 text-sm">
          <div className="flex items-center space-x-2">
            <Rocket className="w-4 h-4" />
            <span>Launch Q2 2025</span>
          </div>
          <div className="w-1 h-1 rounded-full bg-primary-300" />
          <span>Free plan available</span>
          <div className="w-1 h-1 rounded-full bg-primary-300" />
          <span>5-minute setup</span>
          <div className="w-1 h-1 rounded-full bg-primary-300" />
          <span>Cancel anytime</span>
        </div>
      </div>
    </section>
  )
}
