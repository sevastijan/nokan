# Use multi-stage build to keep the runtime image slim
FROM node:20-slim AS deps
WORKDIR /app

# Install dependencies; postinstall runs `prisma generate`, which needs the schema
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
RUN npm ci

FROM node:20-slim AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Public values inlined into the browser bundle at build time (not secrets)
ARG NEXT_PUBLIC_APP_URL
ARG NEXT_PUBLIC_GOOGLE_CLIENT_ID
ARG NEXT_PUBLIC_VAPID_PUBLIC_KEY
ENV NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL \
    NEXT_PUBLIC_GOOGLE_CLIENT_ID=$NEXT_PUBLIC_GOOGLE_CLIENT_ID \
    NEXT_PUBLIC_VAPID_PUBLIC_KEY=$NEXT_PUBLIC_VAPID_PUBLIC_KEY

# The generated Prisma client is not in the build context (gitignored), so generate it here
RUN npx prisma generate && npm run build

# One-off image that applies database migrations (`docker run --rm -e DATABASE_URL=... nokan-migrate`)
FROM node:20-slim AS migrate
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json prisma.config.ts ./
COPY prisma ./prisma
COPY scripts ./scripts
CMD ["npx", "prisma", "migrate", "deploy"]

FROM node:20-slim AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
# Next standalone binds to $HOSTNAME, which Docker sets to the container id; listen on all interfaces
ENV HOSTNAME=0.0.0.0
# Uploaded files (mount a volume here)
ENV STORAGE_DIR=/app/storage

# Don't run as root
RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs
RUN mkdir -p /app/storage && chown nextjs:nodejs /app/storage

# Copy the standalone build
COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
# Pinned FA(3) schema for XSD validation of invoices before they go to KSeF (packages/ksef)
COPY --from=builder /app/packages/ksef/schemas ./packages/ksef/schemas
# Invoice PDF fonts (server/invoicing/pdf/render reads assets/fonts from the working directory)
COPY --from=builder /app/assets ./assets

USER nextjs

VOLUME ["/app/storage"]
EXPOSE 3000

CMD ["node", "server.js"]
