FROM node:24-bookworm-slim AS package
WORKDIR /build
COPY release.tgz release.sha256 ./
RUN sha256sum -c release.sha256 && tar --no-same-owner -xzf release.tgz && rm release.tgz release.sha256 \
    && npm install -g pnpm@11.25.0 --ignore-scripts --no-fund --no-audit \
    && pnpm --filter '@codex-table/server...' install --prod --ignore-scripts --frozen-lockfile

FROM node:24-bookworm-slim
WORKDIR /game
ENV NODE_ENV=production CODEX_DATA_DIR=/tmp/lantern/chronicles
COPY --from=package --chown=node:node /build/ ./
COPY --chown=node:node gateway.mjs ./
USER node
EXPOSE 10000
CMD ["node","--max-old-space-size=300","--conditions=codex-build","gateway.mjs"]
