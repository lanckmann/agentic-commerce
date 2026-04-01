import { NextRequest, NextResponse } from 'next/server'

const RESEND_API_KEY = process.env.RESEND_API_KEY
const RESEND_AUDIENCE_ID = process.env.RESEND_AUDIENCE_ID

export async function POST(request: NextRequest) {
  try {
    const { token } = await request.json()

    if (!token) {
      return NextResponse.json(
        { error: 'Confirmation token is required' },
        { status: 400 }
      )
    }

    let email: string
    try {
      const decoded = Buffer.from(token, 'base64').toString('utf-8')
      const [decodedEmail, timestamp] = decoded.split(':')
      
      if (!decodedEmail || !decodedEmail.includes('@')) {
        throw new Error('Invalid email in token')
      }

      const tokenAge = Date.now() - parseInt(timestamp, 10)
      const maxAge = 7 * 24 * 60 * 60 * 1000
      
      if (tokenAge > maxAge) {
        return NextResponse.json(
          { error: 'This confirmation link has expired. Please subscribe again.' },
          { status: 400 }
        )
      }

      email = decodedEmail
    } catch {
      return NextResponse.json(
        { error: 'Invalid confirmation link' },
        { status: 400 }
      )
    }

    if (!RESEND_API_KEY || !RESEND_AUDIENCE_ID) {
      return NextResponse.json({
        success: true,
        message: 'Your email has been confirmed! We\'ll notify you when we launch.',
      })
    }

    const response = await fetch(`https://api.resend.com/audiences/${RESEND_AUDIENCE_ID}/contacts`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${RESEND_API_KEY}`,
      },
    })

    if (response.ok) {
      const data = await response.json()
      const contact = data.data?.find((c: { email: string }) => c.email === email)
      
      if (contact) {
        await fetch(`https://api.resend.com/audiences/${RESEND_AUDIENCE_ID}/contacts/${contact.id}`, {
          method: 'PATCH',
          headers: {
            'Authorization': `Bearer ${RESEND_API_KEY}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            unsubscribed: false,
            first_name: 'Confirmed',
          }),
        })
      }
    }

    return NextResponse.json({
      success: true,
      message: 'Your email has been confirmed! We\'ll notify you when we launch.',
    })

  } catch (error) {
    console.error('Confirm error:', error)
    return NextResponse.json(
      { error: 'An unexpected error occurred. Please try again.' },
      { status: 500 }
    )
  }
}
