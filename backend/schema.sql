CREATE DATABASE IF NOT EXISTS skillzen_ai
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE skillzen_ai;

CREATE TABLE IF NOT EXISTS students (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(120) NOT NULL,
  email VARCHAR(254) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_students_email (email)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS student_profiles (
  student_id BIGINT UNSIGNED NOT NULL,
  college VARCHAR(180) NULL,
  degree VARCHAR(120) NULL,
  department VARCHAR(120) NULL,
  semester VARCHAR(40) NULL,
  study_time VARCHAR(120) NULL,
  career_goal VARCHAR(255) NULL,
  technical_skills JSON NULL,
  interests JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (student_id),
  CONSTRAINT fk_profiles_student
    FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS tasks (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  student_id BIGINT UNSIGNED NOT NULL,
  title VARCHAR(180) NOT NULL,
  description TEXT NULL,
  priority ENUM('high', 'medium', 'low') NOT NULL DEFAULT 'medium',
  due_date DATE NOT NULL,
  status ENUM('pending', 'completed') NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_tasks_student_due (student_id, due_date, status),
  CONSTRAINT fk_tasks_student
    FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS study_plans (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  student_id BIGINT UNSIGNED NOT NULL,
  subject VARCHAR(120) NOT NULL,
  topic VARCHAR(180) NOT NULL,
  study_date DATE NOT NULL,
  duration_hours DECIMAL(5,2) NOT NULL,
  goal TEXT NULL,
  status ENUM('pending', 'completed') NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_study_plans_student_date (student_id, study_date, status),
  CONSTRAINT fk_study_plans_student
    FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS skills (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(120) NOT NULL,
  category VARCHAR(80) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_skills_name_category (name, category)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS student_skills (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  student_id BIGINT UNSIGNED NOT NULL,
  skill_id BIGINT UNSIGNED NOT NULL,
  progress DECIMAL(5,2) NOT NULL DEFAULT 0,
  proficiency ENUM('beginner', 'intermediate', 'advanced') NOT NULL DEFAULT 'beginner',
  learning_goal VARCHAR(255) NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_student_skills (student_id, skill_id),
  CONSTRAINT fk_student_skills_student
    FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE,
  CONSTRAINT fk_student_skills_skill
    FOREIGN KEY (skill_id) REFERENCES skills (id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS internships (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  student_id BIGINT UNSIGNED NOT NULL,
  company VARCHAR(180) NOT NULL,
  role VARCHAR(180) NOT NULL,
  eligibility TEXT NULL,
  application_date DATE NOT NULL,
  deadline DATE NULL,
  status ENUM('applied', 'shortlisted', 'interview', 'selected', 'rejected') NOT NULL DEFAULT 'applied',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_internships_student_deadline (student_id, deadline),
  CONSTRAINT fk_internships_student
    FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS placement_preparation (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  student_id BIGINT UNSIGNED NOT NULL,
  category VARCHAR(120) NOT NULL,
  topic VARCHAR(180) NOT NULL DEFAULT '',
  practice_status ENUM('not_started', 'in_progress', 'completed') NOT NULL DEFAULT 'not_started',
  progress DECIMAL(5,2) NOT NULL DEFAULT 0,
  notes TEXT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_placement_student_topic (student_id, category, topic),
  CONSTRAINT fk_placement_student
    FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE
) ENGINE=InnoDB;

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

CREATE TABLE IF NOT EXISTS notifications (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  student_id BIGINT UNSIGNED NOT NULL,
  type ENUM('upcoming_deadline', 'incomplete_task', 'overdue_task', 'study_session') NOT NULL,
  title VARCHAR(180) NOT NULL,
  message VARCHAR(500) NOT NULL,
  dedupe_key VARCHAR(255) NOT NULL,
  related_task_id BIGINT UNSIGNED NULL,
  related_study_plan_id BIGINT UNSIGNED NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_notifications_student_dedupe (student_id, dedupe_key),
  KEY ix_notifications_student_read (student_id, is_read, created_at),
  CONSTRAINT fk_notifications_student
    FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE,
  CONSTRAINT fk_notifications_task
    FOREIGN KEY (related_task_id) REFERENCES tasks (id) ON DELETE SET NULL,
  CONSTRAINT fk_notifications_study_plan
    FOREIGN KEY (related_study_plan_id) REFERENCES study_plans (id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS progress_tracking (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  student_id BIGINT UNSIGNED NOT NULL,
  metric_key VARCHAR(80) NOT NULL,
  metric_value DECIMAL(10,2) NOT NULL,
  snapshot_date DATE NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_progress_student_metric_date (student_id, metric_key, snapshot_date),
  KEY ix_progress_student_date (student_id, snapshot_date),
  CONSTRAINT fk_progress_student
    FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS assistant_messages (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  student_id BIGINT UNSIGNED NOT NULL,
  role ENUM('user', 'assistant') NOT NULL,
  content TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_assistant_messages_student_id (student_id, id),
  CONSTRAINT fk_assistant_messages_student
    FOREIGN KEY (student_id) REFERENCES students (id) ON DELETE CASCADE
) ENGINE=InnoDB;
