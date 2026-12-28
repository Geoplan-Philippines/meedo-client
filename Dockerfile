FROM node:24-alpine AS base
WORKDIR /app
RUN apk add --no-cache libc6-compat

FROM base AS installer
# The team's package manager, at a fixed version. bun.lock decides every dependency version.
COPY --from=oven/bun:1.4.5-alpine /usr/local/bin/bun /usr/local/bin/bun
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

FROM installer AS builder
COPY . .
ARG API_BASE_URL=https://meedo-v3-api-stg.geoplanph.com/api/v1
ARG ONBOARDING_URL=
RUN node scripts/configure-api-url.cjs "$API_BASE_URL"
RUN npm run build

FROM nginx:alpine AS runner
COPY --from=builder /app/dist/meedo-v3/browser /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
