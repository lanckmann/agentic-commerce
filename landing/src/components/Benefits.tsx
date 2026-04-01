'use client'

import { TrendingUp, RefreshCw, Brain, BarChart3, Users, Shield } from 'lucide-react'
import { useLanguage } from '@/lib/LanguageContext'

export default function Benefits() {
  const { t } = useLanguage()

  const icons = [TrendingUp, RefreshCw, Brain, BarChart3, Users, Shield]

  return (
    <section id="benefits" className="py-24 gradient-bg">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center mb-16">
          <h2 className="text-4xl md:text-5xl font-bold text-gray-900 mb-4">
            {t.benefits.title}
          </h2>
          <p className="text-xl text-gray-600 max-w-2xl mx-auto">
            {t.benefits.subtitle}
          </p>
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
          {t.benefits.items.map((benefit, index) => {
            const Icon = icons[index]
            return (
              <div
                key={index}
                className="bg-white rounded-2xl p-8 card-hover border border-gray-100"
              >
                <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-primary-100 to-accent-100 flex items-center justify-center mb-6">
                  <Icon className="w-6 h-6 text-primary-600" />
                </div>
                <h3 className="text-xl font-bold text-gray-900 mb-3">
                  {benefit.title}
                </h3>
                <p className="text-gray-600">
                  {benefit.description}
                </p>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
