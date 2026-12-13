FROM node:22-alpine AS build

WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .

RUN rm -f .env.example

ARG VITE_COMMIT_HASH=unknown VITE_SHOW_PLACEHOLDER=false VITE_JELLYFIN_SERVER_URL=""
ENV VITE_COMMIT_HASH=$VITE_COMMIT_HASH VITE_SHOW_PLACEHOLDER=$VITE_SHOW_PLACEHOLDER VITE_JELLYFIN_SERVER_URL=$VITE_JELLYFIN_SERVER_URL
RUN npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
COPY --from=build /app/build ./build
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/rewind-features.json ./rewind-features.json
RUN mkdir -p /app/data/rewind-reports && chown -R node:node /app/data
USER node
EXPOSE 3000
CMD ["node", "build"]
