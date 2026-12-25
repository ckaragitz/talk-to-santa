FROM node:22-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build && npm prune --omit=dev

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production PORT=8080
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/server ./server
COPY --from=build /app/agents ./agents
COPY --from=build /app/environments ./environments
COPY --from=build /app/dist ./dist
USER node
EXPOSE 8080
CMD ["node", "--import", "tsx", "server/node.ts"]
