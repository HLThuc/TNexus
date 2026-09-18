FROM timescale/timescaledb:2.30.1-pg16

# Create directory for initialization scripts
RUN mkdir -p /docker-entrypoint-initdb.d

# Copy custom SQL scripts if needed
# COPY init-scripts/*.sql /docker-entrypoint-initdb.d/

EXPOSE 5432

# Default command to run PostgreSQL
CMD ["postgres"]