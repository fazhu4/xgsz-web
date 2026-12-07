SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `site_market_price_history` (
 `id` VARCHAR(100) PRIMARY KEY,
 `item_id` VARCHAR(100) NOT NULL,
 `category` VARCHAR(30) NOT NULL,
 `metric` VARCHAR(40) NOT NULL,
 `basis` VARCHAR(40) NOT NULL,
 `price_date` VARCHAR(20) NOT NULL,
 `price` DECIMAL(14,2),
 `min_price` DECIMAL(14,2),
 `max_price` DECIMAL(14,2),
 `price_status` VARCHAR(20) NOT NULL DEFAULT 'fixed',
 `unit` VARCHAR(30) NOT NULL,
 `source` VARCHAR(40) NOT NULL DEFAULT 'site',
 `note` VARCHAR(200) NOT NULL DEFAULT '',
 `version` BIGINT NOT NULL DEFAULT 1,
 `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 `updated_at` TIMESTAMP(6) DEFAULT CURRENT_TIMESTAMP(6),
 UNIQUE KEY `uk_market_price_point` (`item_id`, `metric`, `basis`, `price_date`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
