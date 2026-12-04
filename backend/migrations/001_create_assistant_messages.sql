-- Adds student-scoped chat history to an existing SkillZen database.
-- Safe to rerun: this creates the table only when it does not already exist.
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
