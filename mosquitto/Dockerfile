FROM iegomez/mosquitto-go-auth:3.0.0-mosquitto_2.0.18 AS dev
USER root
WORKDIR /app
ARG REBUILD_PLUGIN=false
COPY plugins .    
RUN mkdir -p build && \
    apt-get update --allow-releaseinfo-change && \
    if [ "$REBUILD_PLUGIN" = "true" ]; then \
        apt-get install --no-install-recommends -y cmake build-essential pkg-config libmosquitto-dev \
        ca-certificates libcurl4-openssl-dev && \
        cd build && cmake .. && make; \
    else \
        apt-get install ca-certificates libcurl4 -y  && \
        cp mosquitto_bridge.so build/; \
    fi && \
    rm -rf /var/lib/apt/lists/*
USER mosquitto

FROM iegomez/mosquitto-go-auth:3.0.0-mosquitto_2.0.18 AS prod
USER root
WORKDIR /app
RUN apt-get update --allow-releaseinfo-change && \
    apt-get install --no-install-recommends -y ca-certificates libcurl4 && \
    mkdir -p build && \
    rm -rf /var/lib/apt/lists/*
COPY --chown=mosquitto:mosquitto plugins/mosquitto_bridge.so build/
USER mosquitto
