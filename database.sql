-- Empire Rule (by madhukargumanju) — Full Production MySQL 8.0+ / MariaDB 10.6+ Schema
-- Import via cPanel phpMyAdmin before uploading dist/.

SET NAMES utf8mb4;
SET time_zone = '+00:00';

CREATE TABLE IF NOT EXISTS `users` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `email` VARCHAR(190) NOT NULL,
  `username` VARCHAR(24) NOT NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `role` ENUM('player', 'moderator', 'admin') NOT NULL DEFAULT 'player',
  `ban_status` ENUM('active', 'muted', 'temp_ban', 'perm_ban') NOT NULL DEFAULT 'active',
  `ban_until` DATETIME NULL DEFAULT NULL,
  `ban_reason` VARCHAR(255) NULL DEFAULT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `last_login_at` TIMESTAMP NULL DEFAULT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_users_email` (`email`),
  UNIQUE KEY `uniq_users_username` (`username`),
  KEY `idx_users_role` (`role`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `auth_sessions` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `token_hash` CHAR(64) NOT NULL,
  `expires_at` DATETIME NOT NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_session_token` (`token_hash`),
  KEY `idx_session_user` (`user_id`),
  CONSTRAINT `fk_session_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `player_profiles` (
  `user_id` BIGINT UNSIGNED NOT NULL,
  `avatar_id` VARCHAR(48) NOT NULL DEFAULT 'op-default',
  `level` INT UNSIGNED NOT NULL DEFAULT 1,
  `xp` INT UNSIGNED NOT NULL DEFAULT 0,
  `rank_tier` VARCHAR(32) NOT NULL DEFAULT 'Bronze V',
  `rank_points` INT NOT NULL DEFAULT 1200,
  `season_id` VARCHAR(16) NOT NULL DEFAULT 'S01',
  `bp_cash` INT UNSIGNED NOT NULL DEFAULT 1500,
  `uc_credits` INT UNSIGNED NOT NULL DEFAULT 120,
  `silver_frags` INT UNSIGNED NOT NULL DEFAULT 250,
  `total_matches` INT UNSIGNED NOT NULL DEFAULT 0,
  `total_wins` INT UNSIGNED NOT NULL DEFAULT 0,
  `total_kills` INT UNSIGNED NOT NULL DEFAULT 0,
  `total_damage` INT UNSIGNED NOT NULL DEFAULT 0,
  `equipped_loadout` JSON NOT NULL,
  `claimed_rewards` JSON NOT NULL,
  `owned_properties` JSON NULL,
  `last_ad_claim_at` DATETIME NULL DEFAULT NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`),
  KEY `idx_prof_rp` (`rank_points` DESC),
  CONSTRAINT `fk_profile_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `player_inventory` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `item_id` VARCHAR(64) NOT NULL,
  `category` ENUM('outfit', 'helmet', 'backpack', 'weapon_skin', 'vehicle', 'property', 'battle_pass', 'emote') NOT NULL,
  `acquired_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_user_item` (`user_id`, `item_id`),
  CONSTRAINT `fk_inv_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `match_history` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `mode` ENUM('classic', 'ranked', 'arcade', 'vice', 'race') NOT NULL DEFAULT 'classic',
  `map_id` VARCHAR(32) NOT NULL DEFAULT 'kathmandu',
  `team_size` ENUM('solo', 'duo', 'squad') NOT NULL DEFAULT 'squad',
  `placement` SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  `total_players` SMALLINT UNSIGNED NOT NULL DEFAULT 24,
  `kills` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  `headshots` SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  `damage` INT UNSIGNED NOT NULL DEFAULT 0,
  `survival_sec` INT UNSIGNED NOT NULL DEFAULT 0,
  `rp_delta` INT NOT NULL DEFAULT 0,
  `xp_earned` INT UNSIGNED NOT NULL DEFAULT 0,
  `bp_earned` INT UNSIGNED NOT NULL DEFAULT 0,
  `played_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_history_user_time` (`user_id`, `played_at` DESC),
  CONSTRAINT `fk_history_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `player_settings` (
  `user_id` BIGINT UNSIGNED NOT NULL,
  `settings_json` JSON NOT NULL,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`),
  CONSTRAINT `fk_settings_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `store_items` (
  `id` VARCHAR(64) NOT NULL,
  `name` VARCHAR(96) NOT NULL,
  `category` ENUM('outfit', 'helmet', 'backpack', 'weapon_skin', 'vehicle', 'battle_pass', 'emote') NOT NULL,
  `rarity` ENUM('common', 'rare', 'epic', 'legendary') NOT NULL DEFAULT 'rare',
  `price_bp` INT UNSIGNED NOT NULL DEFAULT 0,
  `price_uc` INT UNSIGNED NOT NULL DEFAULT 0,
  `discount_pct` TINYINT UNSIGNED NOT NULL DEFAULT 0,
  `color_hex` VARCHAR(16) NOT NULL DEFAULT '#46523c',
  `accent_hex` VARCHAR(16) NOT NULL DEFAULT '#f97316',
  `description` VARCHAR(255) NOT NULL DEFAULT '',
  `active` TINYINT(1) NOT NULL DEFAULT 1,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `payment_transactions` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `user_id` BIGINT UNSIGNED NOT NULL,
  `idempotency_key` VARCHAR(96) NOT NULL,
  `provider` ENUM('stripe', 'paypal', 'razorpay', 'esewa', 'rewarded_ad', 'store_spend') NOT NULL,
  `external_ref` VARCHAR(128) NULL DEFAULT NULL,
  `amount_usd` DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  `uc_delta` INT NOT NULL DEFAULT 0,
  `bp_delta` INT NOT NULL DEFAULT 0,
  `status` ENUM('pending', 'completed', 'failed', 'refunded') NOT NULL DEFAULT 'pending',
  `meta_json` JSON NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uniq_pay_idempotency` (`idempotency_key`),
  KEY `idx_pay_user` (`user_id`, `created_at` DESC),
  CONSTRAINT `fk_pay_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `game_releases` (
  `id` VARCHAR(32) NOT NULL,
  `label` VARCHAR(64) NOT NULL,
  `status` ENUM('live', 'beta', 'maintenance', 'disabled') NOT NULL DEFAULT 'live',
  `version` VARCHAR(24) NOT NULL DEFAULT '1.0.0',
  `xp_multiplier` DECIMAL(4, 2) NOT NULL DEFAULT 1.00,
  `bp_multiplier` DECIMAL(4, 2) NOT NULL DEFAULT 1.00,
  `banner_message` VARCHAR(255) NOT NULL DEFAULT '',
  `force_update` TINYINT(1) NOT NULL DEFAULT 0,
  `updated_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS `admin_audit_logs` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `admin_user_id` BIGINT UNSIGNED NOT NULL,
  `action` VARCHAR(64) NOT NULL,
  `target_type` VARCHAR(32) NOT NULL,
  `target_id` VARCHAR(64) NOT NULL,
  `details_json` JSON NULL,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_audit_time` (`created_at` DESC),
  CONSTRAINT `fk_audit_admin` FOREIGN KEY (`admin_user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Seed default flagship mode release controls
