FROM node:22-alpine

WORKDIR /app

# Install dependencies first for better caching
COPY package*.json ./
RUN npm ci --omit=dev

# Copy application files
COPY config.js index.js parser.js haDiscovery.js ./

# Modbus TCP standard port
EXPOSE 502

CMD ["node", "index.js"]
