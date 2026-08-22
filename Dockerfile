FROM php:8.2-cli

# Install system dependencies
RUN apt-get update && apt-get install -y \
    git curl libpng-dev libonig-dev libxml2-dev zip unzip \
    libpq-dev libzip-dev nodejs npm ca-certificates \
    && update-ca-certificates \
    && docker-php-ext-install pdo pdo_mysql pdo_pgsql mbstring exif pcntl bcmath gd zip sockets

# Install Composer
COPY --from=composer:latest /usr/bin/composer /usr/bin/composer

WORKDIR /app

COPY . .

# Ensure no local .env is baked into the image (Render env vars are used at runtime)
RUN rm -f /app/.env /app/.env.* || true

ENV COMPOSER_PROCESS_TIMEOUT=600
ENV COMPOSER_MEMORY_LIMIT=-1

# Install PHP dependencies.
# Retry up to 5 times: GitHub's API (api.github.com) intermittently returns 504,
# which would otherwise fail the whole build and leave the old image deployed.
RUN for i in 1 2 3 4 5; do \
      composer install --no-dev --optimize-autoloader --prefer-source && break || \
      (echo "composer install attempt $i failed, retrying..." && sleep 15); \
    done

# Install and build frontend
RUN npm ci && npm run build

EXPOSE $PORT

COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh

ENTRYPOINT ["docker-entrypoint.sh"]
