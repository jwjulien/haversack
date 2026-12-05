# Stage 1: Build the SolidJS + Vite PWA frontend
FROM node:24-alpine AS frontend
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY index.html tsconfig.json vite.config.ts ./
COPY public ./public
COPY src ./src

RUN npm run build

# Stage 2: Single-container PocketBase serving API, Admin UI, and static PWA
FROM alpine:3.21 AS runtime
ARG PB_VERSION=0.43.0
ARG TARGETARCH=amd64

RUN apk add --no-cache ca-certificates curl unzip tzdata

ADD https://ganigeorgiev.com/meta/pocketbase/pocketbase/download/v${PB_VERSION}/pocketbase_${PB_VERSION}_linux_${TARGETARCH}.zip /tmp/pb.zip
RUN unzip /tmp/pb.zip -d /pb/ && rm -f /tmp/pb.zip && chmod +x /pb/pocketbase

WORKDIR /pb

COPY --from=frontend /app/dist /pb/pb_public
COPY server/pb_migrations /pb/pb_migrations
COPY server/pb_hooks /pb/pb_hooks

EXPOSE 8090

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD curl -fsS http://127.0.0.1:8090/api/health || exit 1

CMD ["/pb/pocketbase", "serve", "--http=0.0.0.0:8090"]
