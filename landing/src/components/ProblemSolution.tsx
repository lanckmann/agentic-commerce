'use client'

import { XCircle, CheckCircle, TrendingDown, TrendingUp, Clock, Zap, Users, Bot } from 'lucide-react'

export default function ProblemSolution() {
  const problems = [
    {
      icon: TrendingDown,
      title: 'Not in AI Results',
      description: 'When someone asks ChatGPT for a product like yours, your store doesn\'t show up.',
    },
    {
      icon: Clock,
      title: 'A Channel You Haven\'t Tapped',
      description: 'You manage SEO, ads, social — but AI-assisted discovery is a growing channel most stores ignore.',
    },
    {
      icon: Users,
      title: 'A Growing Blind Spot',
      description: 'More people use AI assistants for product research every day. Without MCP, your catalog is invisible to them.',
    },
  ]

  const solutions = [
    {
      icon: Bot,
      title: 'AI-Accessible Catalog',
      description: 'Your products appear when AI agents search for recommendations matching user needs.',
    },
    {
      icon: Zap,
      title: 'One-Click Setup',
      description: 'Install the app. Your Shopify catalog is automatically exposed via the MCP protocol.',
    },
    {
      icon: TrendingUp,
      title: 'Early Mover Advantage',
      description: 'Most stores aren\'t connected to AI agents yet. You can be.',
    },
  ]

  return (
    <section id="problem-solution" className="py-24 bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center mb-16">
          <h2 className="text-4xl md:text-5xl font-bold text-gray-900 mb-4">
            Your Store Isn&apos;t in AI Conversations — <span className="gradient-text">Yet</span>
          </h2>
          <p className="text-xl text-gray-600 max-w-3xl mx-auto">
            More people ask AI assistants for product recommendations every day.
            If your catalog isn&apos;t connected, you&apos;re invisible to them.
          </p>
        </div>

        <div className="grid lg:grid-cols-2 gap-12 items-start">
          {/* Problems */}
          <div className="bg-red-50/50 rounded-3xl p-8 border border-red-100">
            <div className="flex items-center space-x-3 mb-8">
              <div className="w-10 h-10 rounded-full bg-red-100 flex items-center justify-center">
                <XCircle className="w-5 h-5 text-red-600" />
              </div>
              <h3 className="text-2xl font-bold text-gray-900">The Problem</h3>
            </div>

            <div className="space-y-6">
              {problems.map((problem, index) => (
                <div key={index} className="flex items-start space-x-4">
                  <div className="w-12 h-12 rounded-xl bg-white shadow-sm flex items-center justify-center flex-shrink-0">
                    <problem.icon className="w-6 h-6 text-red-500" />
                  </div>
                  <div>
                    <h4 className="font-semibold text-gray-900 mb-1">{problem.title}</h4>
                    <p className="text-gray-600 text-sm">{problem.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Solutions */}
          <div className="bg-green-50/50 rounded-3xl p-8 border border-green-100">
            <div className="flex items-center space-x-3 mb-8">
              <div className="w-10 h-10 rounded-full bg-green-100 flex items-center justify-center">
                <CheckCircle className="w-5 h-5 text-green-600" />
              </div>
              <h3 className="text-2xl font-bold text-gray-900">The Solution</h3>
            </div>

            <div className="space-y-6">
              {solutions.map((solution, index) => (
                <div key={index} className="flex items-start space-x-4">
                  <div className="w-12 h-12 rounded-xl bg-white shadow-sm flex items-center justify-center flex-shrink-0">
                    <solution.icon className="w-6 h-6 text-green-500" />
                  </div>
                  <div>
                    <h4 className="font-semibold text-gray-900 mb-1">{solution.title}</h4>
                    <p className="text-gray-600 text-sm">{solution.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
