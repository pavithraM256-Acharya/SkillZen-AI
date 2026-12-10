-- Adds student-scoped mock-test attempts without changing existing records.
-- Safe to rerun: this creates the table only when it does not already exist.
CREATE TABLE IF NOT EXISTS placement_mock_attempts (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  student_id BIGINT UNSIGNED NOT NULL,
  test_category ENUM('Aptitude', 'Technical', 'Mixed') NOT NULL,
  difficulty ENUM('Easy', 'Medium', 'Hard') NOT NULL,
  duration_seconds INT UNSIGNED NOT NULL,
  total_questions SMALLINT UNSIGNED NOT NULL,
  score SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  percentage DECIMAL(5,2) NOT NULL DEFAULT 0,
  status ENUM('in_progress', 'completed', 'expired') NOT NULL DEFAULT 'in_progress',
  started_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  expires_at TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
  submitted_at TIMESTAMP(6) NULL,
  question_snapshot JSON NOT NULL,
  student_answers JSON NULL,
  PRIMARY KEY (id),
  KEY ix_placement_mock_student_started (student_id, started_at),
  KEY ix_placement_mock_student_status_expiry (student_id, status, expires_at),
  CONSTRAINT fk_placement_mock_student
    FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE
) ENGINE=InnoDB;
