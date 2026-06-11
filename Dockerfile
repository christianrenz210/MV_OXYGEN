FROM php:8.2-cli

# Install system dependencies
RUN apt-get update && apt-get install -y \
    git curl libpng-dev libonig-dev libxml2-dev zip unzip \
    libpq-dev libzip-dev nodejs npm \
    && docker-php-ext-install pdo pdo_mysql pdo_pgsql mbstring exif pcntl bcmath gd zip

# Install Composer
COPY --from=composer:latest /usr/bin/composer /usr/bin/composer

WORKDIR /app

COPY . .

# Install PHP dependencies
RUN composer install --no-dev --optimize-autoloader

# Install and build frontend
RUN npm ci && npm run build

# Generate app key
RUN php artisan key:generate

# Cache
RUN php artisan config:cache && php artisan route:cache && php artisan view:cache

# Storage link
RUN php artisan storage:link

EXPOSE $PORT

CMD php artisan serve --host=0.0.0.0 --port=$PORT
