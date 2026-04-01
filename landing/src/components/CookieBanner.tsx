'use client'

import { useState, useEffect } from 'react'
import { X, Cookie, Shield } from 'lucide-react'

type ConsentStatus = 'pending' | 'accepted' | 'declined' | 'customized'

interface CookiePreferences {
  necessary: boolean
  analytics: boolean
  marketing: boolean
}

const COOKIE_CONSENT_KEY = 'cookie-consent'
const COOKIE_PREFERENCES_KEY = 'cookie-preferences'

export default function CookieBanner() {
  const [isVisible, setIsVisible] = useState(false)
  const [showPreferences, setShowPreferences] = useState(false)
  const [preferences, setPreferences] = useState<CookiePreferences>({
    necessary: true,
    analytics: false,
    marketing: false,
  })

  useEffect(() => {
    const consent = localStorage.getItem(COOKIE_CONSENT_KEY)
    if (!consent) {
      const timer = setTimeout(() => setIsVisible(true), 1500)
      return () => clearTimeout(timer)
    } else {
      const savedPrefs = localStorage.getItem(COOKIE_PREFERENCES_KEY)
      if (savedPrefs) {
        const prefs = JSON.parse(savedPrefs) as CookiePreferences
        if (prefs.analytics) {
          enableAnalytics()
        }
      }
    }
  }, [])

  const enableAnalytics = () => {
    if (typeof window !== 'undefined' && window.posthog) {
      window.posthog.opt_in_capturing()
    }
  }

  const disableAnalytics = () => {
    if (typeof window !== 'undefined' && window.posthog) {
      window.posthog.opt_out_capturing()
    }
  }

  const saveConsent = (status: ConsentStatus, prefs: CookiePreferences) => {
    localStorage.setItem(COOKIE_CONSENT_KEY, status)
    localStorage.setItem(COOKIE_PREFERENCES_KEY, JSON.stringify(prefs))
    
    if (prefs.analytics) {
      enableAnalytics()
    } else {
      disableAnalytics()
    }
    
    setIsVisible(false)
  }

  const handleAcceptAll = () => {
    const allAccepted: CookiePreferences = {
      necessary: true,
      analytics: true,
      marketing: true,
    }
    setPreferences(allAccepted)
    saveConsent('accepted', allAccepted)
  }

  const handleDeclineAll = () => {
    const minimal: CookiePreferences = {
      necessary: true,
      analytics: false,
      marketing: false,
    }
    setPreferences(minimal)
    saveConsent('declined', minimal)
  }

  const handleSavePreferences = () => {
    saveConsent('customized', preferences)
    setShowPreferences(false)
  }

  if (!isVisible) return null

  return (
    <>
      {/* Backdrop for preferences modal */}
      {showPreferences && (
        <div 
          className="fixed inset-0 bg-black/50 z-[60]" 
          onClick={() => setShowPreferences(false)}
        />
      )}

      {/* Main Banner */}
      <div className="fixed bottom-0 left-0 right-0 z-50 p-4 animate-slide-up">
        <div className="max-w-4xl mx-auto bg-white rounded-2xl shadow-2xl border border-gray-100 overflow-hidden">
          {!showPreferences ? (
            // Compact banner
            <div className="p-6">
              <div className="flex items-start space-x-4">
                <div className="w-12 h-12 rounded-xl bg-primary-100 flex items-center justify-center flex-shrink-0">
                  <Cookie className="w-6 h-6 text-primary-600" />
                </div>
                <div className="flex-1">
                  <h3 className="font-semibold text-gray-900 mb-1">We value your privacy</h3>
                  <p className="text-sm text-gray-600 mb-4">
                    We use cookies to enhance your browsing experience, analyze site traffic, and personalize content. 
                    You can choose your preferences below.
                  </p>
                  <div className="flex flex-wrap gap-3">
                    <button
                      onClick={handleAcceptAll}
                      className="px-5 py-2.5 bg-primary-600 text-white text-sm font-semibold rounded-lg hover:bg-primary-700 transition-colors"
                    >
                      Accept All
                    </button>
                    <button
                      onClick={handleDeclineAll}
                      className="px-5 py-2.5 bg-gray-100 text-gray-700 text-sm font-semibold rounded-lg hover:bg-gray-200 transition-colors"
                    >
                      Necessary Only
                    </button>
                    <button
                      onClick={() => setShowPreferences(true)}
                      className="px-5 py-2.5 text-primary-600 text-sm font-semibold hover:text-primary-700 transition-colors"
                    >
                      Customize
                    </button>
                  </div>
                </div>
                <button
                  onClick={handleDeclineAll}
                  className="text-gray-400 hover:text-gray-600 transition-colors"
                  aria-label="Close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
          ) : (
            // Expanded preferences
            <div className="p-6">
              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center space-x-3">
                  <Shield className="w-6 h-6 text-primary-600" />
                  <h3 className="text-lg font-semibold text-gray-900">Cookie Preferences</h3>
                </div>
                <button
                  onClick={() => setShowPreferences(false)}
                  className="text-gray-400 hover:text-gray-600 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-4 mb-6">
                {/* Necessary */}
                <div className="flex items-center justify-between p-4 bg-gray-50 rounded-xl">
                  <div>
                    <h4 className="font-medium text-gray-900">Necessary Cookies</h4>
                    <p className="text-sm text-gray-500">Required for the website to function properly</p>
                  </div>
                  <div className="relative">
                    <input
                      type="checkbox"
                      checked={true}
                      disabled
                      className="sr-only"
                    />
                    <div className="w-11 h-6 bg-primary-600 rounded-full opacity-50 cursor-not-allowed">
                      <div className="absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full transform translate-x-5"></div>
                    </div>
                  </div>
                </div>

                {/* Analytics */}
                <div className="flex items-center justify-between p-4 bg-gray-50 rounded-xl">
                  <div>
                    <h4 className="font-medium text-gray-900">Analytics Cookies</h4>
                    <p className="text-sm text-gray-500">Help us understand how visitors interact with our website</p>
                  </div>
                  <button
                    onClick={() => setPreferences(p => ({ ...p, analytics: !p.analytics }))}
                    className={`relative w-11 h-6 rounded-full transition-colors ${
                      preferences.analytics ? 'bg-primary-600' : 'bg-gray-300'
                    }`}
                  >
                    <div className={`absolute top-0.5 w-5 h-5 bg-white rounded-full transition-transform ${
                      preferences.analytics ? 'translate-x-5 left-0.5' : 'translate-x-0 left-0.5'
                    }`}></div>
                  </button>
                </div>

                {/* Marketing */}
                <div className="flex items-center justify-between p-4 bg-gray-50 rounded-xl">
                  <div>
                    <h4 className="font-medium text-gray-900">Marketing Cookies</h4>
                    <p className="text-sm text-gray-500">Used to deliver personalized advertisements</p>
                  </div>
                  <button
                    onClick={() => setPreferences(p => ({ ...p, marketing: !p.marketing }))}
                    className={`relative w-11 h-6 rounded-full transition-colors ${
                      preferences.marketing ? 'bg-primary-600' : 'bg-gray-300'
                    }`}
                  >
                    <div className={`absolute top-0.5 w-5 h-5 bg-white rounded-full transition-transform ${
                      preferences.marketing ? 'translate-x-5 left-0.5' : 'translate-x-0 left-0.5'
                    }`}></div>
                  </button>
                </div>
              </div>

              <div className="flex justify-end space-x-3">
                <button
                  onClick={handleDeclineAll}
                  className="px-5 py-2.5 text-gray-600 text-sm font-semibold hover:text-gray-800 transition-colors"
                >
                  Decline All
                </button>
                <button
                  onClick={handleSavePreferences}
                  className="px-5 py-2.5 bg-primary-600 text-white text-sm font-semibold rounded-lg hover:bg-primary-700 transition-colors"
                >
                  Save Preferences
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  )
}

declare global {
  interface Window {
    posthog?: {
      opt_in_capturing: () => void
      opt_out_capturing: () => void
    }
  }
}
