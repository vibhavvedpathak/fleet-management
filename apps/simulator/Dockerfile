FROM node:24-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY server.js ./
COPY public ./public
USER node
# --host 0.0.0.0 lets other containers connect. docker-compose.yml publishes the port on 127.0.0.1 only.
CMD ["node", "server.js", "--host", "0.0.0.0"]
