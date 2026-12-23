FROM node:22-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --no-audit --no-fund
COPY . .
RUN npm run build && addgroup -S appgroup && adduser -S appuser -G appgroup
USER appuser
CMD ["node", "dist/worker.js"]
