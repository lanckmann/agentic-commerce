'use client'

import { useEffect, useRef } from 'react'
import { Check } from 'lucide-react'
import { useLanguage } from '@/lib/LanguageContext'
import { trackEvent } from '@/lib/posthog'

export default function Pricing() {
  const { t } = useLanguage()
  const sectionRef = useRef<HTMLElement>(null)
  const hasTrackedView = useRef(false)

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting && !hasTrackedView.current) {
            trackEvent('pricing_view', {
              viewport_time: Date.now(),
            })
            hasTrackedView.current = true
          }
        })
      },
      { threshold: 0.5 }
    )

    if (sectionRef.current) {
      observer.observe(sectionRef.current)
    }

    return () => observer.disconnect()
  }, [])

  const handlePlanClick = (planName: string, planPrice: string, isPopular: boolean, _isEnterprise: boolean) => {
    trackEvent('pricing_click', {
      plan_name: planName,
      plan_price: planPrice,
      is_popular: isPopular,
    })
    trackEvent('install_click', {
      cta_location: 'pricing_section',
      plan_selected: planName,
      is_hero: false,
    })
  }

  return (
    <section ref={sectionRef} id="pricing" className="py-24 bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center mb-16">
          <h2 className="text-4xl md:text-5xl font-bold text-gray-900 mb-4">
            {t.pricing.title}
          </h2>
          <p className="text-xl text-gray-600 max-w-2xl mx-auto">
            {t.pricing.subtitle}
          </p>
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-8">
          {t.pricing.plans.map((plan, index) => {
            const isPopular = index === 2
            const isEnterprise = index === 3

            return (
              <div
                key={index}
                className={`relative rounded-2xl p-8 card-hover ${
                  isPopular
                    ? 'bg-gradient-to-br from-primary-600 to-accent-600 text-white shadow-xl scale-105'
                    : 'bg-white border border-gray-200'
                }`}
              >
                {isPopular && (
                  <div className="absolute -top-4 left-1/2 -translate-x-1/2 bg-yellow-400 text-yellow-900 text-sm font-bold px-4 py-1 rounded-full">
                    {t.pricing.popular}
                  </div>
                )}

                <div className="mb-6">
                  <h3 className={`text-xl font-bold mb-2 ${isPopular ? 'text-white' : 'text-gray-900'}`}>
                    {plan.name}
                  </h3>
                  <p className={`text-sm ${isPopular ? 'text-primary-100' : 'text-gray-500'}`}>
                    {plan.description}
                  </p>
                </div>

                <div className="mb-6">
                  <span className={`text-4xl font-bold ${isPopular ? 'text-white' : 'text-gray-900'}`}>
                    {plan.price}
                  </span>
                  {index !== 0 && !isEnterprise && (
                    <span className={`${isPopular ? 'text-primary-100' : 'text-gray-500'}`}>
                      /{t.pricing.monthly}
                    </span>
                  )}
                </div>

                <ul className="space-y-3 mb-8">
                  {plan.features.map((feature, featureIndex) => (
                    <li key={featureIndex} className="flex items-start space-x-3">
                      <Check className={`w-5 h-5 flex-shrink-0 ${isPopular ? 'text-primary-200' : 'text-primary-600'}`} />
                      <span className={`text-sm ${isPopular ? 'text-primary-50' : 'text-gray-600'}`}>
                        {feature}
                      </span>
                    </li>
                  ))}
                </ul>

                <a
                  href={isEnterprise ? 'mailto:sales@agentic-commerce.com' : 'https://apps.shopify.com/agentic-commerce?utm_source=landing&utm_medium=web&utm_campaign=pricing&utm_content=pricing_' + plan.name.toLowerCase()}
                  onClick={() => handlePlanClick(plan.name, plan.price, isPopular, isEnterprise)}
                  className={`block w-full text-center py-3 px-6 rounded-lg font-semibold transition-all duration-200 ${
                    isPopular
                      ? 'bg-white text-primary-600 hover:bg-primary-50'
                      : isEnterprise
                      ? 'bg-gray-900 text-white hover:bg-gray-800'
                      : 'bg-primary-600 text-white hover:bg-primary-700'
                  }`}
                >
                  {isEnterprise ? t.pricing.ctaEnterprise : t.pricing.cta}
                </a>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
