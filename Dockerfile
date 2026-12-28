FROM node:20-alpine
LABEL org.opencontainers.image.source="https://github.com/blureshot/vps-cost-per-spec-compare" \
      org.opencontainers.image.description="Compare VPS and server plans by price per vCPU, GB of RAM, disk and traffic. Offline CLI." \
      org.opencontainers.image.licenses="MIT"
WORKDIR /app
COPY package.json LICENSE ./
COPY compare.js ./
COPY examples ./examples
COPY bin ./bin
USER node
ENTRYPOINT ["node", "/app/bin/vps-compare.js"]
CMD ["--help"]
