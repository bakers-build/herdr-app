# What a real Herdr window with the mod needs, like CI's job `e2e` (.github/workflows/ci.yml), plus
# ImageMagick to read the screen. scripts/shots/take.js builds it; the repository is mounted, not copied.
FROM oven/bun:1.4.4 AS bun
FROM node:24-bookworm-slim AS node
FROM docker:cli AS docker

FROM ubuntu:24.04
RUN apt-get update -q \
  && DEBIAN_FRONTEND=noninteractive apt-get install -y -q --no-install-recommends \
    libxkbcommon0 libxkbcommon-x11-0 libxcb1 libwayland-client0 \
    libvulkan1 mesa-vulkan-drivers libfontconfig1 libfreetype6 xvfb xauth xdotool \
    ca-certificates git imagemagick \
  && rm -rf /var/lib/apt/lists/*
COPY --from=bun /usr/local/bin/bun /usr/local/bin/bun
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm
COPY --from=docker /usr/local/bin/docker /usr/local/bin/docker
# A run's VM reads TLS through its own certificate authority; elsewhere the secret is absent.
RUN --mount=type=secret,id=ca \
  if [ -s /run/secrets/ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/ca; fi; \
  npm install -g @bakers-build/bakers@next && bakers --version
