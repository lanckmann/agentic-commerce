'use client'

import { Play, Sparkles, Bot, ShoppingBag, Zap } from 'lucide-react'
import { trackEvent } from '@/lib/posthog'
import EmailForm from './EmailForm'

export default function Hero() {
  const handleDemoClick = () => {
    trackEvent('demo_click', {
      cta_location: 'hero',
    })
  }

  return (
    <section className="relative min-h-screen gradient-bg overflow-hidden pt-16">
      <div className="absolute inset-0 overflow-hidden">
        <div className="absolute -top-40 -right-40 w-80 h-80 bg-primary-200/30 rounded-full blur-3xl animate-float" />
        <div className="absolute -bottom-40 -left-40 w-96 h-96 bg-accent-200/30 rounded-full blur-3xl animate-float" style={{ animationDelay: '2s' }} />
      </div>

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-20 pb-32">
        <div className="text-center">
          <div className="inline-flex items-center space-x-2 bg-white/80 backdrop-blur-sm border border-primary-200 rounded-full px-4 py-2 mb-8 animate-fade-in">
            <Sparkles className="w-4 h-4 text-primary-600" />
            <span className="text-sm font-medium text-primary-700">MCP Protocol Compatible</span>
          </div>

          <h1 className="text-5xl md:text-7xl font-bold text-gray-900 mb-6 animate-slide-up">
            Your Products,
            <br />
            <span className="gradient-text">Discoverable by AI Agents</span>
          </h1>

          <p className="max-w-2xl mx-auto text-xl text-gray-600 mb-10 animate-slide-up" style={{ animationDelay: '0.1s' }}>
            Connect your Shopify catalog to ChatGPT, Claude, Gemini and other AI assistants via the MCP protocol.
            When users ask for product recommendations, your store is in the conversation.
          </p>

          <div className="animate-slide-up mb-6" style={{ animationDelay: '0.2s' }}>
            <EmailForm variant="hero" />
          </div>

          <div className="flex items-center justify-center gap-4 animate-slide-up" style={{ animationDelay: '0.25s' }}>
            <button className="btn-secondary group" onClick={handleDemoClick}>
              <Play className="mr-2 w-5 h-5" />
              See How It Works
            </button>
          </div>

          <p className="text-sm text-gray-500 mt-8 mb-16 animate-fade-in" style={{ animationDelay: '0.3s' }}>
            Free plan available · No credit card required · 5-minute setup
          </p>
        </div>

        <div className="relative max-w-4xl mx-auto animate-slide-up" style={{ animationDelay: '0.4s' }}>
          <div className="bg-white rounded-2xl shadow-2xl border border-gray-100 p-6 md:p-8">
            <div className="flex items-center space-x-2 mb-6">
              <div className="w-3 h-3 rounded-full bg-red-400" />
              <div className="w-3 h-3 rounded-full bg-yellow-400" />
              <div className="w-3 h-3 rounded-full bg-green-400" />
              <span className="ml-4 text-sm text-gray-400">AI Agent Conversation</span>
            </div>

            <div className="space-y-4">
              <div className="flex items-start space-x-3">
                <div className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center flex-shrink-0">
                  <span className="text-sm">👤</span>
                </div>
                <div className="bg-gray-100 rounded-2xl rounded-tl-none px-4 py-3 max-w-md">
                  <p className="text-gray-700">I need a waterproof laptop backpack under $100 for daily commuting</p>
                </div>
              </div>

              <div className="flex items-start space-x-3">
                <div className="w-8 h-8 rounded-full bg-gradient-to-br from-primary-500 to-accent-500 flex items-center justify-center flex-shrink-0">
                  <Bot className="w-4 h-4 text-white" />
                </div>
                <div className="bg-primary-50 rounded-2xl rounded-tl-none px-4 py-3 max-w-lg">
                  <p className="text-gray-700 mb-3">I found 3 great options from stores using Agentic Commerce:</p>
                  <div className="space-y-2">
                    <div className="flex items-center space-x-2 bg-white rounded-lg p-2">
                      <ShoppingBag className="w-4 h-4 text-primary-600" />
                      <span className="text-sm font-medium">TechBag Pro</span>
                      <span className="text-sm text-gray-500">$79.99</span>
                      <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full">In Stock</span>
                    </div>
                    <div className="flex items-center space-x-2 bg-white rounded-lg p-2">
                      <ShoppingBag className="w-4 h-4 text-primary-600" />
                      <span className="text-sm font-medium">UrbanShield 25L</span>
                      <span className="text-sm text-gray-500">$89.00</span>
                      <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full">In Stock</span>
                    </div>
                    <div className="flex items-center space-x-2 bg-white rounded-lg p-2">
                      <ShoppingBag className="w-4 h-4 text-primary-600" />
                      <span className="text-sm font-medium">CommutePack Elite</span>
                      <span className="text-sm text-gray-500">$95.50</span>
                      <span className="text-xs bg-green-100 text-green-700 px-2 py-0.5 rounded-full">In Stock</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="absolute -right-4 top-1/4 bg-white rounded-lg shadow-lg p-3 animate-float">
            <div className="flex items-center space-x-2">
              <Zap className="w-5 h-5 text-yellow-500" />
              <span className="text-sm font-medium">Real-time sync</span>
            </div>
          </div>

          <div className="absolute -left-4 bottom-1/4 bg-white rounded-lg shadow-lg p-3 animate-float" style={{ animationDelay: '1s' }}>
            <div className="flex items-center space-x-2">
              <Bot className="w-5 h-5 text-primary-500" />
              <span className="text-sm font-medium">AI-Ready</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
