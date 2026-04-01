'use client'

import posthog from 'posthog-js'

export const initPostHog = () => {
  if (typeof window !== 'undefined' && !posthog.__loaded) {
    posthog.init(process.env.NEXT_PUBLIC_POSTHOG_KEY || '', {
      api_host: process.env.NEXT_PUBLIC_POSTHOG_HOST || 'https://app.posthog.com',
      capture_pageview: true,
      capture_pageleave: true,
      autocapture: true,
      persistence: 'localStorage+cookie',
      loaded: (posthog) => {
        if (process.env.NODE_ENV === 'development') {
          posthog.debug()
        }
      },
    })
  }
  return posthog
}

export type TrackingEvent =
  | 'page_view'
  | 'pricing_view'
  | 'pricing_click'
  | 'install_click'
  | 'demo_click'
  | 'faq_expand'
  | 'testimonial_view'
  | 'scroll_depth'
  | 'time_on_page'
  | 'language_switch'
  | 'cta_hover'
  | 'social_proof_view'
  | 'email_signup'

export interface EventProperties {
  page?: string
  referrer?: string
  utm_source?: string | null
  utm_medium?: string | null
  utm_campaign?: string | null
  utm_content?: string | null
  plan_name?: string
  plan_price?: string
  is_popular?: boolean
  cta_location?: string
  is_hero?: boolean
  question_index?: number
  question_text?: string
  depth_percent?: number
  duration_seconds?: number
  from_lang?: string
  to_lang?: string
  testimonial_index?: number
  company?: string
  [key: string]: unknown
}

export const trackEvent = (
  event: TrackingEvent,
  properties?: EventProperties
) => {
  if (typeof window === 'undefined') return

  posthog.capture(event, {
    timestamp: new Date().toISOString(),
    page_url: window.location.href,
    referrer: document.referrer,
    user_agent: navigator.userAgent,
    screen_width: window.innerWidth,
    screen_height: window.innerHeight,
    ...properties,
  })
}

export const identifyUser = (userId: string, traits?: Record<string, unknown>) => {
  if (typeof window === 'undefined') return
  posthog.identify(userId, traits)
}

export const getFeatureFlag = (flagKey: string): string | boolean | undefined => {
  if (typeof window === 'undefined') return undefined
  return posthog.getFeatureFlag(flagKey)
}

export const isFeatureEnabled = (flagKey: string): boolean => {
  if (typeof window === 'undefined') return false
  return posthog.isFeatureEnabled(flagKey) ?? false
}

export default posthog
