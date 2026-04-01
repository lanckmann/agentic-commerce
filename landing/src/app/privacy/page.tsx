import { Metadata } from 'next'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'

export const metadata: Metadata = {
  title: 'Privacy Policy | Agentic Commerce',
  description: 'Privacy Policy for Agentic Commerce - Learn how we collect, use, and protect your data.',
}

export default function PrivacyPage() {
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

        <h1 className="text-4xl font-bold text-gray-900 mb-8">Privacy Policy</h1>
        
        <div className="bg-white rounded-2xl shadow-sm p-8 prose prose-gray max-w-none">
          <p className="text-gray-500 mb-8">Last updated: {new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}</p>

          <h2>1. Introduction</h2>
          <p>
            Agentic Commerce ("we", "our", or "us") respects your privacy and is committed to protecting your personal data. 
            This privacy policy explains how we collect, use, and safeguard your information when you use our services.
          </p>

          <h2>2. Information We Collect</h2>
          <h3>2.1 Information You Provide</h3>
          <ul>
            <li>Email address when you subscribe to our newsletter or create an account</li>
            <li>Business information when you connect your Shopify store</li>
            <li>Payment information processed securely through our payment providers</li>
          </ul>

          <h3>2.2 Information Collected Automatically</h3>
          <ul>
            <li>Device and browser information</li>
            <li>IP address and location data</li>
            <li>Usage data and analytics</li>
            <li>Cookies and similar technologies</li>
          </ul>

          <h2>3. How We Use Your Information</h2>
          <p>We use your information to:</p>
          <ul>
            <li>Provide and maintain our services</li>
            <li>Process transactions and send related information</li>
            <li>Send promotional communications (with your consent)</li>
            <li>Improve our services and develop new features</li>
            <li>Comply with legal obligations</li>
          </ul>

          <h2>4. Data Sharing</h2>
          <p>
            We do not sell your personal data. We may share your information with:
          </p>
          <ul>
            <li>Service providers who assist in our operations</li>
            <li>AI agent platforms (only product data you choose to expose)</li>
            <li>Legal authorities when required by law</li>
          </ul>

          <h2>5. Your Rights (GDPR)</h2>
          <p>Under GDPR, you have the right to:</p>
          <ul>
            <li>Access your personal data</li>
            <li>Rectify inaccurate data</li>
            <li>Request deletion of your data</li>
            <li>Object to processing</li>
            <li>Data portability</li>
            <li>Withdraw consent at any time</li>
          </ul>

          <h2>6. Cookies</h2>
          <p>
            We use cookies for essential functionality, analytics, and to improve your experience. 
            You can manage your cookie preferences through our cookie banner.
          </p>

          <h2>7. Data Security</h2>
          <p>
            We implement appropriate technical and organizational measures to protect your data, 
            including encryption, secure servers, and regular security audits.
          </p>

          <h2>8. Data Retention</h2>
          <p>
            We retain your data only as long as necessary to provide our services or as required by law. 
            You can request deletion of your data at any time.
          </p>

          <h2>9. Contact Us</h2>
          <p>
            For privacy-related inquiries, contact us at:<br />
            Email: privacy@agentic-commerce.com
          </p>
        </div>
      </div>
    </div>
  )
}
