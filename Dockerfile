FROM node:24-bookworm-slim
WORKDIR /app
RUN mkdir -p /data && chown node:node /data && chmod 700 /data
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY migrations ./migrations
COPY src ./src
ARG SOURCE_COMMIT=unknown
ENV SOURCE_COMMIT=$SOURCE_COMMIT
ENV NODE_ENV=production
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node","src/server.mjs"]
