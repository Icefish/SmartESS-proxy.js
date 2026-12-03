# SmartESS-proxy.js

Node.js implementation of SmartESS (PowMr) to MQTT proxy.

## Features
- Low Resource Usage: ~20MB RAM vs 150MB+ in Java
- Non-blocking event-driven TCP server & client
- Supports Local-Only mode (FAKE_CLIENT=true) and Transparent Cloud Proxy mode (FAKE_CLIENT=false)
- Docker & Docker Compose ready

## Quick Start (Docker)
```bash
docker compose up -d --build
```

## Local Run
```bash
npm install
npm start
```
