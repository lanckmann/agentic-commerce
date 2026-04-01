'use client'

import { useLanguage } from '@/lib/LanguageContext'

export default function Footer() {
  const { t } = useLanguage()

  return (
    <footer className="bg-gray-900 text-gray-300">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="grid md:grid-cols-2 lg:grid-cols-5 gap-12">
          <div className="lg:col-span-2">
            <div className="flex items-center space-x-2 mb-4">
              <div className="w-8 h-8 bg-gradient-to-br from-primary-500 to-accent-500 rounded-lg flex items-center justify-center">
                <span className="text-white font-bold text-sm">AC</span>
              </div>
              <span className="font-bold text-xl text-white">Agentic Commerce</span>
            </div>
            <p className="text-gray-400 max-w-sm">
              {t.footer.description}
            </p>
          </div>

          <div>
            <h4 className="font-semibold text-white mb-4">{t.footer.product}</h4>
            <ul className="space-y-3">
              <li><a href="#benefits" className="hover:text-white transition-colors">{t.footer.links.features}</a></li>
              <li><a href="#pricing" className="hover:text-white transition-colors">{t.footer.links.pricing}</a></li>
              <li><a href="/docs" className="hover:text-white transition-colors">{t.footer.links.docs}</a></li>
              <li><a href="/api" className="hover:text-white transition-colors">{t.footer.links.api}</a></li>
            </ul>
          </div>

          <div>
            <h4 className="font-semibold text-white mb-4">{t.footer.company}</h4>
            <ul className="space-y-3">
              <li><a href="/about" className="hover:text-white transition-colors">{t.footer.links.about}</a></li>
              <li><a href="/blog" className="hover:text-white transition-colors">{t.footer.links.blog}</a></li>
              <li><a href="/careers" className="hover:text-white transition-colors">{t.footer.links.careers}</a></li>
              <li><a href="/contact" className="hover:text-white transition-colors">{t.footer.links.contact}</a></li>
            </ul>
          </div>

          <div>
            <h4 className="font-semibold text-white mb-4">{t.footer.legal}</h4>
            <ul className="space-y-3">
              <li><a href="/privacy" className="hover:text-white transition-colors">{t.footer.links.privacy}</a></li>
              <li><a href="/terms" className="hover:text-white transition-colors">{t.footer.links.terms}</a></li>
              <li><a href="/gdpr" className="hover:text-white transition-colors">{t.footer.links.gdpr}</a></li>
            </ul>
          </div>
        </div>

        <div className="border-t border-gray-800 mt-12 pt-8 text-center text-gray-500 text-sm">
          {t.footer.copyright}
        </div>
      </div>
    </footer>
  )
}
