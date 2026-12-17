# syntax=docker/dockerfile:1
# Built and pushed to GHCR by .github/workflows/deploy-backend.yml for linux/amd64 and linux/arm64
# (Oracle Ampere A1). The build stage runs natively on the CI machine; the dependencies are pure JS,
# so the output is copied unchanged into the target-arch runtime image (no emulation needed).
FROM --platform=$BUILDPLATFORM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine
ENV NODE_ENV=production PORT=4000
WORKDIR /app
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY seed ./seed
USER node
EXPOSE 4000
# Alpine's Node image ships BusyBox wget, not curl. Healthy = API up and Mongo reachable.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4000/api/health >/dev/null || exit 1
CMD ["node", "dist/server.js"]
