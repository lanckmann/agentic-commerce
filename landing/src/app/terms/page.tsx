import { Metadata } from 'next'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'

export const metadata: Metadata = {
  title: 'Terms of Service | Agentic Commerce',
  description: 'Terms of Service for Agentic Commerce - Read our terms and conditions.',
}

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-4xl mx-auto px-4 py-16">
        <Link 
          href="/" 
          className="inline-flex items-center text-primary-600 hover:text-primary-700 mb-8"
        >
          <ArrowLeft className="w-4 h-4 mr-2" />
          Back to Home
        </Link>

        <h1 className="text-4xl font-bold text-gray-900 mb-8">Terms of Service</h1>
        
        <div className="bg-white rounded-2xl shadow-sm p-8 prose prose-gray max-w-none">
          <p className="text-gray-500 mb-8">Last updated: {new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}</p>

          <h2>1. Agreement to Terms</h2>
          <p>
            By accessing or using Agentic Commerce, you agree to be bound by these Terms of Service. 
            If you disagree with any part of the terms, you may not access our services.
          </p>

          <h2>2. Description of Service</h2>
          <p>
            Agentic Commerce provides a platform that connects Shopify stores to AI agents via the MCP protocol, 
            enabling AI-powered product discovery and recommendations.
          </p>

          <h2>3. Account Registration</h2>
          <p>
            To use our services, you must:
          </p>
          <ul>
            <li>Have a valid Shopify store</li>
            <li>Provide accurate and complete information</li>
            <li>Maintain the security of your account credentials</li>
            <li>Notify us immediately of any unauthorized access</li>
          </ul>

          <h2>4. Acceptable Use</h2>
          <p>You agree not to:</p>
          <ul>
            <li>Use our services for any illegal purpose</li>
            <li>Violate any applicable laws or regulations</li>
            <li>Infringe on intellectual property rights</li>
            <li>Transmit malicious code or interfere with our systems</li>
            <li>Attempt to gain unauthorized access to our services</li>
          </ul>

          <h2>5. Pricing and Payments</h2>
          <p>
            Subscription fees are billed monthly or annually based on your selected plan. 
            Prices are subject to change with 30 days notice. Refunds are handled on a case-by-case basis.
          </p>

          <h2>6. Data and Privacy</h2>
          <p>
            Your use of our services is also governed by our Privacy Policy. 
            You retain ownership of your product data. We process data as described in our Privacy Policy.
          </p>

          <h2>7. Intellectual Property</h2>
          <p>
            Agentic Commerce and its original content, features, and functionality are owned by us 
            and are protected by international copyright, trademark, and other intellectual property laws.
          </p>

          <h2>8. Termination</h2>
          <p>
            We may terminate or suspend your account immediately, without prior notice, for conduct that we believe 
            violates these Terms or is harmful to other users, us, or third parties.
          </p>

          <h2>9. Limitation of Liability</h2>
          <p>
            To the maximum extent permitted by law, Agentic Commerce shall not be liable for any indirect, 
            incidental, special, consequential, or punitive damages resulting from your use of the service.
          </p>

          <h2>10. Changes to Terms</h2>
          <p>
            We reserve the right to modify these terms at any time. We will notify users of any material changes 
            via email or through our service.
          </p>

          <h2>11. Contact Us</h2>
          <p>
            For questions about these Terms, contact us at:<br />
            Email: legal@agentic-commerce.com
          </p>
        </div>
      </div>
    </div>
  )
}
