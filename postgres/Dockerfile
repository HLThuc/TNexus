FROM timescale/timescaledb:latest-pg16

# Create directory for initialization scripts
RUN mkdir -p /docker-entrypoint-initdb.d

# Copy custom SQL scripts if needed
# COPY init-scripts/*.sql /docker-entrypoint-initdb.d/

# Set environment variables for PostgreSQL
ENV POSTGRES_DB=t_iot_db
ENV POSTGRES_USER=postgres
ENV POSTGRES_PASSWORD=password

EXPOSE 5432

# Default command to run PostgreSQL
CMD ["postgres"]