INSERT INTO `game_releases` (`id`, `label`, `status`, `version`, `xp_multiplier`, `bp_multiplier`, `banner_message`, `force_update`) VALUES
  ('pubg', 'PUBG Battle Royale', 'live', '1.2.0', 1.00, 1.00, '', 0),
  ('csgo', 'CS:GO Tactical Bomb / Arena', 'live', '1.2.0', 1.00, 1.00, '', 0),
  ('vice', 'Vice City Open-World', 'live', '1.1.0', 1.00, 1.00, '', 0),
  ('race', 'Street & Circuit Race', 'live', '1.0.0', 1.00, 1.00, '', 0),
  ('global', 'Global Platform Settings', 'live', '1.2.0', 1.00, 1.00, '', 0)
ON DUPLICATE KEY UPDATE `label` = VALUES(`label`);

-- Seed initial Store catalog
INSERT INTO `store_items` (`id`, `name`, `category`, `rarity`, `price_bp`, `price_uc`, `discount_pct`, `color_hex`, `accent_hex`, `description`) VALUES
  ('outfit-crimson', 'Gurkha Crimson Guard', 'outfit', 'legendary', 1200, 180, 10, '#5e2426', '#c2410c', 'Ceremonial matte-armored combat fatigues.'),
  ('outfit-desert', 'Mustang Sand Viper', 'outfit', 'epic', 750, 110, 0, '#7a6346', '#b09169', 'High-altitude desert camo tactical suit.'),
  ('skin-m4-arctic', 'M416 Glacier Blueprint', 'weapon_skin', 'legendary', 900, 150, 15, '#3b5c73', '#a5f3fc', 'Frosted anodized receiver with ice-blue accents.'),
  ('skin-m4-gold', 'M416 Royal Brass', 'weapon_skin', 'epic', 650, 95, 0, '#383024', '#facc15', 'Matte charcoal rifle with brushed brass rail.'),
  ('skin-karambit-fade', 'Karambit Tiger Tooth', 'weapon_skin', 'legendary', 800, 120, 0, '#ca8a04', '#fde047', 'Forged golden edge tactical blade.'),
  ('veh-bullet-gt', 'Bullet 350 Heritage GT', 'vehicle', 'rare', 600, 80, 0, '#14532d', '#eab308', 'Tuned exhaust & high-grip radial tires.'),
  ('veh-vice-coupe', 'Ocean Drive V8 Coupe', 'vehicle', 'legendary', 1800, 260, 20, '#9d174d', '#00f5d4', 'Turbo nitro twin-exhaust street supercar.'),
  ('bp-season-01', 'Season 01 Elite Battle Pass', 'battle_pass', 'legendary', 0, 120, 0, '#f59e0b', '#ef4444', 'Unlocks all Elite Season 01 tiers & bonus BP.')
ON DUPLICATE KEY UPDATE `name` = VALUES(`name`);
