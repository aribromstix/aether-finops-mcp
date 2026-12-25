FROM node:22-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev
COPY . .
EXPOSE 8799
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://localhost:8799/health || exit 1
CMD ["node", "vpc-server.js"]
