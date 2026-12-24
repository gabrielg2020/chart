FROM node:24-alpine AS manifests
WORKDIR /repo
COPY package.json package-lock.json ./
COPY packages/catalogue/package.json packages/catalogue/
COPY packages/contract/package.json packages/contract/
COPY packages/diagram/package.json packages/diagram/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/

FROM manifests AS build
RUN --mount=type=cache,target=/root/.npm npm ci --ignore-scripts --no-audit --no-fund
COPY tsconfig.base.json ./
COPY packages packages
COPY apps apps
RUN npm run build

FROM manifests AS runtime-modules
RUN --mount=type=cache,target=/root/.npm \
	npm ci --omit=dev --ignore-scripts --no-audit --no-fund -w @chart/api
# The bundle already holds the workspace packages, and better-sqlite3 carries C source it no longer needs.
RUN rm -rf node_modules/@chart node_modules/better-sqlite3/deps node_modules/better-sqlite3/src

FROM node:24-alpine
ENV NODE_ENV=production \
	HOST=0.0.0.0 \
	DATABASE_PATH=/data/chart.db \
	MIGRATIONS_DIR=/app/drizzle \
	WEB_DIR=/app/web \
	ICONS_DIR=/app/icons \
	FONTS_DIR=/app/fonts
WORKDIR /app
COPY --from=runtime-modules /repo/node_modules ./node_modules
COPY apps/api/package.json ./
COPY apps/api/drizzle ./drizzle
COPY packages/catalogue/icons ./icons
COPY packages/diagram/fonts ./fonts
COPY --from=build /repo/apps/web/dist ./web
COPY --from=build /repo/apps/api/dist ./dist
USER node
EXPOSE 8788
HEALTHCHECK --interval=60s --timeout=10s --start-period=60s --start-interval=2s --retries=3 \
	CMD ["node", "-e", "require('node:http').get({ host: '127.0.0.1', port: process.env.PORT || 8788, path: '/api/health' }, (res) => process.exit(res.statusCode === 200 ? 0 : 1)).on('error', () => process.exit(1))"]
CMD ["node", "dist/index.js"]
