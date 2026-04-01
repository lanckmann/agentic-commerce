'use client'

import { XCircle, CheckCircle, TrendingDown, TrendingUp, Clock, Zap, Users, Bot } from 'lucide-react'

export default function ProblemSolution() {
  const problems = [
    {
      icon: TrendingDown,
      title: 'Declining Organic Traffic',
      description: 'Traditional SEO is losing ground as users shift to AI assistants for product discovery.',
    },
    {
      icon: Clock,
      title: 'Missed Opportunities',
      description: 'Every day, millions ask AI agents for product recommendations your store isn\'t part of.',
    },
    {
      icon: Users,
      title: 'Invisible to AI',
      description: 'Your competitors are already connecting to AI agents. You\'re being left behind.',
    },
  ]

  const solutions = [
    {
      icon: Bot,
      title: 'AI-First Discovery',
      description: 'Your products appear when AI agents recommend solutions to user problems.',
    },
    {
      icon: Zap,
      title: 'Instant Integration',
      description: 'One-click setup via MCP protocol. No technical expertise required.',
    },
    {
      icon: TrendingUp,
      title: 'New Revenue Channel',
      description: 'Tap into the fastest-growing shopping channel powered by AI conversations.',
    },
  ]

  return (
    <section id="problem-solution" className="py-24 bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center mb-16">
          <h2 className="text-4xl md:text-5xl font-bold text-gray-900 mb-4">
            The Future of E-commerce is <span className="gradient-text">AI-Powered</span>
          </h2>
          <p className="text-xl text-gray-600 max-w-3xl mx-auto">
            By 2025, 70% of consumers will use AI assistants for product discovery. 
            Is your store ready?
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

        {/* Stats */}
        <div className="mt-16 grid grid-cols-2 md:grid-cols-4 gap-8">
          {[
            { value: '70%', label: 'Consumers using AI for shopping by 2025' },
            { value: '3.5B+', label: 'AI assistant users worldwide' },
            { value: '45%', label: 'Higher conversion from AI recommendations' },
            { value: '24/7', label: 'Your store selling through AI agents' },
          ].map((stat, index) => (
            <div key={index} className="text-center">
              <div className="text-3xl md:text-4xl font-bold gradient-text mb-2">{stat.value}</div>
              <div className="text-sm text-gray-600">{stat.label}</div>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
