import type { NextAuthOptions, Session, Account } from 'next-auth';
import type { User } from 'next-auth';
import type { JWT } from 'next-auth/jwt';
import GoogleProvider from 'next-auth/providers/google';
import GitHubProvider from 'next-auth/providers/github';
import CredentialsProvider from 'next-auth/providers/credentials';
import { getDb } from '@/server/db/client';
import { verifyPassword, resolveOAuthUser } from '@/server/services/accounts';

export const authOptions: NextAuthOptions = {
	secret: process.env.NEXTAUTH_SECRET,
	providers: [
		GoogleProvider({
			clientId: process.env.GOOGLE_CLIENT_ID || process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID!,
			clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
		}),
		...(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET
			? [
					GitHubProvider({
						clientId: process.env.GITHUB_CLIENT_ID,
						clientSecret: process.env.GITHUB_CLIENT_SECRET,
					}),
				]
			: []),
		CredentialsProvider({
			name: 'credentials',
			credentials: {
				email: { label: 'Email', type: 'email' },
				password: { label: 'Password', type: 'password' },
			},
			async authorize(credentials) {
				if (!credentials?.email || !credentials?.password) return null;
				return verifyPassword(getDb(), credentials.email, credentials.password);
			},
		}),
	],
	callbacks: {
		async signIn({ user, account }: { user: User; account: Account | null }) {
			const provider = account?.provider;
			if (provider !== 'google' && provider !== 'github') return true;

			try {
				// Replace the provider id with the database UUID so the JWT stores the right id
				user.id = await resolveOAuthUser(getDb(), provider, { providerAccountId: user.id, email: user.email, name: user.name, image: user.image });
				return true;
			} catch (error) {
				// Fail closed: with the provider id in the session every board lookup keyed on user_id would deny access
				console.error('Error in signIn callback:', error);
				return false;
			}
		},

		async redirect({ url, baseUrl }: { url: string; baseUrl: string }) {
			if (url.includes('signout') || url === baseUrl) return baseUrl;
			if (url.startsWith(baseUrl)) return url;
			if (url.startsWith('/')) return `${baseUrl}${url}`;
			return `${baseUrl}/dashboard`;
		},

		async jwt({ token, user }: { token: JWT; user?: User }) {
			if (user) {
				token.id = user.id;
			}

			if (!token.id) {
				console.error('WARNING: JWT token missing user ID!', token);
			}

			return token;
		},

		async session({ session, token }: { session: Session; token: JWT }) {
			if (!token.id) {
				console.error('ERROR: No user ID in JWT token!');
			}

			if (session.user) {
				session.user.id = token.id as string;
			} else {
				console.error('ERROR: Session.user is undefined!');
			}

			return session;
		},
	},
};
