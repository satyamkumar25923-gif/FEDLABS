import { NextAuthOptions } from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import GoogleProvider from 'next-auth/providers/google';
import GitHubProvider from 'next-auth/providers/github';
import { PrismaAdapter } from '@auth/prisma-adapter';
import bcrypt from 'bcryptjs';
import { prisma } from './prisma';
import { consumeAuthToken, consumeEmailSignInCode } from './tokens';
import { sendWelcomeEmail } from './email';

declare module 'next-auth' {
  interface Session {
    user: {
      id: string;
      email: string;
      name?: string | null;
      image?: string | null;
    };
  }
  interface User {
    id: string;
    email: string;
    name?: string | null;
    image?: string | null;
    passwordHash?: string | null;
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    id: string;
  }
}

export async function authorizeEmailOtp(
  credentials?: Record<string, string>
) {
  const normalizedEmail = credentials?.email?.trim().toLowerCase();
  if (!normalizedEmail) {
    throw new Error('Email is required');
  }

  const hasToken = Boolean(credentials?.token?.trim());
  const hasCode = Boolean(credentials?.code?.trim());
  if (!hasToken && !hasCode) {
    throw new Error('Verification code or sign-in link is required');
  }

  const verification = hasToken
    ? await consumeAuthToken('signin-link', credentials!.token!.trim())
    : await consumeEmailSignInCode(normalizedEmail, credentials!.code!.trim());

  if (!verification.valid) {
    throw new Error(verification.reason);
  }

  if (verification.email !== normalizedEmail) {
    throw new Error('Sign-in link does not match this email address');
  }

  let user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
  });

  let isNewUser = false;
  if (!user) {
    const inferredName = normalizedEmail
      .split('@')[0]
      .replace(/[._-]+/g, ' ')
      .replace(/\b\w/g, (ch) => ch.toUpperCase())
      .slice(0, 80);

    user = await prisma.user.create({
      data: {
        email: normalizedEmail,
        name: inferredName || null,
        emailVerified: new Date(),
      },
    });
    isNewUser = true;
  } else if (!user.emailVerified) {
    user = await prisma.user.update({
      where: { id: user.id },
      data: { emailVerified: new Date() },
    });
  }

  if (isNewUser) {
    sendWelcomeEmail({
      to: user.email,
      name: user.name || user.email.split('@')[0],
    }).catch((err) => console.error('[EmailSignIn] Failed to send welcome email:', err));
  }

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    image: user.image,
  };
}

const providers: NextAuthOptions['providers'] = [
  CredentialsProvider({
    name: 'credentials',
    credentials: {
      email: { label: 'Email', type: 'email' },
      password: { label: 'Password', type: 'password' },
    },
    async authorize(credentials) {
      if (!credentials?.email || !credentials?.password) {
        throw new Error('Email and password are required');
      }

      const normalizedEmail = credentials.email.trim().toLowerCase();
      const user = await prisma.user.findUnique({
        where: { email: normalizedEmail },
      });

      if (!user) {
        throw new Error('Invalid email or password');
      }

      if (!user.passwordHash) {
        throw new Error(
          'This account uses passwordless or social sign-in. Use "Email Code" or reset your password.'
        );
      }

      const isValid = await bcrypt.compare(credentials.password, user.passwordHash);
      if (!isValid) {
        throw new Error('Invalid email or password');
      }

      return {
        id: user.id,
        email: user.email,
        name: user.name,
        image: user.image,
      };
    },
  }),
  CredentialsProvider({
    id: 'email-otp',
    name: 'Email Code',
    credentials: {
      email: { label: 'Email', type: 'email' },
      code: { label: 'Verification Code', type: 'text' },
      token: { label: 'Magic Token', type: 'text' },
    },
    authorize: authorizeEmailOtp,
  }),
];

if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
  providers.push(
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    })
  );
}

if (process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET) {
  providers.push(
    GitHubProvider({
      clientId: process.env.GITHUB_CLIENT_ID,
      clientSecret: process.env.GITHUB_CLIENT_SECRET,
    })
  );
}

export const authOptions: NextAuthOptions = {
  adapter: PrismaAdapter(prisma) as NextAuthOptions['adapter'],
  session: {
    strategy: 'jwt',
    maxAge: 30 * 24 * 60 * 60,
  },
  pages: {
    signIn: '/auth/signin',
    error: '/auth/error',
  },
  providers,
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.id;
      }
      return session;
    },
  },
  events: {
    async createUser({ user }) {
      console.log('New user created:', user.email);
    },
  },
  debug: process.env.NODE_ENV === 'development',
};
