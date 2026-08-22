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

# Install PHP dependencies
# --prefer-source avoids the api.github.com dist zipball (which can 504 under rate limits)
RUN composer install --no-dev --optimize-autoloader --prefer-source

# Install and build frontend
RUN npm ci && npm run build

EXPOSE $PORT

COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh

ENTRYPOINT ["docker-entrypoint.sh"]
