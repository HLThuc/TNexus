FROM iegomez/mosquitto-go-auth:3.0.0-mosquitto_2.0.18

ARG REBUILD_PLUGIN=false
ARG BACKEND_USERNAME=mosquitto
ENV REBUILD=$REBUILD_PLUGIN
ENV BACKEND_USERNAME=$BACKEND_USERNAME

COPY mosquitto.conf /etc/mosquitto/mosquitto.conf

USER root
WORKDIR /app

COPY plugins .
RUN chmod +x setup.sh && ./setup.sh
USER mosquitto
