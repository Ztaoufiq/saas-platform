FROM node:22-bookworm

RUN apt-get update && apt-get install -y \
    curl \
    git \
    ca-certificates \
    unzip \
    gosu \
    && rm -rf /var/lib/apt/lists/*

RUN useradd -ms /bin/bash devuser

# Installation d'OpenCode
USER devuser
WORKDIR /home/devuser

RUN curl -fsSL https://opencode.ai/install | bash

ENV PATH="/home/devuser/.opencode/bin:${PATH}"

USER root

COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh

RUN chmod +x /usr/local/bin/docker-entrypoint.sh

WORKDIR /workspace

ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]

CMD ["sleep", "infinity"]