// Must stay in sync with ./schema.ts; every statement has to be idempotent because it runs on each boot.
export const bootstrapSql = `
CREATE TABLE IF NOT EXISTS users (
  id text PRIMARY KEY NOT NULL,
  username text NOT NULL,
  password_hash text NOT NULL,
  password_salt text NOT NULL,
  display_name text NOT NULL,
  role text NOT NULL,
  created_at integer NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username ON users (username);

CREATE TABLE IF NOT EXISTS sessions (
  id text PRIMARY KEY NOT NULL,
  user_id text REFERENCES users(id) ON DELETE cascade,
  case_id text DEFAULT 'SEPSIS_IE_001' NOT NULL,
  case_snapshot text,
  current_question integer DEFAULT 0 NOT NULL,
  completed integer DEFAULT false NOT NULL,
  created_at integer NOT NULL,
  updated_at integer NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user_case ON sessions (user_id, case_id, created_at);

CREATE TABLE IF NOT EXISTS case_versions (
  id text PRIMARY KEY NOT NULL,
  case_id text NOT NULL,
  revision integer NOT NULL,
  definition text NOT NULL,
  enabled integer DEFAULT true NOT NULL,
  action text NOT NULL,
  reviewer_id text NOT NULL REFERENCES users(id),
  review_note text NOT NULL,
  created_at integer NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_case_versions_revision ON case_versions (case_id, revision);

CREATE TABLE IF NOT EXISTS auth_sessions (
  id text PRIMARY KEY NOT NULL,
  token_hash text NOT NULL,
  user_id text NOT NULL REFERENCES users(id) ON DELETE cascade,
  expires_at integer NOT NULL,
  created_at integer NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_auth_sessions_token_hash ON auth_sessions (token_hash);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_user ON auth_sessions (user_id);

CREATE TABLE IF NOT EXISTS answers (
  id text PRIMARY KEY NOT NULL,
  session_id text NOT NULL REFERENCES sessions(id) ON DELETE cascade,
  question_id text NOT NULL,
  attempt integer NOT NULL,
  response text NOT NULL,
  score integer NOT NULL,
  feedback text NOT NULL,
  engine text DEFAULT 'teacher-rubric-v1' NOT NULL,
  created_at integer NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_answers_session_question_attempt ON answers (session_id, question_id, attempt);
CREATE INDEX IF NOT EXISTS idx_answers_session_created ON answers (session_id, created_at);

CREATE TABLE IF NOT EXISTS simulation_sessions (
  id text PRIMARY KEY NOT NULL,
  user_id text NOT NULL REFERENCES users(id) ON DELETE cascade,
  case_id text NOT NULL,
  case_version text NOT NULL,
  case_snapshot text NOT NULL,
  runtime_state text NOT NULL,
  status text DEFAULT 'active' NOT NULL,
  created_at integer NOT NULL,
  updated_at integer NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_simulation_sessions_user_updated ON simulation_sessions (user_id, updated_at);
CREATE INDEX IF NOT EXISTS idx_simulation_sessions_case_version ON simulation_sessions (case_id, case_version);

CREATE TABLE IF NOT EXISTS simulation_events (
  id text PRIMARY KEY NOT NULL,
  session_id text NOT NULL REFERENCES simulation_sessions(id) ON DELETE cascade,
  request_id text NOT NULL,
  sequence integer NOT NULL,
  event_type text NOT NULL,
  node_id text NOT NULL,
  action_id text,
  virtual_time integer NOT NULL,
  payload text NOT NULL,
  created_at integer NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_simulation_events_request ON simulation_events (session_id, request_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_simulation_events_sequence ON simulation_events (session_id, sequence);
CREATE INDEX IF NOT EXISTS idx_simulation_events_created ON simulation_events (session_id, created_at);

INSERT INTO users (id, username, password_hash, password_salt, display_name, role, created_at) VALUES
  ('demo-student', 'student_demo', 'c8dd354b0631d9dedb06801db41e775dc1bf20eda542f0ea6330219954581263', 'nsmc-student-2026', '演示学生', 'student', 1789353600000),
  ('demo-teacher', 'teacher_demo', '7d63acedd716d9ef7048270ab3dd0eac412f7edaa98177ab9b6d0a19dccba88c', 'nsmc-teacher-2026', '演示教师', 'teacher', 1789353600000)
ON CONFLICT(username) DO NOTHING;
`;
