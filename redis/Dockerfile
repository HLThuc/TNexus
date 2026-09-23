FROM redis/redis-stack-server

# Create a directory for Redis configuration
RUN mkdir -p /etc/redis

# Copy custom Redis config if exists
COPY redis.conf /etc/redis/redis.conf

# Expose default Redis port
EXPOSE 6379

# Set the command to run Redis with our config
CMD ["redis-server", "/etc/redis/redis.conf"]