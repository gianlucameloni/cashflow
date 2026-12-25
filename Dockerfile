FROM docker.io/library/node:24-bookworm-slim AS dependencies
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM dependencies AS build
COPY . .
RUN npm run build && npm prune --omit=dev

FROM docker.io/library/node:24-bookworm-slim
WORKDIR /app
RUN mkdir /data && chown node:node /data
COPY package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist-server ./dist-server
COPY --from=build /app/dist ./dist
ARG CASHFLOW_VERSION=0.0.0-dev
ARG CASHFLOW_COMMIT=local
ENV DATA_DIR=/data HOST=0.0.0.0 NODE_ENV=production \
    CASHFLOW_VERSION=${CASHFLOW_VERSION} CASHFLOW_COMMIT=${CASHFLOW_COMMIT}
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD ["node","-e","fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1))"]
CMD ["node","dist-server/server.js"]
