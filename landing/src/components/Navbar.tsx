'use client'

import { useState } from 'react'
import { Menu, X, Globe } from 'lucide-react'
import { useLanguage } from '@/lib/LanguageContext'

export default function Navbar() {
  const [isOpen, setIsOpen] = useState(false)
  const { t, toggleLanguage } = useLanguage()

  const scrollToSection = (id: string) => {
    const element = document.getElementById(id)
    if (element) {
      element.scrollIntoView({ behavior: 'smooth' })
    }
    setIsOpen(false)
  }

  return (
    <nav className="fixed top-0 left-0 right-0 z-50 bg-white/80 backdrop-blur-md border-b border-gray-100">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-16">
          <div className="flex items-center space-x-2">
            <div className="w-8 h-8 bg-gradient-to-br from-primary-500 to-accent-500 rounded-lg flex items-center justify-center">
              <span className="text-white font-bold text-sm">AC</span>
            </div>
            <span className="font-bold text-xl text-gray-900">Agentic Commerce</span>
          </div>

          <div className="hidden md:flex items-center space-x-8">
            <button 
              onClick={() => scrollToSection('benefits')}
              className="text-gray-600 hover:text-primary-600 transition-colors"
            >
              {t.nav.features}
            </button>
            <button 
              onClick={() => scrollToSection('how-it-works')}
              className="text-gray-600 hover:text-primary-600 transition-colors"
            >
              {t.nav.howItWorks}
            </button>
            <button 
              onClick={() => scrollToSection('pricing')}
              className="text-gray-600 hover:text-primary-600 transition-colors"
            >
              {t.nav.pricing}
            </button>
            <button 
              onClick={() => scrollToSection('faq')}
              className="text-gray-600 hover:text-primary-600 transition-colors"
            >
              {t.nav.faq}
            </button>
            <button
              onClick={toggleLanguage}
              className="flex items-center space-x-1 text-gray-600 hover:text-primary-600 transition-colors"
            >
              <Globe className="w-4 h-4" />
              <span>{t.languageSwitch}</span>
            </button>
            <a
              href="https://apps.shopify.com/agentic-commerce"
              className="btn-primary text-sm py-2"
            >
              {t.nav.install}
            </a>
          </div>

          <button
            className="md:hidden p-2"
            onClick={() => setIsOpen(!isOpen)}
            aria-label="Toggle menu"
          >
            {isOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>

        {isOpen && (
          <div className="md:hidden py-4 space-y-4">
            <button 
              onClick={() => scrollToSection('benefits')}
              className="block w-full text-left text-gray-600 hover:text-primary-600"
            >
              {t.nav.features}
            </button>
            <button 
              onClick={() => scrollToSection('how-it-works')}
              className="block w-full text-left text-gray-600 hover:text-primary-600"
            >
              {t.nav.howItWorks}
            </button>
            <button 
              onClick={() => scrollToSection('pricing')}
              className="block w-full text-left text-gray-600 hover:text-primary-600"
            >
              {t.nav.pricing}
            </button>
            <button 
              onClick={() => scrollToSection('faq')}
              className="block w-full text-left text-gray-600 hover:text-primary-600"
            >
              {t.nav.faq}
            </button>
            <button
              onClick={toggleLanguage}
              className="flex items-center space-x-1 text-gray-600 hover:text-primary-600"
            >
              <Globe className="w-4 h-4" />
              <span>{t.languageSwitch}</span>
            </button>
            <a
              href="https://apps.shopify.com/agentic-commerce"
              className="btn-primary w-full text-center text-sm py-2"
            >
              {t.nav.install}
            </a>
          </div>
        )}
      </div>
    </nav>
  )
}
