FROM node:20-alpine

WORKDIR /app

COPY package*.json ./
RUN if [ -f package-lock.json ]; then npm ci --omit=dev; else npm install --omit=dev; fi

COPY --chown=node:node . .

RUN mkdir -p uploads logs && chown -R node:node uploads logs

USER node

EXPOSE 3000

CMD ["node", "server.js"]
