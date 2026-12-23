// Standalone test script to verify your Resend API key from .env
// Run with: node sendEmail.js

const fs = require('fs');
const path = require('path');
const { Resend } = require('resend');

// Load .env without needing external dotenv package (works in all Node versions)
if (typeof process.loadEnvFile === 'function') {
  try {
    process.loadEnvFile(path.join(__dirname, '.env'));
  } catch {
    // Ignore if .env is not present and env vars are provided directly
  }
} else {
  const envPath = path.join(__dirname, '.env');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (match && !process.env[match[1]]) {
        process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, '');
      }
    }
  }
}

const apiKey = process.env.RESEND_API_KEY;
if (!apiKey || apiKey === 're_your_actual_api_key') {
  console.error('Missing valid RESEND_API_KEY in .env');
  process.exit(1);
}

const resend = new Resend(apiKey);

async function main() {
  const to = process.argv[2] || 'delivered@resend.dev';
  const from = process.env.EMAIL_FROM || 'Unify <onboarding@resend.dev>';

  const { data, error } = await resend.emails.send({
    from,
    to: [to],
    subject: 'FED Labs / Unify - Resend Test Email',
    html: '<h1>Hello from FED Labs!</h1><p>Your Resend API key is connected and working.</p>',
  });

  if (error) {
    console.error('Failed to send email:', error);
    process.exit(1);
  }

  console.log('Email sent successfully:', data);
}

main();
