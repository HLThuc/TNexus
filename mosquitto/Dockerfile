FROM eclipse-mosquitto:2.1.4-alpine AS dev
USER root
WORKDIR /app
ARG REBUILD_PLUGIN=false
COPY plugins .    
RUN mkdir -p build && \
    apk update && \
    if [ "$REBUILD_PLUGIN" = "true" ]; then \
        apk add --no-cache cmake build-base pkgconf mosquitto-dev \
        curl-dev ca-certificates libstdc++ libgcc && \
        cd build && cmake .. && make; \
    else \
        apk add ca-certificates libcurl libstdc++ libgcc && \
        cp mosquitto_bridge.so build/; \
    fi && \
    chown -R 1883:1883 .
USER mosquitto

FROM eclipse-mosquitto:2.1.4-alpine AS prod
USER root
WORKDIR /app
RUN apk update && \
    apk add --no-cache ca-certificates libcurl libstdc++ libgcc && \
    mkdir -p build
COPY --chown=1883:1883 plugins/mosquitto_bridge.so build/
USER mosquitto
