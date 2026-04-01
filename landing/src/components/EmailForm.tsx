'use client'

import { useState } from 'react'
import { ArrowRight, Loader2, CheckCircle, AlertCircle } from 'lucide-react'
import { trackEvent } from '@/lib/posthog'

interface EmailFormProps {
  variant?: 'hero' | 'cta' | 'inline'
  className?: string
}

export default function EmailForm({ variant = 'hero', className = '' }: EmailFormProps) {
  const [email, setEmail] = useState('')
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle')
  const [message, setMessage] = useState('')

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    
    if (!email || !email.includes('@')) {
      setStatus('error')
      setMessage('Please enter a valid email address')
      return
    }

    setStatus('loading')

    try {
      const response = await fetch('/api/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      })

      const data = await response.json()

      if (response.ok) {
        setStatus('success')
        setMessage(data.message || 'Check your inbox to confirm your subscription!')
        setEmail('')
        trackEvent('email_signup', {
          cta_location: variant,
          success: true,
        })
      } else {
        setStatus('error')
        setMessage(data.error || 'Something went wrong. Please try again.')
        trackEvent('email_signup', {
          cta_location: variant,
          success: false,
          error: data.error,
        })
      }
    } catch {
      setStatus('error')
      setMessage('Network error. Please try again.')
    }
  }

  const isHero = variant === 'hero'
  const isCta = variant === 'cta'

  return (
    <div className={className}>
      <form onSubmit={handleSubmit} className="w-full">
        <div className={`flex flex-col sm:flex-row gap-3 ${isHero ? 'max-w-md mx-auto' : ''}`}>
          <div className="relative flex-1">
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter your email"
              disabled={status === 'loading' || status === 'success'}
              className={`w-full px-4 py-3 rounded-lg border transition-all duration-200 focus:outline-none focus:ring-2 ${
                isCta
                  ? 'bg-white/10 border-white/20 text-white placeholder-white/60 focus:ring-white/40 focus:border-white/40'
                  : 'bg-white border-gray-200 text-gray-900 placeholder-gray-400 focus:ring-primary-500 focus:border-primary-500'
              } ${status === 'error' ? 'border-red-500 focus:ring-red-500' : ''}`}
            />
          </div>
          <button
            type="submit"
            disabled={status === 'loading' || status === 'success'}
            className={`inline-flex items-center justify-center px-6 py-3 font-semibold rounded-lg transition-all duration-200 disabled:opacity-70 disabled:cursor-not-allowed group ${
              isCta
                ? 'bg-white text-primary-700 hover:bg-primary-50 shadow-lg'
                : 'bg-primary-600 text-white hover:bg-primary-700 shadow-md hover:shadow-lg'
            }`}
          >
            {status === 'loading' ? (
              <>
                <Loader2 className="w-5 h-5 mr-2 animate-spin" />
                Subscribing...
              </>
            ) : status === 'success' ? (
              <>
                <CheckCircle className="w-5 h-5 mr-2" />
                Subscribed!
              </>
            ) : (
              <>
                Get Early Access
                <ArrowRight className="ml-2 w-5 h-5 group-hover:translate-x-1 transition-transform" />
              </>
            )}
          </button>
        </div>
      </form>

      {(status === 'success' || status === 'error') && (
        <div
          className={`mt-3 flex items-center justify-center text-sm ${
            status === 'success' 
              ? isCta ? 'text-green-200' : 'text-green-600' 
              : isCta ? 'text-red-200' : 'text-red-600'
          }`}
        >
          {status === 'success' ? (
            <CheckCircle className="w-4 h-4 mr-2" />
          ) : (
            <AlertCircle className="w-4 h-4 mr-2" />
          )}
          {message}
        </div>
      )}

      {status === 'idle' && (
        <p className={`mt-3 text-sm text-center ${isCta ? 'text-primary-200' : 'text-gray-500'}`}>
          Join 2,500+ merchants. No spam, unsubscribe anytime.
        </p>
      )}
    </div>
  )
}
