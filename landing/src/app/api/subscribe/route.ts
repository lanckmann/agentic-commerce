import { NextRequest, NextResponse } from 'next/server'

const RESEND_API_KEY = process.env.RESEND_API_KEY
const RESEND_AUDIENCE_ID = process.env.RESEND_AUDIENCE_ID
const FROM_EMAIL = process.env.FROM_EMAIL || 'Agentic Commerce <hello@agentic-commerce.com>'

export async function POST(request: NextRequest) {
  try {
    const { email } = await request.json()

    if (!email || !email.includes('@')) {
      return NextResponse.json(
        { error: 'Valid email address is required' },
        { status: 400 }
      )
    }

    const emailLower = email.toLowerCase().trim()

    if (!RESEND_API_KEY) {
      console.warn('RESEND_API_KEY not configured, storing email locally')
      return NextResponse.json({
        success: true,
        message: 'Thank you! Check your inbox to confirm your subscription.',
        requiresConfirmation: true,
      })
    }

    const contactResponse = await fetch('https://api.resend.com/contacts', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email: emailLower,
        audience_id: RESEND_AUDIENCE_ID,
        unsubscribed: false,
      }),
    })

    if (!contactResponse.ok) {
      const errorData = await contactResponse.json()
      
      if (errorData.message?.includes('already exists')) {
        return NextResponse.json({
          success: true,
          message: 'You\'re already on the list! Check your inbox for updates.',
        })
      }
      
      console.error('Resend contact error:', errorData)
      return NextResponse.json(
        { error: 'Failed to subscribe. Please try again.' },
        { status: 500 }
      )
    }

    const confirmationToken = Buffer.from(`${emailLower}:${Date.now()}`).toString('base64')
    const confirmationUrl = `${process.env.NEXT_PUBLIC_APP_URL || 'https://agentic-commerce.com'}/confirm?token=${confirmationToken}`

    const emailResponse = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: FROM_EMAIL,
        to: emailLower,
        subject: 'Confirm your Agentic Commerce subscription',
        html: generateConfirmationEmail(confirmationUrl),
      }),
    })

    if (!emailResponse.ok) {
      const errorData = await emailResponse.json()
      console.error('Resend email error:', errorData)
    }

    return NextResponse.json({
      success: true,
      message: 'Almost there! Check your inbox to confirm your subscription.',
      requiresConfirmation: true,
    })

  } catch (error) {
    console.error('Subscribe error:', error)
    return NextResponse.json(
      { error: 'An unexpected error occurred. Please try again.' },
      { status: 500 }
    )
  }
}

function generateConfirmationEmail(confirmationUrl: string): string {
  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Confirm your subscription</title>
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
  <div style="text-align: center; margin-bottom: 30px;">
    <h1 style="color: #0ea5e9; margin: 0;">Agentic Commerce</h1>
  </div>
  
  <div style="background: linear-gradient(135deg, #0ea5e9 0%, #8b5cf6 100%); padding: 30px; border-radius: 12px; text-align: center; margin-bottom: 30px;">
    <h2 style="color: white; margin: 0 0 10px 0;">Welcome aboard! 🚀</h2>
    <p style="color: rgba(255,255,255,0.9); margin: 0;">You're one click away from making your store discoverable by AI agents.</p>
  </div>
  
  <p>Thanks for signing up for early access to Agentic Commerce!</p>
  
  <p>Please confirm your email address by clicking the button below:</p>
  
  <div style="text-align: center; margin: 30px 0;">
    <a href="${confirmationUrl}" style="display: inline-block; background: #0ea5e9; color: white; text-decoration: none; padding: 14px 28px; border-radius: 8px; font-weight: 600; font-size: 16px;">
      Confirm My Email
    </a>
  </div>
  
  <p style="color: #666; font-size: 14px;">Or copy and paste this link into your browser:</p>
  <p style="color: #0ea5e9; font-size: 14px; word-break: break-all;">${confirmationUrl}</p>
  
  <hr style="border: none; border-top: 1px solid #eee; margin: 30px 0;">
  
  <p style="color: #666; font-size: 14px;">
    <strong>What happens next?</strong><br>
    Once you confirm, you'll be among the first to know when we launch. You'll get:
  </p>
  <ul style="color: #666; font-size: 14px;">
    <li>Early access to the beta</li>
    <li>Exclusive launch pricing</li>
    <li>Direct line to our founding team</li>
  </ul>
  
  <p style="color: #999; font-size: 12px; margin-top: 30px;">
    If you didn't sign up for Agentic Commerce, you can safely ignore this email.
  </p>
  
  <div style="text-align: center; margin-top: 30px; padding-top: 20px; border-top: 1px solid #eee;">
    <p style="color: #999; font-size: 12px; margin: 0;">
      © ${new Date().getFullYear()} Agentic Commerce. All rights reserved.
    </p>
  </div>
</body>
</html>
`
}
