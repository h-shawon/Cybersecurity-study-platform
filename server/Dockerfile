FROM node:22-alpine

WORKDIR /app

# Install dependencies first for better layer caching
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# App source
COPY . .

EXPOSE 5000

# On start: wait-free ingest is handled inside the app (idempotent), then serve.
CMD ["node", "src/index.js"]
