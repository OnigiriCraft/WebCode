CREATE DATABASE IF NOT EXISTS webcode_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE webcode_db;

CREATE TABLE IF NOT EXISTS editor_files (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  workspace_key VARCHAR(255) NOT NULL,
  file_path VARCHAR(512) NOT NULL,
  content LONGTEXT NOT NULL,
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
    ON UPDATE CURRENT_TIMESTAMP(3),
  UNIQUE KEY uq_workspace_file (workspace_key, file_path)
);
